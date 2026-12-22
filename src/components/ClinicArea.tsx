import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CreditCard,
  FileCheck2,
  Loader2,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { resolveOwnerPrimaryClinic } from '../domain/clinicWorkspace';
import {
  getVerificationStatusMeta,
  isProfessionalApproved,
} from '../domain/dentistVerification';
import { resolvePlan, UNIFIED_PLAN } from '../domain/plans';
import type { Clinic, VerificationDocItem } from '../domain/types';
import { useAppStore, type ClinicTab } from '../services/store';
import { ClinicAgendaPage } from './clinic/ClinicAgendaPage';
import { ClinicOnboardingWizard } from './clinic/ClinicOnboardingWizard';
import { ClinicPendingVerificationView } from './clinic/ClinicPendingVerificationView';
import { ClinicPlanPage } from './clinic/ClinicPlanPage';
import { ClinicProfilePage } from './clinic/ClinicProfilePage';
import { ClinicTeamPage } from './clinic/ClinicTeamPage';
import { ClinicVerificationPage } from './clinic/ClinicVerificationPage';

const PAGE_ITEMS: Array<{
  id: ClinicTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'agenda', label: 'Agenda', icon: Calendar },
  { id: 'equipe', label: 'Equipe', icon: Users },
  { id: 'perfil', label: 'Perfil', icon: Building2 },
  { id: 'verificacao', label: 'Documento', icon: FileCheck2 },
  { id: 'plano', label: 'Plano', icon: CreditCard },
];

