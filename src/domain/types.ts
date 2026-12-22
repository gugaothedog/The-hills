export type UserRole = 'patient' | 'clinic_owner' | 'clinic_member' | 'admin';

export type PlanId = 'completo' | 'essencial' | 'destaque' | 'premium';

export type SubscriptionStatus = 'active' | 'pending' | 'canceled' | 'overdue';

export type PaymentMethodType = 'pix' | 'credit_card' | 'pending_setup';

/**
 * 12 canonical states of the Dentist Verification System (Sistema de Segurança 1).
 */
export type VerificationStatus =
  | 'nao_verificado'
  | 'aguardando_documentos'
  | 'documentos_recebidos'
  | 'em_analise_automatica'
  | 'aguardando_consulta_oficial'
  | 'em_revisao_humana'
  | 'aprovado'
  | 'reprovado'
  | 'dados_divergentes'
  | 'inscricao_nao_localizada'
  | 'consulta_indisponivel'
  | 'documentacao_pendente';

export type AppointmentStatus =
  | 'pending'
  | 'confirmed'
  | 'canceled_patient'
  | 'canceled_clinic'
  | 'completed';

export interface NotificationPrefs {
  newBooking: boolean;
  bookingConfirmed: boolean;
  bookingCanceled: boolean;
  reminders: boolean;
  scheduleChanges: boolean;
  clinicVerification: boolean;
  subscriptionRenewal: boolean;
  adminNotices: boolean;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  clinicId?: string;
  notificationPrefs: NotificationPrefs;
  deletionRequestedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlanFeatures {
  publicProfile: boolean;
  organicSearch: boolean;
  proximitySearch: boolean;
  basicSchedule: boolean;
  basicNotifications: boolean;
  featuredCarousel: boolean;
  featuredCardHighlight: boolean;
  expandedPhotos: boolean;
  weeklyMonthlyCalendar: boolean;
  calendarFilters: boolean;
  basicStats: boolean;
  sponsoredHomeSlots: boolean;
  sponsoredSearchBoost: boolean;
  sponsoredRotation: boolean;
  advancedReports: boolean;
  waitlist: boolean;
  multiProfessionals: boolean;
  staffPermissions: boolean;
  uniqueLink: boolean;
  exclusiveQrCode: boolean;
  exportReports: boolean;
}

export interface PlanConfig {
  id: PlanId;
  name: string;
  tagline: string;
  priceMonthly: number;
  active: boolean;
  maxProfessionals: number;
  maxStaff: number;
  maxUnits: number;
  maxStorageMb: number;
  maxPhotos: number;
  features: PlanFeatures;
  updatedAt: string;
}

export interface DaySchedule {
  enabled: boolean;
  start: string; // HH:mm
  end: string; // HH:mm
  breakStart?: string;
  breakEnd?: string;
}

export interface ScheduleConfig {
  slotDurationMinutes: number; // e.g. 30, 45, 60
  minAdvanceHours: number; // e.g. 2
  maxAdvanceDays: number; // e.g. 30
  cancellationMinHours: number;
  days: Record<string, DaySchedule>; // '0' (Sun) .. '6' (Sat)
}

export interface Clinic {
  id: string;
  ownerId: string;
  name: string;
  legalName: string;
  cnpj: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
  lat: number;
  lng: number;
  description: string;
  specialties: string[];
  photoUrls: string[];
  technicalResponsibleName: string;
  technicalResponsibleCro: string;
  technicalResponsibleUf: string;
  planId: PlanId;
  subscriptionStatus: SubscriptionStatus;
  verificationStatus: VerificationStatus;
  clinicVerifiedBadge: boolean;
  rtVerifiedBadge: boolean;
  isSponsored: boolean;
  isFeatured: boolean;
  isSuspended: boolean;
  isTest: boolean;
  scheduleConfig: ScheduleConfig;
  ratingAvg: number;
  ratingCount: number;
  viewsCount: number;
  clicksCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClinicWithDistance extends Clinic {
  distanceKm: number | null;
}

export interface Professional {
  id: string;
  clinicId: string;
  ownerId: string;
  name: string;
  cro: string;
  uf: string;
  specialty: string;
  active: boolean;
  createdAt: string;
}

export interface StaffPermissions {
  viewSchedule: boolean;
  confirmAppointments: boolean;
  cancelAppointments: boolean;
  editClinicInfo: boolean;
  viewReports: boolean;
}

export interface ClinicMember {
  id: string;
  clinicId: string;
  ownerId: string;
  userId?: string;
  name: string;
  email: string;
  roleLabel: string;
  permissions: StaffPermissions;
  active: boolean;
  createdAt: string;
}

export interface Appointment {
  id: string;
  clinicId: string;
  clinicName?: string;
  clinicOwnerId: string;
  patientId: string;
  patientName: string;
  professionalId?: string;
  professionalName?: string;
  specialty: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:mm
  slotKey: string;
  status: AppointmentStatus;
  notes?: string;
  reviewed?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  date: string;
  amountBrl: number;
  planId: PlanId;
  status: 'paid' | 'pending' | 'failed';
  methodType?: PaymentMethodType;
  methodLabel: string;
}

export interface Subscription {
  clinicId: string;
  ownerId: string;
  planId: PlanId;
  status: SubscriptionStatus;
  amountBrl: number;
  renewalDate: string;
  paymentMethodType: PaymentMethodType;
  paymentProvider: string;
  paymentHistory: PaymentRecord[];
  updatedAt: string;
}

export interface Review {
  id: string;
  clinicId: string;
  appointmentId: string;
  patientId: string;
  patientName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export type VerificationDocCategory =
  | 'dentist_id'
  | 'cro_certificate'
  | 'cnpj'
  | 'clinic_cro'
  | 'rt_link';

export interface VerificationDocItem {
  id: string;
  category: VerificationDocCategory;
  label: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  uploadedAt: string;
}

export interface DentistIdentityData {
  fullName: string;
  cpfMasked: string;
  cpfLast2: string;
  cro: string;
  uf: string;
  email: string;
  phone: string;
}

export interface CfoAutoCheckSource {
  title: string;
  uri: string;
}

export interface CfoAutoCheckResult {
  checkedAt: string;
  modelUsed: string;
  sourceUrl: string;
  sourceLabel: string;
  ufConsulted: string;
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
  groundingSources: CfoAutoCheckSource[];
  divergences: string[];
}

export interface GeminiVerificationReport {
  analyzedAt: string;
  modelUsed: string;
  documentTypeIdentified: string;
  extractedFullName: string;
  extractedCpf: string;
  extractedCompanyName: string;
  extractedCnpj: string;
  extractedRtName: string;
  extractedCro: string;
  extractedUf: string;
  extractedCategory: string;
  isLegible: boolean;
  expirationDate: string | null;
  missingFields: string[];
  divergences: string[];
  confidenceScore: number; // 0 to 100
  analysisResult: 'consistent' | 'divergent' | 'illegible' | 'incomplete';
  requiresManualReview: boolean;
  manualReviewReason: string;
  officialRegistryNote: string;
  cfoAutoCheck?: CfoAutoCheckResult;
}

export interface OfficialRegistryCheck {
  checkedAt: string;
  checkedByUid: string;
  checkedByEmail: string;
  sourceUrl: string;
  sourceLabel: string;
  ufConsulted: string;
  observedName: string;
  observedCro: string;
  observedUf: string;
  observedCategory: string;
  registrationSituation:
    | 'ativa'
    | 'irregular_suspensa'
    | 'nao_localizada'
    | 'consulta_indisponivel';
  comparisonOutcome: 'match' | 'divergent' | 'not_found' | 'unavailable';
  divergences: string[];
  notes?: string;
}

export interface VerificationHistoryEntry {
  id: string;
  timestamp: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  fromStatus: VerificationStatus;
  toStatus: VerificationStatus;
  source?: string;
  note?: string;
}

export interface VerificationDossier {
  id: string;
  clinicId: string;
  ownerId: string;
  status: VerificationStatus;
  dentistProfile: DentistIdentityData;
  documents: VerificationDocItem[];
  geminiReport?: GeminiVerificationReport;
  officialCheck?: OfficialRegistryCheck;
  divergencesFound: string[];
  rejectionReason?: string;
  adminNote?: string;
  reviewedBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  history: VerificationHistoryEntry[];
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  type:
    | 'new_booking'
    | 'booking_confirmed'
    | 'booking_canceled'
    | 'reminder'
    | 'schedule_change'
    | 'clinic_approved'
    | 'clinic_rejected'
    | 'docs_requested'
    | 'subscription_renewal'
    | 'admin_notice';
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface AdminLog {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface WaitlistEntry {
  id: string;
  clinicId: string;
  patientId: string;
  patientName: string;
  patientPhone: string;
  specialty: string;
  preferredPeriod: 'manha' | 'tarde' | 'qualquer';
  createdAt: string;
}

export interface AdSettings {
  maxSponsoredPositions: number;
  rotationIntervalSeconds: number;
  strictRadiusEnforcement: boolean;
  featuredSectionEnabled: boolean;
}

export interface GeminiIntegrationStatus {
  configured: boolean;
  enabled: boolean;
  selectedModel: string;
  availableModels: string[];
  lastTestedAt: string | null;
  lastTestSuccess: boolean | null;
  recentErrors: { timestamp: string; message: string }[];
}
