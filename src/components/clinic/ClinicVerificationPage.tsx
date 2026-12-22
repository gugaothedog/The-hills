import React, { useEffect, useState } from 'react';
import { Eye, FileCheck2, FileUp, ShieldAlert, Sparkles } from 'lucide-react';
import { paginateItems } from '../../domain/clinicWorkspace';
import {
  BRAZIL_UFS,
  formatCpfInput,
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
import { ClinicPaginationBar } from './ClinicPaginationBar';

type VerificationSubPage = 'dados' | 'documentos' | 'analise';

interface ClinicVerificationPageProps {
  clinic: Clinic;
  dossier?: VerificationDossier;
  onUpdateProfile: (input: {
    fullName: string;
    cpf: string;
    cro: string;
    uf: string;
    email: string;
    phone: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUploadDoc: (
    category: VerificationDocItem['category'],
    label: string,
    file: File,
    base64Preview?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenPrivateDoc: (docItem: VerificationDocItem) => Promise<void>;
  onRunGeminiAnalysis: () => Promise<{ ok: boolean; error?: string }>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export function ClinicVerificationPage({
  clinic,
  dossier,
  onUpdateProfile,
  onUploadDoc,
  onOpenPrivateDoc,
  onRunGeminiAnalysis,
  onFeedback,
}: ClinicVerificationPageProps) {
  const [subPage, setSubPage] = useState<VerificationSubPage>('dados');
  const [docPage, setDocPage] = useState(1);
  const [histPage, setHistPage] = useState(1);

  const [dentistDraft, setDentistDraft] = useState({
    clinicId: '',
    fullName: '',
    cpf: '',
    cro: '',
    uf: 'SP',
    email: '',
    phone: '',
  });

  useEffect(() => {
    setDentistDraft((prev) => {
      if (prev.clinicId === clinic.id) return prev;
      return {
        clinicId: clinic.id,
        fullName: dossier?.dentistProfile.fullName || clinic.technicalResponsibleName,
        cpf: '',
        cro: dossier?.dentistProfile.cro || clinic.technicalResponsibleCro,
        uf: dossier?.dentistProfile.uf || clinic.technicalResponsibleUf || 'SP',
        email: dossier?.dentistProfile.email || clinic.email,
        phone: dossier?.dentistProfile.phone || clinic.phone,
      };
    });
  }, [clinic, dossier]);

  const [docCategory, setDocCategory] = useState<VerificationDocItem['category']>('dentist_id');
  const [docBusy, setDocBusy] = useState(false);
  const [geminiBusy, setGeminiBusy] = useState(false);
  const [savingDentistData, setSavingDentistData] = useState(false);

  const statusMeta = getVerificationStatusMeta(clinic.verificationStatus);
  const mandatoryDocCheck = hasMandatoryDentistDocuments(dossier?.documents ?? []);
  const pagedDocs = paginateItems(dossier?.documents ?? [], docPage, 4);
  const reversedHistory = [...(dossier?.history ?? [])].reverse();
  const pagedHistory = paginateItems(reversedHistory, histPage, 4);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Sub-páginas de verificação"
          className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl"
        >
          {(
            [
              ['dados', 'Dados CRO / CPF'],
              ['documentos', `Documentos (${dossier?.documents.length ?? 0})`],
              ['analise', 'Análise e Histórico'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={subPage === id}
              onClick={() => setSubPage(id)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                subPage === id
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <span className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${statusMeta.badgeClass}`}>
          {statusMeta.label}
        </span>
      </div>

      {/* SUB-PAGE 1: DADOS OBRIGATÓRIOS DO DENTISTA */}
      {subPage === 'dados' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingDentistData(true);
            const res = await onUpdateProfile({
              fullName: dentistDraft.fullName,
              cpf: dentistDraft.cpf,
              cro: dentistDraft.cro,
              uf: dentistDraft.uf,
              email: dentistDraft.email,
              phone: dentistDraft.phone,
            });
            setSavingDentistData(false);
            onFeedback(
              res.ok ? 'ok' : 'err',
              res.ok
                ? 'Dados obrigatórios do dentista salvos.'
                : res.error || 'Erro ao atualizar dados.'
            );
          }}
          className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-blue-700" />
              Dados obrigatórios do dentista (LGPD e CRO)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              CPF protegido: <strong>{dossier?.dentistProfile.cpfMasked || '***.***.***-**'}</strong> · Informe o CPF novamente apenas se precisar atualizar o cadastro.
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Nome completo</label>
              <input
                type="text"
                required
                value={dentistDraft.fullName}
                onChange={(e) => setDentistDraft({ ...dentistDraft, fullName: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">CPF (para validação)</label>
              <input
                type="text"
                required
                inputMode="numeric"
                value={dentistDraft.cpf}
                onChange={(e) => setDentistDraft({ ...dentistDraft, cpf: formatCpfInput(e.target.value) })}
                placeholder="Digite os 11 dígitos"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Número do CRO</label>
              <input
                type="text"
                required
                value={dentistDraft.cro}
                onChange={(e) => setDentistDraft({ ...dentistDraft, cro: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Estado do CRO (UF)</label>
              <select
                value={dentistDraft.uf}
                onChange={(e) => setDentistDraft({ ...dentistDraft, uf: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
              >
                {BRAZIL_UFS.map((u) => (
                  <option key={u.uf} value={u.uf}>
                    {u.uf} — {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Telefone</label>
              <input
                type="tel"
                required
                value={dentistDraft.phone}
                onChange={(e) => setDentistDraft({ ...dentistDraft, phone: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                required
                value={dentistDraft.email}
                onChange={(e) => setDentistDraft({ ...dentistDraft, email: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingDentistData}
                className="w-full h-10 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
              >
                {savingDentistData ? 'Salvando...' : 'Atualizar dados'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* SUB-PAGE 2: DOCUMENTOS PRIVADOS */}
      {subPage === 'documentos' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-blue-700" />
              Envio de documentos privados
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Armazenados em área privada no Firebase Storage (sem URL pública), acessíveis apenas por você e pelo administrador autorizado.
            </p>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs">
              <div className="font-bold text-slate-800">Checklist obrigatório do dentista:</div>
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    dossier?.documents.some((d) => d.category === 'dentist_id')
                      ? 'bg-emerald-600'
                      : 'bg-amber-500'
                  }`}
                />
                <span>Foto ou documento oficial de identificação</span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    dossier?.documents.some((d) => d.category === 'cro_certificate')
                      ? 'bg-emerald-600'
                      : 'bg-amber-500'
                  }`}
                />
                <span>Certidão de inscrição e regularidade do CRO</span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Tipo de documento</label>
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as VerificationDocItem['category'])}
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs"
              >
                <option value="dentist_id">Foto ou documento de identificação (obrigatório)</option>
                <option value="cro_certificate">Certidão de inscrição e regularidade do CRO (obrigatório)</option>
                <option value="cnpj">Cartão CNPJ / Dados da clínica</option>
                <option value="clinic_cro">Registro da clínica no CRO</option>
                <option value="rt_link">Comprovante de vínculo do Responsável Técnico</option>
              </select>

              <label className="flex items-center justify-center gap-2 w-full h-11 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 text-blue-800 text-xs font-semibold hover:bg-blue-50 cursor-pointer">
                <FileUp className="w-4 h-4" />
                {docBusy ? 'Enviando documento...' : 'Selecionar imagem ou PDF'}
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setDocBusy(true);
                    const base64 = await fileToBase64(file);
                    const labels: Record<VerificationDocItem['category'], string> = {
                      dentist_id: 'Documento de Identificação do Dentista',
                      cro_certificate: 'Certidão de Inscrição e Regularidade CRO',
                      cnpj: 'Cartão CNPJ',
                      clinic_cro: 'Registro CRO da Clínica',
                      rt_link: 'Vínculo do RT com a Clínica',
                    };
                    const res = await onUploadDoc(docCategory, labels[docCategory], file, base64);
                    setDocBusy(false);
                    onFeedback(
                      res.ok ? 'ok' : 'err',
                      res.ok
                        ? 'Documento enviado para área privada.'
                        : res.error || 'Erro ao enviar.'
                    );
                  }}
                />
              </label>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="text-sm font-bold text-slate-900">
                Arquivos enviados ({dossier?.documents.length ?? 0})
              </div>
              {pagedDocs.totalCount === 0 ? (
                <p className="text-xs text-slate-500 py-4">Nenhum documento enviado ainda.</p>
              ) : (
                <div className="space-y-2">
                  {pagedDocs.items.map((d) => (
                    <div
                      key={d.id}
                      className="p-2.5 rounded-xl border border-slate-200 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{d.label}</div>
                        <div className="text-slate-500 truncate">
                          {d.fileName} · {Math.round(d.sizeBytes / 1024)} KB
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onOpenPrivateDoc(d)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 shrink-0 font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Visualizar
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <ClinicPaginationBar
                page={pagedDocs.page}
                totalPages={pagedDocs.totalPages}
                totalCount={pagedDocs.totalCount}
                itemLabel="documentos"
                onPageChange={setDocPage}
              />
            </div>

            <div className="space-y-1.5 pt-2">
              <button
                type="button"
                disabled={geminiBusy || !dossier || dossier.documents.length === 0}
                onClick={async () => {
                  setGeminiBusy(true);
                  const res = await onRunGeminiAnalysis();
                  setGeminiBusy(false);
                  onFeedback(
                    res.ok ? 'ok' : 'err',
                    res.ok
                      ? 'Pré-análise documental com Google Gemini concluída.'
                      : res.error || 'Falha ao analisar com Gemini.'
                  );
                }}
                className="w-full h-10 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                {geminiBusy ? 'Analisando via Google Gemini...' : 'Analisar documentos com Gemini'}
              </button>
              {!mandatoryDocCheck.complete && (
                <p className="text-[11px] text-amber-800">
                  Pendente: {mandatoryDocCheck.missing.join(' e ')}.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-PAGE 3: ANÁLISE & HISTÓRICO */}
      {subPage === 'analise' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Resultado da leitura e CFO/CRO</h2>

            {dossier?.geminiReport ? (
              <div className="space-y-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    Gemini ({dossier.geminiReport.modelUsed})
                  </span>
                  <span className="font-semibold text-blue-700 tabular-nums">
                    Confiança: {dossier.geminiReport.confidenceScore}%
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-slate-700">
                  <div><strong>Documento:</strong> {dossier.geminiReport.documentTypeIdentified}</div>
                  <div><strong>Legível:</strong> {dossier.geminiReport.isLegible ? 'Sim' : 'Não'}</div>
                  <div><strong>Nome:</strong> {dossier.geminiReport.extractedFullName}</div>
                  <div><strong>CRO/UF:</strong> {dossier.geminiReport.extractedCro} / {dossier.geminiReport.extractedUf}</div>
                  <div><strong>CPF:</strong> {dossier.geminiReport.extractedCpf}</div>
                  <div><strong>Validade:</strong> {dossier.geminiReport.expirationDate || 'N/I'}</div>
                </div>
                {dossier.geminiReport.divergences.length > 0 && (
                  <div className="text-rose-700">
                    <strong>Divergências:</strong> {dossier.geminiReport.divergences.join('; ')}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Envie seus documentos para gerar a extração documental prévia.
              </p>
            )}

            {dossier?.officialCheck && (
              <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 text-xs space-y-0.5">
                <div className="font-bold text-blue-950">
                  Consulta oficial CFO/CRO ({formatTimestampShort(dossier.officialCheck.checkedAt, 16)})
                </div>
                <div className="text-blue-900">
                  Fonte: {dossier.officialCheck.sourceLabel} · Situação: {dossier.officialCheck.registrationSituation}
                </div>
              </div>
            )}

            {dossier?.adminNote && (
              <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950">
                <strong>Observação:</strong> {dossier.adminNote}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <h2 className="text-sm font-bold text-slate-900">Histórico de verificações</h2>
              {pagedHistory.totalCount === 0 ? (
                <p className="text-xs text-slate-500 py-4">Nenhum evento registrado até o momento.</p>
              ) : (
                <div className="space-y-2">
                  {pagedHistory.items.map((h) => (
                    <div key={h.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px]">
                      <div className="flex items-center justify-between font-semibold text-slate-800 gap-2">
                        <span className="truncate">{h.action}</span>
                        <span className="font-mono text-slate-500 shrink-0">
                          {formatTimestampShort(h.timestamp, 16)}
                        </span>
                      </div>
                      {h.note && <div className="text-slate-600 mt-0.5">{h.note}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <ClinicPaginationBar
              page={pagedHistory.page}
              totalPages={pagedHistory.totalPages}
              totalCount={pagedHistory.totalCount}
              itemLabel="registros"
              onPageChange={setHistPage}
            />
          </div>
        </div>
      )}
    </div>
  );
}