export function ClinicArea() {
  const {
    currentUser,
    clinics,
    plans,
    professionals,
    clinicMembers,
    appointments,
    subscriptions,
    verifications,
    waitlist,
    clinicTab,
    setClinicTab,
    loadingData,
    signInWithGoogle,
    registerNewClinic,
    updateClinicInfo,
    uploadClinicPhoto,
    updateDentistVerificationProfile,
    uploadVerificationDocument,
    getPrivateVerificationDocUrl,
    runGeminiVerificationAnalysis,
    updateAppointmentStatusByClinic,
    addProfessional,
    addClinicMember,
    updateSubscriptionPaymentMethod,
    signOutUser,
  } = useAppStore();

  const myClinic: Clinic | undefined = useMemo(
    () => resolveOwnerPrimaryClinic(clinics, currentUser),
    [clinics, currentUser]
  );

  const unifiedPlan = resolvePlan(plans, 'completo') || UNIFIED_PLAN;
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [docPreview, setDocPreview] = useState<{
    label: string;
    fileName: string;
    mimeType: string;
    objectUrl: string;
  } | null>(null);

  const notifyFeedback = (type: 'ok' | 'err', text: string) => {
    setActionFeedback({ type, text });
  };

  const closeDocPreview = () => {
    if (docPreview?.objectUrl.startsWith('blob:')) {
      URL.revokeObjectURL(docPreview.objectUrl);
    }
    setDocPreview(null);
  };

  const dossier = useMemo(
    () => (myClinic ? verifications.find((v) => v.clinicId === myClinic.id) : undefined),
    [myClinic, verifications]
  );

  if (!currentUser) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-lg mx-auto my-8 space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
          <Building2 className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Área do Dentista / Clínica</h1>
        <p className="text-sm text-slate-600">
          Faça login com sua conta Google para gerenciar sua clínica, equipe, documentos e agenda.
        </p>
        <button
          type="button"
          onClick={() => void signInWithGoogle('clinic_owner')}
          className="px-6 py-3 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
        >
          Entrar como Dentista / Clínica
        </button>
      </div>
    );
  }

  if (!myClinic && loadingData) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto my-8 space-y-3">
        <Loader2 className="w-6 h-6 text-blue-700 animate-spin mx-auto" />
        <p className="text-sm font-semibold text-slate-800">Carregando painel da clínica...</p>
      </div>
    );
  }

  if (!myClinic) {
    return (
      <ClinicOnboardingWizard
        defaultEmail={currentUser.email || ''}
        unifiedPlan={unifiedPlan}
        onRegisterClinic={registerNewClinic}
        onSuccessRedirect={() => setClinicTab('verificacao')}
      />
    );
  }

  const statusMeta = getVerificationStatusMeta(myClinic.verificationStatus);
  const isApprovedProf = isProfessionalApproved(myClinic.verificationStatus);

  if (!isApprovedProf) {
    return (
      <div className="space-y-4 pb-10">
        {actionFeedback && (
          <div
            className={`max-w-2xl mx-auto rounded-xl px-4 py-2.5 text-xs border flex items-center justify-between gap-2 ${
              actionFeedback.type === 'err'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <span>{actionFeedback.text}</span>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              className="p-1 text-slate-500 hover:text-slate-900"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <ClinicPendingVerificationView
          clinic={myClinic}
          dossier={dossier}
          onUploadDoc={(category, label, file, base64Preview) =>
            uploadVerificationDocument(myClinic.id, category, label, file, base64Preview)
          }
          onRunGeminiAnalysis={() => runGeminiVerificationAnalysis(myClinic.id)}
          onSignOut={signOutUser}
          onFeedback={notifyFeedback}
        />
      </div>
    );
  }

  const currentSub = subscriptions[myClinic.id];
  const clinicAppointments = appointments.filter((a) => a.clinicId === myClinic.id);
  const clinicProfs = professionals.filter((p) => p.clinicId === myClinic.id && p.active);
  const clinicStaff = clinicMembers.filter((m) => m.clinicId === myClinic.id && m.active);
  const clinicWaitlist = waitlist.filter((w) => w.clinicId === myClinic.id);

  const handleExportCsv = () => {
    const headers = ['ID', 'Data', 'Horario', 'Paciente', 'Especialidade', 'Profissional', 'Status'];
    const rows = clinicAppointments.map((a) =>
      [a.id, a.date, a.timeSlot, a.patientName, a.specialty, a.professionalName || '-', a.status].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `relatorio-${myClinic.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenPrivateDoc = async (docItem: VerificationDocItem) => {
    const res = await getPrivateVerificationDocUrl(myClinic.id, docItem);
    if (!res.ok || !res.objectUrl) {
      notifyFeedback('err', res.error || 'Não foi possível carregar o documento privado.');
      return;
    }
    setDocPreview({
      label: docItem.label,
      fileName: docItem.fileName,
      mimeType: docItem.mimeType,
      objectUrl: res.objectUrl,
    });
  };

  const currentPageIndex = Math.max(
    0,
    PAGE_ITEMS.findIndex((p) => p.id === clinicTab)
  );

  return (
    <div className="space-y-4 pb-20 md:pb-6">
      {/* Compact Single-Row Clinic Context Header */}
      <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {myClinic.name}
            </h1>
            {isApprovedProf && myClinic.clinicVerifiedBadge ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                <ShieldCheck className="w-3.5 h-3.5" />
                Autorizada
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setClinicTab('verificacao')}
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </button>
            )}
          </div>
          <p className="text-xs text-slate-600 truncate mt-0.5">
            {dossier?.dentistProfile.fullName || myClinic.technicalResponsibleName} · CRO/
            {dossier?.dentistProfile.uf || myClinic.technicalResponsibleUf}{' '}
            {dossier?.dentistProfile.cro || myClinic.technicalResponsibleCro} · {myClinic.neighborhood},{' '}
            {myClinic.city}
          </p>
        </div>

        {/* Discrete Paged Workspace Switcher (Desktop; Mobile uses bottom nav) */}
        <div className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto shrink-0">
          {PAGE_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const active = clinicTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setClinicTab(item.id)}
                className={`min-h-[34px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                <span className="hidden lg:inline text-[10px] opacity-60 tabular-nums">
                  {idx + 1}/{PAGE_ITEMS.length}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Blocking Banner ONLY when verification is not approved */}
      {!isApprovedProf && (
        <div
          className={`rounded-2xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
            ['reprovado', 'dados_divergentes', 'inscricao_nao_localizada'].includes(
              myClinic.verificationStatus
            )
              ? 'bg-rose-50 border-rose-200 text-rose-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Verificação ({statusMeta.label}):</strong> {statusMeta.description}
              {dossier?.rejectionReason && (
                <span className="block font-semibold mt-0.5">
                  Motivo: {dossier.rejectionReason}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setClinicTab('verificacao')}
            className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 whitespace-nowrap self-start sm:self-center"
          >
            Abrir Documento
          </button>
        </div>
      )}

      {/* Action Feedback Banner */}
      {actionFeedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs border flex items-center justify-between gap-2 ${
            actionFeedback.type === 'err'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span>{actionFeedback.text}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="p-1 text-slate-500 hover:text-slate-900"
            aria-label="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Discrete Page Content (no stacked vertical sections) */}
      {clinicTab === 'agenda' && (
        <ClinicAgendaPage
          clinic={myClinic}
          appointments={clinicAppointments}
          professionals={clinicProfs}
          onUpdateAppointmentStatus={updateAppointmentStatusByClinic}
          onSaveSchedule={(scheduleConfig) =>
            updateClinicInfo(myClinic.id, { scheduleConfig })
          }
          onFeedback={notifyFeedback}
        />
      )}

      {clinicTab === 'equipe' && (
        <ClinicTeamPage
          professionals={clinicProfs}
          staff={clinicStaff}
          waitlist={clinicWaitlist}
          plan={unifiedPlan}
          onAddProfessional={(input) => addProfessional(myClinic.id, input)}
          onAddStaff={(input) => addClinicMember(myClinic.id, input)}
          onFeedback={notifyFeedback}
        />
      )}

      {clinicTab === 'perfil' && (
        <ClinicProfilePage
          clinic={myClinic}
          plan={unifiedPlan}
          appointmentsCount={clinicAppointments.length}
          isApprovedProf={isApprovedProf}
          onUpdateInfo={(patch) => updateClinicInfo(myClinic.id, patch)}
          onUploadPhoto={(file) => uploadClinicPhoto(myClinic.id, file)}
          onExportCsv={handleExportCsv}
          onFeedback={notifyFeedback}
        />
      )}

      {clinicTab === 'verificacao' && (
        <ClinicVerificationPage
          clinic={myClinic}
          dossier={dossier}
          onUpdateProfile={(input) => updateDentistVerificationProfile(myClinic.id, input)}
          onUploadDoc={(category, label, file, base64Preview) =>
            uploadVerificationDocument(myClinic.id, category, label, file, base64Preview)
          }
          onOpenPrivateDoc={handleOpenPrivateDoc}
          onRunGeminiAnalysis={() => runGeminiVerificationAnalysis(myClinic.id)}
          onFeedback={notifyFeedback}
        />
      )}

      {clinicTab === 'plano' && (
        <ClinicPlanPage
          plan={unifiedPlan}
          subscription={currentSub}
          onUpdatePaymentMethod={(method) => updateSubscriptionPaymentMethod(myClinic.id, method)}
          onFeedback={notifyFeedback}
        />
      )}

      {/* Subtle Bottom Page Stepper for Quick Sideways Navigation */}
      <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
        <button
          type="button"
          disabled={currentPageIndex === 0}
          onClick={() => setClinicTab(PAGE_ITEMS[Math.max(0, currentPageIndex - 1)].id)}
          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40"
        >
          ← Página anterior
        </button>
        <span className="tabular-nums font-medium">
          Página {currentPageIndex + 1} de {PAGE_ITEMS.length} · {PAGE_ITEMS[currentPageIndex].label}
        </span>
        <button
          type="button"
          disabled={currentPageIndex >= PAGE_ITEMS.length - 1}
          onClick={() =>
            setClinicTab(PAGE_ITEMS[Math.min(PAGE_ITEMS.length - 1, currentPageIndex + 1)].id)
          }
          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40"
        >
          Próxima página →
        </button>
      </div>

      {/* Authenticated Private Document Viewer Modal */}
      {docPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 md:backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">{docPreview.label}</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {docPreview.fileName} · Acesso privado autenticado
                </div>
              </div>
              <button
                type="button"
                onClick={closeDocPreview}
                className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1 bg-slate-50 flex items-center justify-center">
              {docPreview.mimeType.includes('pdf') ? (
                <iframe
                  title={docPreview.label}
                  src={docPreview.objectUrl}
                  className="w-full h-[65vh] rounded-xl border border-slate-200 bg-white"
                />
              ) : (
                <img
                  src={docPreview.objectUrl}
                  alt={docPreview.label}
                  className="max-h-[65vh] max-w-full rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
