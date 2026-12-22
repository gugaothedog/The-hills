export interface GeoResolveSuccess {
  ok: true;
  lat: number;
  lng: number;
  label: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  source: 'gps' | 'approx';
}

export interface GeoResolveFailure {
  ok: false;
  errorCode?: number;
  message: string;
}

export type GeoResolveResult = GeoResolveSuccess | GeoResolveFailure;

async function parseJsonSafely<T>(resp: Response): Promise<T | null> {
  try {
    const raw = (await resp.text()).trim();
    const ct = (resp.headers?.get('content-type') || '').toLowerCase();
    if (!raw || ct.includes('text/html') || raw.startsWith('<!') || raw.toLowerCase().startsWith('<html')) {
      return null;
    }
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function extractPublicClientIp(
  forwardedForHeader: string | string[] | undefined,
  remoteAddress?: string
): string | null {
  const candidates: string[] = [];
  if (typeof forwardedForHeader === 'string') {
    candidates.push(...forwardedForHeader.split(','));
  } else if (Array.isArray(forwardedForHeader)) {
    for (const entry of forwardedForHeader) {
      candidates.push(...entry.split(','));
    }
  }
  if (remoteAddress) {
    candidates.push(remoteAddress);
  }

  for (const raw of candidates) {
    let ip = raw.trim().replace(/^::ffff:/i, '');
    if (!ip || ip === 'unknown') continue;
    // Strip optional IPv4 port suffix
    if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(ip)) {
      ip = ip.split(':')[0];
    }
    const lower = ip.toLowerCase();
    // Skip loopback and private / link-local ranges
    if (
      lower === '::1' ||
      lower.startsWith('127.') ||
      lower.startsWith('10.') ||
      lower.startsWith('192.168.') ||
      lower.startsWith('169.254.') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80:')
    ) {
      continue;
    }
    const octets = ip.split('.');
    if (octets.length === 4) {
      const first = Number(octets[0]);
      const second = Number(octets[1]);
      if (first === 172 && second >= 16 && second <= 31) {
        continue;
      }
      if (first === 0) continue;
    }
    return ip;
  }

  return null;
}

export interface NominatimReversePayload {
  display_name?: string;
  address?: {
    suburb?: string;
    neighbourhood?: string;
    quarter?: string;
    city_district?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    state?: string;
    state_code?: string;
  };
}

export function formatReverseGeocodeLabel(
  payload: NominatimReversePayload | null | undefined,
  lat: number,
  lng: number
): { label: string; neighborhood?: string; city?: string; state?: string } {
  const addr = payload?.address;
  const neighborhood =
    addr?.neighbourhood || addr?.suburb || addr?.quarter || addr?.city_district || undefined;
  const city = addr?.city || addr?.town || addr?.village || addr?.municipality || undefined;
  const state = addr?.state_code || addr?.state || undefined;

  if (neighborhood && city) {
    return { label: `${neighborhood}, ${city}`, neighborhood, city, state };
  }
  if (city && state) {
    return { label: `${city}, ${state}`, neighborhood, city, state };
  }
  if (city) {
    return { label: city, neighborhood, city, state };
  }
  if (neighborhood) {
    return { label: neighborhood, neighborhood, city, state };
  }

  return {
    label: `GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    neighborhood,
    city,
    state,
  };
}

export function formatGpsFailureMessage(errorCode?: number): string {
  if (errorCode === 1) {
    return 'Permissão de localização bloqueada no navegador ou aplicativo. Libere o GPS nas configurações do site ou digite seu bairro/cidade.';
  }
  if (errorCode === 2) {
    return 'Sinal de GPS indisponível no momento. Tente novamente em local aberto ou digite seu bairro ou cidade.';
  }
  if (errorCode === 3) {
    return 'Tempo limite ao obter sua localização por GPS. Tente novamente ou digite seu bairro ou cidade.';
  }
  return 'Não foi possível obter sua localização automática. Digite seu bairro, cidade ou endereço.';
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<{ label: string; neighborhood?: string; city?: string; state?: string }> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    const resp = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&zoom=16&addressdetails=1&lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}`,
      {
        signal: controller.signal,
        headers: {
          'Accept-Language': 'pt-BR,pt;q=0.9',
        },
      }
    );
    window.clearTimeout(timer);
    if (resp.ok) {
      const payload = await parseJsonSafely<NominatimReversePayload>(resp);
      if (payload) {
        return formatReverseGeocodeLabel(payload, lat, lng);
      }
    }
  } catch {
    // Keep coordinate fallback cleanly
  }
  return formatReverseGeocodeLabel(null, lat, lng);
}

function requestBrowserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject({ code: 0, message: 'Geolocation unsupported' });
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

async function fetchApproximateIpLocation(): Promise<GeoResolveSuccess | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const resp = await fetch('/api/geo/approx', { signal: controller.signal });
    window.clearTimeout(timer);
    if (!resp.ok) return null;
    const data = await parseJsonSafely<{
      ok?: boolean;
      lat?: number;
      lng?: number;
      city?: string;
      region?: string;
      stateCode?: string;
    }>(resp);
    if (!data) return null;
    if (
      data.ok &&
      typeof data.lat === 'number' &&
      typeof data.lng === 'number' &&
      Number.isFinite(data.lat) &&
      Number.isFinite(data.lng)
    ) {
      const stateLabel = data.stateCode || data.region;
      const label =
        data.city && stateLabel
          ? `${data.city}, ${stateLabel}`
          : data.city || stateLabel || `Localização aproximada (${data.lat.toFixed(2)}, ${data.lng.toFixed(2)})`;
      return {
        ok: true,
        lat: data.lat,
        lng: data.lng,
        label,
        city: data.city,
        state: stateLabel,
        source: 'approx',
      };
    }
  } catch {
    // Fallback failure handled cleanly by caller
  }
  return null;
}

export async function resolveCurrentLocation(): Promise<GeoResolveResult> {
  let lastErrorCode: number | undefined;

  if (typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      const pos = await requestBrowserPosition({
        enableHighAccuracy: true,
        timeout: 4000,
        maximumAge: 60_000,
      });
      const { latitude: lat, longitude: lng } = pos.coords;
      const resolved = await reverseGeocodeCoords(lat, lng);
      return {
        ok: true,
        lat,
        lng,
        label: resolved.label,
        neighborhood: resolved.neighborhood,
        city: resolved.city,
        state: resolved.state,
        source: 'gps',
      };
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? Number((err as { code: unknown }).code)
          : undefined;
      lastErrorCode = Number.isFinite(code) ? code : undefined;

      // Retry with network/Wi-Fi positioning if high-accuracy GPS timed out or was unavailable
      if (lastErrorCode === 2 || lastErrorCode === 3) {
        try {
          const fallbackPos = await requestBrowserPosition({
            enableHighAccuracy: false,
            timeout: 7000,
            maximumAge: 300_000,
          });
          const { latitude: lat, longitude: lng } = fallbackPos.coords;
          const resolved = await reverseGeocodeCoords(lat, lng);
          return {
            ok: true,
            lat,
            lng,
            label: resolved.label,
            neighborhood: resolved.neighborhood,
            city: resolved.city,
            state: resolved.state,
            source: 'gps',
          };
        } catch (retryErr: unknown) {
          const retryCode =
            typeof retryErr === 'object' && retryErr !== null && 'code' in retryErr
              ? Number((retryErr as { code: unknown }).code)
              : undefined;
          if (Number.isFinite(retryCode)) {
            lastErrorCode = retryCode;
          }
        }
      }
    }
  }

  // Fallback to approximate server IP geolocation when browser GPS is blocked or unavailable
  const approx = await fetchApproximateIpLocation();
  if (approx) {
    return approx;
  }

  return {
    ok: false,
    errorCode: lastErrorCode,
    message: formatGpsFailureMessage(lastErrorCode),
  };
}
