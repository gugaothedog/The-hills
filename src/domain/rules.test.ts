import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAZIL_UFS,
  CFO_OFFICIAL_URLS,
  compareDentistIdentity,
  hasMandatoryDentistDocuments,
  hasMinimumCroFormat,
  isProfessionalApproved,
  isValidCpf,
  maskCpf,
  parseGeminiCfoJsonResponse,
  VERIFICATION_STATUS_META,
} from './dentistVerification';
import {
  calculateDistanceKm,
  HOME_CAROUSEL_RADIUS_KM,
  rotateSponsoredClinics,
  searchAndRankClinics,
  shuffleClinics,
} from './geo';
import {
  checkClinicFeatureAccess,
  checkNumericLimit,
  DEFAULT_PLANS,
  UNIFIED_PLAN,
} from './plans';
import {
  buildSlotKey,
  canPatientCancelAppointment,
  DEFAULT_SCHEDULE_CONFIG,
  generateAvailableSlots,
} from './scheduling';
import {
  extractPublicClientIp,
  formatGpsFailureMessage,
  formatReverseGeocodeLabel,
} from '../utils/geolocation';
import type { Clinic, VerificationStatus } from './types';

function makeClinic(overrides: Partial<Clinic>): Clinic {
  return {
    id: 'clinic-1',
    ownerId: 'owner-1',
    name: 'Clínica Base',
    legalName: 'Clínica Base LTDA',
    cnpj: '12.345.678/0001-90',
    phone: '(11) 3000-0000',
    whatsapp: '5511999990000',
    email: 'contato@base.com.br',
    address: 'Av. Paulista, 1000',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
    zipCode: '01310-100',
    lat: -23.5614,
    lng: -46.6559,
    description: 'Atendimento odontológico completo.',
    specialties: ['Clínica Geral', 'Ortodontia'],
    photoUrls: [],
    technicalResponsibleName: 'Dra. Ana Silva',
    technicalResponsibleCro: '12345',
    technicalResponsibleUf: 'SP',
    planId: 'completo',
    subscriptionStatus: 'active',
    verificationStatus: 'aprovado',
    clinicVerifiedBadge: true,
    rtVerifiedBadge: true,
    isSponsored: false,
    isFeatured: false,
    isSuspended: false,
    isTest: false,
    scheduleConfig: DEFAULT_SCHEDULE_CONFIG,
    ratingAvg: 4.8,
    ratingCount: 12,
    viewsCount: 0,
    clicksCount: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('Haversine distance calculates realistic km between São Paulo neighborhoods', () => {
  const dist = calculateDistanceKm(-23.5614, -46.6559, -23.5665, -46.6915);
  assert.ok(dist > 3 && dist < 4.5, `Expected ~3.7km, got ${dist}`);
  assert.equal(calculateDistanceKm(-23.5614, -46.6559, -23.5614, -46.6559), 0);
});

test('Proximity search excludes clinics outside chosen radius and sorts organic results by distance', () => {
  const paulista = makeClinic({ id: 'c-paulista', name: 'Paulista', lat: -23.5614, lng: -46.6559 });
  const pinheiros = makeClinic({ id: 'c-pinheiros', name: 'Pinheiros', lat: -23.5665, lng: -46.6915 });
  const campinas = makeClinic({
    id: 'c-campinas',
    name: 'Campinas Sponsored',
    city: 'Campinas',
    lat: -22.9099,
    lng: -47.0626,
    isSponsored: true,
  });

  const { organic, sponsored } = searchAndRankClinics([campinas, pinheiros, paulista], {
    userLat: -23.5614,
    userLng: -46.6559,
    radiusKm: 10,
  });

  assert.deepEqual(
    organic.map((c) => c.id),
    ['c-paulista', 'c-pinheiros']
  );
  assert.equal(sponsored.length, 0);
});

test('Production search strictly hides unapproved and test clinics', () => {
  const testClinic = makeClinic({ id: 'test-1', isTest: true });
  const pendingClinic = makeClinic({ id: 'pending-1', verificationStatus: 'aguardando_consulta_oficial' });
  const approvedClinic = makeClinic({ id: 'ok-1', verificationStatus: 'aprovado' });

  const prodSearch = searchAndRankClinics([testClinic, pendingClinic, approvedClinic], {
    includeTestClinics: false,
  });
  assert.deepEqual(
    prodSearch.organic.map((c) => c.id),
    ['ok-1']
  );
});

test('Sponsored rotation cycles fairly across advertisers', () => {
  const clinics = [
    makeClinic({ id: 's1', isSponsored: true }),
    makeClinic({ id: 's2', isSponsored: true }),
    makeClinic({ id: 's3', isSponsored: true }),
  ];
  assert.deepEqual(
    rotateSponsoredClinics(clinics, 0, 2).map((c) => c.id),
    ['s1', 's2']
  );
  assert.deepEqual(
    rotateSponsoredClinics(clinics, 1, 2).map((c) => c.id),
    ['s2', 's3']
  );
  assert.deepEqual(
    rotateSponsoredClinics(clinics, 2, 2).map((c) => c.id),
    ['s3', 's1']
  );
});

test('Home carousel 30km radius excludes far-away states (SP vs Acre) and shuffleClinics preserves items', () => {
  assert.equal(HOME_CAROUSEL_RADIUS_KM, 30);

  const sp1 = makeClinic({ id: 'sp-1', lat: -23.5614, lng: -46.6559, isSponsored: true });
  const sp2 = makeClinic({ id: 'sp-2', lat: -23.59, lng: -46.68, isFeatured: true });
  const acre = makeClinic({
    id: 'ac-1',
    city: 'Rio Branco',
    state: 'AC',
    lat: -9.9754,
    lng: -67.8249,
    isSponsored: true,
    isFeatured: true,
  });

  const res = searchAndRankClinics([sp1, sp2, acre], {
    userLat: -23.5614,
    userLng: -46.6559,
    radiusKm: HOME_CAROUSEL_RADIUS_KM,
  });

  assert.equal(res.organic.some((c) => c.id === 'ac-1'), false);
  assert.equal(res.sponsored.some((c) => c.id === 'ac-1'), false);
  assert.deepEqual(res.organic.map((c) => c.id), ['sp-1', 'sp-2']);

  const pool = ['c1', 'c2', 'c3', 'c4', 'c5'];
  const shuffledA = shuffleClinics(pool, 101);
  const shuffledB = shuffleClinics(pool, 909);
  assert.deepEqual([...shuffledA].sort(), [...pool].sort());
  assert.deepEqual([...shuffledB].sort(), [...pool].sort());
  assert.notDeepEqual(shuffledA, shuffledB);
});

test('Free-text specialty and locationText filters match partial terms cleanly', () => {
  const spImplante = makeClinic({
    id: 'impl-sp',
    neighborhood: 'Pinheiros',
    city: 'São Paulo',
    specialties: ['Implantodontia', 'Estética Dental'],
  });
  const rjOrto = makeClinic({
    id: 'orto-rj',
    neighborhood: 'Copacabana',
    city: 'Rio de Janeiro',
    state: 'RJ',
    specialties: ['Ortodontia'],
  });

  const byPartialSpec = searchAndRankClinics([spImplante, rjOrto], {
    specialty: 'implante',
  });
  assert.deepEqual(byPartialSpec.organic.map((c) => c.id), ['impl-sp']);

  const byLocText = searchAndRankClinics([spImplante, rjOrto], {
    locationText: 'copacabana',
  });
  assert.deepEqual(byLocText.organic.map((c) => c.id), ['orto-rj']);
});

test('Unified Plan (R$ 49,99/mês) unlocks all dashboard features when subscription is active', () => {
  assert.equal(UNIFIED_PLAN.priceMonthly, 49.99);
  const activeClinic = makeClinic({ planId: 'completo', subscriptionStatus: 'active' });
  const overdueClinic = makeClinic({ planId: 'completo', subscriptionStatus: 'overdue' });

  assert.equal(checkClinicFeatureAccess(activeClinic, DEFAULT_PLANS, 'basicSchedule').allowed, true);
  assert.equal(checkClinicFeatureAccess(activeClinic, DEFAULT_PLANS, 'exclusiveQrCode').allowed, true);
  assert.equal(checkClinicFeatureAccess(activeClinic, DEFAULT_PLANS, 'staffPermissions').allowed, true);
  assert.equal(checkClinicFeatureAccess(activeClinic, DEFAULT_PLANS, 'exportReports').allowed, true);
  assert.equal(checkNumericLimit(activeClinic, DEFAULT_PLANS, 'maxProfessionals', 5).allowed, true);

  assert.equal(checkClinicFeatureAccess(overdueClinic, DEFAULT_PLANS, 'exclusiveQrCode').allowed, false);
});

test('Dentist verification covers all 27 Brazilian UFs, validates Mod-11 CPF, masks CPF, and enforces 12 states', () => {
  assert.equal(BRAZIL_UFS.length, 27);
  assert.ok(BRAZIL_UFS.some((u) => u.uf === 'DF' && u.croLabel === 'CRO-DF'));
  assert.equal(CFO_OFFICIAL_URLS.portalNacional, 'https://busca-profissionais.cfo.org.br/');
  assert.equal(CFO_OFFICIAL_URLS.consultaInscritos, 'https://website.cfo.org.br/consulta-inscritos/');

  // Valid vs invalid CPFs (using standard algorithmic check digits: 52998224725 is a valid test CPF)
  assert.equal(isValidCpf('529.982.247-25'), true);
  assert.equal(isValidCpf('529.982.247-00'), false);
  assert.equal(isValidCpf('111.111.111-11'), false);
  assert.equal(maskCpf('52998224725'), '***.982.247-**');

  // CRO format alone never counts as verification
  assert.equal(hasMinimumCroFormat('12345', 'SP'), true);
  assert.equal(hasMinimumCroFormat('12345', 'XX'), false);

  // All 12 canonical states exist; ONLY 'aprovado' counts as approved
  const all12Statuses: VerificationStatus[] = [
    'nao_verificado',
    'aguardando_documentos',
    'documentos_recebidos',
    'em_analise_automatica',
    'aguardando_consulta_oficial',
    'em_revisao_humana',
    'aprovado',
    'reprovado',
    'dados_divergentes',
    'inscricao_nao_localizada',
    'consulta_indisponivel',
    'documentacao_pendente',
  ];
  assert.equal(Object.keys(VERIFICATION_STATUS_META).length, 12);
  for (const st of all12Statuses) {
    assert.equal(isProfessionalApproved(st), st === 'aprovado');
  }

  // Mandatory documents check
  assert.equal(hasMandatoryDentistDocuments([]).complete, false);
  assert.equal(
    hasMandatoryDentistDocuments([
      {
        id: 'd1',
        category: 'dentist_id',
        label: 'RG',
        fileName: 'rg.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1200,
        storagePath: 'clinics/c1/private_docs/u1/rg.jpg',
        uploadedAt: '2026-12-09T00:00:00Z',
      },
    ]).complete,
    false
  );
  assert.equal(
    hasMandatoryDentistDocuments([
      {
        id: 'd1',
        category: 'dentist_id',
        label: 'RG',
        fileName: 'rg.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1200,
        storagePath: 'clinics/c1/private_docs/u1/rg.jpg',
        uploadedAt: '2026-12-09T00:00:00Z',
      },
      {
        id: 'd2',
        category: 'cro_certificate',
        label: 'Certidão CRO',
        fileName: 'cro.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2400,
        storagePath: 'clinics/c1/private_docs/u1/cro.pdf',
        uploadedAt: '2026-12-09T00:00:00Z',
      },
    ]).complete,
    true
  );

  // Identity cross-check catches divergences
  const registered = {
    fullName: 'Maria Clara Souza',
    cpfLast2: '25',
    cro: '12345',
    uf: 'SP',
  };
  assert.deepEqual(
    compareDentistIdentity(
      registered,
      { extractedFullName: 'Maria Clara Souza', extractedCro: '12345', extractedUf: 'SP' },
      { observedName: 'Maria Clara Souza', observedCro: '12345', observedUf: 'SP', registrationSituation: 'ativa' }
    ),
    []
  );
  const mismatches = compareDentistIdentity(
    registered,
    { extractedFullName: 'João Pedro Lima', extractedCro: '99999', extractedUf: 'RJ' },
    { observedName: 'Maria Clara Souza', observedCro: '12345', observedUf: 'SP', registrationSituation: 'nao_localizada' }
  );
  assert.ok(mismatches.length >= 4);
});

test('Schedule generation respects lunch breaks, minAdvanceHours, and prevents double-booking', () => {
  const now = new Date(2026, 11, 7, 7, 0, 0);
  const existing = [
    {
      date: '2026-12-07',
      timeSlot: '10:00',
      status: 'confirmed' as const,
    },
  ];
  const slots = generateAvailableSlots(DEFAULT_SCHEDULE_CONFIG, '2026-12-07', existing, now);

  const slot0800 = slots.find((s) => s.time === '08:00');
  assert.equal(slot0800?.available, false);
  assert.equal(slot0800?.reason, 'past_min_advance');

  const slot1000 = slots.find((s) => s.time === '10:00');
  assert.equal(slot1000?.available, false);
  assert.equal(slot1000?.reason, 'occupied');

  assert.equal(slots.some((s) => s.time === '12:00' || s.time === '13:00'), false);

  const slot1030 = slots.find((s) => s.time === '10:30');
  assert.equal(slot1030?.available, true);
  assert.equal(slot1030?.slotKey, buildSlotKey('2026-12-07', '10:30'));
});

test('Patient cancellation enforces clinic cancellationMinHours rule', () => {
  const now = new Date(2026, 11, 7, 10, 0, 0);
  const tooClose = canPatientCancelAppointment(
    { date: '2026-12-07', timeSlot: '12:00', status: 'confirmed' },
    DEFAULT_SCHEDULE_CONFIG,
    now
  );
  assert.equal(tooClose.allowed, false);

  const allowed = canPatientCancelAppointment(
    { date: '2026-12-07', timeSlot: '16:00', status: 'confirmed' },
    DEFAULT_SCHEDULE_CONFIG,
    now
  );
  assert.equal(allowed.allowed, true);
});

test('extractPublicClientIp skips private/loopback IPs and picks first public client IP', () => {
  assert.equal(extractPublicClientIp('127.0.0.1, 10.0.0.5', '::1'), null);
  assert.equal(extractPublicClientIp('192.168.1.10, 172.16.4.2'), null);
  assert.equal(
    extractPublicClientIp('200.150.10.25, 10.0.0.1', '::ffff:127.0.0.1'),
    '200.150.10.25'
  );
  assert.equal(extractPublicClientIp(undefined, '::ffff:177.22.33.44'), '177.22.33.44');
});

test('formatReverseGeocodeLabel builds friendly Brazilian neighborhood/city names with coordinate fallback', () => {
  const full = formatReverseGeocodeLabel(
    { address: { suburb: 'Bela Vista', city: 'São Paulo', state_code: 'SP' } },
    -23.5614,
    -46.6559
  );
  assert.equal(full.label, 'Bela Vista, São Paulo');
  assert.equal(full.neighborhood, 'Bela Vista');
  assert.equal(full.city, 'São Paulo');

  const fallback = formatReverseGeocodeLabel(null, -23.5614, -46.6559);
  assert.equal(fallback.label, 'GPS (-23.5614, -46.6559)');
  assert.ok(formatGpsFailureMessage(1).includes('bloqueada'));
});

import { stripUndefinedDeep } from '../utils/firestoreSanitize';
import {
  buildPlacesCacheKey,
  normalizeAndSortGooglePlaces,
} from './googlePlaces';

test('stripUndefinedDeep removes nested undefined values while preserving non-plain sentinels', () => {
  class MockSentinel {
    readonly _methodName = 'serverTimestamp';
  }
  const sentinel = new MockSentinel();
  const input = {
    id: 'v1',
    geminiReport: undefined,
    nested: {
      keep: 'ok',
      drop: undefined,
    },
    arr: ['a', undefined, { x: 1, y: undefined }],
    updatedAt: sentinel,
  };
  const cleaned = stripUndefinedDeep(input) as Record<string, unknown>;
  assert.equal('geminiReport' in cleaned, false);
  assert.deepEqual(cleaned.nested, { keep: 'ok' });
  assert.deepEqual(cleaned.arr, ['a', { x: 1 }]);
  assert.equal(cleaned.updatedAt, sentinel);
});

test('Google Places normalization filters invalid items, preserves authorAttribution, and sorts by rating then count', () => {
  const keyCoords = buildPlacesCacheKey(-23.5614, -46.6559, 'São Paulo');
  assert.equal(keyCoords, 'geo:-23.56,-46.66');
  assert.equal(buildPlacesCacheKey(null, null, 'São Paulo'), 'city:sao paulo');

  const sorted = normalizeAndSortGooglePlaces([
    {
      id: 'p-low-count',
      displayName: { text: 'Odonto Alpha' },
      shortFormattedAddress: 'Rua A, 10',
      rating: 4.9,
      userRatingCount: 40,
      googleMapsLinks: { placeUri: 'https://maps.google.com/?cid=1' },
      reviews: [
        {
          rating: 5,
          text: { text: 'Atendimento excelente' },
          authorAttribution: { displayName: 'Carlos M.', uri: 'https://maps.google.com/u/1' },
        },
      ],
    },
    {
      id: 'p-top',
      displayName: { text: 'Odonto Beta' },
      formattedAddress: 'Av. Paulista, 500',
      rating: 4.9,
      userRatingCount: 310,
      googleMapsUri: 'https://maps.google.com/?cid=2',
      reviews: [],
    },
    {
      id: 'p-no-rating',
      displayName: { text: 'Sem Nota' },
    },
  ]);

  assert.deepEqual(sorted.map((p) => p.id), ['p-top', 'p-low-count']);
  assert.equal(sorted[1].topReview?.authorAttribution.displayName, 'Carlos M.');
  assert.equal(sorted[1].placeUri, 'https://maps.google.com/?cid=1');
});

import {
  buildPreAuthorizedClinicSeed,
  paginateItems,
  PREAUTHORIZED_CLINIC_ID,
  resolveOwnerPrimaryClinic,
} from './clinicWorkspace';

test('paginateItems slices cleanly and clamps out-of-range pages', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const p1 = paginateItems(items, 1, 3);
  assert.deepEqual(p1.items, ['a', 'b', 'c']);
  assert.equal(p1.page, 1);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.totalCount, 7);

  const p3 = paginateItems(items, 99, 3);
  assert.deepEqual(p3.items, ['g']);
  assert.equal(p3.page, 3);

  const empty = paginateItems([], 2, 4);
  assert.deepEqual(empty.items, []);
  assert.equal(empty.page, 1);
  assert.equal(empty.totalPages, 1);
});

