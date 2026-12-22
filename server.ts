import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { extractPublicClientIp } from './src/utils/geolocation.ts';
import {
  buildPlacesCacheKey,
  normalizeAndSortGooglePlaces,
  type GoogleTopRatedPlace,
} from './src/domain/googlePlaces.ts';
import {
  CFO_OFFICIAL_URLS,
  compareDentistIdentity,
  parseGeminiCfoJsonResponse,
} from './src/domain/dentistVerification.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-helium',
  'gemini-4-hydrogen',
];

const geminiState = {
  enabled: true,
  selectedModel: 'gemini-3.5-flash-lite',
  lastTestedAt: null as string | null,
  lastTestSuccess: null as boolean | null,
  recentErrors: [] as Array<{ timestamp: string; message: string }>,
};

const PLACES_CACHE_TTL_MS = 15 * 60 * 1000;
const placesCache = new Map<string, { expiresAt: number; places: GoogleTopRatedPlace[] }>();
const PLACES_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.shortFormattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.googleMapsUri',
  'places.googleMapsLinks.placeUri',
  'places.googleMapsLinks.reviewsUri',
  'places.reviews',
].join(',');

function recordGeminiError(message: string) {
  geminiState.recentErrors.unshift({
    timestamp: new Date().toISOString(),
    message,
  });
  if (geminiState.recentErrors.length > 20) {
    geminiState.recentErrors.length = 20;
  }
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isQuotaGeminiError(message: string): boolean {
  return /\b(429|RESOURCE_EXHAUSTED|quota|rate limit)\b/i.test(message);
}

function isTransientGeminiError(message: string): boolean {
  return /\b(500|502|503|504|INTERNAL|UNAVAILABLE|high demand|overloaded|ETIMEDOUT|ECONNRESET|fetch failed|timeout)\b/i.test(
    message
  );
}

function isModelUnavailableError(message: string): boolean {
  return /\b(404|NOT_FOUND)\b/i.test(message);
}

function classifyAndFormatGeminiError(rawMessage: string): { status: number; message: string } {
  const msg = rawMessage || '';
  if (isQuotaGeminiError(msg)) {
    return {
      status: 429,
      message:
        'Limite de requisições ou cota da API Gemini atingido no momento. Aguarde alguns instantes ou verifique o plano/chave em Settings > Secrets.',
    };
  }
  if (/\b(403|PERMISSION_DENIED|API_KEY_INVALID|API key not valid|unauthorized)\b/i.test(msg)) {
    return {
      status: 403,
      message:
        'Chave da API Gemini inválida ou sem permissão. Verifique a chave configurada em Settings > Secrets.',
    };
  }
  if (isModelUnavailableError(msg)) {
    return {
      status: 404,
      message:
        'Modelo Gemini selecionado não está disponível para esta chave. Selecione outro modelo no painel administrativo.',
    };
  }
  if (/\b(503|UNAVAILABLE|overloaded|high demand)\b/i.test(msg)) {
    return {
      status: 503,
      message:
        'O serviço do Google Gemini está temporariamente sobrecarregado. Tente novamente em instantes.',
    };
  }
  if (/\b(504|ETIMEDOUT|ECONNRESET|fetch failed|timeout|abort)\b/i.test(msg)) {
    return {
      status: 504,
      message:
        'Tempo limite excedido ao contatar o Google Gemini. Verifique a conexão e tente novamente.',
    };
  }

  const trimmed = msg.trim();
  const looksLikeRawJson = trimmed.startsWith('{') || trimmed.includes('"error":{');
  if (!looksLikeRawJson && trimmed.length > 0 && trimmed.length <= 180) {
    return {
      status: 502,
      message: `Falha na comunicação com o Google Gemini: ${trimmed}`,
    };
  }

  return {
    status: 502,
    message: 'Falha na comunicação com o Google Gemini. Tente novamente em alguns instantes.',
  };
}

function parseJsonObjectFromModelText(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as unknown;
        return sliced && typeof sliced === 'object' && !Array.isArray(sliced)
          ? (sliced as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function generateWithRetryAndFallback<T>(
  primaryModel: string,
  runner: (model: string) => Promise<T>
): Promise<{ result: T; modelUsed: string; usedFallback: boolean }> {
  const modelsToTry = [
    primaryModel,
    ...ALLOWED_MODELS.filter((m) => m !== primaryModel),
  ];

  let lastError: unknown = null;

  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
    const model = modelsToTry[mIdx];
    try {
      const result = await runner(model);
      return {
        result,
        modelUsed: model,
        usedFallback: mIdx > 0,
      };
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[gemini] model=${model} failed:`, msg.slice(0, 300));
      if (
        !isQuotaGeminiError(msg) &&
        !isModelUnavailableError(msg) &&
        !isTransientGeminiError(msg)
      ) {
        throw err;
      }
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      environment: process.env.NODE_ENV || 'development',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    });
  });

  // Approximate IP-based geolocation fallback when browser GPS is denied or unavailable
  app.get('/api/geo/approx', async (req, res) => {
    const clientIp = extractPublicClientIp(
      req.headers['x-forwarded-for'],
      req.socket?.remoteAddress
    );

    const tryProvider = async (
      url: string,
      parse: (json: Record<string, unknown>) => {
        ok: boolean;
        lat?: number;
        lng?: number;
        city?: string;
        region?: string;
        stateCode?: string;
      }
    ) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      try {
        const resp = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!resp.ok) return null;
        const json = (await resp.json()) as Record<string, unknown>;
        const parsed = parse(json);
        if (
          parsed.ok &&
          typeof parsed.lat === 'number' &&
          typeof parsed.lng === 'number' &&
          Number.isFinite(parsed.lat) &&
          Number.isFinite(parsed.lng) &&
          !(parsed.lat === 0 && parsed.lng === 0)
        ) {
          return parsed;
        }
      } catch {
        // Try next provider
      } finally {
        clearTimeout(timer);
      }
      return null;
    };

    const ipwhoUrl = clientIp
      ? `https://ipwho.is/${encodeURIComponent(clientIp)}`
      : 'https://ipwho.is/';
    const fromIpWho = await tryProvider(ipwhoUrl, (data) => ({
      ok: data.success === true,
      lat: Number(data.latitude),
      lng: Number(data.longitude),
      city: typeof data.city === 'string' ? data.city : undefined,
      region: typeof data.region === 'string' ? data.region : undefined,
      stateCode: typeof data.region_code === 'string' ? data.region_code : undefined,
    }));

    if (fromIpWho) {
      res.json({ ...fromIpWho, approximate: true });
      return;
    }

    const ipapiUrl = clientIp
      ? `https://ipapi.co/${encodeURIComponent(clientIp)}/json/`
      : 'https://ipapi.co/json/';
    const fromIpApi = await tryProvider(ipapiUrl, (data) => ({
      ok: !data.error,
      lat: Number(data.latitude),
      lng: Number(data.longitude),
      city: typeof data.city === 'string' ? data.city : undefined,
      region: typeof data.region === 'string' ? data.region : undefined,
      stateCode: typeof data.region_code === 'string' ? data.region_code : undefined,
    }));

    if (fromIpApi) {
      res.json({ ...fromIpApi, approximate: true });
      return;
    }

    res.json({ ok: false });
  });

  // Server-side Places API (New) proxy for "Mais bem avaliadas da sua região" (avoids CORS & protects key)
  app.post('/api/places/top-rated', async (req, res) => {
    const apiKey =
      process.env.GOOGLE_MAPS_API_KEY?.trim() ||
      process.env.VITE_GOOGLE_MAPS_API_KEY?.trim();

    if (!apiKey || apiKey === 'YOUR_GOOGLE_MAPS_API_KEY') {
      res.json({
        ok: false,
        configured: false,
        places: [],
        error: 'Chave do Google Maps Platform não configurada.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      lat?: unknown;
      lng?: unknown;
      city?: unknown;
      radiusKm?: unknown;
    };
    const lat =
      typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : null;
    const lng =
      typeof body.lng === 'number' && Number.isFinite(body.lng) ? body.lng : null;
    const city = typeof body.city === 'string' ? body.city.trim() : '';
    const radiusMeters = Math.min(
      50000,
      Math.max(1000, (typeof body.radiusKm === 'number' ? body.radiusKm : 25) * 1000)
    );

    const cacheKey = buildPlacesCacheKey(lat, lng, city);
    const cached = placesCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ ok: true, configured: true, cached: true, places: cached.places });
      return;
    }

    const callPlaces = async (url: string, payload: Record<string, unknown>) => {
      return fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': PLACES_FIELD_MASK,
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
        body: JSON.stringify(payload),
      });
    };

    try {
      let placesResp: Response;
      if (lat !== null && lng !== null) {
        placesResp = await callPlaces(
          'https://places.googleapis.com/v1/places:searchNearby',
          {
            includedTypes: ['dentist', 'dental_clinic'],
            maxResultCount: 15,
            rankPreference: 'POPULARITY',
            languageCode: 'pt-BR',
            regionCode: 'BR',
            locationRestriction: {
              circle: {
                center: { latitude: lat, longitude: lng },
                radius: radiusMeters,
              },
            },
          }
        );
      } else {
        const textQuery = city
          ? `clínica odontológica dentista em ${city}, Brasil`
          : 'clínica odontológica dentista bem avaliada Brasil';
        placesResp = await callPlaces(
          'https://places.googleapis.com/v1/places:searchText',
          {
            textQuery,
            includedType: 'dental_clinic',
            pageSize: 15,
            rankPreference: 'RELEVANCE',
            languageCode: 'pt-BR',
            regionCode: 'BR',
          }
        );
      }

      if (!placesResp.ok) {
        const errPayload = (await placesResp.json().catch(() => ({}))) as {
          error?: { status?: string; message?: string };
        };
        const statusText = errPayload?.error?.status || '';
        const isQuota =
          placesResp.status === 429 ||
          statusText === 'RESOURCE_EXHAUSTED' ||
          /quota/i.test(errPayload?.error?.message || '');

        if (isQuota) {
          res.status(429).json({
            ok: false,
            configured: true,
            code: 'QUOTA_EXHAUSTED',
            places: [],
            error: 'Limite de consultas do Google Maps Platform atingido.',
          });
          return;
        }

        res.status(placesResp.status).json({
          ok: false,
          configured: true,
          places: [],
          error:
            errPayload?.error?.message ||
            `Erro na consulta Places API (${placesResp.status}).`,
        });
        return;
      }

      const data = (await placesResp.json()) as { places?: unknown[] };
      let normalized = normalizeAndSortGooglePlaces(data.places ?? []);

      // If searchNearby returned 0 results near coordinates, try one text search fallback in that region
      if (normalized.length === 0 && lat !== null && lng !== null) {
        const fallbackResp = await callPlaces(
          'https://places.googleapis.com/v1/places:searchText',
          {
            textQuery: city
              ? `dentista clínica odontológica ${city}`
              : 'dentista clínica odontológica',
            includedType: 'dental_clinic',
            pageSize: 12,
            languageCode: 'pt-BR',
            regionCode: 'BR',
            locationBias: {
              circle: {
                center: { latitude: lat, longitude: lng },
                radius: radiusMeters,
              },
            },
          }
        );
        if (fallbackResp.ok) {
          const fallbackJson = (await fallbackResp.json()) as { places?: unknown[] };
          normalized = normalizeAndSortGooglePlaces(fallbackJson.places ?? []);
        }
      }

      placesCache.set(cacheKey, {
        expiresAt: Date.now() + PLACES_CACHE_TTL_MS,
        places: normalized,
      });

      res.json({ ok: true, configured: true, places: normalized });
    } catch (err) {
      res.status(502).json({
        ok: false,
        configured: true,
        places: [],
        error: err instanceof Error ? err.message : 'Falha ao consultar Google Places.',
      });
    }
  });

  // Admin: Google Gemini integration status (never returns API key)
  app.get('/api/gemini/status', (_req, res) => {
    const configured = Boolean(
      process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      configured,
      enabled: geminiState.enabled,
      selectedModel: geminiState.selectedModel,
      availableModels: ALLOWED_MODELS,
      lastTestedAt: geminiState.lastTestedAt,
      lastTestSuccess: geminiState.lastTestSuccess,
      recentErrors: geminiState.recentErrors,
    });
  });

  // Admin: update Gemini model or enabled toggle
  app.post('/api/gemini/config', (req, res) => {
    const { enabled, selectedModel } = req.body ?? {};
    if (typeof enabled === 'boolean') {
      geminiState.enabled = enabled;
    }
    if (typeof selectedModel === 'string') {
      if (!ALLOWED_MODELS.includes(selectedModel)) {
        res.status(400).json({ error: `Modelo inválido. Modelos disponíveis: ${ALLOWED_MODELS.join(', ')}` });
        return;
      }
      geminiState.selectedModel = selectedModel;
    }
    res.json({
      enabled: geminiState.enabled,
      selectedModel: geminiState.selectedModel,
    });
  });

  // Admin: test real Gemini API connection (with transient retry + fallback)
  app.post('/api/gemini/test-connection', async (_req, res) => {
    const ai = createGeminiClient();
    geminiState.lastTestedAt = new Date().toISOString();
    if (!ai) {
      const msg = 'GEMINI_API_KEY não configurada no ambiente do servidor (Settings > Secrets).';
      geminiState.lastTestSuccess = false;
      recordGeminiError(msg);
      res.status(400).json({ ok: false, error: msg });
      return;
    }
    if (!geminiState.enabled) {
      const msg = 'A integração com o Google Gemini está desativada no painel administrativo.';
      geminiState.lastTestSuccess = false;
      res.status(400).json({ ok: false, error: msg });
      return;
    }

    try {
      const start = Date.now();
      const { result: interaction, modelUsed, usedFallback } = await generateWithRetryAndFallback(
        geminiState.selectedModel,
        (model) =>
          ai.interactions.create({
            model,
            input: 'Responda apenas com a palavra CONECTADO.',
            generation_config: { thinking_level: 'low' },
            store: false,
          })
      );
      const latencyMs = Date.now() - start;
      geminiState.lastTestSuccess = true;
      res.json({
        ok: true,
        model: modelUsed,
        usedFallback,
        latencyMs,
        reply: (interaction.output_text ?? '').trim(),
      });
    } catch (error: unknown) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      const friendly = classifyAndFormatGeminiError(rawMessage);
      geminiState.lastTestSuccess = false;
      recordGeminiError(friendly.message);
      res.status(friendly.status).json({
        ok: false,
        error: friendly.message,
      });
    }
  });

  // Backend: Google Gemini document OCR & dentist identity/CRO verification analysis
  app.post('/api/gemini/analyze-documents', async (req, res) => {
    if (!geminiState.enabled) {
      res.status(403).json({
        error: 'Análise por IA desativada pelo administrador. Encaminhe o cadastro para revisão manual.',
      });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      const msg = 'GEMINI_API_KEY ausente no servidor. Configure o segredo GEMINI_API_KEY para executar a análise documental com IA.';
      recordGeminiError(msg);
      res.status(503).json({ error: msg });
      return;
    }

    const { clinicData, dentistData, documents } = req.body ?? {};
    if (!clinicData || !Array.isArray(documents) || documents.length === 0) {
      res.status(400).json({ error: 'Informe os dados cadastrais e pelo menos um documento para análise.' });
      return;
    }

    try {
      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
      > = [];

      const dentistName = String(dentistData?.fullName || clinicData.technicalResponsibleName || '');
      const dentistCro = String(dentistData?.cro || clinicData.technicalResponsibleCro || '');
      const dentistUf = String(dentistData?.uf || clinicData.technicalResponsibleUf || '');
      const dentistCpfMasked = String(dentistData?.cpfMasked || '');

      const promptText = [
        'Você é um auditor documental especializado na verificação de identidade e regularidade profissional de cirurgiões-dentistas e clínicas odontológicas no Brasil.',
        'Sua tarefa é analisar cuidadosamente os documentos enviados (documento de identificação oficial com foto, certidão de inscrição/regularidade do CRO e documentos cadastrais) e comparar com os dados informados no cadastro.',
        'REGRAS OBRIGATÓRIAS:',
        '1) NUNCA aprove definitivamente o profissional ou clínica com base apenas nos documentos.',
        '2) Verifique se os documentos estão legíveis (isLegible), completos e dentro da validade quando houver data de validade ou emissão.',
        '3) Extraia nome completo, CPF (se visível), número do CRO, UF do CRO, categoria profissional e nome da clínica/CNPJ se aplicável.',
        '4) Aponte em divergences qualquer discrepância entre os documentos e o cadastro, e em missingFields qualquer dado ou documento obrigatório ausente ou ilegível.',
        '5) Se não houver data de validade visível, retorne expirationDate como string vazia "".',
        '',
        'Dados cadastrais informados:',
        `- Nome completo do dentista / RT: ${dentistName}`,
        `- CPF informado (mascarado): ${dentistCpfMasked || 'Não informado'}`,
        `- Número do CRO informado: ${dentistCro}`,
        `- Estado do CRO (UF) informado: ${dentistUf}`,
        `- E-mail do dentista: ${String(dentistData?.email || clinicData.email || '')}`,
        `- Telefone do dentista: ${String(dentistData?.phone || clinicData.phone || '')}`,
        `- Nome da clínica: ${String(clinicData.name || '')}`,
        `- Razão social: ${String(clinicData.legalName || '')}`,
        `- CNPJ: ${String(clinicData.cnpj || '')}`,
        '',
        'Documentos recebidos:',
      ].join('\n');

      inputBlocks.push({ type: 'text', text: promptText });

      for (const docItem of documents.slice(0, 6)) {
        inputBlocks.push({
          type: 'text',
          text: `Documento (${String(docItem.category || 'geral')}): ${String(docItem.label || docItem.fileName || 'Arquivo')}`,
        });
        if (typeof docItem.base64Data === 'string' && docItem.base64Data.length > 0) {
          const cleanBase64 = docItem.base64Data.includes(',')
            ? docItem.base64Data.split(',')[1]
            : docItem.base64Data;
          const mimeType =
            typeof docItem.mimeType === 'string' &&
            (docItem.mimeType.startsWith('image/') || docItem.mimeType === 'application/pdf')
              ? docItem.mimeType
              : 'image/jpeg';
          if (mimeType === 'application/pdf') {
            inputBlocks.push({
              type: 'document',
              mime_type: mimeType,
              data: cleanBase64,
            });
          } else {
            inputBlocks.push({
              type: 'image',
              mime_type: mimeType,
              data: cleanBase64,
            });
          }
        } else if (typeof docItem.textSummary === 'string' && docItem.textSummary.trim().length > 0) {
          inputBlocks.push({
            type: 'text',
            text: `Resumo do arquivo enviado: ${docItem.textSummary.slice(0, 3000)}`,
          });
        }
      }

      const { result: interaction, modelUsed } = await generateWithRetryAndFallback(
        geminiState.selectedModel,
        (model) =>
          ai.interactions.create({
            model,
            input: inputBlocks,
            system_instruction:
              'Extraia somente informações reais e visíveis nos documentos enviados. Nunca invente dados. Se não for possível ler um campo ou faltar algum documento obrigatório (identidade com foto e certidão/comprovante CRO), indique claramente em missingFields, marque isLegible conforme aplicável e reduza confidenceScore.',
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  documentTypeIdentified: { type: 'string' },
                  extractedFullName: { type: 'string' },
                  extractedCpf: { type: 'string' },
                  extractedCompanyName: { type: 'string' },
                  extractedCnpj: { type: 'string' },
                  extractedRtName: { type: 'string' },
                  extractedCro: { type: 'string' },
                  extractedUf: { type: 'string' },
                  extractedCategory: { type: 'string' },
                  isLegible: { type: 'boolean' },
                  expirationDate: { type: 'string' },
                  missingFields: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  divergences: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  confidenceScore: { type: 'integer' },
                  analysisResult: {
                    type: 'string',
                    enum: ['consistent', 'divergent', 'illegible', 'incomplete'],
                  },
                  manualReviewReason: { type: 'string' },
                },
                required: [
                  'documentTypeIdentified',
                  'extractedFullName',
                  'extractedCpf',
                  'extractedCompanyName',
                  'extractedCnpj',
                  'extractedRtName',
                  'extractedCro',
                  'extractedUf',
                  'extractedCategory',
                  'isLegible',
                  'missingFields',
                  'divergences',
                  'confidenceScore',
                  'analysisResult',
                  'manualReviewReason',
                ],
              },
            },
          })
      );

      const raw = (interaction.output_text ?? '').trim();
      const parsed = parseJsonObjectFromModelText(raw);
      if (!parsed) {
        const msg = 'A resposta da análise documental da IA veio em formato inesperado. Tente novamente.';
        recordGeminiError(msg);
        res.status(502).json({ error: msg });
        return;
      }

      const expirationDate =
        typeof parsed.expirationDate === 'string' && parsed.expirationDate.trim().length > 0
          ? parsed.expirationDate.trim()
          : null;
      const analysisResultRaw = typeof parsed.analysisResult === 'string' ? parsed.analysisResult : '';

      res.json({
        analyzedAt: new Date().toISOString(),
        modelUsed,
        documentTypeIdentified:
          typeof parsed.documentTypeIdentified === 'string' && parsed.documentTypeIdentified.trim()
            ? parsed.documentTypeIdentified
            : 'Não identificado',
        extractedFullName:
          (typeof parsed.extractedFullName === 'string' && parsed.extractedFullName) ||
          (typeof parsed.extractedRtName === 'string' && parsed.extractedRtName) ||
          'Não encontrado',
        extractedCpf:
          typeof parsed.extractedCpf === 'string' && parsed.extractedCpf
            ? parsed.extractedCpf
            : 'Não encontrado',
        extractedCompanyName:
          typeof parsed.extractedCompanyName === 'string' && parsed.extractedCompanyName
            ? parsed.extractedCompanyName
            : 'Não encontrado',
        extractedCnpj:
          typeof parsed.extractedCnpj === 'string' && parsed.extractedCnpj
            ? parsed.extractedCnpj
            : 'Não encontrado',
        extractedRtName:
          (typeof parsed.extractedRtName === 'string' && parsed.extractedRtName) ||
          (typeof parsed.extractedFullName === 'string' && parsed.extractedFullName) ||
          'Não encontrado',
        extractedCro:
          typeof parsed.extractedCro === 'string' && parsed.extractedCro
            ? parsed.extractedCro
            : 'Não encontrado',
        extractedUf:
          typeof parsed.extractedUf === 'string' && parsed.extractedUf
            ? parsed.extractedUf
            : 'Não encontrado',
        extractedCategory:
          typeof parsed.extractedCategory === 'string' && parsed.extractedCategory
            ? parsed.extractedCategory
            : 'Não informado',
        isLegible: typeof parsed.isLegible === 'boolean' ? parsed.isLegible : true,
        expirationDate,
        missingFields: Array.isArray(parsed.missingFields) ? parsed.missingFields : [],
        divergences: Array.isArray(parsed.divergences) ? parsed.divergences : [],
        confidenceScore: Math.max(0, Math.min(100, Number(parsed.confidenceScore) || 0)),
        analysisResult: ['consistent', 'divergent', 'illegible', 'incomplete'].includes(analysisResultRaw)
          ? analysisResultRaw
          : 'incomplete',
        requiresManualReview: true,
        manualReviewReason:
          typeof parsed.manualReviewReason === 'string' && parsed.manualReviewReason.trim()
            ? parsed.manualReviewReason
            : 'Conferência oficial no CFO e aprovação por administrador autorizado são obrigatórias.',
        officialRegistryNote:
          'A IA realiza apenas pré-análise documental e detecção de divergências; nunca aprova dentistas ou valida registro CRO sem consulta oficial e revisão humana.',
      });
    } catch (error: unknown) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      const friendly = classifyAndFormatGeminiError(rawMessage);
      recordGeminiError(friendly.message);
      res.status(friendly.status).json({
        error: friendly.message,
      });
    }
  });

  // Backend: Automated CRO lookup on official CFO/CRO portals using Gemini Google Search grounding
  app.post('/api/gemini/verify-cro', async (req, res) => {
    if (!geminiState.enabled) {
      res.status(403).json({
        error: 'Pesquisa automática com IA desativada pelo administrador.',
      });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      const msg = 'GEMINI_API_KEY ausente no servidor para averiguação automática do CRO.';
      recordGeminiError(msg);
      res.status(503).json({ error: msg });
      return;
    }

    const body = (req.body ?? {}) as {
      fullName?: unknown;
      cro?: unknown;
      uf?: unknown;
      cpfLast2?: unknown;
    };
    const fullName = String(body.fullName || '').trim();
    const cro = String(body.cro || '').trim();
    const uf = String(body.uf || '').trim().toUpperCase();
    const cpfLast2 = String(body.cpfLast2 || '').trim();

    if (!fullName || !cro || !uf) {
      res.status(400).json({ error: 'Informe nome completo, número do CRO e UF para averiguação.' });
      return;
    }

    try {
      const ufLower = uf.toLowerCase();
      const prompt = [
        `Pesquise nos portais oficiais do Conselho Federal de Odontologia (CFO) e do Conselho Regional (${uf}):`,
        `- Portal Nacional CFO: ${CFO_OFFICIAL_URLS.portalNacional}`,
        `- Consulta de Inscritos CFO: ${CFO_OFFICIAL_URLS.consultaInscritos}`,
        `- Domínios oficiais: cfo.org.br, busca-profissionais.cfo.org.br, cro-${ufLower}.org.br`,
        '',
        'Dados informados pelo dentista no cadastro:',
        `- Nome completo: ${fullName}`,
        `- Número do CRO: ${cro}`,
        `- Estado (UF): ${uf}`,
        '',
        'INSTRUÇÕES RÍGIDAS (SEGURANÇA):',
        '1) Pesquise registros públicos oficiais de CRO/CFO para este nome e número.',
        '2) NUNCA invente, suponha ou deduza que o registro está ativo se não aparecer explicitamente nos resultados reais da busca.',
        '3) Se o portal oficial não retornar o profissional indexado ou exigir consulta dinâmica no site do CFO, marque foundPublicRecord=false e registrationSituation="consulta_indisponivel" (ou "nao_localizada" se houver indicação explícita de inexistência/cancelamento).',
        '4) Responda APENAS com um objeto JSON válido com as chaves exatas:',
        '{"foundPublicRecord": boolean, "observedName": string, "observedCro": string, "observedUf": string, "observedCategory": string, "registrationSituation": "ativa" | "irregular_suspensa" | "nao_localizada" | "consulta_indisponivel", "summary": string, "divergences": string[]}',
      ].join('\n');

      const { result: interaction, modelUsed } = await generateWithRetryAndFallback(
        geminiState.selectedModel,
        (model) =>
          ai.interactions.create({
            model,
            input: prompt,
            tools: [{ type: 'google_search' }],
            system_instruction:
              'Você é um auditor de verificação profissional do OdontoConnect. Use a ferramenta de busca do Google exclusivamente para verificar referências públicas oficiais do CFO/CRO. Nunca fabrique dados nem aprove um dentista sem evidência real retornada pela busca.',
            generation_config: { thinking_level: 'low' },
            store: false,
          })
      );

      const parsed = parseGeminiCfoJsonResponse(interaction.output_text ?? '');

      const seenUris = new Set<string>();
      const groundingSources: Array<{ title: string; uri: string }> = [];
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (
                  ann.type === 'url_citation' &&
                  typeof ann.url === 'string' &&
                  ann.url.startsWith('http') &&
                  !seenUris.has(ann.url)
                ) {
                  seenUris.add(ann.url);
                  groundingSources.push({
                    title:
                      typeof ann.title === 'string' && ann.title.trim()
                        ? ann.title.trim()
                        : ann.url,
                    uri: ann.url,
                  });
                }
              }
            }
          }
        }
      }

      const crossCheckDivergences = parsed.foundPublicRecord
        ? compareDentistIdentity(
            { fullName, cpfLast2, cro, uf },
            undefined,
            {
              observedName: parsed.observedName,
              observedCro: parsed.observedCro,
              observedUf: parsed.observedUf,
              registrationSituation: parsed.registrationSituation,
            }
          )
        : [];

      const divergences = Array.from(
        new Set([...parsed.divergences, ...crossCheckDivergences])
      );

      res.json({
        checkedAt: new Date().toISOString(),
        modelUsed,
        sourceUrl: groundingSources[0]?.uri || CFO_OFFICIAL_URLS.portalNacional,
        sourceLabel: 'Pesquisa Automatizada IA (Google Gemini + Fontes CFO/CRO)',
        ufConsulted: uf,
        foundPublicRecord: parsed.foundPublicRecord,
        observedName: parsed.observedName,
        observedCro: parsed.observedCro,
        observedUf: parsed.observedUf,
        observedCategory: parsed.observedCategory,
        registrationSituation: parsed.registrationSituation,
        summary: parsed.summary,
        groundingSources: groundingSources.slice(0, 6),
        divergences,
      });
    } catch (error: unknown) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      const friendly = classifyAndFormatGeminiError(rawMessage);
      recordGeminiError(friendly.message);
      res.status(friendly.status).json({
        error: friendly.message,
      });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ ok: false, error: 'Endpoint de API não encontrado.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`OdontoConnect server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
