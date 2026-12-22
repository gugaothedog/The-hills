export interface SafeJsonResult<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  error?: string;
  isHtmlFallback?: boolean;
}

/**
 * Safely parses an HTTP Response body as JSON without throwing
 * "Unexpected token '<', \"<!doctype \"... is not valid JSON" when
 * a reverse proxy, CDN, or SPA fallback returns HTML instead of JSON.
 */
export async function safeReadJsonResponse<T = Record<string, unknown>>(
  resp: Response
): Promise<SafeJsonResult<T>> {
  let raw = '';
  try {
    raw = await resp.text();
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao ler resposta do servidor.',
    };
  }

  const trimmed = raw.trim();
  const contentType = (resp.headers?.get('content-type') || '').toLowerCase();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.toLowerCase().startsWith('<html');

  if (looksLikeHtml) {
    return {
      ok: false,
      isHtmlFallback: true,
      error:
        'O servidor de API retornou HTML em vez de JSON (serviço indisponível ou rota não atendida). Recarregue ou tente novamente em instantes.',
    };
  }

  if (!trimmed) {
    return resp.ok
      ? { ok: true, data: {} as T }
      : { ok: false, error: `Erro HTTP ${resp.status} sem conteúdo.` };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    if (!resp.ok) {
      const maybeErr =
        parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as Record<string, unknown>).error === 'string'
          ? String((parsed as Record<string, unknown>).error)
          : `Erro HTTP ${resp.status}.`;
      return { ok: false, data: parsed, error: maybeErr };
    }
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      error: `Resposta inválida do servidor (HTTP ${resp.status}).`,
    };
  }
}