test('buildPreAuthorizedClinicSeed builds a single fully authorized clinic and resolveOwnerPrimaryClinic prefers it', () => {
  const seed = buildPreAuthorizedClinicSeed('owner-uid-1', 'luizgustavo14102010@gmail.com', 'Dr. Luiz Gustavo');
  assert.equal(seed.clinic.id, PREAUTHORIZED_CLINIC_ID);
  assert.equal(seed.clinic.verificationStatus, 'aprovado');
  assert.equal(seed.clinic.clinicVerifiedBadge, true);
  assert.equal(seed.clinic.rtVerifiedBadge, true);
  assert.equal(seed.clinic.subscriptionStatus, 'active');
  assert.equal(seed.subscription.amountBrl, 49.99);
  assert.equal(seed.verification.status, 'aprovado');
  assert.equal(seed.professionals.length, 3);
  assert.equal(seed.members.length, 2);
  assert.equal(seed.appointments.length, 4);

  const draft = makeClinic({
    id: 'clinic-draft',
    ownerId: 'owner-uid-1',
    verificationStatus: 'aguardando_documentos',
  });
  const resolved = resolveOwnerPrimaryClinic([draft, seed.clinic], {
    uid: 'owner-uid-1',
    name: 'Dr. Luiz Gustavo',
    email: 'luizgustavo14102010@gmail.com',
    role: 'clinic_owner',
    notificationPrefs: {
      newBooking: true,
      bookingConfirmed: true,
      bookingCanceled: true,
      reminders: true,
      scheduleChanges: true,
      clinicVerification: true,
      subscriptionRenewal: true,
      adminNotices: true,
    },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  });
  assert.equal(resolved?.id, PREAUTHORIZED_CLINIC_ID);
});

