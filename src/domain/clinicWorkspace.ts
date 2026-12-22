import { CLINIC_IMAGES } from './devFixtures';
import { DEFAULT_SCHEDULE_CONFIG } from './scheduling';
import { UNIFIED_PLAN } from './plans';
import type {
  Appointment,
  Clinic,
  ClinicMember,
  Professional,
  Subscription,
  UserProfile,
  VerificationDossier,
  WaitlistEntry,
} from './types';

export const PREAUTHORIZED_CLINIC_ID = 'clinic-odontoconnect-principal';
export const PREAUTHORIZED_VERIFICATION_ID = `verif-${PREAUTHORIZED_CLINIC_ID}`;

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  totalPages: number;
  totalCount: number;
}

export function paginateItems<T>(
  items: T[],
  requestedPage: number,
  pageSize: number
): PaginatedResult<T> {
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalCount = items.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / safeSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage)), totalPages);
  const start = (page - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    page,
    totalPages,
    totalCount,
  };
}

export function resolveOwnerPrimaryClinic(
  clinics: Clinic[],
  user: UserProfile | null
): Clinic | undefined {
  if (!user) return undefined;
  if (user.clinicId) {
    const byId = clinics.find((c) => c.id === user.clinicId);
    if (byId) return byId;
  }
  const owned = clinics.filter((c) => c.ownerId === user.uid);
  if (owned.length === 0) return undefined;
  return (
    owned.find((c) => c.id === PREAUTHORIZED_CLINIC_ID) ??
    owned.find((c) => c.verificationStatus === 'aprovado') ??
    owned[0]
  );
}

export interface PreAuthorizedClinicSeed {
  clinic: Clinic;
  subscription: Subscription;
  verification: VerificationDossier;
  professionals: Professional[];
  members: ClinicMember[];
  appointments: Appointment[];
  waitlist: WaitlistEntry[];
}

function isoDateWithOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

