import type { Clinic, ClinicWithDistance } from './types';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes real Haversine great-circle distance in kilometers between two lat/lng coordinates.
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

export function formatDistanceLabel(distanceKm: number | null): string | null {
  if (distanceKm === null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return null;
  }
  if (distanceKm < 0.1) {
    return '< 100 m';
  }
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 100) * 10} m`;
  }
  if (distanceKm < 10) {
    return `${distanceKm.toFixed(1).replace('.', ',')} km`;
  }
  return `${Math.round(distanceKm)} km`;
}

export interface ClinicSearchCriteria {
  queryText?: string;
  specialty?: string;
  city?: string;
  neighborhood?: string;
  locationText?: string;
  userLat?: number | null;
  userLng?: number | null;
  radiusKm?: number;
  includeTestClinics?: boolean;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const SPECIALTY_SYNONYMS: Array<{ triggers: string[]; canonical: string }> = [
  { triggers: ['implante', 'implantes', 'implantodont'], canonical: 'implantodontia' },
  { triggers: ['aparelho', 'aparelhos', 'orto', 'ortodont'], canonical: 'ortodontia' },
  { triggers: ['canal', 'endodont'], canonical: 'endodontia' },
  { triggers: ['gengiva', 'periodont'], canonical: 'periodontia' },
  { triggers: ['crianca', 'infantil', 'bebe', 'pediatr'], canonical: 'odontopediatria' },
  { triggers: ['protese', 'dentadura', 'coroa'], canonical: 'protese dentaria' },
  { triggers: ['clareamento', 'lente', 'faceta', 'estetica'], canonical: 'estetica dental' },
  { triggers: ['siso', 'extracao', 'cirurgia', 'bucomaxilo'], canonical: 'cirurgia bucomaxilofacial' },
  { triggers: ['harmonizacao', 'botox', 'preenchimento'], canonical: 'harmonizacao orofacial' },
  { triggers: ['limpeza', 'profilaxia', 'geral', 'checkup', 'avaliacao'], canonical: 'clinica geral' },
];

export function matchesClinicCriteria(clinic: Clinic, criteria: ClinicSearchCriteria): boolean {
  if (!criteria.includeTestClinics && clinic.isTest) {
    return false;
  }
  if (clinic.verificationStatus !== 'aprovado' || clinic.isSuspended) {
    return false;
  }
  if (clinic.subscriptionStatus !== 'active') {
    return false;
  }

  if (criteria.specialty && normalizeText(criteria.specialty) !== 'todas') {
    const target = normalizeText(criteria.specialty);
    if (target) {
      const normalizedSpecs = clinic.specialties.map(normalizeText);
      const desc = normalizeText(clinic.description);
      const matchedSynonyms = SPECIALTY_SYNONYMS.filter((entry) =>
        entry.triggers.some((t) => target.includes(t) || t.includes(target))
      ).map((entry) => entry.canonical);
      const stem = target.length >= 6 ? target.slice(0, -1) : target;

      const hasSpec =
        normalizedSpecs.some(
          (s) => s.includes(target) || s.includes(stem) || matchedSynonyms.some((syn) => s.includes(syn))
        ) ||
        desc.includes(target) ||
        desc.includes(stem);
      if (!hasSpec) return false;
    }
  }

  if (criteria.city) {
    const targetCity = normalizeText(criteria.city);
    if (!normalizeText(clinic.city).includes(targetCity)) return false;
  }

  if (criteria.neighborhood) {
    const targetNeighborhood = normalizeText(criteria.neighborhood);
    if (!normalizeText(clinic.neighborhood).includes(targetNeighborhood)) return false;
  }

  if (criteria.locationText) {
    const targetLoc = normalizeText(criteria.locationText);
    if (targetLoc) {
      const locHaystack = normalizeText(
        [clinic.neighborhood, clinic.city, clinic.state, clinic.address, clinic.zipCode].join(' ')
      );
      if (!locHaystack.includes(targetLoc)) return false;
    }
  }

  if (criteria.queryText) {
    const q = normalizeText(criteria.queryText);
    const searchable = [
      clinic.name,
      clinic.neighborhood,
      clinic.city,
      clinic.address,
      clinic.description,
      ...clinic.specialties,
    ]
      .map(normalizeText)
      .join(' ');
    if (!searchable.includes(q)) return false;
  }

  return true;
}

/**
 * Filters eligible clinics within radiusKm (when coordinates are supplied) and sorts
 * organic results strictly by real proximity distance.
 */
export function searchAndRankClinics(
  clinics: Clinic[],
  criteria: ClinicSearchCriteria
): { organic: ClinicWithDistance[]; sponsored: ClinicWithDistance[] } {
  const hasCoords =
    typeof criteria.userLat === 'number' &&
    Number.isFinite(criteria.userLat) &&
    typeof criteria.userLng === 'number' &&
    Number.isFinite(criteria.userLng);
  const maxRadius = criteria.radiusKm ?? 15;

  const matched: ClinicWithDistance[] = [];

  for (const clinic of clinics) {
    if (!matchesClinicCriteria(clinic, criteria)) continue;

    let distanceKm: number | null = null;
    if (hasCoords) {
      distanceKm = calculateDistanceKm(
        criteria.userLat as number,
        criteria.userLng as number,
        clinic.lat,
        clinic.lng
      );
      // Strict radius enforcement: never show clinics outside radius as inside
      if (distanceKm > maxRadius) continue;
    }

    matched.push({ ...clinic, distanceKm });
  }

  // Organic sorting: real distance ascending, then rating descending
  const organic = [...matched].sort((a, b) => {
    if (a.distanceKm !== null && b.distanceKm !== null) {
      if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    }
    return b.ratingAvg - a.ratingAvg;
  });

  // Sponsored results MUST also satisfy the exact same radius, verification, and search criteria!
  const sponsored = matched.filter(
    (c) => c.isSponsored && c.subscriptionStatus === 'active'
  );

  return { organic, sponsored };
}

export const HOME_CAROUSEL_RADIUS_KM = 30;

/**
 * Deterministic Fisher-Yates shuffle for carousel randomization within a local radius.
 * Returns a new array without mutating the input.
 */
export function shuffleClinics<T>(items: T[], seed: number): T[] {
  if (items.length <= 1) return [...items];
  const result = [...items];
  let state = (Math.abs(Math.floor(seed)) || 1) >>> 0;
  for (let i = result.length - 1; i > 0; i--) {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const rand = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    const j = Math.floor(rand * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Deterministic fair rotation for sponsored clinics based on rotationTick and maxPositions.
 * Ensures no single advertiser holds a permanent fixed position.
 */
export function rotateSponsoredClinics<T extends Clinic>(
  sponsored: T[],
  rotationTick: number,
  maxPositions: number
): T[] {
  if (sponsored.length === 0 || maxPositions <= 0) return [];
  const count = Math.min(sponsored.length, maxPositions);
  const offset = Math.abs(rotationTick) % sponsored.length;
  const result: T[] = [];
  for (let i = 0; i < count; i++) {
    result.push(sponsored[(offset + i) % sponsored.length]);
  }
  return result;
}

export const BRAZIL_CITY_PRESETS: Array<{ label: string; city: string; neighborhood: string; lat: number; lng: number }> = [
  { label: 'São Paulo — Bela Vista / Av. Paulista', city: 'São Paulo', neighborhood: 'Bela Vista', lat: -23.5614, lng: -46.6559 },
  { label: 'São Paulo — Pinheiros', city: 'São Paulo', neighborhood: 'Pinheiros', lat: -23.5665, lng: -46.6915 },
  { label: 'São Paulo — Moema', city: 'São Paulo', neighborhood: 'Moema', lat: -23.6006, lng: -46.6634 },
  { label: 'São Paulo — Tatuapé', city: 'São Paulo', neighborhood: 'Tatuapé', lat: -23.5404, lng: -46.5764 },
  { label: 'Campinas — Centro', city: 'Campinas', neighborhood: 'Centro', lat: -22.9099, lng: -47.0626 },
  { label: 'Rio de Janeiro — Copacabana', city: 'Rio de Janeiro', neighborhood: 'Copacabana', lat: -22.9711, lng: -43.1823 },
  { label: 'Belo Horizonte — Savassi', city: 'Belo Horizonte', neighborhood: 'Savassi', lat: -19.9365, lng: -43.9344 },
  { label: 'Curitiba — Batel', city: 'Curitiba', neighborhood: 'Batel', lat: -25.4419, lng: -49.2856 },
  { label: 'Brasília — Asa Sul', city: 'Brasília', neighborhood: 'Asa Sul', lat: -15.7998, lng: -47.8825 },
  { label: 'Salvador — Pituba', city: 'Salvador', neighborhood: 'Pituba', lat: -12.9998, lng: -38.4586 },
  { label: 'Fortaleza — Aldeota', city: 'Fortaleza', neighborhood: 'Aldeota', lat: -3.7381, lng: -38.5015 },
  { label: 'Recife — Boa Viagem', city: 'Recife', neighborhood: 'Boa Viagem', lat: -8.1204, lng: -34.9016 },
  { label: 'Porto Alegre — Moinhos de Vento', city: 'Porto Alegre', neighborhood: 'Moinhos de Vento', lat: -30.0258, lng: -51.2044 },
  { label: 'Goiânia — Setor Bueno', city: 'Goiânia', neighborhood: 'Setor Bueno', lat: -16.7011, lng: -49.2719 },
  { label: 'Florianópolis — Centro', city: 'Florianópolis', neighborhood: 'Centro', lat: -27.5969, lng: -48.5495 },
  { label: 'Manaus — Adrianópolis', city: 'Manaus', neighborhood: 'Adrianópolis', lat: -3.1036, lng: -60.0112 },
];
