import React, { useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  CalendarCheck,
  CreditCard,
  FileCheck2,
  Home,
  LogOut,
  Search,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { AdminArea } from './components/AdminArea';
import { BrandLogo } from './components/BrandLogo';
import { ClinicArea } from './components/ClinicArea';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { PatientArea } from './components/PatientArea';
import { resolveOwnerPrimaryClinic } from './domain/clinicWorkspace';
import {
  AppStoreProvider,
  useAppStore,
  type ClinicTab,
  type PatientTab,
} from './services/store';

function AppShell() {
  const {
    authReady,
    currentUser,
    activeArea,
    setActiveArea,
    patientTab,
    setPatientTab,
    clinicTab,
    setClinicTab,
    clinics,
    appointments,
    notifications,
    signOutUser,
  } = useAppStore();

  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Scroll to top cleanly when switching mobile/desktop tabs or portals
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [patientTab, clinicTab, activeArea]);

  // Wait briefly during initial Firebase Auth check
  if (!authReady && !currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <BrandLogo size="lg" showTagline />
      </div>
    );
  }

  // Always show initial Login Screen when unauthenticated
  if (!currentUser) {
    return <LoginScreen />;
  }

  const isOwnerAdmin =
    currentUser.role === 'admin' ||
    currentUser.email?.toLowerCase() === 'luizgustavo14102010@gmail.com';
  const primaryClinic = resolveOwnerPrimaryClinic(clinics, currentUser);
  const hasApprovedClinic = Boolean(
    primaryClinic && primaryClinic.verificationStatus === 'aprovado'
  );

  const myAppointmentsCount = appointments.filter(
    (a) => a.patientId === currentUser.uid
  ).length;
  const unreadNotifCount = notifications.filter(
    (n) => n.recipientId === currentUser.uid && !n.read
  ).length;

  const patientNavItems: Array<{
    id: PatientTab;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'inicio', label: 'Início', mobileLabel: 'Início', icon: Home },
    { id: 'buscar', label: 'Pesquisa', mobileLabel: 'Pesquisa', icon: Search },
    {
      id: 'agendamentos',
      label: 'Agendamentos',
      mobileLabel: 'Agenda',
      icon: CalendarCheck,
      badge: myAppointmentsCount > 0 ? myAppointmentsCount : undefined,
    },
    {
      id: 'perfil',
      label: 'Conta',
      mobileLabel: 'Conta',
      icon: User,
      badge: unreadNotifCount > 0 ? unreadNotifCount : undefined,
    },
  ];

  const clinicNavItems: Array<{
    id: ClinicTab;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'agenda', label: 'Agenda', mobileLabel: 'Agenda', icon: Calendar },
    { id: 'equipe', label: 'Equipe', mobileLabel: 'Equipe', icon: Users },
    { id: 'perfil', label: 'Perfil e Fotos', mobileLabel: 'Perfil', icon: Building2 },
    { id: 'verificacao', label: 'Verificação', mobileLabel: 'Documento', icon: FileCheck2 },
    { id: 'plano', label: 'Assinatura', mobileLabel: 'Plano', icon: CreditCard },
  ];

  const effectiveArea =
    activeArea === 'admin' && !isOwnerAdmin
      ? currentUser.role === 'clinic_owner' || currentUser.role === 'clinic_member'
        ? 'clinic'
        : 'patient'
      : activeArea;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Clean Top Bar with Tooth Logo, Role-Scoped Navigation, and Sign Out */}
      <header className="sticky top-0 z-40 bg-white md:bg-white/95 md:backdrop-blur-md border-b border-slate-200 safe-top">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
          <button
            type="button"
            onClick={() => {
              if (effectiveArea === 'patient') setPatientTab('inicio');
              if (effectiveArea === 'clinic') setClinicTab('agenda');
            }}
            className="shrink-0 focus:outline-none"
            aria-label="OdontoConnect início"
          >
            <BrandLogo size="sm" />
          </button>

          {/* Desktop Single-Line Navigation (Role-scoped; never exposes Admin to patients/dentists) */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Navegação principal">
            {effectiveArea === 'patient' &&
              patientNavItems.map((item) => {
                const active = patientTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPatientTab(item.id)}
                    className={`text-sm font-semibold whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                      active
                        ? 'text-blue-700 border-blue-700'
                        : 'text-slate-600 border-transparent hover:text-slate-900'
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.badge !== undefined && (
                      <span
                        className={`text-[11px] px-1.5 py-0.5 rounded-md tabular-nums ${
                          item.id === 'perfil'
                            ? 'bg-amber-500 text-white'
                            : active
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

            {effectiveArea === 'clinic' &&
              hasApprovedClinic &&
              clinicNavItems.map((item) => {
                const active = clinicTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setClinicTab(item.id)}
                    className={`text-sm font-semibold whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                      active
                        ? 'text-blue-700 border-blue-700'
                        : 'text-slate-600 border-transparent hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}

            {effectiveArea === 'admin' && isOwnerAdmin && (
              <span className="text-sm font-bold text-blue-800">
                Painel Administrativo
              </span>
            )}
          </nav>

          {/* User Info, Owner Portal Quick-Switch (only for owner email), & Sign Out */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isOwnerAdmin && (
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setActiveArea('patient')}
                  className={`min-h-[32px] px-2 sm:px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    effectiveArea === 'patient'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="sm:hidden">Pac</span>
                  <span className="hidden sm:inline">Paciente</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveArea('clinic')}
                  className={`min-h-[32px] px-2 sm:px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    effectiveArea === 'clinic'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="sm:hidden">Dent</span>
                  <span className="hidden sm:inline">Dentista</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveArea('admin')}
                  className={`min-h-[32px] px-2 sm:px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                    effectiveArea === 'admin'
                      ? 'bg-blue-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3 hidden sm:inline" />
                  <span>Adm</span>
                </button>
              </div>
            )}
            <span className="hidden sm:inline text-xs font-medium text-slate-600 max-w-[140px] truncate">
              {currentUser.name}
            </span>
            <button
              type="button"
              onClick={() => void signOutUser()}
              aria-label="Sair da conta"
              className="min-h-[36px] sm:min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-6">
        {effectiveArea === 'patient' && <PatientArea />}
        {effectiveArea === 'clinic' && <ClinicArea />}
        {effectiveArea === 'admin' && isOwnerAdmin && <AdminArea />}
      </main>

      {/* Native-Style Mobile Bottom Navigation (Android & iOS Thumb Zone, Role-Scoped, No Admin) */}
      {effectiveArea === 'patient' && (
        <nav
          aria-label="Navegação do paciente"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 grid grid-cols-4 safe-bottom"
        >
          {patientNavItems.map((item) => {
            const Icon = item.icon;
            const active = patientTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPatientTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[56px] py-1.5 ${
                  active ? 'text-blue-700 font-semibold' : 'text-slate-500'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {item.badge !== undefined && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 text-[10px] font-bold px-1 rounded-full leading-tight tabular-nums ${
                        item.id === 'perfil'
                          ? 'bg-amber-500 text-white'
                          : 'bg-blue-700 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[11px] leading-none">{item.mobileLabel}</span>
              </button>
            );
          })}
        </nav>
      )}

      {effectiveArea === 'clinic' && hasApprovedClinic && (
        <nav
          aria-label="Navegação da clínica"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 grid grid-cols-5 safe-bottom"
        >
          {clinicNavItems.map((item) => {
            const Icon = item.icon;
            const active = clinicTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setClinicTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[56px] py-1.5 ${
                  active ? 'text-blue-700 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-none">{item.mobileLabel}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppStoreProvider>
        <AppShell />
      </AppStoreProvider>
    </ErrorBoundary>
  );
}
