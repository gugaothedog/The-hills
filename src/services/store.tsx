import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, getBlob } from 'firebase/storage';
import {
  compareDentistIdentity,
  extractDigits,
  hasMandatoryDentistDocuments,
  isOfficialUfValid,
  isValidCpf,
  maskCpf,
} from '../domain/dentistVerification';
import { checkClinicFeatureAccess, checkNumericLimit, DEFAULT_PLANS, resolvePlan, UNIFIED_PLAN } from '../domain/plans';
import {
  buildPreAuthorizedClinicSeed,
  PREAUTHORIZED_CLINIC_ID,
} from '../domain/clinicWorkspace';
import { buildSlotKey, canPatientCancelAppointment, DEFAULT_SCHEDULE_CONFIG } from '../domain/scheduling';
import type {
  AdSettings,
  AdminLog,
  AppNotification,
  Appointment,
  CfoAutoCheckResult,
  Clinic,
  ClinicMember,
  GeminiIntegrationStatus,
  GeminiVerificationReport,
  NotificationPrefs,
  OfficialRegistryCheck,
  PaymentMethodType,
  PlanConfig,
  PlanId,
  Professional,
  Review,
  ScheduleConfig,
  Subscription,
  UserProfile,
  UserRole,
  VerificationDocItem,
  VerificationDossier,
  VerificationHistoryEntry,
  VerificationStatus,
  WaitlistEntry,
} from '../domain/types';
import {
  auth,
  db,
  googleProvider,
  storage,
  trackFirestoreRead,
  trackFirestoreWrite,
  usageMetrics,
} from './firebase';
import { compressImageFile, fileToBase64 } from '../utils/imageCompression';
import { stripUndefinedDeep, toIsoTimestampString } from '../utils/firestoreSanitize';
import { safeReadJsonResponse } from '../utils/safeJsonResponse';

function formatMutationError(err: unknown, context: string): string {
  usageMetrics.errors += 1;
  const raw = err instanceof Error ? err.message : String(err);
  console.error(`Firestore mutation error [${context}]:`, raw);
  if (raw.includes('permission-denied') || raw.includes('PERMISSION_DENIED')) {
    return 'Permissão negada ao gravar os dados. Verifique se sua conta Google tem e-mail verificado ou tente entrar novamente.';
  }
  if (raw.includes('offline')) {
    return 'Sem conexão com o servidor. Tente novamente em instantes.';
  }
  return `Não foi possível salvar os dados (${raw}).`;
}

export type AppArea = 'patient' | 'clinic' | 'admin';
export type PatientTab = 'inicio' | 'buscar' | 'agendamentos' | 'perfil';
export type ClinicTab = 'agenda' | 'equipe' | 'perfil' | 'verificacao' | 'plano';

export interface AppStoreContextValue {
  // Auth & Navigation
  authReady: boolean;
  firebaseUser: User | null;
  currentUser: UserProfile | null;
  activeArea: AppArea;
  setActiveArea: (area: AppArea) => void;
  patientTab: PatientTab;
  setPatientTab: (tab: PatientTab) => void;
  clinicTab: ClinicTab;
  setClinicTab: (tab: ClinicTab) => void;
  signInWithGoogle: (preferredRole?: 'patient' | 'clinic_owner' | 'admin') => Promise<void>;
  signOutUser: () => Promise<void>;

  // Data Collections
  plans: Record<PlanId, PlanConfig>;
  clinics: Clinic[];
  visibleClinicsForPatients: Clinic[];
  professionals: Professional[];
  clinicMembers: ClinicMember[];
  appointments: Appointment[];
  subscriptions: Record<string, Subscription>;
  reviews: Review[];
  verifications: VerificationDossier[];
  notifications: AppNotification[];
  adminLogs: AdminLog[];
  waitlist: WaitlistEntry[];
  adSettings: AdSettings;
  geminiStatus: GeminiIntegrationStatus;
  loadingData: boolean;
  connectionError: string | null;

