import React, { useState } from 'react';
import { Check, CheckCircle2, Compass, FileUp } from 'lucide-react';
import { BRAZIL_UFS, formatCpfInput, isValidCpf } from '../../domain/dentistVerification';
import { DENTAL_SPECIALTIES } from '../../domain/devFixtures';
import { BRAZIL_CITY_PRESETS } from '../../domain/geo';
import { DEFAULT_SCHEDULE_CONFIG } from '../../domain/scheduling';
import type {
  PaymentMethodType,
  PlanConfig,
  ScheduleConfig,
  VerificationDocItem,
} from '../../domain/types';
import { resolveCurrentLocation } from '../../utils/geolocation';
import { fileToBase64 } from '../../utils/imageCompression';

interface InitialDocDraft {
  category: VerificationDocItem['category'];
  label: string;
  file: File;
  base64Preview?: string;
}

interface ClinicOnboardingWizardProps {
  defaultEmail: string;
  unifiedPlan: PlanConfig;
  onRegisterClinic: (input: {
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
    initialDocs?: InitialDocDraft[];
  }) => Promise<{ ok: boolean; clinicId?: string; error?: string }>;
  onSuccessRedirect: () => void;
}

export function ClinicOnboardingWizard({
  defaultEmail,
  unifiedPlan,
  onRegisterClinic,
  onSuccessRedirect,
}: ClinicOnboardingWizardProps) {
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [wizForm, setWizForm] = useState({
    name: '',
    legalName: '',
    cnpj: '',
    phone: '',
    whatsapp: '',
    email: defaultEmail || '',
    address: '',
    neighborhood: '',
    city: 'São Paulo',
    state: 'SP',
    zipCode: '',
    lat: -23.5614,
    lng: -46.6559,
    description: '',
    specialties: ['Clínica Geral'] as string[],
    technicalResponsibleName: '',
    technicalResponsibleCpf: '',
    technicalResponsibleCro: '',
    technicalResponsibleUf: 'SP',
    dentistEmail: defaultEmail || '',
    dentistPhone: '',
    paymentMethodType: 'pix' as PaymentMethodType,
  });
  const [dentistIdDoc, setDentistIdDoc] = useState<InitialDocDraft | null>(null);
  const [croCertDoc, setCroCertDoc] = useState<InitialDocDraft | null>(null);
  const [wizSchedule, setWizSchedule] = useState<ScheduleConfig>(DEFAULT_SCHEDULE_CONFIG);
  const [wizBusy, setWizBusy] = useState(false);
  const [locatingClinicGps, setLocatingClinicGps] = useState(false);
  const [clinicGeoMsg, setClinicGeoMsg] = useState<string | null>(null);

  const handleCaptureClinicGps = async () => {
    setClinicGeoMsg(null);
    setLocatingClinicGps(true);
    try {
      const result = await resolveCurrentLocation();
      if (result.ok) {
        setWizForm((prev) => ({
          ...prev,
          lat: result.lat,
          lng: result.lng,
          neighborhood: result.neighborhood || prev.neighborhood,
          city: result.city || prev.city,
          state:
            result.state && result.state.length === 2
              ? result.state.toUpperCase()
              : prev.state,
        }));
        setClinicGeoMsg(
          result.source === 'gps'
            ? `GPS capturado: ${result.label} (${result.lat.toFixed(4)}, ${result.lng.toFixed(4)}).`
            : `Localização aproximada aplicada: ${result.label}. Ajuste o endereço se necessário.`
        );
      } else {
        setClinicGeoMsg(result.message);
      }
    } finally {
      setLocatingClinicGps(false);
    }
  };

  const handlePickDoc = async (
    category: 'dentist_id' | 'cro_certificate',
    label: string,
    file?: File
  ) => {
    if (!file) return;
    const base64Preview = await fileToBase64(file);
    const draft: InitialDocDraft = {
      category,
      label,
      file,
      base64Preview,
    };
    if (category === 'dentist_id') {
      setDentistIdDoc(draft);
    } else {
      setCroCertDoc(draft);
    }
    setFeedback(null);
  };

  return (
    <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Cadastro Profissional e Clínica</h1>
        <p className="text-xs text-slate-600 mt-1">
          Etapa {wizardStep} de 6 · O acesso ao painel clínico e a publicação ocorrem após conferência documental e no CFO (1 a 2 dias úteis).
        </p>
        <div className="grid grid-cols-6 gap-1.5 mt-3">
          {[1, 2, 3, 4, 5, 6].map((step) => (
            <div
              key={step}
              className={`h-1.5 rounded-full ${
                wizardStep >= step ? 'bg-blue-700' : 'bg-slate-200'
              }`}
            />
          ))}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl p-3 text-xs border ${
            feedback.type === 'err'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {wizardStep === 1 && (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-slate-900">1. Dados da clínica e contato</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome fantasia</label>
              <input
                type="text"
                value={wizForm.name}
                onChange={(e) => setWizForm({ ...wizForm, name: e.target.value })}
                placeholder="Ex.: Clínica Sorriso Azul"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Razão social</label>
              <input
                type="text"
                value={wizForm.legalName}
                onChange={(e) => setWizForm({ ...wizForm, legalName: e.target.value })}
                placeholder="Ex.: Sorriso Azul Odontologia LTDA"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">CNPJ</label>
              <input
                type="text"
                value={wizForm.cnpj}
                onChange={(e) => setWizForm({ ...wizForm, cnpj: e.target.value })}
                placeholder="00.000.000/0001-00"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail comercial</label>
              <input
                type="email"
                value={wizForm.email}
                onChange={(e) => setWizForm({ ...wizForm, email: e.target.value })}
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Telefone</label>
              <input
                type="tel"
                value={wizForm.phone}
                onChange={(e) => setWizForm({ ...wizForm, phone: e.target.value })}
                placeholder="(11) 3000-0000"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp</label>
              <input
                type="tel"
                value={wizForm.whatsapp}
                onChange={(e) => setWizForm({ ...wizForm, whatsapp: e.target.value })}
                placeholder="5511999990000"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                if (!wizForm.name.trim() || !wizForm.legalName.trim() || wizForm.cnpj.trim().length < 14) {
                  setFeedback({
                    type: 'err',
                    text: 'Preencha nome fantasia, razão social e CNPJ válido.',
                  });
                  return;
                }
                setFeedback(null);
                setWizardStep(2);
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
            >
              Continuar para endereço
            </button>
          </div>
        </div>
      )}

      {wizardStep === 2 && (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-slate-900">2. Endereço, localização e especialidades</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Endereço completo</label>
              <input
                type="text"
                value={wizForm.address}
                onChange={(e) => setWizForm({ ...wizForm, address: e.target.value })}
                placeholder="Av. Paulista, 1000"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bairro</label>
              <input
                type="text"
                value={wizForm.neighborhood}
                onChange={(e) => setWizForm({ ...wizForm, neighborhood: e.target.value })}
                placeholder="Bela Vista"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">Cidade / Região (geolocalização)</label>
                <button
                  type="button"
                  disabled={locatingClinicGps}
                  onClick={handleCaptureClinicGps}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline disabled:opacity-60"
                >
                  <Compass className="w-3.5 h-3.5" />
                  {locatingClinicGps ? 'Obtendo GPS...' : 'Usar meu GPS atual'}
                </button>
              </div>
              <select
                value={`${wizForm.city}|${wizForm.neighborhood}`}
                onChange={(e) => {
                  const preset = BRAZIL_CITY_PRESETS.find((p) => `${p.city}|${p.neighborhood}` === e.target.value);
                  if (preset) {
                    setWizForm({
                      ...wizForm,
                      city: preset.city,
                      neighborhood: preset.neighborhood,
                      lat: preset.lat,
                      lng: preset.lng,
                    });
                  }
                }}
                className="w-full h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {BRAZIL_CITY_PRESETS.map((p) => (
                  <option key={p.label} value={`${p.city}|${p.neighborhood}`}>
                    {p.label}
                  </option>
                ))}
              </select>
              {clinicGeoMsg && (
                <p className="mt-1.5 text-[11px] font-medium text-blue-700">{clinicGeoMsg}</p>
              )}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">Especialidades oferecidas</span>
            <div className="flex flex-wrap gap-2">
              {DENTAL_SPECIALTIES.map((spec) => {
                const active = wizForm.specialties.includes(spec);
                return (
                  <button
                    key={spec}
                    type="button"
                    onClick={() =>
                      setWizForm((prev) => ({
                        ...prev,
                        specialties: active
                          ? prev.specialties.filter((s) => s !== spec)
                          : [...prev.specialties, spec],
                      }))
                    }
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {spec}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => setWizardStep(1)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={() => setWizardStep(3)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
            >
              Dados do dentista (CRO/CPF)
            </button>
          </div>
        </div>
      )}

      {wizardStep === 3 && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              3. Dados obrigatórios do dentista responsável
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Necessários para conferência de identidade e regularidade no Conselho Regional de Odontologia (CRO) de qualquer estado do Brasil ou DF.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nome completo do dentista</label>
              <input
                type="text"
                value={wizForm.technicalResponsibleName}
                onChange={(e) => setWizForm({ ...wizForm, technicalResponsibleName: e.target.value })}
                placeholder="Nome completo conforme documento oficial"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">CPF</label>
              <input
                type="text"
                inputMode="numeric"
                value={wizForm.technicalResponsibleCpf}
                onChange={(e) =>
                  setWizForm({ ...wizForm, technicalResponsibleCpf: formatCpfInput(e.target.value) })
                }
                placeholder="000.000.000-00"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm tabular-nums"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Número do CRO</label>
                <input
                  type="text"
                  value={wizForm.technicalResponsibleCro}
                  onChange={(e) => setWizForm({ ...wizForm, technicalResponsibleCro: e.target.value })}
                  placeholder="123456"
                  className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Estado (UF)</label>
                <select
                  value={wizForm.technicalResponsibleUf}
                  onChange={(e) => setWizForm({ ...wizForm, technicalResponsibleUf: e.target.value })}
                  className="w-full h-11 rounded-xl border border-slate-300 bg-white px-2 text-sm"
                >
                  {BRAZIL_UFS.map((u) => (
                    <option key={u.uf} value={u.uf}>
                      {u.uf}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail do dentista</label>
              <input
                type="email"
                value={wizForm.dentistEmail}
                onChange={(e) => setWizForm({ ...wizForm, dentistEmail: e.target.value })}
                placeholder="dentista@clinica.com.br"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Telefone do dentista</label>
              <input
                type="tel"
                value={wizForm.dentistPhone}
                onChange={(e) => setWizForm({ ...wizForm, dentistPhone: e.target.value })}
                placeholder="(11) 99999-0000"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => setWizardStep(2)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={() => {
                if (!wizForm.technicalResponsibleName.trim() || !wizForm.technicalResponsibleCro.trim()) {
                  setFeedback({ type: 'err', text: 'Informe nome completo e número do CRO.' });
                  return;
                }
                if (!isValidCpf(wizForm.technicalResponsibleCpf)) {
                  setFeedback({ type: 'err', text: 'CPF inválido. Verifique os 11 dígitos informados.' });
                  return;
                }
                if (!wizForm.dentistEmail.trim() || !wizForm.dentistPhone.trim()) {
                  setFeedback({ type: 'err', text: 'Informe o e-mail e o telefone do dentista.' });
                  return;
                }
                setFeedback(null);
                setWizardStep(4);
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
            >
              Assinatura e forma de pagamento
            </button>
          </div>
        </div>
      )}

      {wizardStep === 4 && (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            4. Plano Único OdontoConnect (R$ 49,99/mês)
          </h2>

          <div className="p-5 rounded-2xl border-2 border-blue-700 bg-blue-50/60 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-base font-extrabold text-slate-900">{unifiedPlan.name}</div>
                <p className="text-xs text-slate-600 mt-0.5">{unifiedPlan.tagline}</p>
              </div>
              <div className="text-2xl font-extrabold text-blue-700 tabular-nums">
                R$ {unifiedPlan.priceMonthly.toFixed(2).replace('.', ',')}
                <span className="text-xs font-normal text-slate-500">/mês</span>
              </div>
            </div>
            <ul className="grid sm:grid-cols-2 gap-1.5 text-xs text-slate-700 pt-1">
              <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-blue-700" /> Agenda diária, semanal e mensal</li>
              <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-blue-700" /> Até {unifiedPlan.maxProfessionals} profissionais e {unifiedPlan.maxStaff} funcionários</li>
              <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-blue-700" /> Lista de espera, QR Code e link exclusivo</li>
              <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-blue-700" /> Relatórios, estatísticas e exportação CSV</li>
            </ul>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-700">
              Forma de pagamento preferida (integração PIX/Cartão será configurada posteriormente)
            </span>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setWizForm({ ...wizForm, paymentMethodType: 'pix' })}
                className={`p-4 rounded-2xl border text-left transition-colors ${
                  wizForm.paymentMethodType === 'pix'
                    ? 'border-blue-700 bg-blue-50/60 ring-2 ring-blue-600/20'
                    : 'border-slate-200 bg-white hover:border-blue-300'
                }`}
              >
                <div className="text-sm font-bold text-slate-900">PIX (configurar chave depois)</div>
                <p className="text-xs text-slate-600 mt-1">
                  Preferência registrada para pagamento via PIX quando o recebedor for configurado.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setWizForm({ ...wizForm, paymentMethodType: 'credit_card' })}
                className={`p-4 rounded-2xl border text-left transition-colors ${
                  wizForm.paymentMethodType === 'credit_card'
                    ? 'border-blue-700 bg-blue-50/60 ring-2 ring-blue-600/20'
                    : 'border-slate-200 bg-white hover:border-blue-300'
                }`}
              >
                <div className="text-sm font-bold text-slate-900">Cartão de Crédito (gateway depois)</div>
                <p className="text-xs text-slate-600 mt-1">
                  Nenhum número de cartão ou CVV é coletado ou salvo no aplicativo.
                </p>
              </button>
            </div>
          </div>

          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => setWizardStep(3)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={() => setWizardStep(5)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
            >
              Enviar documentos obrigatórios
            </button>
          </div>
        </div>
      )}

      {wizardStep === 5 && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              5. Documentos obrigatórios do dentista
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Envie imagens legíveis ou PDFs em área privada. A IA fará a leitura prévia e consulta pública no CFO, com validação final em 1 a 2 dias úteis.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <label
              className={`p-4 rounded-2xl border-2 border-dashed cursor-pointer flex flex-col justify-between gap-3 transition-colors ${
                dentistIdDoc
                  ? 'border-emerald-400 bg-emerald-50/50'
                  : 'border-blue-300 bg-blue-50/40 hover:bg-blue-50'
              }`}
            >
              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  {dentistIdDoc ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <FileUp className="w-4 h-4 text-blue-700 shrink-0" />
                  )}
                  Foto ou documento oficial (RG / CNH)
                </div>
                <p className="text-[11px] text-slate-600">
                  {dentistIdDoc
                    ? `Selecionado: ${dentistIdDoc.file.name}`
                    : 'Obrigatório para conferência da identidade do dentista.'}
                </p>
              </div>
              <span className="text-xs font-semibold text-blue-700">
                {dentistIdDoc ? 'Alterar arquivo' : 'Selecionar imagem ou PDF'}
              </span>
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) =>
                  void handlePickDoc(
                    'dentist_id',
                    'Documento de Identificação do Dentista',
                    e.target.files?.[0]
                  )
                }
              />
            </label>

            <label
              className={`p-4 rounded-2xl border-2 border-dashed cursor-pointer flex flex-col justify-between gap-3 transition-colors ${
                croCertDoc
                  ? 'border-emerald-400 bg-emerald-50/50'
                  : 'border-blue-300 bg-blue-50/40 hover:bg-blue-50'
              }`}
            >
              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  {croCertDoc ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <FileUp className="w-4 h-4 text-blue-700 shrink-0" />
                  )}
                  Certidão de regularidade ou carteira CRO
                </div>
                <p className="text-[11px] text-slate-600">
                  {croCertDoc
                    ? `Selecionado: ${croCertDoc.file.name}`
                    : 'Obrigatório para conferência de registro profissional no CFO/CRO.'}
                </p>
              </div>
              <span className="text-xs font-semibold text-blue-700">
                {croCertDoc ? 'Alterar arquivo' : 'Selecionar imagem ou PDF'}
              </span>
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) =>
                  void handlePickDoc(
                    'cro_certificate',
                    'Certidão de Inscrição e Regularidade CRO',
                    e.target.files?.[0]
                  )
                }
              />
            </label>
          </div>

          <div className="flex justify-between pt-1">
            <button
              type="button"
              onClick={() => setWizardStep(4)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={() => {
                if (!dentistIdDoc || !croCertDoc) {
                  setFeedback({
                    type: 'err',
                    text: 'Envie o documento oficial com foto e a certidão/carteira do CRO para prosseguir.',
                  });
                  return;
                }
                setFeedback(null);
                setWizardStep(6);
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
            >
              Configurar agenda inicial
            </button>
          </div>
        </div>
      )}

      {wizardStep === 6 && (
        <div className="space-y-4">
          <h2 className="text-base font-bold text-slate-900">6. Configuração inicial da agenda</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Duração (min)</label>
              <input
                type="number"
                min={15}
                max={120}
                value={wizSchedule.slotDurationMinutes}
                onChange={(e) => setWizSchedule({ ...wizSchedule, slotDurationMinutes: Number(e.target.value) })}
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Antecedência mín. (h)</label>
              <input
                type="number"
                min={1}
                max={72}
                value={wizSchedule.minAdvanceHours}
                onChange={(e) => setWizSchedule({ ...wizSchedule, minAdvanceHours: Number(e.target.value) })}
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Antecedência máx. (dias)</label>
              <input
                type="number"
                min={1}
                max={180}
                value={wizSchedule.maxAdvanceDays}
                onChange={(e) => setWizSchedule({ ...wizSchedule, maxAdvanceDays: Number(e.target.value) })}
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={() => setWizardStep(5)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Voltar
            </button>
            <button
              type="button"
              disabled={wizBusy}
              onClick={async () => {
                setWizBusy(true);
                const initialDocs: InitialDocDraft[] = [];
                if (dentistIdDoc) initialDocs.push(dentistIdDoc);
                if (croCertDoc) initialDocs.push(croCertDoc);

                const res = await onRegisterClinic({
                  ...wizForm,
                  description: wizForm.description || 'Atendimento odontológico humanizado.',
                  scheduleConfig: wizSchedule,
                  initialDocs,
                });
                setWizBusy(false);
                if (!res.ok) {
                  setFeedback({
                    type: 'err',
                    text: res.error || 'Erro ao concluir cadastro.',
                  });
                } else {
                  setFeedback(null);
                  onSuccessRedirect();
                }
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
            >
              {wizBusy ? 'Enviando cadastro e documentos...' : 'Finalizar cadastro e aguardar verificação'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
