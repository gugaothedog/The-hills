import React, { useState } from 'react';
import { Building2, CalendarCheck, MapPin, ShieldCheck, User } from 'lucide-react';
import { useAppStore } from '../services/store';
import { BrandLogo, ToothIcon } from './BrandLogo';

export function LoginScreen() {
  const { signInWithGoogle } = useAppStore();

  const [busyRole, setBusyRole] = useState<'patient' | 'clinic_owner' | 'admin' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleLogin = async (role: 'patient' | 'clinic_owner' | 'admin') => {
    setErrorMsg(null);
    setBusyRole(role);
    try {
      await signInWithGoogle(role);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível iniciar o login com Google. Tente novamente.'
      );
    } finally {
      setBusyRole(null);
    }
  };

  return (
    <div className="min-h-dvh bg-gradient-to-b from-blue-50/80 via-white to-slate-50 flex flex-col justify-between px-4 py-3 sm:py-6 safe-top safe-bottom">
      <div className="max-w-3xl w-full mx-auto my-auto space-y-3 sm:space-y-5">
        {/* Compact Brand Intro */}
        <div className="text-center space-y-1.5 sm:space-y-2.5">
          <div className="flex justify-center">
            <BrandLogo size="md" />
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
            Como você deseja acessar?
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-lg mx-auto leading-snug">
            Escolha seu perfil para buscar clínicas próximas ou gerenciar sua clínica odontológica.
          </p>
        </div>

        {errorMsg && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-2.5 text-xs text-center">
            {errorMsg}
          </div>
        )}

        {/* Two Primary Role Cards — sized to fit comfortably in 1 viewport without scrolling */}
        <div className="grid sm:grid-cols-2 gap-3 sm:gap-4">
          {/* Option 1: Paciente */}
          <div className="bg-white border border-slate-200 hover:border-blue-300 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3 sm:gap-4 transition-colors">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                    Sou Paciente
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-500">
                    Agendamento gratuito e rápido
                  </p>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-snug">
                Encontre dentistas e clínicas por proximidade, compare avaliações e agende horários online.
              </p>
              <div className="hidden sm:flex flex-col gap-1 text-xs text-slate-600 pt-0.5">
                <span className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  Busca por GPS, bairro e mapa
                </span>
                <span className="flex items-center gap-2">
                  <CalendarCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  Confirmação direta e lembretes
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={busyRole !== null}
              onClick={() => void handleGoogleLogin('patient')}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl sm:rounded-2xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold transition-colors disabled:opacity-60"
            >
              {busyRole === 'patient' ? 'Conectando...' : 'Entrar como Paciente'}
            </button>
          </div>

          {/* Option 2: Dentista / Clínica */}
          <div className="bg-white border border-slate-200 hover:border-sky-300 rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-3 sm:gap-4 transition-colors">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                    Sou Dentista / Clínica
                  </h2>
                  <p className="text-[11px] sm:text-xs font-semibold text-blue-700">
                    Plano único R$ 49,99/mês
                  </p>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-snug">
                Organize sua agenda semanal, equipe e receba pacientes com verificação profissional CRO.
              </p>
              <div className="hidden sm:flex flex-col gap-1 text-xs text-slate-600 pt-0.5">
                <span className="flex items-center gap-2">
                  <CalendarCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  Todos os recursos inclusos no plano único
                </span>
                <span className="flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  Verificação documental e consulta CRO
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={busyRole !== null}
              onClick={() => void handleGoogleLogin('clinic_owner')}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl sm:rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition-colors disabled:opacity-60"
            >
              {busyRole === 'clinic_owner' ? 'Conectando...' : 'Entrar como Dentista / Clínica'}
            </button>
          </div>
        </div>

        {/* Compact LGPD & CRO badge strip */}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
            Protegido pela LGPD
          </span>
          <span className="inline-flex items-center gap-1">
            <ToothIcon className="w-3.5 h-3.5 text-blue-600" />
            Conferência cadastral CRO
          </span>
        </div>
      </div>

      {/* Discreet Owner-Only Footer Link */}
      <footer className="text-center pt-2">
        <button
          type="button"
          disabled={busyRole !== null}
          onClick={() => void handleGoogleLogin('admin')}
          className="min-h-[36px] px-3 text-[11px] text-slate-500 hover:text-slate-700 underline underline-offset-2"
        >
          Acesso do proprietário
        </button>
      </footer>
    </div>
  );
}