  // Patient Actions
  bookAppointment: (input: {
    clinicId: string;
    professionalId?: string;
    specialty: string;
    date: string;
    timeSlot: string;
    notes?: string;
  }) => Promise<{ ok: boolean; error?: string; appointmentId?: string }>;
  cancelAppointmentByPatient: (appointmentId: string) => Promise<{ ok: boolean; error?: string }>;
  submitReview: (input: {
    clinicId: string;
    appointmentId: string;
    rating: number;
    comment: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  joinWaitlist: (input: {
    clinicId: string;
    specialty: string;
    preferredPeriod: 'manha' | 'tarde' | 'qualquer';
    patientPhone: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateNotificationPrefs: (prefs: NotificationPrefs) => Promise<void>;
  requestAccountDeletionLgpd: (reason: string) => Promise<void>;
  markNotificationRead: (id: string) => void;
  trackClinicMetric: (clinicId: string, metric: 'viewsCount' | 'clicksCount') => void;

  // Clinic & Dentist Verification Actions
  registerNewClinic: (input: {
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
    technicalResponsibleName: string;
    technicalResponsibleCpf: string;
    technicalResponsibleCro: string;
    technicalResponsibleUf: string;
    dentistEmail: string;
    dentistPhone: string;
    paymentMethodType: PaymentMethodType;
    scheduleConfig: ScheduleConfig;
    initialDocs?: Array<{
      category: VerificationDocItem['category'];
      label: string;
      file: File;
      base64Preview?: string;
    }>;
  }) => Promise<{ ok: boolean; clinicId?: string; error?: string }>;
  updateClinicInfo: (clinicId: string, patch: Partial<Clinic>) => Promise<{ ok: boolean; error?: string }>;
  uploadClinicPhoto: (clinicId: string, file: File) => Promise<{ ok: boolean; error?: string }>;
  updateDentistVerificationProfile: (
    clinicId: string,
    input: {
      fullName: string;
      cpf: string;
      cro: string;
      uf: string;
      email: string;
      phone: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  uploadVerificationDocument: (
    clinicId: string,
    category: VerificationDocItem['category'],
    label: string,
    file: File,
    base64Preview?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  getPrivateVerificationDocUrl: (
    clinicId: string,
    docItem: VerificationDocItem
  ) => Promise<{ ok: boolean; objectUrl?: string; error?: string }>;
  runGeminiVerificationAnalysis: (
    clinicId: string
  ) => Promise<{ ok: boolean; report?: GeminiVerificationReport; error?: string }>;
  runAiCroLookup: (
    clinicId: string
  ) => Promise<{ ok: boolean; cfoAutoCheck?: CfoAutoCheckResult; error?: string }>;
  updateAppointmentStatusByClinic: (
    appointmentId: string,
    status: 'confirmed' | 'canceled_clinic' | 'completed'
  ) => Promise<{ ok: boolean; error?: string }>;
  addProfessional: (
    clinicId: string,
    input: { name: string; cro: string; uf: string; specialty: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  addClinicMember: (
    clinicId: string,
    input: {
      name: string;
      email: string;
      roleLabel: string;
      permissions: ClinicMember['permissions'];
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  updateSubscriptionPaymentMethod: (
    clinicId: string,
    paymentMethodType: PaymentMethodType
  ) => Promise<{ ok: boolean; error?: string }>;

  // Admin Actions ("Verificação de Dentistas" + Unified Plan + Ads + Gemini)
  adminRecordOfficialCheck: (
    clinicId: string,
    input: {
      sourceUrl: string;
      sourceLabel: string;
      observedName: string;
      observedCro: string;
      observedUf: string;
      observedCategory: string;
      registrationSituation: OfficialRegistryCheck['registrationSituation'];
      notes?: string;
    }
  ) => Promise<{ ok: boolean; nextStatus?: VerificationStatus; error?: string }>;
  adminReviewClinic: (
    clinicId: string,
    decision: 'approve' | 'reject' | 'request_correction' | 'reopen' | 'suspend' | 'reactivate',
    options?: { clinicBadge?: boolean; rtBadge?: boolean; note?: string; markDivergent?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  adminUpdatePlan: (planId: PlanId, updated: PlanConfig) => Promise<void>;
  adminUpdateAdSettings: (
    settings: AdSettings,
    clinicSponsorFlags?: Record<string, { isSponsored: boolean; isFeatured: boolean }>
  ) => Promise<void>;
  refreshGeminiStatus: () => Promise<void>;
  updateGeminiConfig: (payload: { enabled?: boolean; selectedModel?: string }) => Promise<{ ok: boolean; error?: string }>;
  testGeminiConnection: () => Promise<{ ok: boolean; latencyMs?: number; reply?: string; error?: string }>;

  // Telemetry & Quota
  usageSnapshot: typeof usageMetrics;
  refreshMetrics: () => void;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

const OWNER_ADMIN_EMAIL = 'luizgustavo14102010@gmail.com';
const LOGIN_AREA_STORAGE_KEY = 'odonto_login_area';

const DEFAULT_PREFS: NotificationPrefs = {
  newBooking: true,
  bookingConfirmed: true,
  bookingCanceled: true,
  reminders: true,
  scheduleChanges: true,
  clinicVerification: true,
  subscriptionRenewal: true,
  adminNotices: true,
};

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const autostartClinicMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === 'clinic';

  const initialSeed = useMemo(
    () =>
      autostartClinicMode
        ? buildPreAuthorizedClinicSeed(
            'seed-dentist-uid',
            OWNER_ADMIN_EMAIL,
            'Dr. Luiz Gustavo Almeida'
          )
        : null,
    [autostartClinicMode]
  );

  const [authReady, setAuthReady] = useState(autostartClinicMode);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseUserProfile, setFirebaseUserProfile] = useState<UserProfile | null>(() =>
    autostartClinicMode
      ? {
          uid: 'seed-dentist-uid',
          name: 'Dr. Luiz Gustavo Almeida',
          email: OWNER_ADMIN_EMAIL,
          role: 'clinic_owner',
          clinicId: PREAUTHORIZED_CLINIC_ID,
          notificationPrefs: DEFAULT_PREFS,
          createdAt: '2026-11-15T10:00:00.000Z',
          updatedAt: new Date().toISOString(),
        }
      : null
  );
  const [activeArea, setActiveArea] = useState<AppArea>(
    autostartClinicMode ? 'clinic' : 'patient'
  );
  const [patientTab, setPatientTab] = useState<PatientTab>('inicio');
  const [clinicTab, setClinicTab] = useState<ClinicTab>('agenda');

  const [plans, setPlans] = useState<Record<PlanId, PlanConfig>>(() => ({ ...DEFAULT_PLANS }));
  const [clinics, setClinics] = useState<Clinic[]>(() =>
    initialSeed ? [initialSeed.clinic] : []
  );
  const [professionals, setProfessionals] = useState<Professional[]>(() =>
    initialSeed ? initialSeed.professionals : []
  );
  const [clinicMembers, setClinicMembers] = useState<ClinicMember[]>(() =>
    initialSeed ? initialSeed.members : []
  );
  const [appointments, setAppointments] = useState<Appointment[]>(() =>
    initialSeed ? initialSeed.appointments : []
  );
  const [subscriptions, setSubscriptions] = useState<Record<string, Subscription>>(() =>
    initialSeed ? { [initialSeed.clinic.id]: initialSeed.subscription } : {}
  );
  const [reviews, setReviews] = useState<Review[]>([]);
  const [verifications, setVerifications] = useState<VerificationDossier[]>(() =>
    initialSeed ? [initialSeed.verification] : []
  );
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminLog[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>(() =>
    initialSeed ? initialSeed.waitlist : []
  );

  // In-memory store for uploaded verification doc dataUrls (used for Gemini OCR & session preview without public URLs)
  const [docPayloads, setDocPayloads] = useState<Record<string, string>>({});

  const [adSettings, setAdSettings] = useState<AdSettings>({
    maxSponsoredPositions: 4,
    rotationIntervalSeconds: 6,
    strictRadiusEnforcement: true,
    featuredSectionEnabled: true,
  });

  const [geminiStatus, setGeminiStatus] = useState<GeminiIntegrationStatus>({
    configured: false,
    enabled: true,
    selectedModel: 'gemini-4-hydrogen',
    availableModels: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    lastTestedAt: null,
    lastTestSuccess: null,
    recentErrors: [],
  });

  const [loadingData, setLoadingData] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [usageSnapshot, setUsageSnapshot] = useState({ ...usageMetrics });

  const refreshMetrics = () => {
    setUsageSnapshot({ ...usageMetrics });
  };

  const currentUser: UserProfile | null = useMemo(() => {
    if (autostartClinicMode && !firebaseUser && firebaseUserProfile) return firebaseUserProfile;
    if (firebaseUser && firebaseUserProfile) return firebaseUserProfile;
    return null;
  }, [autostartClinicMode, firebaseUser, firebaseUserProfile]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const savedArea = window.sessionStorage.getItem(LOGIN_AREA_STORAGE_KEY) as AppArea | null;
          const urlWantsAdmin =
            typeof window !== 'undefined' &&
            new URLSearchParams(window.location.search).get('admin') === '1';

          trackFirestoreRead();
          const userRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            const data = snap.data() as UserProfile;
            setFirebaseUserProfile(data);
            if (savedArea === 'patient') {
              setActiveArea('patient');
            } else if (savedArea === 'clinic') {
              setActiveArea('clinic');
            } else if ((savedArea === 'admin' || urlWantsAdmin) && user.email === OWNER_ADMIN_EMAIL) {
              setActiveArea('admin');
            } else if (data.role === 'clinic_owner' || data.role === 'clinic_member') {
              setActiveArea('clinic');
            } else {
              setActiveArea('patient');
            }
          } else {
            const targetArea: AppArea =
              savedArea === 'clinic'
                ? 'clinic'
                : (savedArea === 'admin' || urlWantsAdmin) && user.email === OWNER_ADMIN_EMAIL
                  ? 'admin'
                  : 'patient';
            const persistedRole: UserRole =
              targetArea === 'clinic' ? 'clinic_owner' : 'patient';
            const profile: UserProfile = {
              uid: user.uid,
              name: user.displayName || 'Usuário OdontoConnect',
              email: user.email || '',
              role: persistedRole,
              notificationPrefs: DEFAULT_PREFS,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            trackFirestoreWrite();
            await setDoc(userRef, {
              ...profile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            setFirebaseUserProfile(profile);
            setActiveArea(targetArea);
          }
        } catch (err) {
          console.warn('Firestore user profile sync note:', err);
        }
      } else if (!autostartClinicMode) {
        setFirebaseUserProfile(null);
      }
      setAuthReady(true);
      refreshMetrics();
    });
    return unsub;
  }, [autostartClinicMode]);

  const refreshGeminiStatus = async () => {
    try {
      const resp = await fetch('/api/gemini/status');
      const parsed = await safeReadJsonResponse<GeminiIntegrationStatus>(resp);
      if (parsed.ok && parsed.data) {
        setGeminiStatus(parsed.data);
      }
    } catch {
      // Server might be restarting
    }
  };

  useEffect(() => {
    void refreshGeminiStatus();
  }, []);

  // Load approved public clinics and active plan config (bounded)
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    async function loadFirestorePublicData() {
      setLoadingData(true);
      setConnectionError(null);
      try {
        trackFirestoreRead(2);
        const plansSnap = await getDocs(query(collection(db, 'plans'), where('active', '==', true), limit(10)));
        if (!cancelled && !plansSnap.empty) {
          const updatedPlans = { ...DEFAULT_PLANS };
          plansSnap.forEach((d) => {
            const p = d.data() as PlanConfig;
            if (p.id in updatedPlans) {
              updatedPlans[p.id] = p;
            }
          });
          setPlans(updatedPlans);
        }

        const clinicsSnap = await getDocs(
          query(
            collection(db, 'clinics'),
            where('verificationStatus', '==', 'aprovado'),
            where('isSuspended', '==', false),
            where('isTest', '==', false),
            limit(50)
          )
        );
        if (!cancelled && !clinicsSnap.empty) {
          const loaded: Clinic[] = [];
          clinicsSnap.forEach((d) => loaded.push(d.data() as Clinic));
          setClinics((prev) => {
            const map = new Map(prev.map((c) => [c.id, c]));
            for (const c of loaded) map.set(c.id, c);
            return Array.from(map.values());
          });
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('offline')) {
          setConnectionError('Sem conexão com o servidor. Verifique sua internet.');
        }
      } finally {
        if (!cancelled) {
          setLoadingData(false);
          refreshMetrics();
        }
      }
    }

    void loadFirestorePublicData();
    return () => {
      cancelled = true;
    };
  }, [authReady]);

  // Load role-scoped data (Patient appointments/notifications; Clinic owner dossier/subscription/staff; Admin full queue)
  useEffect(() => {
    if (!firebaseUser) return;
    let cancelled = false;
    const isAdminUser =
      (firebaseUser.email || '').toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase();

    async function ensurePreAuthorizedOwnerClinic() {
      if (!firebaseUser || !isAdminUser) return;
      try {
        const clinicRef = doc(db, 'clinics', PREAUTHORIZED_CLINIC_ID);
        trackFirestoreRead();
        const snap = await getDoc(clinicRef);
        const seed = buildPreAuthorizedClinicSeed(
          firebaseUser.uid,
          firebaseUser.email || OWNER_ADMIN_EMAIL,
          firebaseUser.displayName || 'Dr. Luiz Gustavo Almeida'
        );

        if (!snap.exists()) {
          // Immediately populate client state so ClinicArea renders without onboarding flash
          if (!cancelled) {
            setClinics((prev) => {
              const map = new Map(prev.map((c) => [c.id, c]));
              map.set(seed.clinic.id, seed.clinic);
              return Array.from(map.values());
            });
            setSubscriptions((prev) => ({ ...prev, [seed.clinic.id]: seed.subscription }));
            setVerifications((prev) => {
              const map = new Map(prev.map((v) => [v.id, v]));
              map.set(seed.verification.id, seed.verification);
              return Array.from(map.values());
            });
            setProfessionals((prev) => {
              const map = new Map(prev.map((p) => [p.id, p]));
              seed.professionals.forEach((p) => map.set(p.id, p));
              return Array.from(map.values());
            });
            setClinicMembers((prev) => {
              const map = new Map(prev.map((m) => [m.id, m]));
              seed.members.forEach((m) => map.set(m.id, m));
              return Array.from(map.values());
            });
            setAppointments((prev) => {
              const map = new Map(prev.map((a) => [a.id, a]));
              seed.appointments.forEach((a) => map.set(a.id, a));
              return Array.from(map.values());
            });
            setWaitlist((prev) => {
              const map = new Map(prev.map((w) => [w.id, w]));
              seed.waitlist.forEach((w) => map.set(w.id, w));
              return Array.from(map.values());
            });
          }

          trackFirestoreWrite(6);
          await setDoc(
            clinicRef,
            stripUndefinedDeep({
              ...seed.clinic,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          await setDoc(
            doc(db, 'subscriptions', seed.clinic.id),
            stripUndefinedDeep({
              ...seed.subscription,
              updatedAt: serverTimestamp(),
            })
          );
          await setDoc(
            doc(db, 'verifications', seed.verification.id),
            stripUndefinedDeep({
              ...seed.verification,
              updatedAt: serverTimestamp(),
            })
          );
          for (const p of seed.professionals) {
            await setDoc(
              doc(db, 'professionals', p.id),
              stripUndefinedDeep({ ...p, createdAt: serverTimestamp() })
            );
          }
          for (const m of seed.members) {
            await setDoc(
              doc(db, 'clinic_members', m.id),
              stripUndefinedDeep({ ...m, createdAt: serverTimestamp() })
            );
          }
          for (const a of seed.appointments) {
            await setDoc(
              doc(db, 'appointments', a.id),
              stripUndefinedDeep({
                ...a,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            );
          }
        }

        // Link owner's user profile directly to the pre-authorized clinic if unassigned or unlinked
        const userRef = doc(db, 'users', firebaseUser.uid);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          const uData = userSnap.data() as UserProfile;
          if (!uData.clinicId || uData.clinicId !== PREAUTHORIZED_CLINIC_ID) {
            await updateDoc(userRef, {
              clinicId: PREAUTHORIZED_CLINIC_ID,
              updatedAt: serverTimestamp(),
            });
            if (!cancelled) {
              setFirebaseUserProfile((prev) =>
                prev ? { ...prev, clinicId: PREAUTHORIZED_CLINIC_ID } : prev
              );
            }
          }
        }
      } catch (err) {
        console.warn('Pre-authorized clinic sync note:', err);
      }
    }

    async function loadUserScopedData() {
      try {
        await ensurePreAuthorizedOwnerClinic();
        trackFirestoreRead(3);

        // Patient-side appointments & notifications
        const aptSnap = await getDocs(
          query(
            collection(db, 'appointments'),
            where('patientId', '==', firebaseUser!.uid),
            limit(50)
          )
        );
        if (!cancelled && !aptSnap.empty) {
          const list: Appointment[] = [];
          aptSnap.forEach((d) => list.push(d.data() as Appointment));
          setAppointments((prev) => {
            const map = new Map(prev.map((a) => [a.id, a]));
            list.forEach((a) => map.set(a.id, a));
            return Array.from(map.values());
          });
        }

        const notifSnap = await getDocs(
          query(
            collection(db, 'notifications'),
            where('recipientId', '==', firebaseUser!.uid),
            orderBy('createdAt', 'desc'),
            limit(30)
          )
        );
        if (!cancelled && !notifSnap.empty) {
          const list: AppNotification[] = [];
          notifSnap.forEach((d) => list.push(d.data() as AppNotification));
          setNotifications(list);
        }

        // Clinic Owner own records (even before approval!)
        const ownClinicsSnap = await getDocs(
          query(
            collection(db, 'clinics'),
            where('ownerId', '==', firebaseUser!.uid),
            limit(10)
          )
        );
        if (!cancelled && !ownClinicsSnap.empty) {
          const ownClinics: Clinic[] = [];
          ownClinicsSnap.forEach((d) => ownClinics.push(d.data() as Clinic));
          setClinics((prev) => {
            const map = new Map(prev.map((c) => [c.id, c]));
            ownClinics.forEach((c) => map.set(c.id, c));
            return Array.from(map.values());
          });
        }

        const ownVerifSnap = await getDocs(
          query(
            collection(db, 'verifications'),
            where('ownerId', '==', firebaseUser!.uid),
            limit(10)
          )
        );
        if (!cancelled && !ownVerifSnap.empty) {
          const list: VerificationDossier[] = [];
          ownVerifSnap.forEach((d) => list.push(d.data() as VerificationDossier));
          setVerifications((prev) => {
            const map = new Map(prev.map((v) => [v.id, v]));
            list.forEach((v) => map.set(v.id, v));
            return Array.from(map.values());
          });
        }

        const ownSubsSnap = await getDocs(
          query(
            collection(db, 'subscriptions'),
            where('ownerId', '==', firebaseUser!.uid),
            limit(10)
          )
        );
        if (!cancelled && !ownSubsSnap.empty) {
          setSubscriptions((prev) => {
            const next = { ...prev };
            ownSubsSnap.forEach((d) => {
              const s = d.data() as Subscription;
              next[s.clinicId] = s;
            });
            return next;
          });
        }

        const ownClinicAptsSnap = await getDocs(
          query(
            collection(db, 'appointments'),
            where('clinicOwnerId', '==', firebaseUser!.uid),
            limit(60)
          )
        );
        if (!cancelled && !ownClinicAptsSnap.empty) {
          const list: Appointment[] = [];
          ownClinicAptsSnap.forEach((d) => list.push(d.data() as Appointment));
          setAppointments((prev) => {
            const map = new Map(prev.map((a) => [a.id, a]));
            list.forEach((a) => map.set(a.id, a));
            return Array.from(map.values());
          });
        }

        const ownProfsSnap = await getDocs(
          query(
            collection(db, 'professionals'),
            where('ownerId', '==', firebaseUser!.uid),
            limit(30)
          )
        );
        if (!cancelled && !ownProfsSnap.empty) {
          const list: Professional[] = [];
          ownProfsSnap.forEach((d) => list.push(d.data() as Professional));
          setProfessionals((prev) => {
            const map = new Map(prev.map((p) => [p.id, p]));
            list.forEach((p) => map.set(p.id, p));
            return Array.from(map.values());
          });
        }

        const ownStaffSnap = await getDocs(
          query(
            collection(db, 'clinic_members'),
            where('ownerId', '==', firebaseUser!.uid),
            limit(30)
          )
        );
        if (!cancelled && !ownStaffSnap.empty) {
          const list: ClinicMember[] = [];
          ownStaffSnap.forEach((d) => list.push(d.data() as ClinicMember));
          setClinicMembers((prev) => {
            const map = new Map(prev.map((m) => [m.id, m]));
            list.forEach((m) => map.set(m.id, m));
            return Array.from(map.values());
          });
        }

        // Admin Owner: load full Dentist Verification queue, subscriptions, and audit logs
        if (isAdminUser) {
          trackFirestoreRead(5);
          const [allClinicsSnap, allVerifSnap, allSubsSnap, allAptsSnap, logsSnap] = await Promise.all([
            getDocs(query(collection(db, 'clinics'), limit(100))),
            getDocs(query(collection(db, 'verifications'), limit(100))),
            getDocs(query(collection(db, 'subscriptions'), limit(100))),
            getDocs(query(collection(db, 'appointments'), limit(100))),
            getDocs(query(collection(db, 'admin_logs'), orderBy('createdAt', 'desc'), limit(60))),
          ]);

          if (!cancelled) {
            if (!allClinicsSnap.empty) {
              const list: Clinic[] = [];
              allClinicsSnap.forEach((d) => {
                const raw = d.data() as Clinic;
                list.push({
                  ...raw,
                  createdAt: toIsoTimestampString(raw.createdAt, ''),
                  updatedAt: toIsoTimestampString(raw.updatedAt, ''),
                });
              });
              setClinics((prev) => {
                const map = new Map(prev.map((c) => [c.id, c]));
                list.forEach((c) => map.set(c.id, c));
                return Array.from(map.values());
              });
            }
            if (!allVerifSnap.empty) {
              const list: VerificationDossier[] = [];
              allVerifSnap.forEach((d) => {
                const raw = d.data() as VerificationDossier;
                list.push({
                  ...raw,
                  documents: Array.isArray(raw.documents) ? raw.documents : [],
                  history: Array.isArray(raw.history) ? raw.history : [],
                  divergencesFound: Array.isArray(raw.divergencesFound) ? raw.divergencesFound : [],
                  updatedAt: toIsoTimestampString(raw.updatedAt, ''),
                });
              });
              setVerifications((prev) => {
                const map = new Map(prev.map((v) => [v.id, v]));
                list.forEach((v) => map.set(v.id, v));
                return Array.from(map.values());
              });
            }
            if (!allSubsSnap.empty) {
              setSubscriptions((prev) => {
                const next = { ...prev };
                allSubsSnap.forEach((d) => {
                  const s = d.data() as Subscription;
                  next[s.clinicId] = {
                    ...s,
                    updatedAt: toIsoTimestampString(s.updatedAt, ''),
                  };
                });
                return next;
              });
            }
            if (!allAptsSnap.empty) {
              const list: Appointment[] = [];
              allAptsSnap.forEach((d) => {
                const raw = d.data() as Appointment;
                list.push({
                  ...raw,
                  createdAt: toIsoTimestampString(raw.createdAt, ''),
                  updatedAt: toIsoTimestampString(raw.updatedAt, ''),
                });
              });
              setAppointments((prev) => {
                const map = new Map(prev.map((a) => [a.id, a]));
                list.forEach((a) => map.set(a.id, a));
                return Array.from(map.values());
              });
            }
            if (!logsSnap.empty) {
              const list: AdminLog[] = [];
              logsSnap.forEach((d) => {
                const raw = d.data() as AdminLog;
                list.push({
                  ...raw,
                  createdAt: toIsoTimestampString(raw.createdAt, new Date().toISOString()),
                });
              });
              setAdminLogs(list);
            }
          }
        }
      } catch {
        // Ignore transient or missing composite index until created
      } finally {
        refreshMetrics();
      }
    }
    void loadUserScopedData();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  // Only approved, active, non-test clinics ever appear in patient views
  const visibleClinicsForPatients = useMemo(() => {
    return clinics.filter(
      (c) => !c.isTest && !c.isSuspended && c.verificationStatus === 'aprovado'
    );
  }, [clinics]);

  const pushNotification = (
    recipientId: string,
    type: AppNotification['type'],
    title: string,
    body: string
  ) => {
    const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const notif: AppNotification = {
      id,
      recipientId,
      type,
      title,
      body,
      read: false,
      createdAt: new Date().toISOString(),
    };
    setNotifications((prev) => [notif, ...prev]);

    if (firebaseUser) {
      trackFirestoreWrite();
      void setDoc(doc(db, 'notifications', id), {
        ...notif,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const appendAdminLog = (action: string, targetType: string, targetId: string, summary: string) => {
    const actorId = currentUser?.uid || firebaseUser?.uid || 'admin';
    const actorEmail = currentUser?.email || firebaseUser?.email || OWNER_ADMIN_EMAIL;
    const log: AdminLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      actorId,
      actorEmail,
      action,
      targetType,
      targetId,
      summary,
      createdAt: new Date().toISOString(),
    };
    setAdminLogs((prev) => [log, ...prev]);
    if (firebaseUser) {
      trackFirestoreWrite();
      void setDoc(doc(db, 'admin_logs', log.id), {
        ...log,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const signInWithGoogle = async (
    preferredRole: 'patient' | 'clinic_owner' | 'admin' = 'patient'
  ) => {
    const requestedArea: AppArea =
      preferredRole === 'admin'
        ? 'admin'
        : preferredRole === 'clinic_owner'
          ? 'clinic'
          : 'patient';
    try {
      window.sessionStorage.setItem(LOGIN_AREA_STORAGE_KEY, requestedArea);
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;

      if (preferredRole === 'admin' && user.email !== OWNER_ADMIN_EMAIL) {
        window.sessionStorage.removeItem(LOGIN_AREA_STORAGE_KEY);
        await signOut(auth);
        setFirebaseUserProfile(null);
        throw new Error('Acesso administrativo restrito ao proprietário da plataforma.');
      }

      const userRef = doc(db, 'users', user.uid);
      trackFirestoreRead();
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        const persistedRole: UserRole =
          preferredRole === 'clinic_owner' ? 'clinic_owner' : 'patient';
        const profile: UserProfile = {
          uid: user.uid,
          name: user.displayName || 'Usuário OdontoConnect',
          email: user.email || '',
          role: persistedRole,
          notificationPrefs: DEFAULT_PREFS,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        trackFirestoreWrite();
        await setDoc(
          userRef,
          stripUndefinedDeep({
            ...profile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        setFirebaseUserProfile(profile);
      } else {
        const existingProfile = snap.data() as UserProfile;
        if (preferredRole !== 'admin' && existingProfile.role !== 'admin') {
          const desiredRole: UserRole =
            preferredRole === 'clinic_owner' ? 'clinic_owner' : 'patient';
          if (existingProfile.role !== desiredRole) {
            try {
              trackFirestoreWrite();
              await updateDoc(userRef, {
                role: desiredRole,
                updatedAt: serverTimestamp(),
              });
              setFirebaseUserProfile({ ...existingProfile, role: desiredRole });
            } catch {
              setFirebaseUserProfile({ ...existingProfile, role: desiredRole });
            }
          } else {
            setFirebaseUserProfile(existingProfile);
          }
        } else {
          setFirebaseUserProfile(existingProfile);
        }
      }

      if (preferredRole === 'admin' && user.email === OWNER_ADMIN_EMAIL) {
        setActiveArea('admin');
      } else if (preferredRole === 'clinic_owner') {
        setActiveArea('clinic');
      } else {
        setActiveArea('patient');
      }
      refreshMetrics();
    } catch (err) {
      window.sessionStorage.removeItem(LOGIN_AREA_STORAGE_KEY);
      throw new Error(
        err instanceof Error ? err.message : 'Não foi possível concluir o login com Google.'
      );
    }
  };

  const signOutUser = async () => {
    window.sessionStorage.removeItem(LOGIN_AREA_STORAGE_KEY);
    if (firebaseUser) {
      await signOut(auth);
      setFirebaseUserProfile(null);
    }
    setActiveArea('patient');
    setPatientTab('inicio');
    setClinicTab('agenda');
  };

  const bookAppointment: AppStoreContextValue['bookAppointment'] = async (input) => {
    if (!currentUser) {
      return { ok: false, error: 'Faça login para solicitar um agendamento.' };
    }
    const clinic = clinics.find((c) => c.id === input.clinicId);
    if (!clinic) {
      return { ok: false, error: 'Clínica não encontrada.' };
    }
    if (clinic.verificationStatus !== 'aprovado' || clinic.subscriptionStatus !== 'active' || clinic.isSuspended) {
      return { ok: false, error: 'Esta clínica não está liberada para agendamentos no momento.' };
    }

    const slotKey = buildSlotKey(input.date, input.timeSlot, input.professionalId);
    const conflict = appointments.find(
      (a) =>
        a.clinicId === input.clinicId &&
        a.slotKey === slotKey &&
        a.status !== 'canceled_patient' &&
        a.status !== 'canceled_clinic'
    );
    if (conflict) {
      return {
        ok: false,
        error: 'Este horário acabou de ser reservado por outro paciente. Escolha outro horário disponível.',
      };
    }

    const appointmentId = `apt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const prof = professionals.find((p) => p.id === input.professionalId);
    const nowIso = new Date().toISOString();

    const newApt: Appointment = {
      id: appointmentId,
      clinicId: clinic.id,
      clinicName: clinic.name,
      clinicOwnerId: clinic.ownerId,
      patientId: currentUser.uid,
      patientName: currentUser.name,
      professionalId: input.professionalId,
      professionalName: prof?.name,
      specialty: input.specialty,
      date: input.date,
      timeSlot: input.timeSlot,
      slotKey,
      status: 'pending',
      notes: input.notes?.trim() || undefined,
      reviewed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (firebaseUser && !clinic.isTest) {
      try {
        trackFirestoreWrite(2);
        await runTransaction(db, async (tx) => {
          const lockRef = doc(db, 'clinics', clinic.id, 'slot_locks', slotKey);
          const lockSnap = await tx.get(lockRef);
          if (lockSnap.exists()) {
            throw new Error('CONFLICT_SLOT');
          }
          const aptRef = doc(db, 'appointments', appointmentId);
          tx.set(
            lockRef,
            stripUndefinedDeep({
              slotKey,
              appointmentId,
              patientId: firebaseUser.uid,
              createdAt: serverTimestamp(),
            })
          );
          tx.set(
            aptRef,
            stripUndefinedDeep({
              ...newApt,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'CONFLICT_SLOT') {
          return {
            ok: false,
            error: 'Horário já ocupado por outro paciente (validação transacional no Firestore).',
          };
        }
        return { ok: false, error: formatMutationError(err, `appointments/${appointmentId}`) };
      }
    }

    setAppointments((prev) => [newApt, ...prev]);
    pushNotification(
      clinic.ownerId,
      'new_booking',
      'Nova solicitação de agendamento',
      `${currentUser.name} solicitou ${input.specialty} em ${input.date} às ${input.timeSlot}.`
    );
    pushNotification(
      currentUser.uid,
      'new_booking',
      'Solicitação enviada',
      `Sua solicitação em ${clinic.name} para ${input.date} às ${input.timeSlot} aguarda confirmação.`
    );
    refreshMetrics();
    return { ok: true, appointmentId };
  };

  const cancelAppointmentByPatient: AppStoreContextValue['cancelAppointmentByPatient'] = async (
    appointmentId
  ) => {
    const apt = appointments.find((a) => a.id === appointmentId);
    if (!apt) return { ok: false, error: 'Agendamento não encontrado.' };
    const clinic = clinics.find((c) => c.id === apt.clinicId);
    if (clinic) {
      const check = canPatientCancelAppointment(apt, clinic.scheduleConfig);
      if (!check.allowed) {
        return { ok: false, error: check.reason };
      }
    }

    if (firebaseUser && !clinic?.isTest) {
      try {
        trackFirestoreWrite();
        await updateDoc(doc(db, 'appointments', appointmentId), {
          status: 'canceled_patient',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        return { ok: false, error: formatMutationError(err, `appointments/${appointmentId}`) };
      }
    }

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appointmentId
          ? { ...a, status: 'canceled_patient', updatedAt: new Date().toISOString() }
          : a
      )
    );
    pushNotification(
      apt.clinicOwnerId,
      'booking_canceled',
      'Consulta cancelada pelo paciente',
      `${apt.patientName} cancelou o horário de ${apt.date} às ${apt.timeSlot}.`
    );
    refreshMetrics();
    return { ok: true };
  };

  const submitReview: AppStoreContextValue['submitReview'] = async (input) => {
    if (!currentUser) return { ok: false, error: 'Faça login para avaliar.' };
    const apt = appointments.find((a) => a.id === input.appointmentId);
    if (!apt || apt.patientId !== currentUser.uid || apt.status !== 'completed') {
      return {
        ok: false,
        error: 'Avaliações são permitidas apenas após um atendimento concluído.',
      };
    }
    if (apt.reviewed) {
      return { ok: false, error: 'Este atendimento já foi avaliado.' };
    }

    const reviewId = `rev-${Date.now()}`;
    const review: Review = {
      id: reviewId,
      clinicId: input.clinicId,
      appointmentId: input.appointmentId,
      patientId: currentUser.uid,
      patientName: currentUser.name,
      rating: input.rating,
      comment: input.comment.trim(),
      createdAt: new Date().toISOString(),
    };

    const clinic = clinics.find((c) => c.id === input.clinicId);
    if (firebaseUser && clinic && !clinic.isTest) {
      try {
        trackFirestoreWrite(2);
        await setDoc(
          doc(db, 'reviews', reviewId),
          stripUndefinedDeep({
            ...review,
            createdAt: serverTimestamp(),
          })
        );
        await updateDoc(doc(db, 'appointments', apt.id), {
          reviewed: true,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        return { ok: false, error: formatMutationError(err, `reviews/${reviewId}`) };
      }
    }

    setReviews((prev) => [review, ...prev]);
    setAppointments((prev) =>
      prev.map((a) => (a.id === apt.id ? { ...a, reviewed: true } : a))
    );
    setClinics((prev) =>
      prev.map((c) => {
        if (c.id !== input.clinicId) return c;
        const total = c.ratingAvg * c.ratingCount + input.rating;
        const count = c.ratingCount + 1;
        return {
          ...c,
          ratingAvg: Math.round((total / count) * 10) / 10,
          ratingCount: count,
        };
      })
    );
    refreshMetrics();
    return { ok: true };
  };

  const joinWaitlist: AppStoreContextValue['joinWaitlist'] = async (input) => {
    if (!currentUser) return { ok: false, error: 'Faça login para entrar na lista de espera.' };
    const clinic = clinics.find((c) => c.id === input.clinicId);
    if (!clinic) return { ok: false, error: 'Clínica não encontrada.' };
    const gate = checkClinicFeatureAccess(clinic, plans, 'waitlist');
    if (!gate.allowed) {
      return { ok: false, error: gate.reason || 'Lista de espera indisponível no momento.' };
    }

    const entry: WaitlistEntry = {
      id: `wait-${Date.now()}`,
      clinicId: input.clinicId,
      patientId: currentUser.uid,
      patientName: currentUser.name,
      patientPhone: input.patientPhone,
      specialty: input.specialty,
      preferredPeriod: input.preferredPeriod,
      createdAt: new Date().toISOString(),
    };
    setWaitlist((prev) => [entry, ...prev]);
    pushNotification(
      clinic.ownerId,
      'schedule_change',
      'Novo paciente na lista de espera',
      `${currentUser.name} entrou na fila para ${input.specialty} (${input.preferredPeriod}).`
    );
    return { ok: true };
  };

  const updateNotificationPrefs = async (prefs: NotificationPrefs) => {
    if (!currentUser) return;
    if (firebaseUser) {
      try {
        trackFirestoreWrite();
        await updateDoc(doc(db, 'users', currentUser.uid), {
          notificationPrefs: prefs,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore if transient
      }
    }
    if (firebaseUserProfile) {
      setFirebaseUserProfile({ ...firebaseUserProfile, notificationPrefs: prefs });
    }
    refreshMetrics();
  };

  const requestAccountDeletionLgpd = async (reason: string) => {
    if (!currentUser) return;
    const requestedAt = new Date().toISOString();
    if (firebaseUser) {
      try {
        trackFirestoreWrite();
        await updateDoc(doc(db, 'users', currentUser.uid), {
          deletionRequestedAt: requestedAt,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore
      }
    }
    if (firebaseUserProfile) {
      setFirebaseUserProfile({ ...firebaseUserProfile, deletionRequestedAt: requestedAt });
    }
    pushNotification(
      currentUser.uid,
      'admin_notice',
      'Solicitação LGPD registrada',
      `Seu pedido de exclusão de conta foi protocolado (${reason || 'Solicitação do titular'}). Dados fiscais e legais seguem prazos regulatórios.`
    );
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const trackClinicMetric = (clinicId: string, metric: 'viewsCount' | 'clicksCount') => {
    setClinics((prev) =>
      prev.map((c) => (c.id === clinicId ? { ...c, [metric]: c[metric] + 1 } : c))
    );
  };

  const registerNewClinic: AppStoreContextValue['registerNewClinic'] = async (input) => {
    if (!currentUser) {
      return { ok: false, error: 'Autentique-se antes de cadastrar uma clínica.' };
    }
    if (!input.technicalResponsibleName.trim() || !input.technicalResponsibleCro.trim()) {
      return { ok: false, error: 'Informe o nome completo e o número do CRO do dentista responsável.' };
    }
    if (!isValidCpf(input.technicalResponsibleCpf)) {
      return { ok: false, error: 'CPF inválido. Confira os 11 dígitos informados.' };
    }
    if (!isOfficialUfValid(input.technicalResponsibleUf)) {
      return { ok: false, error: 'Selecione uma UF válida do CRO.' };
    }
    if (!input.dentistEmail.trim() || !input.dentistPhone.trim()) {
      return { ok: false, error: 'Informe o e-mail e telefone do dentista.' };
    }

    const clinicId = `clinic-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const unifiedPlan = resolvePlan(plans, 'completo');
    const cpfDigits = extractDigits(input.technicalResponsibleCpf);
    const ufUpper = input.technicalResponsibleUf.trim().toUpperCase();

    const newClinic: Clinic = {
      id: clinicId,
      ownerId: currentUser.uid,
      name: input.name.trim(),
      legalName: input.legalName.trim(),
      cnpj: input.cnpj.trim(),
      phone: input.phone.trim(),
      whatsapp: input.whatsapp.trim(),
      email: input.email.trim(),
      address: input.address.trim(),
      neighborhood: input.neighborhood.trim(),
      city: input.city.trim(),
      state: input.state.trim().toUpperCase(),
      zipCode: input.zipCode.trim(),
      lat: input.lat,
      lng: input.lng,
      description: input.description.trim(),
      specialties: input.specialties,
      photoUrls: [],
      technicalResponsibleName: input.technicalResponsibleName.trim(),
      technicalResponsibleCro: input.technicalResponsibleCro.trim(),
      technicalResponsibleUf: ufUpper,
      planId: 'completo',
      subscriptionStatus: 'active',
      verificationStatus: 'aguardando_documentos',
      clinicVerifiedBadge: false,
      rtVerifiedBadge: false,
      isSponsored: false,
      isFeatured: false,
      isSuspended: false,
      isTest: false,
      scheduleConfig: input.scheduleConfig || DEFAULT_SCHEDULE_CONFIG,
      ratingAvg: 0,
      ratingCount: 0,
      viewsCount: 0,
      clicksCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const methodLabel =
      input.paymentMethodType === 'pix'
        ? 'PIX (Chave será configurada pelo proprietário)'
        : input.paymentMethodType === 'credit_card'
          ? 'Cartão de Crédito (Gateway será configurado posteriormente — sem dados salvos)'
          : 'A definir (PIX ou Cartão de Crédito)';

    const newSub: Subscription = {
      clinicId,
      ownerId: currentUser.uid,
      planId: 'completo',
      status: 'active',
      amountBrl: unifiedPlan.priceMonthly,
      renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      paymentMethodType: input.paymentMethodType,
      paymentProvider: methodLabel,
      paymentHistory: [
        {
          id: `pay-${Date.now()}`,
          date: nowIso.slice(0, 10),
          amountBrl: unifiedPlan.priceMonthly,
          planId: 'completo',
          status: 'paid',
          methodType: input.paymentMethodType,
          methodLabel,
        },
      ],
      updatedAt: nowIso,
    };

    const initialHistory: VerificationHistoryEntry = {
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorUid: currentUser.uid,
      actorEmail: currentUser.email,
      action: 'CADASTRO_DENTISTA_CRIADO',
      fromStatus: 'nao_verificado',
      toStatus: 'aguardando_documentos',
      note: 'Dados obrigatórios do dentista registrados; aguardando envio de identidade com foto e certidão CRO.',
    };

    const newVerif: VerificationDossier = {
      id: `verif-${clinicId}`,
      clinicId,
      ownerId: currentUser.uid,
      status: 'aguardando_documentos',
      dentistProfile: {
        fullName: input.technicalResponsibleName.trim(),
        cpfMasked: maskCpf(cpfDigits),
        cpfLast2: cpfDigits.slice(-2),
        cro: input.technicalResponsibleCro.trim(),
        uf: ufUpper,
        email: input.dentistEmail.trim(),
        phone: input.dentistPhone.trim(),
      },
      documents: [],
      divergencesFound: [],
      history: [initialHistory],
      updatedAt: nowIso,
    };

    let activeClinic = newClinic;
    let activeDossier = newVerif;
    const initialDocPayloads: Record<string, string> = {};

    if (input.initialDocs && input.initialDocs.length > 0) {
      const uploadedItems: VerificationDocItem[] = [];
      for (const docInput of input.initialDocs) {
        const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        const safeName = docInput.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `clinics/${clinicId}/private_docs/${currentUser.uid}/${docId}-${safeName}`;
        let payloadData = docInput.base64Preview || '';
        try {
          if (docInput.file.type.startsWith('image/')) {
            const compressed = await compressImageFile(docInput.file, 1400, 1400, 0.85);
            payloadData = compressed.dataUrl;
            if (firebaseUser) {
              await uploadBytes(ref(storage, storagePath), compressed.blob, {
                contentType: compressed.blob.type || 'image/jpeg',
              });
            }
          } else {
            if (docInput.file.size <= 6 * 1024 * 1024) {
              payloadData = payloadData || (await fileToBase64(docInput.file));
            }
            if (firebaseUser) {
              await uploadBytes(ref(storage, storagePath), docInput.file, {
                contentType: docInput.file.type || 'application/pdf',
              });
            }
          }
        } catch (err) {
          return {
            ok: false,
            error:
              err instanceof Error
                ? `Erro ao enviar documento "${docInput.label}": ${err.message}`
                : 'Falha ao enviar documento obrigatório.',
          };
        }

        if (payloadData) {
          initialDocPayloads[docId] = payloadData;
        }
        uploadedItems.push({
          id: docId,
          category: docInput.category,
          label: docInput.label,
          fileName: docInput.file.name,
          mimeType: docInput.file.type || 'application/octet-stream',
          sizeBytes: docInput.file.size,
          storagePath,
          uploadedAt: new Date().toISOString(),
        });
      }

      if (uploadedItems.length > 0) {
        const mandatory = hasMandatoryDentistDocuments(uploadedItems);
        const docsStatus: VerificationStatus = mandatory.complete
          ? 'documentos_recebidos'
          : 'documentacao_pendente';
        const uploadHist: VerificationHistoryEntry = {
          id: `hist-${Date.now() + 1}`,
          timestamp: new Date().toISOString(),
          actorUid: currentUser.uid,
          actorEmail: currentUser.email,
          action: 'DOCUMENTOS_INICIAIS_ENVIADOS',
          fromStatus: 'aguardando_documentos',
          toStatus: docsStatus,
          note: `${uploadedItems.length} documento(s) enviados no cadastro; encaminhado para análise automática IA e conferência no CFO (prazo 1 a 2 dias úteis).`,
        };
        activeClinic = { ...activeClinic, verificationStatus: docsStatus };
        activeDossier = {
          ...activeDossier,
          status: docsStatus,
          documents: uploadedItems,
          history: [...activeDossier.history, uploadHist],
        };
      }
    }

    if (firebaseUser) {
      try {
        trackFirestoreWrite(4);
        await setDoc(
          doc(db, 'clinics', clinicId),
          stripUndefinedDeep({
            ...activeClinic,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        await setDoc(
          doc(db, 'subscriptions', clinicId),
          stripUndefinedDeep({
            ...newSub,
            updatedAt: serverTimestamp(),
          })
        );
        await setDoc(
          doc(db, 'verifications', activeDossier.id),
          stripUndefinedDeep({
            ...activeDossier,
            updatedAt: serverTimestamp(),
          })
        );
        await updateDoc(doc(db, 'users', currentUser.uid), {
          role: 'clinic_owner',
          clinicId,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        return { ok: false, error: formatMutationError(err, `clinics/${clinicId}`) };
      }
    }

    if (Object.keys(initialDocPayloads).length > 0) {
      setDocPayloads((prev) => ({ ...prev, ...initialDocPayloads }));
    }
    setClinics((prev) => [activeClinic, ...prev]);
    setSubscriptions((prev) => ({ ...prev, [clinicId]: newSub }));
    setVerifications((prev) => [activeDossier, ...prev]);
    if (firebaseUserProfile) {
      setFirebaseUserProfile({ ...firebaseUserProfile, role: 'clinic_owner', clinicId });
    }
    refreshMetrics();

    // Immediately trigger automated Gemini document + CFO lookup in background without blocking the waiting screen
    void executeAutomatedVerification(activeClinic, activeDossier, initialDocPayloads);
    return { ok: true, clinicId };
  };

  const updateClinicInfo: AppStoreContextValue['updateClinicInfo'] = async (clinicId, patch) => {
    const existingClinic = clinics.find((c) => c.id === clinicId);
    if (!existingClinic) return { ok: false, error: 'Clínica não encontrada.' };

    if (firebaseUser && !existingClinic.isTest) {
      try {
        trackFirestoreWrite();
        await updateDoc(
          doc(db, 'clinics', clinicId),
          stripUndefinedDeep({
            ...patch,
            updatedAt: serverTimestamp(),
          })
        );
      } catch (err) {
        return { ok: false, error: formatMutationError(err, `clinics/${clinicId}`) };
      }
    }

    setClinics((prev) =>
      prev.map((c) =>
        c.id === clinicId ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c
      )
    );
    refreshMetrics();
    return { ok: true };
  };

  const persistVerificationUpdate = async (
    dossier: VerificationDossier
  ): Promise<{ ok: boolean; error?: string }> => {
    const sanitizedDossier = stripUndefinedDeep(dossier);
    if (firebaseUser) {
      try {
        trackFirestoreWrite();
        await setDoc(
          doc(db, 'verifications', dossier.id),
          stripUndefinedDeep({
            ...sanitizedDossier,
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (err) {
        return { ok: false, error: formatMutationError(err, `verifications/${dossier.id}`) };
      }
    }
    setVerifications((prev) => {
      const exists = prev.some((v) => v.clinicId === dossier.clinicId);
      if (!exists) return [sanitizedDossier, ...prev];
      return prev.map((v) => (v.clinicId === dossier.clinicId ? sanitizedDossier : v));
    });
    return { ok: true };
  };

  const uploadClinicPhoto: AppStoreContextValue['uploadClinicPhoto'] = async (clinicId, file) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    if (!clinic) return { ok: false, error: 'Clínica não encontrada.' };
    const limitCheck = checkNumericLimit(clinic, plans, 'maxPhotos', clinic.photoUrls.length);
    if (!limitCheck.allowed) {
      return { ok: false, error: limitCheck.reason };
    }

    try {
      const compressed = await compressImageFile(file);
      let finalUrl = compressed.dataUrl;

      if (firebaseUser && !clinic.isTest) {
        const storageRef = ref(storage, `clinics/${clinicId}/public/${Date.now()}-${file.name}.jpg`);
        await uploadBytes(storageRef, compressed.blob, {
          contentType: compressed.blob.type || 'image/jpeg',
        });
        finalUrl = await getDownloadURL(storageRef);
      }

      return await updateClinicInfo(clinicId, {
        photoUrls: [...clinic.photoUrls, finalUrl],
      });
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao enviar foto.',
      };
    }
  };

  const updateDentistVerificationProfile: AppStoreContextValue['updateDentistVerificationProfile'] = async (
    clinicId,
    input
  ) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    if (!clinic) return { ok: false, error: 'Clínica não encontrada.' };
    if (!input.fullName.trim() || !input.cro.trim()) {
      return { ok: false, error: 'Nome completo e número do CRO são obrigatórios.' };
    }
    if (!isValidCpf(input.cpf)) {
      return { ok: false, error: 'CPF inválido. Verifique os 11 dígitos.' };
    }
    if (!isOfficialUfValid(input.uf)) {
      return { ok: false, error: 'Selecione uma UF válida para o CRO.' };
    }

    const nowIso = new Date().toISOString();
    const cpfDigits = extractDigits(input.cpf);
    const ufUpper = input.uf.trim().toUpperCase();
    const existingDossier = verifications.find((v) => v.clinicId === clinicId);
    const docs = existingDossier?.documents ?? [];
    const mandatory = hasMandatoryDentistDocuments(docs);
    const prevStatus: VerificationStatus = existingDossier?.status ?? clinic.verificationStatus;

    // Changing core dentist identity requires re-verification; never stays auto-approved
    const nextStatus: VerificationStatus = mandatory.complete
      ? 'documentos_recebidos'
      : 'aguardando_documentos';

    const histEntry: VerificationHistoryEntry = {
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorUid: currentUser?.uid || clinic.ownerId,
      actorEmail: currentUser?.email || clinic.email,
      action: 'DADOS_DENTISTA_ATUALIZADOS',
      fromStatus: prevStatus,
      toStatus: nextStatus,
      note: 'Dados obrigatórios do dentista atualizados para conferência.',
    };

    const nextDossier: VerificationDossier = stripUndefinedDeep({
      id: existingDossier?.id || `verif-${clinicId}`,
      clinicId,
      ownerId: clinic.ownerId,
      status: nextStatus,
      dentistProfile: {
        fullName: input.fullName.trim(),
        cpfMasked: maskCpf(cpfDigits),
        cpfLast2: cpfDigits.slice(-2),
        cro: input.cro.trim(),
        uf: ufUpper,
        email: input.email.trim(),
        phone: input.phone.trim(),
      },
      documents: docs,
      geminiReport: existingDossier?.geminiReport,
      officialCheck: existingDossier?.officialCheck,
      divergencesFound: [],
      history: [...(existingDossier?.history ?? []), histEntry],
      updatedAt: nowIso,
    });

    const verifRes = await persistVerificationUpdate(nextDossier);
    if (!verifRes.ok) return verifRes;

    const clinicRes = await updateClinicInfo(clinicId, {
      technicalResponsibleName: input.fullName.trim(),
      technicalResponsibleCro: input.cro.trim(),
      technicalResponsibleUf: ufUpper,
      verificationStatus: nextStatus,
      ...(currentUser?.role === 'admin' ? { clinicVerifiedBadge: false, rtVerifiedBadge: false } : {}),
    });
    if (!clinicRes.ok) return clinicRes;

    return { ok: true };
  };

  const uploadVerificationDocument: AppStoreContextValue['uploadVerificationDocument'] = async (
    clinicId,
    category,
    label,
    file,
    base64Preview
  ) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    if (!clinic) return { ok: false, error: 'Clínica não encontrada.' };

    const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `clinics/${clinicId}/private_docs/${clinic.ownerId}/${docId}-${safeName}`;
    let payloadData = base64Preview || '';

    try {
      if (file.type.startsWith('image/')) {
        const compressed = await compressImageFile(file, 1400, 1400, 0.85);
        payloadData = compressed.dataUrl;
        if (firebaseUser) {
          const storageRef = ref(storage, storagePath);
          await uploadBytes(storageRef, compressed.blob, {
            contentType: compressed.blob.type || 'image/jpeg',
          });
        }
      } else {
        if (file.size <= 6 * 1024 * 1024) {
          payloadData = await fileToBase64(file);
        }
        if (firebaseUser) {
          const storageRef = ref(storage, storagePath);
          await uploadBytes(storageRef, file, {
            contentType: file.type || 'application/pdf',
          });
        }
      }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao enviar documento privado.',
      };
    }

    if (payloadData) {
      setDocPayloads((prev) => ({ ...prev, [docId]: payloadData }));
    }

    const nowIso = new Date().toISOString();
    const item: VerificationDocItem = {
      id: docId,
      category,
      label,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      storagePath,
      uploadedAt: nowIso,
    };

    const existing = verifications.find((v) => v.clinicId === clinicId);
    const nextDocs = [...(existing?.documents ?? []), item];
    const mandatory = hasMandatoryDentistDocuments(nextDocs);
    const prevStatus: VerificationStatus = existing?.status ?? clinic.verificationStatus;
    const nextStatus: VerificationStatus = mandatory.complete
      ? 'documentos_recebidos'
      : 'documentacao_pendente';

    const histEntry: VerificationHistoryEntry = {
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorUid: currentUser?.uid || clinic.ownerId,
      actorEmail: currentUser?.email || clinic.email,
      action: 'DOCUMENTO_PRIVADO_ENVIADO',
      fromStatus: prevStatus,
      toStatus: nextStatus,
      note: `${label} (${file.name}) enviado para área privada.`,
    };

    const nextDossier: VerificationDossier = stripUndefinedDeep({
      id: existing?.id || `verif-${clinicId}`,
      clinicId,
      ownerId: clinic.ownerId,
      status: nextStatus,
      dentistProfile: existing?.dentistProfile || {
        fullName: clinic.technicalResponsibleName,
        cpfMasked: '***.***.***-**',
        cpfLast2: '',
        cro: clinic.technicalResponsibleCro,
        uf: clinic.technicalResponsibleUf,
        email: clinic.email,
        phone: clinic.phone,
      },
      documents: nextDocs,
      geminiReport: existing?.geminiReport,
      officialCheck: existing?.officialCheck,
      divergencesFound: existing?.divergencesFound ?? [],
      history: [...(existing?.history ?? []), histEntry],
      updatedAt: nowIso,
    });

    const verifRes = await persistVerificationUpdate(nextDossier);
    if (!verifRes.ok) return verifRes;
    const clinicRes = await updateClinicInfo(clinicId, { verificationStatus: nextStatus });
    if (!clinicRes.ok) return clinicRes;
    return { ok: true };
  };

  /**
   * Authenticated private document viewer: NEVER generates or exposes public Storage URLs.
   * Uses Firebase Storage getBlob() (guarded by storage.rules) and returns an ephemeral object URL.
   */
  const getPrivateVerificationDocUrl: AppStoreContextValue['getPrivateVerificationDocUrl'] = async (
    clinicId,
    docItem
  ) => {
    const cached = docPayloads[docItem.id];
    const isAdminViewer = currentUser?.role === 'admin' || currentUser?.email === OWNER_ADMIN_EMAIL;
    if (isAdminViewer) {
      appendAdminLog(
        'VISUALIZAR_DOCUMENTO_PRIVADO',
        'verification_doc',
        docItem.id,
        `Documento privado visualizado (${docItem.label} · clínica ${clinicId}).`
      );
    }

    if (cached) {
      return { ok: true, objectUrl: cached };
    }

    if (!firebaseUser) {
      return { ok: false, error: 'Autenticação necessária para acessar documento privado.' };
    }

    try {
      const storageRef = ref(storage, docItem.storagePath);
      const blob = await getBlob(storageRef);
      const objectUrl = URL.createObjectURL(blob);
      return { ok: true, objectUrl };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Acesso privado negado ou arquivo ausente: ${err.message}`
            : 'Não foi possível abrir o documento privado.',
      };
    }
  };

  const fetchAiCfoCheck = async (
    dossier: VerificationDossier
  ): Promise<{ ok: boolean; data?: CfoAutoCheckResult; error?: string }> => {
    try {
      const resp = await fetch('/api/gemini/verify-cro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: dossier.dentistProfile.fullName,
          cro: dossier.dentistProfile.cro,
          uf: dossier.dentistProfile.uf,
          cpfLast2: dossier.dentistProfile.cpfLast2,
        }),
      });
      const parsed = await safeReadJsonResponse<CfoAutoCheckResult>(resp);
      if (!parsed.ok || !parsed.data) {
        return {
          ok: false,
          error: parsed.error || 'Falha na averiguação automática do CRO.',
        };
      }
      return { ok: true, data: parsed.data };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erro de conexão na averiguação CRO.',
      };
    }
  };

  const executeAutomatedVerification = async (
    clinic: Clinic,
    dossier: VerificationDossier,
    payloadOverrides: Record<string, string> = {}
  ): Promise<{ ok: boolean; report?: GeminiVerificationReport; error?: string }> => {
    const clinicId = clinic.id;
    const nowAnalyzingIso = new Date().toISOString();
    const prevStatus = dossier.status;
    await persistVerificationUpdate({
      ...dossier,
      status: 'em_analise_automatica',
      updatedAt: nowAnalyzingIso,
    });
    await updateClinicInfo(clinicId, { verificationStatus: 'em_analise_automatica' });

    try {
      const hydratedDocs = await Promise.all(
        dossier.documents.slice(0, 6).map(async (d) => {
          let base64Data = payloadOverrides[d.id] || docPayloads[d.id];
          if (!base64Data && firebaseUser && d.storagePath) {
            try {
              const blob = await getBlob(ref(storage, d.storagePath));
              if (blob.size <= 8 * 1024 * 1024) {
                base64Data = await fileToBase64(blob);
                setDocPayloads((prev) => ({ ...prev, [d.id]: base64Data as string }));
              }
            } catch {
              // Keep metadata fallback if storage read fails
            }
          }
          return {
            label: d.label,
            category: d.category,
            mimeType: d.mimeType,
            base64Data,
            textSummary: `Arquivo enviado: ${d.fileName} (${Math.round(d.sizeBytes / 1024)} KB)`,
          };
        })
      );

      // Run Gemini Document Analysis (when docs exist) + Gemini CFO Web Search in parallel
      const [docResult, cfoResult] = await Promise.all([
        hydratedDocs.length > 0
          ? fetch('/api/gemini/analyze-documents', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clinicData: {
                  name: clinic.name,
                  legalName: clinic.legalName,
                  cnpj: clinic.cnpj,
                  email: clinic.email,
                  phone: clinic.phone,
                  technicalResponsibleName: clinic.technicalResponsibleName,
                  technicalResponsibleCro: clinic.technicalResponsibleCro,
                  technicalResponsibleUf: clinic.technicalResponsibleUf,
                },
                dentistData: {
                  fullName: dossier.dentistProfile.fullName,
                  cpfMasked: dossier.dentistProfile.cpfMasked,
                  cro: dossier.dentistProfile.cro,
                  uf: dossier.dentistProfile.uf,
                  email: dossier.dentistProfile.email,
                  phone: dossier.dentistProfile.phone,
                },
                documents: hydratedDocs,
              }),
            })
              .then(async (r) => {
                const parsed = await safeReadJsonResponse<
                  GeminiVerificationReport & { error?: string }
                >(r);
                return {
                  ok: parsed.ok,
                  data: parsed.data ?? { error: parsed.error },
                };
              })
              .catch(() => ({ ok: false, data: { error: 'Falha ao conectar para análise documental.' } }))
          : Promise.resolve(null),
        fetchAiCfoCheck(dossier),
      ]);

      const finishedIso = new Date().toISOString();
      const cfoAutoCheck = cfoResult.ok ? cfoResult.data : undefined;

      if (docResult && !docResult.ok) {
        const fallbackStatus: VerificationStatus = 'aguardando_consulta_oficial';
        const failHist: VerificationHistoryEntry = {
          id: `hist-${Date.now()}`,
          timestamp: finishedIso,
          actorUid: 'system-gemini',
          actorEmail: 'gemini@odontoconnect',
          action: 'ANALISE_IA_INDISPONIVEL',
          fromStatus: 'em_analise_automatica',
          toStatus: fallbackStatus,
          note:
            docResult.data?.error ||
            'Falha ao consultar Gemini; encaminhado para conferência manual (1 a 2 dias úteis).',
        };
        await persistVerificationUpdate({
          ...dossier,
          status: fallbackStatus,
          history: [...dossier.history, failHist],
          updatedAt: finishedIso,
        });
        await updateClinicInfo(clinicId, { verificationStatus: fallbackStatus });
        await refreshGeminiStatus();
        return { ok: false, error: docResult.data?.error || 'Falha na análise documental com Google Gemini.' };
      }

      const report: GeminiVerificationReport = docResult?.data
        ? {
            ...(docResult.data as GeminiVerificationReport),
            ...(cfoAutoCheck ? { cfoAutoCheck } : {}),
          }
        : {
            analyzedAt: finishedIso,
            modelUsed: cfoAutoCheck?.modelUsed || 'gemini-4-hydrogen',
            documentTypeIdentified: 'Aguardando documentos complementares',
            extractedFullName: dossier.dentistProfile.fullName,
            extractedCpf: dossier.dentistProfile.cpfMasked,
            extractedCompanyName: clinic.legalName,
            extractedCnpj: clinic.cnpj,
            extractedRtName: dossier.dentistProfile.fullName,
            extractedCro: dossier.dentistProfile.cro,
            extractedUf: dossier.dentistProfile.uf,
            extractedCategory: 'Cirurgião-Dentista',
            isLegible: false,
            expirationDate: null,
            missingFields: ['Foto ou documento oficial de identificação', 'Certidão CRO'],
            divergences: [],
            confidenceScore: 0,
            analysisResult: 'incomplete',
            requiresManualReview: true,
            manualReviewReason:
              'Cadastro recebido; aguardando conferência documental e validação final em 1 a 2 dias úteis.',
            officialRegistryNote:
              'A IA realiza apenas pré-análise e busca pública auxiliar no CFO; a aprovação final cabe ao administrador.',
            ...(cfoAutoCheck ? { cfoAutoCheck } : {}),
          };

      const identityDivergences = compareDentistIdentity(dossier.dentistProfile, report);
      const mandatoryCheck = hasMandatoryDentistDocuments(dossier.documents);
      const combinedDivergences = Array.from(
        new Set([
          ...(report.divergences ?? []),
          ...identityDivergences,
          ...(cfoAutoCheck?.divergences ?? []),
        ])
      );

      // AI NEVER auto-approves; transitions strictly to triage outcome
      let nextStatus: VerificationStatus = 'aguardando_consulta_oficial';
      if (
        !mandatoryCheck.complete ||
        !report.isLegible ||
        report.analysisResult === 'illegible' ||
        report.analysisResult === 'incomplete'
      ) {
        nextStatus = 'documentacao_pendente';
      } else if (combinedDivergences.length > 0 || report.analysisResult === 'divergent') {
        nextStatus = 'dados_divergentes';
      }

      const histEntry: VerificationHistoryEntry = {
        id: `hist-${Date.now()}`,
        timestamp: finishedIso,
        actorUid: 'system-gemini',
        actorEmail: 'gemini@odontoconnect',
        action: cfoAutoCheck ? 'ANALISE_AUTOMATICA_IA_E_CFO' : 'ANALISE_AUTOMATICA_GEMINI',
        fromStatus: prevStatus,
        toStatus: nextStatus,
        source: `Google Gemini (${report.modelUsed})`,
        note:
          combinedDivergences.length > 0
            ? `Divergências detectadas: ${combinedDivergences.join('; ')}`
            : cfoAutoCheck
              ? `Pré-análise documental (${report.confidenceScore}%) e pesquisa automatizada CFO executadas (${cfoAutoCheck.registrationSituation}). Aguardando validação final (1 a 2 dias úteis).`
              : `Pré-análise concluída (${report.confidenceScore}% confiança). Aguardando consulta oficial no CFO e revisão humana (1 a 2 dias úteis).`,
      };

      await persistVerificationUpdate({
        ...dossier,
        status: nextStatus,
        geminiReport: report,
        divergencesFound: combinedDivergences,
        history: [...dossier.history, histEntry],
        updatedAt: finishedIso,
      });
      await updateClinicInfo(clinicId, { verificationStatus: nextStatus });
      await refreshGeminiStatus();
      return { ok: true, report };
    } catch (err) {
      const errIso = new Date().toISOString();
      await persistVerificationUpdate({
        ...dossier,
        status: 'aguardando_consulta_oficial',
        updatedAt: errIso,
      });
      await updateClinicInfo(clinicId, { verificationStatus: 'aguardando_consulta_oficial' });
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erro de rede ao conectar ao backend Gemini.',
      };
    }
  };

  const runGeminiVerificationAnalysis: AppStoreContextValue['runGeminiVerificationAnalysis'] = async (
    clinicId
  ) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    const dossier = verifications.find((v) => v.clinicId === clinicId);
    if (!clinic || !dossier || dossier.documents.length === 0) {
      return { ok: false, error: 'Envie ao menos um documento antes de iniciar a análise por IA.' };
    }
    return executeAutomatedVerification(clinic, dossier);
  };

  const runAiCroLookup: AppStoreContextValue['runAiCroLookup'] = async (clinicId) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    const dossier = verifications.find((v) => v.clinicId === clinicId);
    if (!clinic || !dossier) {
      return { ok: false, error: 'Dossiê de verificação não encontrado.' };
    }
    const cfoRes = await fetchAiCfoCheck(dossier);
    if (!cfoRes.ok || !cfoRes.data) {
      return { ok: false, error: cfoRes.error || 'Falha ao consultar CFO com IA.' };
    }

    const cfoAutoCheck = cfoRes.data;
    const nowIso = new Date().toISOString();
    const baseReport: GeminiVerificationReport = dossier.geminiReport
      ? { ...dossier.geminiReport, cfoAutoCheck }
      : {
          analyzedAt: nowIso,
          modelUsed: cfoAutoCheck.modelUsed,
          documentTypeIdentified: 'Consulta CRO automatizada',
          extractedFullName: dossier.dentistProfile.fullName,
          extractedCpf: dossier.dentistProfile.cpfMasked,
          extractedCompanyName: clinic.legalName,
          extractedCnpj: clinic.cnpj,
          extractedRtName: dossier.dentistProfile.fullName,
          extractedCro: dossier.dentistProfile.cro,
          extractedUf: dossier.dentistProfile.uf,
          extractedCategory: cfoAutoCheck.observedCategory || 'Cirurgião-Dentista',
          isLegible: dossier.documents.length > 0,
          expirationDate: null,
          missingFields: [],
          divergences: [],
          confidenceScore: 0,
          analysisResult: 'incomplete',
          requiresManualReview: true,
          manualReviewReason: cfoAutoCheck.summary,
          officialRegistryNote:
            'Pesquisa pública auxiliar no CFO realizada por IA; confirmação e aprovação final exclusivas do administrador.',
          cfoAutoCheck,
        };

    const combinedDivergences = Array.from(
      new Set([...(dossier.divergencesFound ?? []), ...cfoAutoCheck.divergences])
    );

    const histEntry: VerificationHistoryEntry = {
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorUid: currentUser?.uid || 'system-gemini',
      actorEmail: currentUser?.email || 'gemini@odontoconnect',
      action: 'AVERIGUACAO_CRO_IA_CFO',
      fromStatus: dossier.status,
      toStatus: dossier.status,
      source: cfoAutoCheck.sourceLabel,
      note: `${cfoAutoCheck.summary} (Situação: ${cfoAutoCheck.registrationSituation})`,
    };

    const nextDossier: VerificationDossier = stripUndefinedDeep({
      ...dossier,
      geminiReport: baseReport,
      divergencesFound: combinedDivergences,
      history: [...dossier.history, histEntry],
      updatedAt: nowIso,
    });

    await persistVerificationUpdate(nextDossier);
    return { ok: true, cfoAutoCheck };
  };

  const updateAppointmentStatusByClinic: AppStoreContextValue['updateAppointmentStatusByClinic'] = async (
    appointmentId,
    status
  ) => {
    const apt = appointments.find((a) => a.id === appointmentId);
    if (!apt) return { ok: false, error: 'Agendamento não encontrado.' };
    const clinic = clinics.find((c) => c.id === apt.clinicId);
    if (!clinic) return { ok: false, error: 'Clínica não encontrada.' };

    const gate = checkClinicFeatureAccess(clinic, plans, 'basicSchedule');
    if (!gate.allowed) return { ok: false, error: gate.reason };

    if (firebaseUser && !clinic.isTest) {
      try {
        trackFirestoreWrite();
        await updateDoc(doc(db, 'appointments', appointmentId), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        return { ok: false, error: formatMutationError(err, `appointments/${appointmentId}`) };
      }
    }

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appointmentId ? { ...a, status, updatedAt: new Date().toISOString() } : a
      )
    );

    const notifType: AppNotification['type'] =
      status === 'confirmed'
        ? 'booking_confirmed'
        : status === 'canceled_clinic'
          ? 'booking_canceled'
          : 'schedule_change';

    const label =
      status === 'confirmed'
        ? 'Consulta confirmada!'
        : status === 'canceled_clinic'
          ? 'Consulta cancelada pela clínica'
          : 'Atendimento concluído';

    pushNotification(
      apt.patientId,
      notifType,
      label,
      `${clinic.name}: agendamento de ${apt.date} às ${apt.timeSlot} atualizado.`
    );
    refreshMetrics();
    return { ok: true };
  };

  const addProfessional: AppStoreContextValue['addProfessional'] = async (clinicId, input) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    if (!clinic) return { ok: false, error: 'Clínica não encontrada.' };
    const currentCount = professionals.filter((p) => p.clinicId === clinicId && p.active).length;

    const limitCheck = checkNumericLimit(clinic, plans, 'maxProfessionals', currentCount);
    if (!limitCheck.allowed) {
      return { ok: false, error: limitCheck.reason };
    }

    const prof: Professional = {
      id: `prof-${Date.now()}`,
      clinicId,
      ownerId: clinic.ownerId,
      name: input.name.trim(),
      cro: input.cro.trim(),
      uf: input.uf.trim().toUpperCase(),
      specialty: input.specialty,
      active: true,
      createdAt: new Date().toISOString(),
    };

    if (firebaseUser && !clinic.isTest) {
      try {
        trackFirestoreWrite();
        await setDoc(
          doc(db, 'professionals', prof.id),
          stripUndefinedDeep({
            ...prof,
            createdAt: serverTimestamp(),
          })
        );
      } catch (err) {
        return { ok: false, error: formatMutationError(err, `professionals/${prof.id}`) };
      }
    }

    setProfessionals((prev) => [...prev, prof]);
    refreshMetrics();
    return { ok: true };
  };

  const addClinicMember: AppStoreContextValue['addClinicMember'] = async (clinicId, input) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    if (!clinic) return { ok: false, error: 'Clínica não encontrada.' };

    const gate = checkClinicFeatureAccess(clinic, plans, 'staffPermissions');
    if (!gate.allowed) {
      return { ok: false, error: gate.reason };
    }

    const currentStaff = clinicMembers.filter((m) => m.clinicId === clinicId && m.active).length;
    const limitCheck = checkNumericLimit(clinic, plans, 'maxStaff', currentStaff);
    if (!limitCheck.allowed) {
      return { ok: false, error: limitCheck.reason };
    }

    const member: ClinicMember = {
      id: `member-${Date.now()}`,
      clinicId,
      ownerId: clinic.ownerId,
      name: input.name.trim(),
      email: input.email.trim(),
      roleLabel: input.roleLabel.trim(),
      permissions: input.permissions,
      active: true,
      createdAt: new Date().toISOString(),
    };

    if (firebaseUser && !clinic.isTest) {
      try {
        trackFirestoreWrite();
        await setDoc(
          doc(db, 'clinic_members', member.id),
          stripUndefinedDeep({
            ...member,
            createdAt: serverTimestamp(),
          })
        );
      } catch (err) {
        return { ok: false, error: formatMutationError(err, `clinic_members/${member.id}`) };
      }
    }

    setClinicMembers((prev) => [...prev, member]);
    refreshMetrics();
    return { ok: true };
  };

  const updateSubscriptionPaymentMethod: AppStoreContextValue['updateSubscriptionPaymentMethod'] = async (
    clinicId,
    paymentMethodType
  ) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    if (!clinic) return { ok: false, error: 'Clínica não encontrada.' };

    const nowIso = new Date().toISOString();
    const unifiedPlan = resolvePlan(plans, 'completo');
    const providerLabel =
      paymentMethodType === 'pix'
        ? 'PIX (Chave será configurada pelo proprietário)'
        : paymentMethodType === 'credit_card'
          ? 'Cartão de Crédito (Gateway será configurado posteriormente — zero dados salvos)'
          : 'A definir (PIX ou Cartão de Crédito)';

    const curr = subscriptions[clinicId];
    const nextSub: Subscription = stripUndefinedDeep({
      clinicId,
      ownerId: clinic.ownerId,
      planId: 'completo',
      status: curr?.status ?? 'active',
      amountBrl: unifiedPlan.priceMonthly,
      renewalDate:
        curr?.renewalDate ??
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      paymentMethodType,
      paymentProvider: providerLabel,
      paymentHistory: curr?.paymentHistory ?? [
        {
          id: `pay-${Date.now()}`,
          date: nowIso.slice(0, 10),
          amountBrl: unifiedPlan.priceMonthly,
          planId: 'completo',
          status: 'paid',
          methodType: paymentMethodType,
          methodLabel: providerLabel,
        },
      ],
      updatedAt: nowIso,
    });

    if (firebaseUser) {
      try {
        trackFirestoreWrite();
        await setDoc(
          doc(db, 'subscriptions', clinicId),
          stripUndefinedDeep({
            ...nextSub,
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (err) {
        return { ok: false, error: formatMutationError(err, `subscriptions/${clinicId}`) };
      }
    }

    setSubscriptions((prev) => ({ ...prev, [clinicId]: nextSub }));
    return { ok: true };
  };

  const adminRecordOfficialCheck: AppStoreContextValue['adminRecordOfficialCheck'] = async (
    clinicId,
    input
  ) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    const dossier = verifications.find((v) => v.clinicId === clinicId);
    if (!clinic || !dossier) {
      return { ok: false, error: 'Dossiê de verificação não encontrado.' };
    }
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.email !== OWNER_ADMIN_EMAIL)) {
      return { ok: false, error: 'Apenas o administrador autorizado pode registrar consulta oficial.' };
    }

    const nowIso = new Date().toISOString();
    const officialDivergences = compareDentistIdentity(
      dossier.dentistProfile,
      dossier.geminiReport,
      {
        observedName: input.observedName,
        observedCro: input.observedCro,
        observedUf: input.observedUf,
        registrationSituation: input.registrationSituation,
      }
    );

    const comparisonOutcome: OfficialRegistryCheck['comparisonOutcome'] =
      input.registrationSituation === 'nao_localizada'
        ? 'not_found'
        : input.registrationSituation === 'consulta_indisponivel'
          ? 'unavailable'
          : officialDivergences.length > 0 || input.registrationSituation === 'irregular_suspensa'
            ? 'divergent'
            : 'match';

    const checkRecord: OfficialRegistryCheck = {
      checkedAt: nowIso,
      checkedByUid: currentUser.uid,
      checkedByEmail: currentUser.email,
      sourceUrl: input.sourceUrl,
      sourceLabel: input.sourceLabel,
      ufConsulted: dossier.dentistProfile.uf,
      observedName: input.observedName.trim(),
      observedCro: input.observedCro.trim(),
      observedUf: input.observedUf.trim().toUpperCase(),
      observedCategory: input.observedCategory.trim() || 'Cirurgião-Dentista',
      registrationSituation: input.registrationSituation,
      comparisonOutcome,
      divergences: officialDivergences,
      notes: input.notes?.trim() || undefined,
    };

    let nextStatus: VerificationStatus = 'em_revisao_humana';
    if (input.registrationSituation === 'nao_localizada') {
      nextStatus = 'inscricao_nao_localizada';
    } else if (input.registrationSituation === 'consulta_indisponivel') {
      nextStatus = 'consulta_indisponivel';
    } else if (
      input.registrationSituation === 'irregular_suspensa' ||
      officialDivergences.length > 0
    ) {
      nextStatus = 'dados_divergentes';
    }

    const histEntry: VerificationHistoryEntry = {
      id: `hist-${Date.now()}`,
      timestamp: nowIso,
      actorUid: currentUser.uid,
      actorEmail: currentUser.email,
      action: 'CONSULTA_OFICIAL_CFO_REGISTRADA',
      fromStatus: dossier.status,
      toStatus: nextStatus,
      source: `${input.sourceLabel} (${input.sourceUrl})`,
      note:
        officialDivergences.length > 0
          ? `Situação: ${input.registrationSituation}. Divergências: ${officialDivergences.join('; ')}`
          : `Consulta oficial registrada (${input.registrationSituation}) para CRO/${input.observedUf || dossier.dentistProfile.uf} ${input.observedCro || dossier.dentistProfile.cro}.`,
    };

    const nextDossier: VerificationDossier = {
      ...dossier,
      status: nextStatus,
      officialCheck: checkRecord,
      divergencesFound: officialDivergences,
      reviewedBy: currentUser.uid,
      history: [...dossier.history, histEntry],
      updatedAt: nowIso,
    };

    await persistVerificationUpdate(nextDossier);
    await updateClinicInfo(clinicId, {
      verificationStatus: nextStatus,
      clinicVerifiedBadge: false,
      rtVerifiedBadge: false,
    });

    appendAdminLog(
      'CFO_OFFICIAL_CHECK',
      'verification',
      clinicId,
      `Consulta CFO (${input.sourceLabel}) registrada para ${dossier.dentistProfile.fullName} (CRO/${dossier.dentistProfile.uf} ${dossier.dentistProfile.cro}) → ${nextStatus}.`
    );

    return { ok: true, nextStatus };
  };

  const adminReviewClinic: AppStoreContextValue['adminReviewClinic'] = async (
    clinicId,
    decision,
    options
  ) => {
    const clinic = clinics.find((c) => c.id === clinicId);
    if (!clinic) return { ok: false, error: 'Clínica não encontrada.' };
    const dossier = verifications.find((v) => v.clinicId === clinicId);

    if (!currentUser || (currentUser.role !== 'admin' && currentUser.email !== OWNER_ADMIN_EMAIL)) {
      return { ok: false, error: 'Apenas o administrador autorizado pode tomar decisões de verificação.' };
    }

    const nowIso = new Date().toISOString();
    const prevStatus = dossier?.status ?? clinic.verificationStatus;
    let nextVerifStatus: VerificationStatus = clinic.verificationStatus;
    let clinicVerifiedBadge = clinic.clinicVerifiedBadge;
    let rtVerifiedBadge = clinic.rtVerifiedBadge;
    let isSuspended = clinic.isSuspended;
    let notifType: AppNotification['type'] = 'admin_notice';
    let notifTitle = 'Atualização da verificação profissional';
    let rejectionReason = dossier?.rejectionReason;
    let approvedBy = dossier?.approvedBy;
    let approvedAt = dossier?.approvedAt;

    if (decision === 'approve') {
      const mandatory = hasMandatoryDentistDocuments(dossier?.documents ?? []);
      if (!mandatory.complete) {
        return {
          ok: false,
          error: `Não é possível aprovar sem documentos obrigatórios (${mandatory.missing.join(', ')}).`,
        };
      }
      if (!dossier?.officialCheck) {
        return {
          ok: false,
          error: 'Registre primeiro a consulta oficial do CFO/CRO antes de aprovar o dentista.',
        };
      }
      if (dossier.officialCheck.registrationSituation !== 'ativa') {
        return {
          ok: false,
          error: 'Aprovação bloqueada: a consulta oficial não indicou inscrição profissional ativa.',
        };
      }

      nextVerifStatus = 'aprovado';
      clinicVerifiedBadge = options?.clinicBadge ?? true;
      rtVerifiedBadge = options?.rtBadge ?? true;
      isSuspended = false;
      rejectionReason = '';
      approvedBy = currentUser.uid;
      approvedAt = nowIso;
      notifType = 'clinic_approved';
      notifTitle = 'Verificação profissional aprovada!';
    } else if (decision === 'reject') {
      if (!options?.note?.trim()) {
        return { ok: false, error: 'Informe o motivo da reprovação antes de confirmar.' };
      }
      nextVerifStatus = 'reprovado';
      clinicVerifiedBadge = false;
      rtVerifiedBadge = false;
      rejectionReason = options.note.trim();
      notifType = 'clinic_rejected';
      notifTitle = 'Verificação profissional reprovada';
    } else if (decision === 'request_correction') {
      nextVerifStatus = options?.markDivergent ? 'dados_divergentes' : 'documentacao_pendente';
      clinicVerifiedBadge = false;
      rtVerifiedBadge = false;
      notifType = 'docs_requested';
      notifTitle = 'Correção de documentação solicitada';
    } else if (decision === 'reopen') {
      nextVerifStatus = 'em_revisao_humana';
      clinicVerifiedBadge = false;
      rtVerifiedBadge = false;
      notifType = 'admin_notice';
      notifTitle = 'Análise de verificação reaberta';
    } else if (decision === 'suspend') {
      isSuspended = true;
      clinicVerifiedBadge = false;
      rtVerifiedBadge = false;
      notifTitle = 'Clínica suspensa pela administração';
    } else if (decision === 'reactivate') {
      isSuspended = false;
      notifTitle = 'Clínica reativada pela administração';
    }

    const clinicRes = await updateClinicInfo(clinicId, {
      verificationStatus: nextVerifStatus,
      clinicVerifiedBadge,
      rtVerifiedBadge,
      isSuspended,
    });
    if (!clinicRes.ok) return clinicRes;

    if (dossier) {
      const histEntry: VerificationHistoryEntry = {
        id: `hist-${Date.now()}`,
        timestamp: nowIso,
        actorUid: currentUser.uid,
        actorEmail: currentUser.email,
        action: `DECISAO_ADMIN_${decision.toUpperCase()}`,
        fromStatus: prevStatus,
        toStatus: nextVerifStatus,
        note: options?.note?.trim() || `Ação administrativa: ${decision}`,
      };
      const verifRes = await persistVerificationUpdate(
        stripUndefinedDeep({
          ...dossier,
          status: nextVerifStatus,
          rejectionReason,
          adminNote: options?.note?.trim() || dossier.adminNote,
          reviewedBy: currentUser.uid,
          approvedBy,
          approvedAt,
          history: [...dossier.history, histEntry],
          updatedAt: nowIso,
        })
      );
      if (!verifRes.ok) return verifRes;
    }

    pushNotification(
      clinic.ownerId,
      notifType,
      notifTitle,
      options?.note?.trim() || `Status atualizado para "${nextVerifStatus}" em ${clinic.name}.`
    );

    appendAdminLog(
      `DENTIST_${decision.toUpperCase()}`,
      'clinic',
      clinicId,
      `${decision} para ${clinic.name} (CRO/${clinic.technicalResponsibleUf} ${clinic.technicalResponsibleCro})${options?.note ? ` — ${options.note}` : ''}`
    );

    return { ok: true };
  };

  const adminUpdatePlan: AppStoreContextValue['adminUpdatePlan'] = async (planId, updated) => {
    const nextPlan: PlanConfig = { ...updated, updatedAt: new Date().toISOString() };
    setPlans((prev) => ({
      ...prev,
      completo: { ...nextPlan, id: 'completo' },
      [planId]: nextPlan,
    }));

    if (firebaseUser) {
      try {
        trackFirestoreWrite();
        await setDoc(doc(db, 'plans', 'completo'), {
          ...nextPlan,
          id: 'completo',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore if transient
      }
    }

    appendAdminLog(
      'UPDATE_PLAN',
      'plan',
      'completo',
      `Plano Único atualizado: R$ ${nextPlan.priceMonthly.toFixed(2)}, prof=${nextPlan.maxProfessionals}, staff=${nextPlan.maxStaff}, fotos=${nextPlan.maxPhotos}.`
    );
  };

  const adminUpdateAdSettings: AppStoreContextValue['adminUpdateAdSettings'] = async (
    settings,
    clinicSponsorFlags
  ) => {
    setAdSettings(settings);
    if (clinicSponsorFlags) {
      for (const [cid, flags] of Object.entries(clinicSponsorFlags)) {
        await updateClinicInfo(cid, {
          isSponsored: flags.isSponsored,
          isFeatured: flags.isFeatured,
        });
      }
    }
    appendAdminLog(
      'UPDATE_AD_SETTINGS',
      'advertising',
      'global',
      `Publicidade atualizada: máx. ${settings.maxSponsoredPositions} posições, rodízio ${settings.rotationIntervalSeconds}s.`
    );
  };

  const updateGeminiConfig: AppStoreContextValue['updateGeminiConfig'] = async (payload) => {
    try {
      const resp = await fetch('/api/gemini/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const parsed = await safeReadJsonResponse<{
        enabled?: boolean;
        selectedModel?: string;
        error?: string;
      }>(resp);
      if (!parsed.ok || !parsed.data) {
        return { ok: false, error: parsed.error || 'Erro ao atualizar configuração Gemini.' };
      }
      await refreshGeminiStatus();
      appendAdminLog(
        'UPDATE_GEMINI_CONFIG',
        'integration',
        'gemini',
        `Configuração Gemini: modelo=${parsed.data.selectedModel}, ativo=${String(parsed.data.enabled)}.`
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erro de rede' };
    }
  };

  const testGeminiConnection: AppStoreContextValue['testGeminiConnection'] = async () => {
    try {
      const resp = await fetch('/api/gemini/test-connection', { method: 'POST' });
      const parsed = await safeReadJsonResponse<{
        latencyMs?: number;
        reply?: string;
        error?: string;
      }>(resp);
      await refreshGeminiStatus();
      if (!parsed.ok || !parsed.data) {
        return { ok: false, error: parsed.error || 'Erro ao testar conexão com Gemini.' };
      }
      return { ok: true, latencyMs: parsed.data.latencyMs, reply: parsed.data.reply };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erro ao testar conexão' };
    }
  };

  const value: AppStoreContextValue = {
    authReady,
    firebaseUser,
    currentUser,
    activeArea,
    setActiveArea,
    patientTab,
    setPatientTab,
    clinicTab,
    setClinicTab,
    signInWithGoogle,
    signOutUser,
    plans,
    clinics,
    visibleClinicsForPatients,
    professionals,
    clinicMembers,
    appointments,
    subscriptions,
    reviews,
    verifications,
    notifications,
    adminLogs,
    waitlist,
    adSettings,
    geminiStatus,
    loadingData,
    connectionError,
    bookAppointment,
    cancelAppointmentByPatient,
    submitReview,
    joinWaitlist,
    updateNotificationPrefs,
    requestAccountDeletionLgpd,
    markNotificationRead,
    trackClinicMetric,
    registerNewClinic,
    updateClinicInfo,
    uploadClinicPhoto,
    updateDentistVerificationProfile,
    uploadVerificationDocument,
    getPrivateVerificationDocUrl,
    runGeminiVerificationAnalysis,
    runAiCroLookup,
    updateAppointmentStatusByClinic,
    addProfessional,
    addClinicMember,
    updateSubscriptionPaymentMethod,
    adminRecordOfficialCheck,
    adminReviewClinic,
    adminUpdatePlan,
    adminUpdateAdSettings,
    refreshGeminiStatus,
    updateGeminiConfig,
    testGeminiConnection,
    usageSnapshot,
    refreshMetrics,
  };

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore() {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppStoreProvider');
  return ctx;
}