import { findNextCarouselStop } from './carousel';

test('findNextCarouselStop steps one card at a time in both directions and respects bounds', () => {
  const offsets = [0, 312, 624, 936, 1248];
  const maxScroll = 940;

  assert.equal(findNextCarouselStop(offsets, 0, maxScroll, 'right'), 312);
  assert.equal(findNextCarouselStop(offsets, 312, maxScroll, 'right'), 624);
  assert.equal(findNextCarouselStop(offsets, 624, maxScroll, 'right'), 936);
  assert.equal(findNextCarouselStop(offsets, 936, maxScroll, 'right'), 940);

  // From maxScroll=940 (within 8px tolerance of 936), stepping left skips 936 and lands cleanly on 624
  assert.equal(findNextCarouselStop(offsets, 940, maxScroll, 'left'), 624);
  assert.equal(findNextCarouselStop(offsets, 960, 960, 'left'), 936);
  assert.equal(findNextCarouselStop(offsets, 624, maxScroll, 'left'), 312);
  assert.equal(findNextCarouselStop(offsets, 312, maxScroll, 'left'), 0);
  assert.equal(findNextCarouselStop(offsets, 0, maxScroll, 'left'), 0);
});

import { formatDistanceLabel } from './geo';

test('formatDistanceLabel formats meters and kilometers cleanly', () => {
  assert.equal(formatDistanceLabel(null), null);
  assert.equal(formatDistanceLabel(-1), null);
  assert.equal(formatDistanceLabel(0), '< 100 m');
  assert.equal(formatDistanceLabel(0.42), '420 m');
  assert.equal(formatDistanceLabel(2.4), '2,4 km');
  assert.equal(formatDistanceLabel(14.7), '15 km');
});

