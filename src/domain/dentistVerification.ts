import type {
  DentistIdentityData,
  GeminiVerificationReport,
  OfficialRegistryCheck,
  VerificationDocItem,
  VerificationStatus,
} from './types.ts';

export interface BrazilUfInfo {
  uf: string;
  name: string;
  croLabel: string;
}

export const BRAZIL_UFS: BrazilUfInfo[] = [
  { uf: 'AC', name: 'Acre', croLabel: 'CRO-AC' },
  { uf: 'AL', name: 'Alagoas', croLabel: 'CRO-AL' },
  { uf: 'AP', name: 'Amapá', croLabel: 'CRO-AP' },
  { uf: 'AM', name: 'Amazonas', croLabel: 'CRO-AM' },
  { uf: 'BA', name: 'Bahia', croLabel: 'CRO-BA' },
  { uf: 'CE', name: 'Ceará', croLabel: 'CRO-CE' },
  { uf: 'DF', name: 'Distrito Federal', croLabel: 'CRO-DF' },
  { uf: 'ES', name: 'Espírito Santo', croLabel: 'CRO-ES' },
  { uf: 'GO', name: 'Goiás', croLabel: 'CRO-GO' },
  { uf: 'MA', name: 'Maranhão', croLabel: 'CRO-MA' },
  { uf: 'MT', name: 'Mato Grosso', croLabel: 'CRO-MT' },
  { uf: 'MS', name: 'Mato Grosso do Sul', croLabel: 'CRO-MS' },
  { uf: 'MG', name: 'Minas Gerais', croLabel: 'CRO-MG' },
  { uf: 'PA', name: 'Pará', croLabel: 'CRO-PA' },
  { uf: 'PB', name: 'Paraíba', croLabel: 'CRO-PB' },
  { uf: 'PR', name: 'Paraná', croLabel: 'CRO-PR' },
  { uf: 'PE', name: 'Pernambuco', croLabel: 'CRO-PE' },
  { uf: 'PI', name: 'Piauí', croLabel: 'CRO-PI' },
  { uf: 'RJ', name: 'Rio de Janeiro', croLabel: 'CRO-RJ' },
  { uf: 'RN', name: 'Rio Grande do Norte', croLabel: 'CRO-RN' },
  { uf: 'RS', name: 'Rio Grande do Sul', croLabel: 'CRO-RS' },
  { uf: 'RO', name: 'Rondônia', croLabel: 'CRO-RO' },
  { uf: 'RR', name: 'Roraima', croLabel: 'CRO-RR' },
  { uf: 'SC', name: 'Santa Catarina', croLabel: 'CRO-SC' },
  { uf: 'SP', name: 'São Paulo', croLabel: 'CRO-SP' },
  { uf: 'SE', name: 'Sergipe', croLabel: 'CRO-SE' },
  { uf: 'TO', name: 'Tocantins', croLabel: 'CRO-TO' },
];

export const CFO_OFFICIAL_URLS = {
  portalNacional: 'https://busca-profissionais.cfo.org.br/',
  consultaInscritos: 'https://website.cfo.org.br/consulta-inscritos/',
} as const;

export const VERIFICATION_STATUS_META: Record<
  VerificationStatus,
  { label: string; description: string; badgeClass: string; isApproved: boolean }
> = {
  nao_verificado: {
    label: 'Não verificado',
    description: 'Cadastro inicial sem verificação concluída.',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    isApproved: false,
  },
  aguardando_documentos: {
    label: 'Aguardando documentos',
    description: 'Envie documento oficial de identificação com foto e certidão/carteira do CRO.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    isApproved: false,
  },
  documentos_recebidos: {
    label: 'Documentos recebidos',
    description: 'Documentação enviada; pronta para triagem e consulta oficial.',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    isApproved: false,
  },
  em_analise_automatica: {
    label: 'Em análise automática',
    description: 'Leitura e extração documental em andamento via Gemini.',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    isApproved: false,
  },
  aguardando_consulta_oficial: {
    label: 'Aguardando consulta oficial',
    description: 'Aguardando conferência assistida nas bases oficiais do CFO/CRO.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    isApproved: false,
  },
  em_revisao_humana: {
    label: 'Em revisão humana',
    description: 'Em análise pela equipe administrativa autorizada.',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    isApproved: false,
  },
  aprovado: {
    label: 'Aprovado',
    description: 'Identidade e inscrição no CRO conferidas e aprovadas manualmente.',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    isApproved: true,
  },
  reprovado: {
    label: 'Reprovado',
    description: 'Verificação reprovada. Confira o motivo e envie documentação corrigida quando cabível.',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    isApproved: false,
  },
  dados_divergentes: {
    label: 'Dados divergentes',
    description: 'Encontrada divergência entre cadastro, documentos ou consulta oficial.',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    isApproved: false,
  },
  inscricao_nao_localizada: {
    label: 'Inscrição não localizada',
    description: 'Número de CRO ou profissional não localizado na consulta oficial do CFO.',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    isApproved: false,
  },
  consulta_indisponivel: {
    label: 'Consulta indisponível',
    description: 'Portal oficial indisponível no momento da conferência; requer nova tentativa.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    isApproved: false,
  },
  documentacao_pendente: {
    label: 'Documentação pendente',
    description: 'Falta documento obrigatório, legibilidade insuficiente ou correção solicitada.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    isApproved: false,
  },
};