export function buildPreAuthorizedClinicSeed(
  ownerUid: string,
  ownerEmail: string,
  ownerName = 'Dr. Luiz Gustavo Almeida'
): PreAuthorizedClinicSeed {
  const nowIso = new Date().toISOString();
  const dentistName = ownerName?.trim() || 'Dr. Luiz Gustavo Almeida';
  const todayIso = isoDateWithOffset(0);
  const tomorrowIso = isoDateWithOffset(1);
  const plus2Iso = isoDateWithOffset(2);

  const clinic: Clinic = {
    id: PREAUTHORIZED_CLINIC_ID,
    ownerId: ownerUid,
    name: 'Clínica OdontoConnect Paulista',
    legalName: 'OdontoConnect Paulista Odontologia Integrada LTDA',
    cnpj: '45.812.390/0001-74',
    phone: '(11) 3284-9100',
    whatsapp: '5511998849100',
    email: ownerEmail || 'contato@odontoconnectpaulista.com.br',
    address: 'Av. Paulista, 1471 · Conj. 804',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
    zipCode: '01311-200',
    lat: -23.5614,
    lng: -46.6559,
    description:
      'Clínica odontológica completa com foco em atendimento humanizado, prevenção, ortodontia digital, implantodontia e estética dental.',
    specialties: [
      'Clínica Geral',
      'Ortodontia',
      'Implantodontia',
      'Endodontia',
      'Estética Dental',
    ],
    photoUrls: [CLINIC_IMAGES.lobby, CLINIC_IMAGES.suite, CLINIC_IMAGES.team],
    technicalResponsibleName: dentistName,
    technicalResponsibleCro: '104822',
    technicalResponsibleUf: 'SP',
    planId: 'completo',
    subscriptionStatus: 'active',
    verificationStatus: 'aprovado',
    clinicVerifiedBadge: true,
    rtVerifiedBadge: true,
    isSponsored: false,
    isFeatured: true,
    isSuspended: false,
    isTest: false,
    scheduleConfig: DEFAULT_SCHEDULE_CONFIG,
    ratingAvg: 4.9,
    ratingCount: 38,
    viewsCount: 284,
    clicksCount: 96,
    createdAt: '2026-11-15T10:00:00.000Z',
    updatedAt: nowIso,
  };

  const subscription: Subscription = {
    clinicId: PREAUTHORIZED_CLINIC_ID,
    ownerId: ownerUid,
    planId: 'completo',
    status: 'active',
    amountBrl: UNIFIED_PLAN.priceMonthly,
    renewalDate: isoDateWithOffset(30),
    paymentMethodType: 'pix',
    paymentProvider: 'PIX (Chave será configurada pelo proprietário)',
    paymentHistory: [
      {
        id: 'pay-seed-01',
        date: todayIso,
        amountBrl: UNIFIED_PLAN.priceMonthly,
        planId: 'completo',
        status: 'paid',
        methodType: 'pix',
        methodLabel: 'PIX — Plano Único OdontoConnect',
      },
    ],
    updatedAt: nowIso,
  };

  const verification: VerificationDossier = {
    id: PREAUTHORIZED_VERIFICATION_ID,
    clinicId: PREAUTHORIZED_CLINIC_ID,
    ownerId: ownerUid,
    status: 'aprovado',
    dentistProfile: {
      fullName: dentistName,
      cpfMasked: '***.982.247-**',
      cpfLast2: '25',
      cro: '104822',
      uf: 'SP',
      email: ownerEmail || 'contato@odontoconnectpaulista.com.br',
      phone: '(11) 99884-9100',
    },
    documents: [
      {
        id: 'doc-seed-id',
        category: 'dentist_id',
        label: 'Documento de Identificação do Dentista',
        fileName: 'cnh-dentista-responsavel.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 248320,
        storagePath: `clinics/${PREAUTHORIZED_CLINIC_ID}/private_docs/${ownerUid}/cnh-dentista.pdf`,
        uploadedAt: '2026-11-15T10:12:00.000Z',
      },
      {
        id: 'doc-seed-cro',
        category: 'cro_certificate',
        label: 'Certidão de Inscrição e Regularidade CRO',
        fileName: 'certidao-regularidade-cro-sp.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 194560,
        storagePath: `clinics/${PREAUTHORIZED_CLINIC_ID}/private_docs/${ownerUid}/certidao-cro-sp.pdf`,
        uploadedAt: '2026-11-15T10:15:00.000Z',
      },
    ],
    geminiReport: {
      analyzedAt: '2026-11-15T10:20:00.000Z',
      modelUsed: 'gemini-4-hydrogen',
      documentTypeIdentified: 'CNH + Certidão de Regularidade CRO-SP',
      extractedFullName: dentistName,
      extractedCpf: '***.982.247-**',
      extractedCompanyName: clinic.legalName,
      extractedCnpj: clinic.cnpj,
      extractedRtName: dentistName,
      extractedCro: '104822',
      extractedUf: 'SP',
      extractedCategory: 'Cirurgião-Dentista',
      isLegible: true,
      expirationDate: '2030-08-01',
      missingFields: [],
      divergences: [],
      confidenceScore: 98,
      analysisResult: 'consistent',
      requiresManualReview: false,
      manualReviewReason: 'Conferência documental compatível e validada manualmente pelo administrador.',
      officialRegistryNote: 'Inscrição ativa conferida junto ao portal oficial do CFO.',
    },
    officialCheck: {
      checkedAt: '2026-11-15T11:00:00.000Z',
      checkedByUid: ownerUid,
      checkedByEmail: ownerEmail || 'luizgustavo14102010@gmail.com',
      sourceUrl: 'https://busca-profissionais.cfo.org.br/',
      sourceLabel: 'CFO — Portal Nacional de Busca',
      ufConsulted: 'SP',
      observedName: dentistName,
      observedCro: '104822',
      observedUf: 'SP',
      observedCategory: 'Cirurgião-Dentista',
      registrationSituation: 'ativa',
      comparisonOutcome: 'match',
      divergences: [],
      notes: 'Inscrição regular confirmada no portal oficial do CFO.',
    },
    divergencesFound: [],
    adminNote: 'Conta principal de dentista autorizada e verificada.',
    reviewedBy: ownerUid,
    approvedBy: ownerUid,
    approvedAt: '2026-11-15T11:05:00.000Z',
    history: [
      {
        id: 'hist-seed-1',
        timestamp: '2026-11-15T10:15:00.000Z',
        actorUid: ownerUid,
        actorEmail: ownerEmail || 'luizgustavo14102010@gmail.com',
        action: 'DOCUMENTO_PRIVADO_ENVIADO',
        fromStatus: 'aguardando_documentos',
        toStatus: 'documentos_recebidos',
        note: 'Identidade e certidão CRO-SP enviadas.',
      },
      {
        id: 'hist-seed-2',
        timestamp: '2026-11-15T11:05:00.000Z',
        actorUid: ownerUid,
        actorEmail: ownerEmail || 'luizgustavo14102010@gmail.com',
        action: 'DECISAO_ADMIN_APPROVE',
        fromStatus: 'em_revisao_humana',
        toStatus: 'aprovado',
        source: 'CFO — Portal Nacional de Busca',
        note: 'Profissional e clínica autorizados.',
      },
    ],
    updatedAt: nowIso,
  };

  const professionals: Professional[] = [
    {
      id: 'prof-seed-1',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      ownerId: ownerUid,
      name: dentistName,
      cro: '104822',
      uf: 'SP',
      specialty: 'Clínica Geral',
      active: true,
      createdAt: '2026-11-15T10:00:00.000Z',
    },
    {
      id: 'prof-seed-2',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      ownerId: ownerUid,
      name: 'Dra. Beatriz Nogueira',
      cro: '118409',
      uf: 'SP',
      specialty: 'Ortodontia',
      active: true,
      createdAt: '2026-11-16T09:00:00.000Z',
    },
    {
      id: 'prof-seed-3',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      ownerId: ownerUid,
      name: 'Dr. Rafael Vasconcelos',
      cro: '96215',
      uf: 'SP',
      specialty: 'Implantodontia',
      active: true,
      createdAt: '2026-11-18T14:00:00.000Z',
    },
  ];

  const members: ClinicMember[] = [
    {
      id: 'member-seed-1',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      ownerId: ownerUid,
      name: 'Juliana Ribeiro',
      email: 'recepcao@odontoconnectpaulista.com.br',
      roleLabel: 'Recepcionista Sênior',
      permissions: {
        viewSchedule: true,
        confirmAppointments: true,
        cancelAppointments: false,
        editClinicInfo: false,
        viewReports: false,
      },
      active: true,
      createdAt: '2026-11-16T08:00:00.000Z',
    },
    {
      id: 'member-seed-2',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      ownerId: ownerUid,
      name: 'Marcos Vinícius',
      email: 'coordenacao@odontoconnectpaulista.com.br',
      roleLabel: 'Coordenador de Agenda',
      permissions: {
        viewSchedule: true,
        confirmAppointments: true,
        cancelAppointments: true,
        editClinicInfo: true,
        viewReports: true,
      },
      active: true,
      createdAt: '2026-11-17T08:00:00.000Z',
    },
  ];

  const appointments: Appointment[] = [
    {
      id: 'apt-seed-1',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      clinicName: clinic.name,
      clinicOwnerId: ownerUid,
      patientId: 'seed-patient-1',
      patientName: 'Mariana Costa',
      professionalId: 'prof-seed-1',
      professionalName: dentistName,
      specialty: 'Clínica Geral',
      date: todayIso,
      timeSlot: '09:30',
      slotKey: `${todayIso}_0930_prof-seed-1`,
      status: 'pending',
      notes: 'Primeira avaliação e profilaxia.',
      reviewed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'apt-seed-2',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      clinicName: clinic.name,
      clinicOwnerId: ownerUid,
      patientId: 'seed-patient-2',
      patientName: 'Lucas Ferreira',
      professionalId: 'prof-seed-2',
      professionalName: 'Dra. Beatriz Nogueira',
      specialty: 'Ortodontia',
      date: todayIso,
      timeSlot: '14:00',
      slotKey: `${todayIso}_1400_prof-seed-2`,
      status: 'confirmed',
      notes: 'Manutenção mensal de alinhadores.',
      reviewed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'apt-seed-3',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      clinicName: clinic.name,
      clinicOwnerId: ownerUid,
      patientId: 'seed-patient-3',
      patientName: 'Fernanda Oliveira',
      professionalId: 'prof-seed-3',
      professionalName: 'Dr. Rafael Vasconcelos',
      specialty: 'Implantodontia',
      date: tomorrowIso,
      timeSlot: '10:30',
      slotKey: `${tomorrowIso}_1030_prof-seed-3`,
      status: 'confirmed',
      reviewed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'apt-seed-4',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      clinicName: clinic.name,
      clinicOwnerId: ownerUid,
      patientId: 'seed-patient-4',
      patientName: 'Henrique Santos',
      professionalId: 'prof-seed-1',
      professionalName: dentistName,
      specialty: 'Estética Dental',
      date: plus2Iso,
      timeSlot: '16:00',
      slotKey: `${plus2Iso}_1600_prof-seed-1`,
      status: 'pending',
      notes: 'Consulta de clareamento dental.',
      reviewed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const waitlist: WaitlistEntry[] = [
    {
      id: 'wait-seed-1',
      clinicId: PREAUTHORIZED_CLINIC_ID,
      patientId: 'seed-patient-5',
      patientName: 'Camila Duarte',
      patientPhone: '(11) 99123-4455',
      specialty: 'Ortodontia',
      preferredPeriod: 'manha',
      createdAt: nowIso,
    },
  ];

  return {
    clinic,
    subscription,
    verification,
    professionals,
    members,
    appointments,
    waitlist,
  };
}
