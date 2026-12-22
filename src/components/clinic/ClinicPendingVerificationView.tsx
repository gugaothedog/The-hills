import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  FileCheck2,
  FileUp,
  Loader2,
  LogOut,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  getVerificationStatusMeta,
  hasMandatoryDentistDocuments,
} from '../../domain/dentistVerification';
import type {
  Clinic,
  VerificationDocItem,
  VerificationDossier,
} from '../../domain/types';
import { formatTimestampShort } from '../../utils/firestoreSanitize';
import { fileToBase64 } from '../../utils/imageCompression';

interface ClinicPendingVerificationViewProps {
  clinic: Clinic;
  dossier?: VerificationDossier;
  onUploadDoc: (
    category: VerificationDocItem['category'],
    label: string,
    file: File,
    base64Preview?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRunGeminiAnalysis: () => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<void>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export function ClinicPendingVerificationView({
  clinic,
  dossier,
  onUploadDoc,
  onRunGeminiAnalysis,
  onSignOut,
  onFeedback,
}: ClinicPendingVerificationViewProps) {
  const [uploadingCategory, setUploadingCategory] = useState<
    VerificationDocItem['category'] | null
  >(null);
  const [analyzing, setAnalyzing] = useState(false);

  const status = clinic.verificationStatus;
  const statusMeta = getVerificationStatusMeta(status);
  const docs = dossier?.documents ?? [];
  const mandatoryCheck = hasMandatoryDentistDocuments(docs);
  const cfoCheck = dossier?.geminiReport?.cfoAutoCheck;
  const isAnalyzingNow = status === 'em_analise_automatica';

  const needsAction = [
    'aguardando_documentos',
    'documentacao_pendente',
    'dados_divergentes',
    'inscricao_nao_localizada',
    'reprovado',
  ].includes(status);

  const isRejectedOrIssue = [
    'reprovado',
    'dados_divergentes',
    'inscricao_nao_localizada',
  ].includes(status);

  const handleUploadMandatory = async (
    category: 'dentist_id' | 'cro_certificate',
    label: string,
    file: File
  ) => {
    setUploadingCategory(category);
    try {
      const base64 = await fileToBase64(file);
      const res = await onUploadDoc(category, label, file, base64);
      onFeedback(
        res.ok ? 'ok' : 'err',
        res.ok
          ? `${label} enviado com sucesso para área privada.`
          : res.error || 'Erro ao enviar documento.'
      );
    } finally {
      setUploadingCategory(null);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-4 sm:py-8 space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                isRejectedOrIssue
                  ? 'bg-rose-50 text-rose-700'
                  : isAnalyzingNow
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-amber-50 text-amber-700'
              }`}
            >
              {isAnalyzingNow ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : isRejectedOrIssue ? (
                <AlertTriangle className="w-6 h-6" />
              ) : (
                <Clock className="w-6 h-6" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                {isRejectedOrIssue
                  ? 'Cadastro requer atenção na verificação'
                  : 'Cadastro em análise · Prazo de 1 a 2 dias úteis'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                Para segurança dos pacientes, o acesso completo ao painel da clínica e aos agendamentos permanece bloqueado até a validação documental e conferência do CRO no Conselho Federal de Odontologia (CFO).
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-semibold px-2.5 py-1 rounded-md border self-start whitespace-nowrap ${statusMeta.badgeClass}`}
          >
            {statusMeta.label}
          </span>
        </div>

        {/* Registered Summary */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
          <div className="font-bold text-slate-900">
            {dossier?.dentistProfile.fullName || clinic.technicalResponsibleName}
          </div>
          <div className="text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
            <span>
              CRO/{dossier?.dentistProfile.uf || clinic.technicalResponsibleUf}{' '}
              {dossier?.dentistProfile.cro || clinic.technicalResponsibleCro}
            </span>
            <span>
              CPF: <span className="font-mono">{dossier?.dentistProfile.cpfMasked || '***.***.***-**'}</span>
            </span>
            <span>Clínica: {clinic.name}</span>
          </div>
        </div>

        {/* Verification Progress Timeline */}
        <div className="space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Etapas da verificação profissional
          </h2>

          <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900">1. Cadastro e documentos</div>
                <div className="text-slate-600 mt-0.5">
                  {docs.length} arquivo(s) recebido(s) em área privada.
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-start gap-2.5">
              {isAnalyzingNow ? (
                <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0 mt-0.5" />
              ) : dossier?.geminiReport ? (
                <Sparkles className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              ) : (
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold text-slate-900">2. Leitura documental (IA)</div>
                <div className="text-slate-600 mt-0.5">
                  {isAnalyzingNow
                    ? 'Lendo identificação e certidão CRO...'
                    : dossier?.geminiReport
                      ? `Pré-leitura concluída (${dossier.geminiReport.confidenceScore}% confiança).`
                      : 'Aguardando processamento documental.'}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-start gap-2.5">
              {isAnalyzingNow ? (
                <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0 mt-0.5" />
              ) : cfoCheck ? (
                <Cpu className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
              ) : (
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold text-slate-900">3. Pesquisa automática no CFO</div>
                <div className="text-slate-600 mt-0.5">
                  {isAnalyzingNow
                    ? 'Pesquisando registro CRO nos portais do CFO...'
                    : cfoCheck
                      ? `${cfoCheck.summary}`
                      : 'Aguardando averiguação nos portais oficiais do CFO.'}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900">4. Liberação administrativa</div>
                <div className="text-slate-600 mt-0.5">
                  Validação humana final em até 1 a 2 dias úteis para liberar o painel.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Rejection reason or detected divergences */}
        {(dossier?.rejectionReason || (dossier?.divergencesFound?.length ?? 0) > 0) && (
          <div className="rounded-xl p-3.5 bg-rose-50 border border-rose-200 text-xs text-rose-950 space-y-1">
            {dossier?.rejectionReason && (
              <div>
                <strong>Observação administrativa:</strong> {dossier.rejectionReason}
              </div>
            )}
            {dossier && dossier.divergencesFound.length > 0 && (
              <div>
                <strong>Pontos em conferência:</strong>{' '}
                {dossier.divergencesFound.join(' · ')}
              </div>
            )}
          </div>
        )}

        {/* Restricted Document Upload / Correction Panel (only for missing docs or corrections, NO dashboard unlocked) */}
        {needsAction && (
          <div className="bg-blue-50/50 border border-blue-200 rounded-2xl p-4 space-y-3">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <FileCheck2 className="w-4 h-4 text-blue-700" />
              {mandatoryCheck.complete
                ? 'Enviar documentação corrigida ou atualizada'
                : `Envio obrigatório pendente: ${mandatoryCheck.missing.join(' e ')}`}
            </div>
            <p className="text-[11px] text-slate-600">
              Seus documentos são armazenados em área privada com acesso exclusivo à equipe verificadora.
            </p>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <label className="min-h-[44px] px-3 py-2 rounded-xl border border-dashed border-blue-300 bg-white hover:bg-blue-50 text-xs font-semibold text-blue-800 flex items-center justify-center gap-2 cursor-pointer text-center">
                <FileUp className="w-4 h-4 shrink-0" />
                <span>
                  {uploadingCategory === 'dentist_id'
                    ? 'Enviando identificação...'
                    : docs.some((d) => d.category === 'dentist_id')
                      ? 'Atualizar foto / documento com foto'
                      : 'Enviar foto ou RG / CNH'}
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void handleUploadMandatory(
                        'dentist_id',
                        'Documento de Identificação do Dentista',
                        f
                      );
                    }
                  }}
                />
              </label>

              <label className="min-h-[44px] px-3 py-2 rounded-xl border border-dashed border-blue-300 bg-white hover:bg-blue-50 text-xs font-semibold text-blue-800 flex items-center justify-center gap-2 cursor-pointer text-center">
                <FileUp className="w-4 h-4 shrink-0" />
                <span>
                  {uploadingCategory === 'cro_certificate'
                    ? 'Enviando certidão CRO...'
                    : docs.some((d) => d.category === 'cro_certificate')
                      ? 'Atualizar certidão do CRO'
                      : 'Enviar certidão / carteira CRO'}
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void handleUploadMandatory(
                        'cro_certificate',
                        'Certidão de Inscrição e Regularidade CRO',
                        f
                      );
                    }
                  }}
                />
              </label>
            </div>

            {docs.length > 0 && (
              <button
                type="button"
                disabled={analyzing}
                onClick={async () => {
                  setAnalyzing(true);
                  const res = await onRunGeminiAnalysis();
                  setAnalyzing(false);
                  onFeedback(
                    res.ok ? 'ok' : 'err',
                    res.ok
                      ? 'Documentos reenviados para análise automática e consulta CFO.'
                      : res.error || 'Erro ao analisar documentos.'
                  );
                }}
                className="w-full min-h-[44px] rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                {analyzing ? 'Analisando documentos e CFO...' : 'Reenviar para análise automática'}
              </button>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            Última atualização: {formatTimestampShort(dossier?.updatedAt || clinic.updatedAt, 16)}
          </span>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 font-semibold inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair da conta
          </button>
        </div>
      </div>
    </div>
  );
}