import {
  formatTimestampShort,
  toIsoTimestampString,
} from '../utils/firestoreSanitize';
import { getVerificationStatusMeta } from './dentistVerification';

test('toIsoTimestampString and formatTimestampShort safely convert Firestore Timestamps, Dates, and nullish values', () => {
  const sampleDate = new Date('2026-12-10T14:35:00.000Z');
  assert.equal(toIsoTimestampString('2026-12-10T14:35:00.000Z'), '2026-12-10T14:35:00.000Z');
  assert.equal(toIsoTimestampString(sampleDate), '2026-12-10T14:35:00.000Z');
  assert.equal(toIsoTimestampString({ toDate: () => sampleDate }), '2026-12-10T14:35:00.000Z');
  assert.equal(
    toIsoTimestampString({ seconds: Math.floor(sampleDate.getTime() / 1000), nanoseconds: 0 }),
    '2026-12-10T14:35:00.000Z'
  );
  assert.equal(toIsoTimestampString(null, 'fallback'), 'fallback');
  assert.equal(toIsoTimestampString(undefined, ''), '');

  assert.equal(formatTimestampShort({ toDate: () => sampleDate }), '2026-12-10 14:35');
  assert.equal(formatTimestampShort(undefined), '—');
});

test('getVerificationStatusMeta handles all canonical statuses and falls back safely for legacy/unknown statuses', () => {
  assert.equal(getVerificationStatusMeta('aprovado').isApproved, true);
  assert.equal(getVerificationStatusMeta('aprovado').label, 'Aprovado');

  const unknownMeta = getVerificationStatusMeta('legacy_pending_status');
  assert.equal(unknownMeta.label, 'Não verificado');
  assert.equal(unknownMeta.isApproved, false);

  const nullMeta = getVerificationStatusMeta(undefined);
  assert.equal(nullMeta.label, 'Não verificado');
});

