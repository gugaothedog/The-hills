import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Ban,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Cpu,
  CreditCard,
  Database,
  ExternalLink,
  Eye,
  FileText,
  History,
  Layers,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  X,
  XCircle,
} from 'lucide-react';
import {
  CFO_OFFICIAL_URLS,
  getVerificationStatusMeta,
  hasMandatoryDentistDocuments,
} from '../domain/dentistVerification';
import { resolvePlan, UNIFIED_PLAN } from '../domain/plans';
import type {
  OfficialRegistryCheck,
  PlanConfig,
  VerificationDocItem,
  VerificationStatus,
} from '../domain/types';
import { formatTimestampShort } from '../utils/firestoreSanitize';
import { useAppStore } from '../services/store';

type AdminTab = 'overview' | 'clinics' | 'plans' | 'ads' | 'gemini';

const PENDING_STATUSES: VerificationStatus[] = [
  'nao_verificado',
  'aguardando_documentos',
  'documentos_recebidos',
  'em_analise_automatica',
  'aguardando_consulta_oficial',
  'em_revisao_humana',
];

const ISSUE_STATUSES: VerificationStatus[] = [
  'dados_divergentes',
  'inscricao_nao_localizada',
  'consulta_indisponivel',
  'documentacao_pendente',
];

export function AdminArea() {
  const {
    currentUser,
    clinics,
    plans,
    subscriptions,
    verifications,
    appointments,
    adminLogs,
    adSettings,
    geminiStatus,
    usageSnapshot,
    refreshMetrics,
    getPrivateVerificationDocUrl,
    adminRecordOfficialCheck,
    adminReviewClinic,
    adminUpdatePlan,
    adminUpdateAdSettings,
    updateGeminiConfig,
    testGeminiConnection,
    runAiCroLookup,
    signInWithGoogle,
  } = useAppStore();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [selectedClinicId, setSelectedClinicId] = useState<string | null>(clinics[0]?.id ?? null);
  const [clinicSearch, setClinicSearch] = useState('');
  const [clinicFilter, setClinicFilter] = useState<
    'all' | 'approved' | 'pending' | 'issues' | 'rejected' | 'suspended'
  >('all');
  const [adminNote, setAdminNote] = useState('');
  const [grantClinicBadge, setGrantClinicBadge] = useState(true);
  const [grantRtBadge, setGrantRtBadge] = useState(true);
  const [markDivergentOnCorrection, setMarkDivergentOnCorrection] = useState(false);
  const [adminMsg, setAdminMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Assisted Official CFO Lookup Form State
  const [cfoSourceUrl, setCfoSourceUrl] = useState<string>(CFO_OFFICIAL_URLS.portalNacional);
  const [cfoObservedName, setCfoObservedName] = useState('');
  const [cfoObservedCro, setCfoObservedCro] = useState('');
  const [cfoObservedUf, setCfoObservedUf] = useState('');
  const [cfoObservedCategory, setCfoObservedCategory] = useState('Cirurgião-Dentista');
  const [cfoSituation, setCfoSituation] =
    useState<OfficialRegistryCheck['registrationSituation']>('ativa');
  const [cfoNotes, setCfoNotes] = useState('');
  const [cfoSaving, setCfoSaving] = useState(false);
  const [aiCroBusy, setAiCroBusy] = useState(false);

  // Private Document Modal
  const [docPreview, setDocPreview] = useState<{
    label: string;
    fileName: string;
    mimeType: string;
    objectUrl: string;
  } | null>(null);

  const closeDocPreview = () => {
    if (docPreview?.objectUrl.startsWith('blob:')) {
      URL.revokeObjectURL(docPreview.objectUrl);
    }
    setDocPreview(null);
  };

  // Unified Plan editor state
  const unifiedPlan = resolvePlan(plans, 'completo') || UNIFIED_PLAN;
  const [planDraft, setPlanDraft] = useState<PlanConfig>(unifiedPlan);

  // Ad settings draft
  const [adDraft, setAdDraft] = useState(adSettings);

  // Gemini connection test result
  const [geminiTesting, setGeminiTesting] = useState(false);
  const [geminiTestFeedback, setGeminiTestFeedback] = useState<string | null>(null);

  const isAuthorizedAdmin =
    currentUser?.role === 'admin' ||
    currentUser?.email?.toLowerCase() === 'luizgustavo14102010@gmail.com';

  const metrics = useMemo(() => {
    const uniquePatients = new Set(appointments.map((a) => a.patientId)).size;
    const totalClinics = clinics.length;
    const verifiedClinics = clinics.filter((c) => c.verificationStatus === 'aprovado').length;
    const awaitingList = clinics.filter((c) =>
      [...PENDING_STATUSES, ...ISSUE_STATUSES].includes(c.verificationStatus)
    );
    const awaitingClinics = awaitingList.length;
    const rejectedClinics = clinics.filter((c) => c.verificationStatus === 'reprovado').length;

    const subList = Object.values(subscriptions);
    const activeSubs = subList.filter((s) => s.status === 'active').length;
    const overdueSubs = subList.filter((s) => s.status === 'overdue').length;
    const monthlyMrr = subList
      .filter((s) => s.status === 'active')
      .reduce((sum, s) => sum + (Number(s.amountBrl) || 0), 0);
    const avgTicket = activeSubs > 0 ? monthlyMrr / activeSubs : 0;

    const totalAppointments = appointments.length;
    const completedAppointments = appointments.filter((a) => a.status === 'completed').length;
    const confirmedAppointments = appointments.filter((a) => a.status === 'confirmed').length;

    return {
      uniquePatients,
      totalClinics,
      verifiedClinics,
      awaitingClinics,
      awaitingList,
      rejectedClinics,
      activeSubs,
      overdueSubs,
      monthlyMrr,
      avgTicket,
      totalAppointments,
      completedAppointments,
      confirmedAppointments,
    };
  }, [clinics, subscriptions, appointments]);

  const filteredClinics = useMemo(() => {
    const term = clinicSearch.trim().toLowerCase();
    return clinics.filter((c) => {
      if (clinicFilter === 'approved' && c.verificationStatus !== 'aprovado') return false;
      if (clinicFilter === 'pending' && !PENDING_STATUSES.includes(c.verificationStatus)) return false;
      if (clinicFilter === 'issues' && !ISSUE_STATUSES.includes(c.verificationStatus)) return false;
      if (clinicFilter === 'rejected' && c.verificationStatus !== 'reprovado') return false;
      if (clinicFilter === 'suspended' && !c.isSuspended) return false;
      if (term) {
        const d = verifications.find((v) => v.clinicId === c.id);
        const hay =
          `${c.name} ${c.legalName} ${c.cnpj} ${c.city} ${c.technicalResponsibleName} ${c.technicalResponsibleCro} ${c.technicalResponsibleUf} ${d?.dentistProfile.fullName ?? ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [clinics, verifications, clinicSearch, clinicFilter]);

  if (!isAuthorizedAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-lg mx-auto my-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-800 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Área Administrativa Exclusiva</h1>
        <p className="text-sm text-slate-600">
          O acesso ao painel do proprietário é protegido e restrito à conta administrativa autorizada.
        </p>
        <button
          type="button"
          onClick={() => void signInWithGoogle('admin')}
          className="px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
        >
          Entrar com conta do Proprietário
        </button>
      </div>
    );
  }

  const selectedClinic =
    filteredClinics.find((c) => c.id === selectedClinicId) ??
    clinics.find((c) => c.id === selectedClinicId) ??
    filteredClinics[0] ??
    null;
  const selectedDossier = selectedClinic
    ? verifications.find((v) => v.clinicId === selectedClinic.id)
    : undefined;
  const selectedMandatoryDocs = hasMandatoryDentistDocuments(selectedDossier?.documents ?? []);

  const handleOpenPrivateDoc = async (clinicId: string, docItem: VerificationDocItem) => {
    const res = await getPrivateVerificationDocUrl(clinicId, docItem);
    if (!res.ok || !res.objectUrl) {
      setAdminMsg({
        type: 'err',
        text: res.error || 'Não foi possível carregar o documento privado.',
      });
      return;
    }
    setDocPreview({
      label: docItem.label,
      fileName: docItem.fileName,
      mimeType: docItem.mimeType,
      objectUrl: res.objectUrl,
    });
  };

  return (
    <div className="space-y-6 pb-20 md:pb-8">
      <div className="bg-slate-900 text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold">Painel Administrativo do Proprietário</h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Verificação de Dentistas (CFO/CRO), Assinatura Única (R$ 49,99), Publicidade e Google Gemini.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setTab('gemini')}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
              geminiStatus.configured && geminiStatus.enabled
                ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-200'
                : 'bg-amber-950/60 border-amber-700/70 text-amber-200'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {geminiStatus.configured ? `Gemini: ${geminiStatus.selectedModel}` : 'Gemini: Chave ausente'}
          </button>
          <button
            type="button"
            onClick={refreshMetrics}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Atualizar métricas Firebase
          </button>
        </div>
      </div>

      {/* Admin Sub-Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none border-b border-slate-200">
        {(
          [
            ['overview', 'Visão Geral', Activity],
            ['clinics', 'Verificação de Dentistas', ShieldCheck],
            ['plans', 'Plano Único (R$ 49,99)', Layers],
            ['ads', 'Publicidade e Rodízio', Megaphone],
            ['gemini', 'Integrações → Google Gemini', Cpu],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-2.5 rounded-t-xl text-xs sm:text-sm font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
              tab === id
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:bg-blue-50 hover:text-blue-700'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {adminMsg && (
        <div
          className={`rounded-xl p-3 text-xs font-medium flex items-center justify-between gap-2 border ${
            adminMsg.type === 'err'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <span>{adminMsg.text}</span>
          <button
            type="button"
            onClick={() => setAdminMsg(null)}
            className="font-semibold hover:underline"
          >
            Fechar
          </button>
        </div>
      )}

      {/* TAB 1: VISÃO GERAL */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Receita mensal fixa (MRR)</span>
                <CreditCard className="w-4 h-4 text-blue-700" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                R$ {metrics.monthlyMrr.toFixed(2).replace('.', ',')}
              </div>
              <div className="text-[11px] text-slate-600 tabular-nums">
                Ticket médio: R$ {metrics.avgTicket.toFixed(2).replace('.', ',')} · Plano único
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Dentistas verificados</span>
                <Building2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {metrics.verifiedClinics}{' '}
                <span className="text-sm font-semibold text-slate-400">/ {metrics.totalClinics}</span>
              </div>
              <div className="text-[11px] text-slate-600 tabular-nums">
                {metrics.awaitingClinics} em conferência · {metrics.rejectedClinics} reprovados
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Assinaturas</span>
                <ShieldCheck className="w-4 h-4 text-blue-700" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {metrics.activeSubs} ativas
              </div>
              <div className="text-[11px] text-slate-600 tabular-nums">
                {metrics.overdueSubs > 0 ? `${metrics.overdueSubs} vencidas` : 'Nenhuma assinatura vencida'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Consultas e pacientes</span>
                <CalendarCheck2 className="w-4 h-4 text-blue-700" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {metrics.totalAppointments} consultas
              </div>
              <div className="text-[11px] text-slate-600 tabular-nums">
                {metrics.uniquePatients} pacientes · {metrics.confirmedAppointments} confirmadas ·{' '}
                {metrics.completedAppointments} concluídas
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              {metrics.awaitingClinics > 0 ? (
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
              ) : (
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              )}
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {metrics.awaitingClinics > 0
                    ? `Verificação de Dentistas (${metrics.awaitingClinics} pendentes)`
                    : 'Fila de verificação de dentistas em dia'}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {metrics.awaitingClinics > 0
                    ? `Cadastros aguardando consulta oficial no CFO e revisão humana: ${metrics.awaitingList
                        .map((c) => c.technicalResponsibleName || c.name)
                        .join(', ')}`
                    : 'Todos os cadastros recebidos já foram revisados.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (metrics.awaitingList[0]) {
                  setSelectedClinicId(metrics.awaitingList[0].id);
                }
                setTab('clinics');
              }}
              className="px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-center"
            >
              Abrir Verificação de Dentistas
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-bold text-slate-900">
                Assinatura única e monitoramento Firebase
              </h2>
              <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{unifiedPlan.name}</div>
                  <div className="text-slate-600">
                    Todos os recursos liberados · R$ {unifiedPlan.priceMonthly.toFixed(2).replace('.', ',')}/mês
                  </div>
                </div>
                <div className="text-lg font-extrabold text-blue-700 tabular-nums">
                  {metrics.activeSubs} ativas
                </div>
              </div>

              <div className="pt-2 space-y-2">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-blue-700" />
                  Consumo Firebase (Sessão)
                </div>
                <div className="grid grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Leituras</div>
                    <div className="font-bold text-slate-900 tabular-nums">{usageSnapshot.reads}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Gravações</div>
                    <div className="font-bold text-slate-900 tabular-nums">{usageSnapshot.writes}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Erros</div>
                    <div className="font-bold text-slate-900 tabular-nums">{usageSnapshot.errors}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Status</div>
                    <div className="font-bold text-slate-900 capitalize">{usageSnapshot.connectionStatus}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900">Registro de auditoria e ações</h2>
              {adminLogs.length === 0 ? (
                <p className="text-xs text-slate-500">Nenhuma ação administrativa registrada ainda.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {adminLogs.map((log) => (
                    <div key={log.id} className="py-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{log.action}</span>
                        <span className="text-slate-500 font-mono tabular-nums">
                          {formatTimestampShort(log.createdAt, 16)}
                        </span>
                      </div>
                      <p className="text-slate-600">{log.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: VERIFICAÇÃO DE DENTISTAS */}
      {tab === 'clinics' && (
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Queue Sidebar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Verificação de Dentistas ({filteredClinics.length})
            </h2>

            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={clinicSearch}
                  onChange={(e) => setClinicSearch(e.target.value)}
                  placeholder="Buscar dentista, CRO, UF ou clínica..."
                  aria-label="Buscar dentista ou clínica"
                  className="w-full h-9 rounded-xl border border-slate-300 pl-8 pr-3 text-xs"
                />
              </div>
              <select
                value={clinicFilter}
                onChange={(e) => setClinicFilter(e.target.value as typeof clinicFilter)}
                aria-label="Filtrar por situação da verificação"
                className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="all">Todas as situações</option>
                <option value="pending">Em fila / Análise / Revisão</option>
                <option value="issues">Divergências / Não localizado / Docs pendentes</option>
                <option value="approved">Aprovados</option>
                <option value="rejected">Reprovados</option>
                <option value="suspended">Suspensos</option>
              </select>
            </div>

            {filteredClinics.length === 0 ? (
              <p className="text-xs text-slate-500 p-2">Nenhum cadastro encontrado para os filtros.</p>
            ) : (
              <div className="space-y-1.5 max-h-[540px] overflow-y-auto">
                {filteredClinics.map((c) => {
                  const d = verifications.find((v) => v.clinicId === c.id);
                  const verMeta = getVerificationStatusMeta(c.verificationStatus);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedClinicId(c.id);
                        setCfoObservedName('');
                        setCfoObservedCro('');
                        setCfoObservedUf(d?.dentistProfile?.uf || c.technicalResponsibleUf);
                      }}
                      className={`w-full text-left p-3 rounded-xl border text-xs transition-colors ${
                        selectedClinic?.id === c.id
                          ? 'bg-blue-50 border-blue-700'
                          : 'bg-white border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="font-bold text-slate-900 flex items-center justify-between gap-2">
                        <span className="truncate">
                          {d?.dentistProfile?.fullName || c.technicalResponsibleName}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] shrink-0 ${verMeta.badgeClass}`}>
                          {verMeta.label}
                        </span>
                      </div>
                      <div className="text-slate-600 mt-0.5 truncate">
                        CRO/{d?.dentistProfile?.uf || c.technicalResponsibleUf}{' '}
                        {d?.dentistProfile?.cro || c.technicalResponsibleCro} · {c.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Main Dentist Verification Dossier */}
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
            {!selectedClinic ? (
              <p className="text-xs text-slate-500">Selecione um dentista / clínica na fila ao lado.</p>
            ) : (
              <>
                {/* Header & Dentist Identity (Protected CPF) */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-slate-900">
                      {selectedDossier?.dentistProfile.fullName || selectedClinic.technicalResponsibleName}
                    </h3>
                    <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                      <span>
                        <strong>CPF (protegido):</strong>{' '}
                        <span className="font-mono">{selectedDossier?.dentistProfile.cpfMasked || '***.***.***-**'}</span>
                      </span>
                      <span>
                        <strong>CRO:</strong>{' '}
                        {selectedDossier?.dentistProfile.cro || selectedClinic.technicalResponsibleCro}
                      </span>
                      <span>
                        <strong>Estado (UF):</strong>{' '}
                        {selectedDossier?.dentistProfile.uf || selectedClinic.technicalResponsibleUf}
                      </span>
                      <span>
                        <strong>Contato:</strong>{' '}
                        {selectedDossier?.dentistProfile.email || selectedClinic.email} ·{' '}
                        {selectedDossier?.dentistProfile.phone || selectedClinic.phone}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Clínica vinculada: {selectedClinic.name} ({selectedClinic.legalName} · CNPJ {selectedClinic.cnpj})
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                      getVerificationStatusMeta(selectedClinic.verificationStatus).badgeClass
                    }`}
                  >
                    {getVerificationStatusMeta(selectedClinic.verificationStatus).label}
                  </span>
                </div>

                {/* Documents Sent (Private Storage Viewer ONLY) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                    <span className="flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-blue-700" />
                      Documentos enviados ({selectedDossier?.documents.length ?? 0})
                    </span>
                    {!selectedMandatoryDocs.complete && (
                      <span className="text-amber-700 font-semibold">
                        Falta: {selectedMandatoryDocs.missing.join(', ')}
                      </span>
                    )}
                  </div>

                  {(!selectedDossier || selectedDossier.documents.length === 0) ? (
                    <p className="text-xs text-slate-500">Nenhum documento enviado ainda.</p>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-2">
                      {selectedDossier.documents.map((docItem) => (
                        <div
                          key={docItem.id}
                          className="p-2.5 rounded-xl border border-slate-200 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{docItem.label}</div>
                            <div className="text-slate-500 truncate">{docItem.fileName}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleOpenPrivateDoc(selectedClinic.id, docItem)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold inline-flex items-center gap-1 shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Visualizar documentos
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Gemini Report & Divergences Found */}
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                    <div className="font-bold text-slate-900">Resultado da análise do Gemini</div>
                    {selectedDossier?.geminiReport ? (
                      <>
                        <div className="text-slate-700">
                          Modelo: {selectedDossier.geminiReport.modelUsed} · Confiança:{' '}
                          <strong>{selectedDossier.geminiReport.confidenceScore}%</strong> · Legível:{' '}
                          <strong>{selectedDossier.geminiReport.isLegible ? 'Sim' : 'Não'}</strong>
                        </div>
                        <div className="text-slate-700">
                          Nome extraído: <strong>{selectedDossier.geminiReport.extractedFullName}</strong>
                        </div>
                        <div className="text-slate-700">
                          CRO/UF extraídos:{' '}
                          <strong>
                            {selectedDossier.geminiReport.extractedCro} / {selectedDossier.geminiReport.extractedUf}
                          </strong>
                        </div>
                        <div className="text-slate-600">
                          {selectedDossier.geminiReport.manualReviewReason}
                        </div>
                      </>
                    ) : (
                      <p className="text-slate-500">Pré-análise por IA ainda não executada.</p>
                    )}
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
                    <div className="font-bold text-slate-900">Divergências encontradas</div>
                    {selectedDossier && selectedDossier.divergencesFound.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1 text-rose-700 font-medium">
                        {selectedDossier.divergencesFound.map((div, i) => (
                          <li key={i}>{div}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-600">
                        Nenhuma divergência registrada até o momento.
                      </p>
                    )}
                  </div>
                </div>

                {/* Assisted Official CFO Consultation Section (NO FAKE APIs) */}
                <div className="bg-blue-50/50 border border-blue-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold text-blue-950">
                        Consultar fonte oficial do CFO (CRO-
                        {selectedDossier?.dentistProfile.uf || selectedClinic.technicalResponsibleUf})
                      </h4>
                      <p className="text-[11px] text-blue-900">
                        Consulta assistida direta nas fontes oficiais do CFO. O sistema nunca simula ou inventa consultas.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={aiCroBusy}
                        onClick={async () => {
                          setAiCroBusy(true);
                          const res = await runAiCroLookup(selectedClinic.id);
                          setAiCroBusy(false);
                          if (res.ok && res.cfoAutoCheck) {
                            if (res.cfoAutoCheck.foundPublicRecord) {
                              if (res.cfoAutoCheck.observedName) {
                                setCfoObservedName(res.cfoAutoCheck.observedName);
                              }
                              if (res.cfoAutoCheck.observedCro) {
                                setCfoObservedCro(res.cfoAutoCheck.observedCro);
                              }
                              if (res.cfoAutoCheck.observedUf) {
                                setCfoObservedUf(res.cfoAutoCheck.observedUf);
                              }
                              setCfoSituation(res.cfoAutoCheck.registrationSituation);
                            }
                            setAdminMsg({
                              type: 'ok',
                              text: res.cfoAutoCheck.foundPublicRecord
                                ? `Pesquisa IA no CFO encontrou registro (${res.cfoAutoCheck.registrationSituation}). Confira na página oficial antes de aprovar.`
                                : `Pesquisa IA no CFO concluída (${res.cfoAutoCheck.registrationSituation}): ${res.cfoAutoCheck.summary}`,
                            });
                          } else {
                            setAdminMsg({
                              type: 'err',
                              text: res.error || 'Falha ao executar averiguação automática de CRO.',
                            });
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        <Cpu className="w-3.5 h-3.5" />
                        {aiCroBusy ? 'Pesquisando CFO...' : 'Averiguar CRO com IA (CFO)'}
                      </button>
                      <a
                        href={CFO_OFFICIAL_URLS.portalNacional}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-blue-700 text-white text-[11px] font-semibold hover:bg-blue-800 inline-flex items-center gap-1"
                      >
                        Portal Nacional CFO
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={CFO_OFFICIAL_URLS.consultaInscritos}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-white border border-blue-300 text-blue-800 text-[11px] font-semibold hover:bg-blue-50 inline-flex items-center gap-1"
                      >
                        Consulta de Inscritos
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  {selectedDossier?.geminiReport?.cfoAutoCheck && (
                    <div className="bg-white border border-indigo-200 rounded-xl p-3 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-indigo-950">
                          Averiguação automática com IA (Google Search CFO) ·{' '}
                          {formatTimestampShort(selectedDossier.geminiReport.cfoAutoCheck.checkedAt, 16)}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold text-[11px]">
                          {selectedDossier.geminiReport.cfoAutoCheck.foundPublicRecord
                            ? `Registro encontrado (${selectedDossier.geminiReport.cfoAutoCheck.registrationSituation})`
                            : `Sem confirmação automática (${selectedDossier.geminiReport.cfoAutoCheck.registrationSituation})`}
                        </span>
                      </div>
                      <p className="text-slate-700">
                        {selectedDossier.geminiReport.cfoAutoCheck.summary}
                      </p>
                      {(selectedDossier.geminiReport.cfoAutoCheck.observedName ||
                        selectedDossier.geminiReport.cfoAutoCheck.observedCro) && (
                        <div className="text-slate-600">
                          Dados retornados: <strong>{selectedDossier.geminiReport.cfoAutoCheck.observedName || '—'}</strong> ·{' '}
                          CRO/{selectedDossier.geminiReport.cfoAutoCheck.observedUf || '—'}{' '}
                          {selectedDossier.geminiReport.cfoAutoCheck.observedCro || '—'}
                        </div>
                      )}
                      {selectedDossier.geminiReport.cfoAutoCheck.groundingSources.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {selectedDossier.geminiReport.cfoAutoCheck.groundingSources.slice(0, 4).map((src, idx) => (
                            <a
                              key={`${src.uri}-${idx}`}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium max-w-[240px]"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate">{src.title || src.uri}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {selectedDossier?.officialCheck && (
                    <div className="bg-white border border-blue-200 rounded-xl p-3 text-xs space-y-1">
                      <div className="font-bold text-slate-900">
                        Resultado da última consulta oficial ·{' '}
                        {formatTimestampShort(selectedDossier.officialCheck.checkedAt, 16)}
                      </div>
                      <div className="text-slate-700">
                        Fonte: {selectedDossier.officialCheck.sourceLabel} · Nome observado:{' '}
                        {selectedDossier.officialCheck.observedName || '-'} · CRO/{selectedDossier.officialCheck.observedUf}{' '}
                        {selectedDossier.officialCheck.observedCro || '-'} · Situação:{' '}
                        <strong>{selectedDossier.officialCheck.registrationSituation}</strong>
                      </div>
                    </div>
                  )}

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setCfoSaving(true);
                      const sourceLabel =
                        cfoSourceUrl === CFO_OFFICIAL_URLS.consultaInscritos
                          ? 'CFO — Consulta de Inscritos'
                          : 'CFO — Portal Nacional de Busca';
                      const res = await adminRecordOfficialCheck(selectedClinic.id, {
                        sourceUrl: cfoSourceUrl,
                        sourceLabel,
                        observedName: cfoObservedName,
                        observedCro: cfoObservedCro,
                        observedUf:
                          cfoObservedUf ||
                          selectedDossier?.dentistProfile.uf ||
                          selectedClinic.technicalResponsibleUf,
                        observedCategory: cfoObservedCategory,
                        registrationSituation: cfoSituation,
                        notes: cfoNotes,
                      });
                      setCfoSaving(false);
                      setAdminMsg({
                        type: res.ok ? 'ok' : 'err',
                        text: res.ok
                          ? `Consulta oficial registrada (novo status: ${res.nextStatus}).`
                          : res.error || 'Erro ao registrar consulta oficial.',
                      });
                    }}
                    className="grid sm:grid-cols-3 gap-2 text-xs pt-1"
                  >
                    <select
                      value={cfoSourceUrl}
                      onChange={(e) => setCfoSourceUrl(e.target.value)}
                      className="h-9 rounded-xl border border-slate-300 bg-white px-2.5"
                    >
                      <option value={CFO_OFFICIAL_URLS.portalNacional}>Portal Nacional (busca-profissionais.cfo.org.br)</option>
                      <option value={CFO_OFFICIAL_URLS.consultaInscritos}>Consulta Inscritos (website.cfo.org.br)</option>
                    </select>
                    <input
                      type="text"
                      value={cfoObservedName}
                      onChange={(e) => setCfoObservedName(e.target.value)}
                      placeholder="Nome encontrado no CFO"
                      className="h-9 rounded-xl border border-slate-300 bg-white px-2.5"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={cfoObservedCro}
                        onChange={(e) => setCfoObservedCro(e.target.value)}
                        placeholder="CRO observado"
                        className="h-9 rounded-xl border border-slate-300 bg-white px-2.5"
                      />
                      <input
                        type="text"
                        maxLength={2}
                        value={cfoObservedUf}
                        onChange={(e) => setCfoObservedUf(e.target.value.toUpperCase())}
                        placeholder="UF"
                        className="h-9 rounded-xl border border-slate-300 bg-white px-2.5 uppercase"
                      />
                    </div>
                    <input
                      type="text"
                      value={cfoObservedCategory}
                      onChange={(e) => setCfoObservedCategory(e.target.value)}
                      placeholder="Categoria profissional"
                      className="h-9 rounded-xl border border-slate-300 bg-white px-2.5"
                    />
                    <select
                      value={cfoSituation}
                      onChange={(e) =>
                        setCfoSituation(e.target.value as OfficialRegistryCheck['registrationSituation'])
                      }
                      className="h-9 rounded-xl border border-slate-300 bg-white px-2.5"
                    >
                      <option value="ativa">Situação: Inscrição Ativa / Regular</option>
                      <option value="irregular_suspensa">Situação: Irregular / Suspensa / Cancelada</option>
                      <option value="nao_localizada">Situação: Inscrição Não Localizada</option>
                      <option value="consulta_indisponivel">Situação: Portal Oficial Indisponível</option>
                    </select>
                    <button
                      type="submit"
                      disabled={cfoSaving}
                      className="h-9 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-50"
                    >
                      {cfoSaving ? 'Registrando...' : 'Registrar consulta oficial'}
                    </button>
                    <input
                      type="text"
                      value={cfoNotes}
                      onChange={(e) => setCfoNotes(e.target.value)}
                      placeholder="Observações da consulta oficial..."
                      className="sm:col-span-3 h-9 rounded-xl border border-slate-300 bg-white px-2.5"
                    />
                  </form>
                </div>

                {/* Human Admin Final Decisions */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="flex items-center gap-1.5 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={grantClinicBadge}
                        onChange={(e) => setGrantClinicBadge(e.target.checked)}
                      />
                      Conceder selo "Clínica verificada"
                    </label>
                    <label className="flex items-center gap-1.5 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={grantRtBadge}
                        onChange={(e) => setGrantRtBadge(e.target.checked)}
                      />
                      Conceder selo "Dentista verificado"
                    </label>
                    <label className="flex items-center gap-1.5 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={markDivergentOnCorrection}
                        onChange={(e) => setMarkDivergentOnCorrection(e.target.checked)}
                      />
                      Marcar como "Dados divergentes" ao solicitar correção
                    </label>
                  </div>

                  <input
                    type="text"
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                    placeholder="Motivo ou observação administrativa (obrigatório ao reprovar)..."
                    className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await adminReviewClinic(selectedClinic.id, 'approve', {
                          clinicBadge: grantClinicBadge,
                          rtBadge: grantRtBadge,
                          note: adminNote,
                        });
                        if (res.ok) setAdminNote('');
                        setAdminMsg({
                          type: res.ok ? 'ok' : 'err',
                          text: res.ok
                            ? `Dentista e clínica ${selectedClinic.name} aprovados manualmente.`
                            : res.error || 'Aprovação bloqueada.',
                        });
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Aprovar
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await adminReviewClinic(selectedClinic.id, 'reject', {
                          note: adminNote,
                        });
                        if (res.ok) setAdminNote('');
                        setAdminMsg({
                          type: res.ok ? 'ok' : 'err',
                          text: res.ok
                            ? `Verificação de ${selectedClinic.name} reprovada.`
                            : res.error || 'Erro ao reprovar.',
                        });
                      }}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 inline-flex items-center gap-1.5"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reprovar
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await adminReviewClinic(selectedClinic.id, 'request_correction', {
                          note: adminNote,
                          markDivergent: markDivergentOnCorrection,
                        });
                        if (res.ok) setAdminNote('');
                        setAdminMsg({
                          type: res.ok ? 'ok' : 'err',
                          text: res.ok
                            ? `Solicitação de correção enviada para ${selectedClinic.name}.`
                            : res.error || 'Erro.',
                        });
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600"
                    >
                      Solicitar correção
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await adminReviewClinic(selectedClinic.id, 'reopen', {
                          note: adminNote || 'Análise reaberta pelo administrador.',
                        });
                        if (res.ok) setAdminNote('');
                        setAdminMsg({
                          type: res.ok ? 'ok' : 'err',
                          text: res.ok ? `Análise de ${selectedClinic.name} reaberta.` : res.error || 'Erro.',
                        });
                      }}
                      className="px-3.5 py-2 rounded-xl border border-indigo-300 text-indigo-800 text-xs font-semibold hover:bg-indigo-50 inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reabrir análise
                    </button>

                    {selectedClinic.isSuspended ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await adminReviewClinic(selectedClinic.id, 'reactivate', { note: adminNote });
                          setAdminMsg({ type: 'ok', text: `Clínica ${selectedClinic.name} reativada.` });
                        }}
                        className="px-3.5 py-2 rounded-xl border border-blue-300 text-blue-700 text-xs font-semibold hover:bg-blue-50"
                      >
                        Reativar clínica
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await adminReviewClinic(selectedClinic.id, 'suspend', { note: adminNote });
                          setAdminMsg({ type: 'ok', text: `Clínica ${selectedClinic.name} suspensa.` });
                        }}
                        className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Suspender
                      </button>
                    )}
                  </div>
                </div>

                {/* Verification History Log */}
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <History className="w-4 h-4 text-blue-700" />
                    Histórico de verificações ({(selectedDossier?.history ?? []).length})
                  </div>
                  {!selectedDossier || (selectedDossier.history ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500">Sem eventos registrados no histórico.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {[...(selectedDossier.history ?? [])].reverse().map((h) => (
                        <div key={h.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">{h.action}</span>
                            <span className="text-[11px] font-mono text-slate-500">
                              {formatTimestampShort(h.timestamp, 16)}
                            </span>
                          </div>
                          <div className="text-slate-600 mt-0.5">
                            {h.actorEmail} · {h.fromStatus} → {h.toStatus}
                            {h.source ? ` · Fonte: ${h.source}` : ''}
                          </div>
                          {h.note && <div className="text-slate-700 mt-0.5">{h.note}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PLANO ÚNICO (R$ 49,99) */}
      {tab === 'plans' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-700" />
              Configuração do Plano Único OdontoConnect
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Assinatura única mensal de R$ {planDraft.priceMonthly.toFixed(2).replace('.', ',')} com acesso a todos os recursos do painel.
            </p>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await adminUpdatePlan('completo', planDraft);
              setAdminMsg({ type: 'ok', text: `Configurações do ${planDraft.name} salvas.` });
            }}
            className="space-y-4"
          >
            <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nome do plano</label>
                <input
                  type="text"
                  value={planDraft.name}
                  onChange={(e) => setPlanDraft({ ...planDraft, name: e.target.value })}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Preço mensal (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={planDraft.priceMonthly}
                  onChange={(e) => setPlanDraft({ ...planDraft, priceMonthly: Number(e.target.value) })}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Máx. profissionais</label>
                <input
                  type="number"
                  min={1}
                  value={planDraft.maxProfessionals}
                  onChange={(e) => setPlanDraft({ ...planDraft, maxProfessionals: Number(e.target.value) })}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Máx. funcionários</label>
                <input
                  type="number"
                  min={0}
                  value={planDraft.maxStaff}
                  onChange={(e) => setPlanDraft({ ...planDraft, maxStaff: Number(e.target.value) })}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Máx. fotos</label>
                <input
                  type="number"
                  min={1}
                  value={planDraft.maxPhotos}
                  onChange={(e) => setPlanDraft({ ...planDraft, maxPhotos: Number(e.target.value) })}
                  className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Salvar alterações do Plano Único
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: PUBLICIDADE E RODÍZIO */}
      {tab === 'ads' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Gerenciamento de publicidade e espaços patrocinados
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Todas as posições patrocinadas exibem apenas dentistas verificados e aprovados.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Máx. posições patrocinadas</label>
              <input
                type="number"
                min={1}
                max={10}
                value={adDraft.maxSponsoredPositions}
                onChange={(e) => setAdDraft({ ...adDraft, maxSponsoredPositions: Number(e.target.value) })}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Intervalo de rodízio (seg)</label>
              <input
                type="number"
                min={3}
                max={60}
                value={adDraft.rotationIntervalSeconds}
                onChange={(e) => setAdDraft({ ...adDraft, rotationIntervalSeconds: Number(e.target.value) })}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 pt-5">
              <input
                type="checkbox"
                checked={adDraft.strictRadiusEnforcement}
                onChange={(e) => setAdDraft({ ...adDraft, strictRadiusEnforcement: e.target.checked })}
              />
              Exigir compatibilidade com raio
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 pt-5">
              <input
                type="checkbox"
                checked={adDraft.featuredSectionEnabled}
                onChange={(e) => setAdDraft({ ...adDraft, featuredSectionEnabled: e.target.checked })}
              />
              Seção de destaques ativa
            </label>
          </div>

          <button
            type="button"
            onClick={async () => {
              await adminUpdateAdSettings(adDraft);
              setAdminMsg({ type: 'ok', text: 'Configurações de publicidade e rodízio salvas.' });
            }}
            className="px-5 py-2.5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            Aplicar configurações de publicidade
          </button>
        </div>
      )}

      {/* TAB 5: INTEGRAÇÕES -> GOOGLE GEMINI */}
      {tab === 'gemini' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-base font-bold text-slate-900">Integrações → Google Gemini</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Utilizado para pré-leitura e conferência documental (nunca aprova dentistas automaticamente). Chave protegida apenas no servidor.
              </p>
            </div>
            <span
              className={`text-xs font-semibold px-3 py-1 rounded-md ${
                geminiStatus.configured
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              {geminiStatus.configured ? 'Chave de servidor configurada' : 'GEMINI_API_KEY não detectada'}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="gemini-model" className="block text-xs font-semibold text-slate-700 mb-1">
                Modelo Gemini selecionado
              </label>
              <select
                id="gemini-model"
                value={geminiStatus.selectedModel}
                onChange={(e) => void updateGeminiConfig({ selectedModel: e.target.value })}
                className="w-full h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {geminiStatus.availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-3">
              <label className="flex items-center gap-2 h-11 px-4 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={geminiStatus.enabled}
                  onChange={(e) => void updateGeminiConfig({ enabled: e.target.checked })}
                />
                Integração ativada
              </label>

              <button
                type="button"
                disabled={geminiTesting}
                onClick={async () => {
                  setGeminiTesting(true);
                  const res = await testGeminiConnection();
                  setGeminiTesting(false);
                  if (res.ok) {
                    setGeminiTestFeedback(`Conexão confirmada (${res.latencyMs}ms) · Resposta: "${res.reply}"`);
                  } else {
                    setGeminiTestFeedback(res.error || 'Falha no teste de conexão.');
                  }
                }}
                className="h-11 px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
              >
                {geminiTesting ? 'Testando...' : 'Testar conexão'}
              </button>
            </div>
          </div>

          {geminiTestFeedback && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-800 font-medium">
              {geminiTestFeedback}
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <h3 className="text-xs font-bold text-slate-900">
              Registro recente de erros ({geminiStatus.recentErrors.length})
            </h3>
            {geminiStatus.recentErrors.length === 0 ? (
              <p className="text-xs text-slate-500">Nenhum erro registrado na integração Gemini.</p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {geminiStatus.recentErrors.map((err, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    <span className="font-mono">{formatTimestampShort(err.timestamp, 19)}</span> · {err.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Authenticated Private Document Viewer Modal */}
      {docPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">{docPreview.label}</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {docPreview.fileName} · Visualização privada auditada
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