export function getVerificationStatusMeta(status: unknown) {
  if (typeof status === 'string' && status in VERIFICATION_STATUS_META) {
    return VERIFICATION_STATUS_META[status as VerificationStatus];
  }
  return VERIFICATION_STATUS_META.nao_verificado;
}

export function extractDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Validates Brazilian CPF checksum (11 digits, Mod-11 verification).
 */
export function isValidCpf(rawCpf: string): boolean {
  const digits = extractDigits(rawCpf);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let check1 = (sum * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  let check2 = (sum * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === Number(digits[10]);
}

export function formatCpfInput(rawCpf: string): string {
  const d = extractDigits(rawCpf).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

/**
 * Masks CPF for LGPD protection in dashboards and logs (e.g. ***.456.789-**).
 */
export function maskCpf(rawCpf: string): string {
  const digits = extractDigits(rawCpf);
  if (digits.length !== 11) return '***.***.***-**';
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

export function normalizeCompareText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(dr\.?|dra\.?)\s+/i, '')
    .replace(/[^a-z0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeCroNumber(cro: string): string {
  return cro.replace(/\D/g, '').replace(/^0+/, '');
}

/**
 * Format check ONLY — never proves a CRO is active or regular.
 */
export function hasMinimumCroFormat(cro: string, uf: string): boolean {
  const normalizedCro = normalizeCroNumber(cro);
  const validUf = BRAZIL_UFS.some((item) => item.uf === uf.trim().toUpperCase());
  return validUf && normalizedCro.length >= 2 && normalizedCro.length <= 8;
}

export function isOfficialUfValid(uf: string): boolean {
  return BRAZIL_UFS.some((item) => item.uf === uf.trim().toUpperCase());
}

/**
 * Checks whether mandatory dentist verification documents are uploaded.
 */
export function hasMandatoryDentistDocuments(documents: VerificationDocItem[]): {
  complete: boolean;
  missing: string[];
} {
  const hasId = documents.some((d) => d.category === 'dentist_id');
  const hasCroCert = documents.some((d) => d.category === 'cro_certificate');
  const missing: string[] = [];
  if (!hasId) missing.push('Foto ou documento oficial de identificação com foto');
  if (!hasCroCert) missing.push('Certidão de inscrição e regularidade profissional do CRO');
  return {
    complete: missing.length === 0,
    missing,
  };
}

/**
 * Cross-checks registered dentist data against Gemini extraction and/or official CFO lookup observation.
 */
export function compareDentistIdentity(
  registered: Pick<DentistIdentityData, 'fullName' | 'cpfLast2' | 'cro' | 'uf'>,
  gemini?: Partial<
    Pick<
      GeminiVerificationReport,
      'extractedFullName' | 'extractedRtName' | 'extractedCpf' | 'extractedCro' | 'extractedUf'
    >
  >,
  official?: Pick<OfficialRegistryCheck, 'observedName' | 'observedCro' | 'observedUf' | 'registrationSituation'>
): string[] {
  const divergences: string[] = [];
  const regName = normalizeCompareText(registered.fullName);
  const regCro = normalizeCroNumber(registered.cro);
  const regUf = registered.uf.trim().toUpperCase();

  if (gemini) {
    const gemNameRaw =
      gemini.extractedFullName && gemini.extractedFullName !== 'Não encontrado'
        ? gemini.extractedFullName
        : gemini.extractedRtName && gemini.extractedRtName !== 'Não encontrado'
          ? gemini.extractedRtName
          : '';
    if (gemNameRaw) {
      const gemName = normalizeCompareText(gemNameRaw);
      const regTokens = regName.split(' ').filter((t) => t.length > 2);
      const allMatched = regTokens.length > 0 && regTokens.every((tok) => gemName.includes(tok));
      if (!allMatched && !gemName.includes(regName) && !regName.includes(gemName)) {
        divergences.push(
          `Nome extraído pela IA ("${gemNameRaw}") diverge do cadastro ("${registered.fullName}").`
        );
      }
    }

    if (gemini.extractedCro && gemini.extractedCro !== 'Não encontrado') {
      const gemCro = normalizeCroNumber(gemini.extractedCro);
      if (gemCro && regCro && gemCro !== regCro) {
        divergences.push(`CRO extraído pela IA (${gemini.extractedCro}) diverge do cadastro (${registered.cro}).`);
      }
    }

    if (gemini.extractedUf && gemini.extractedUf !== 'Não encontrado') {
      const gemUf = gemini.extractedUf.trim().toUpperCase();
      if (gemUf.length === 2 && gemUf !== regUf) {
        divergences.push(`UF extraída pela IA (${gemUf}) diverge da UF informada (${regUf}).`);
      }
    }

    if (gemini.extractedCpf && gemini.extractedCpf !== 'Não encontrado') {
      const gemCpfDigits = extractDigits(gemini.extractedCpf);
      if (gemCpfDigits.length === 11 && registered.cpfLast2 && gemCpfDigits.slice(-2) !== registered.cpfLast2) {
        divergences.push('CPF extraído no documento diverge do CPF informado no cadastro.');
      }
    }
  }

  if (official) {
    if (official.registrationSituation === 'nao_localizada') {
      divergences.push('Inscrição profissional não localizada na fonte oficial do CFO/CRO.');
    } else if (official.registrationSituation === 'irregular_suspensa') {
      divergences.push('Situação da inscrição consta como irregular, cancelada ou suspensa na fonte oficial.');
    } else if (official.registrationSituation === 'consulta_indisponivel') {
      divergences.push('Fonte oficial indisponível durante a consulta.');
    }

    if (official.observedName.trim()) {
      const obsName = normalizeCompareText(official.observedName);
      if (obsName !== regName && !obsName.includes(regName) && !regName.includes(obsName)) {
        divergences.push(
          `Nome na consulta oficial ("${official.observedName}") diverge do cadastro ("${registered.fullName}").`
        );
      }
    }

    if (official.observedCro.trim()) {
      const obsCro = normalizeCroNumber(official.observedCro);
      if (obsCro && regCro && obsCro !== regCro) {
        divergences.push(
          `CRO na consulta oficial (${official.observedCro}) diverge do cadastro (${registered.cro}).`
        );
      }
    }

    if (official.observedUf.trim()) {
      const obsUf = official.observedUf.trim().toUpperCase();
      if (obsUf !== regUf) {
        divergences.push(`UF na consulta oficial (${obsUf}) diverge do cadastro (${regUf}).`);
      }
    }
  }

  return divergences;
}

/**
 * Only an authorized human administrator can mark the dentist verified & approved.
 */
export function isProfessionalApproved(status: VerificationStatus): boolean {
  return status === 'aprovado';
}

export interface ParsedGeminiCfoPayload {
  foundPublicRecord: boolean;
  observedName: string;
  observedCro: string;
  observedUf: string;
  observedCategory: string;
  registrationSituation:
    | 'ativa'
    | 'irregular_suspensa'
    | 'nao_localizada'
    | 'consulta_indisponivel';
  summary: string;
  divergences: string[];
}

export function parseGeminiCfoJsonResponse(rawText: string): ParsedGeminiCfoPayload {
  const trimmed = (rawText || '').trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : '';

  const fallback: ParsedGeminiCfoPayload = {
    foundPublicRecord: false,
    observedName: '',
    observedCro: '',
    observedUf: '',
    observedCategory: 'Cirurgião-Dentista',
    registrationSituation: 'consulta_indisponivel',
    summary:
      trimmed ||
      'A pesquisa automatizada consultou as referências públicas do CFO/CRO, porém o portal oficial exige conferência manual direta.',
    divergences: [],
  };

  if (!jsonSlice) return fallback;

  try {
    const parsed = JSON.parse(jsonSlice) as Record<string, unknown>;
    const allowedSituations = [
      'ativa',
      'irregular_suspensa',
      'nao_localizada',
      'consulta_indisponivel',
    ] as const;
    const rawSituation = String(parsed.registrationSituation || 'consulta_indisponivel');
    const registrationSituation = (allowedSituations as readonly string[]).includes(rawSituation)
      ? (rawSituation as ParsedGeminiCfoPayload['registrationSituation'])
      : 'consulta_indisponivel';

    const foundPublicRecord = Boolean(parsed.foundPublicRecord);
    return {
      foundPublicRecord,
      observedName: typeof parsed.observedName === 'string' ? parsed.observedName.trim() : '',
      observedCro: typeof parsed.observedCro === 'string' ? parsed.observedCro.trim() : '',
      observedUf: typeof parsed.observedUf === 'string' ? parsed.observedUf.trim().toUpperCase() : '',
      observedCategory:
        typeof parsed.observedCategory === 'string' && parsed.observedCategory.trim()
          ? parsed.observedCategory.trim()
          : 'Cirurgião-Dentista',
      registrationSituation:
        !foundPublicRecord && registrationSituation === 'ativa'
          ? 'consulta_indisponivel'
          : registrationSituation,
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : fallback.summary,
      divergences: Array.isArray(parsed.divergences)
        ? parsed.divergences.filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        : [],
    };
  } catch {
    return fallback;
  }
}