test('parseGeminiCfoJsonResponse parses fenced JSON, enforces honest foundPublicRecord guard, and handles non-JSON safely', () => {
  const fenced = [
    '```json',
    JSON.stringify({
      foundPublicRecord: true,
      observedName: 'Dra. Maria Clara Souza',
      observedCro: '12345',
      observedUf: 'sp',
      observedCategory: 'Cirurgião-Dentista',
      registrationSituation: 'ativa',
      summary: 'Inscrição localizada no portal público do CFO.',
    }),
    '```',
  ].join('\n');

  const ok = parseGeminiCfoJsonResponse(fenced);
  assert.equal(ok.foundPublicRecord, true);
  assert.equal(ok.observedName, 'Dra. Maria Clara Souza');
  assert.equal(ok.observedCro, '12345');
  assert.equal(ok.observedUf, 'SP');
  assert.equal(ok.registrationSituation, 'ativa');

  // Cannot report 'ativa' when foundPublicRecord is false
  const dishonest = parseGeminiCfoJsonResponse(
    JSON.stringify({
      foundPublicRecord: false,
      registrationSituation: 'ativa',
      summary: 'Nada encontrado.',
    })
  );
  assert.equal(dishonest.foundPublicRecord, false);
  assert.equal(dishonest.registrationSituation, 'consulta_indisponivel');

  // Non-JSON raw response degrades safely
  const malformed = parseGeminiCfoJsonResponse('Não foi possível consultar o site no momento.');
  assert.equal(malformed.foundPublicRecord, false);
  assert.equal(malformed.registrationSituation, 'consulta_indisponivel');
});

import { safeReadJsonResponse } from '../utils/safeJsonResponse';

test('safeReadJsonResponse prevents Unexpected token < errors when server returns HTML instead of JSON', async () => {
  const htmlResp = new Response('<!doctype html><html><body>404</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
  const htmlRes = await safeReadJsonResponse(htmlResp);
  assert.equal(htmlRes.ok, false);
  assert.equal(htmlRes.isHtmlFallback, true);
  assert.ok(htmlRes.error && !htmlRes.error.includes('Unexpected token'));

  const okResp = new Response(JSON.stringify({ ok: true, model: 'gemini-4-hydrogen' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const okRes = await safeReadJsonResponse<{ ok: boolean; model: string }>(okResp);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data?.model, 'gemini-4-hydrogen');

  const errResp = new Response(JSON.stringify({ error: 'Cota atingida' }), {
    status: 502,
    headers: { 'content-type': 'application/json' },
  });
  const errRes = await safeReadJsonResponse(errResp);
  assert.equal(errRes.ok, false);
  assert.equal(errRes.error, 'Cota atingida');
});



