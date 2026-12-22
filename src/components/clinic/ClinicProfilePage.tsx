import React, { useState } from 'react';
import { BarChart3, Copy, Download, QrCode, Save, Upload } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { DENTAL_SPECIALTIES } from '../../domain/devFixtures';
import type { Clinic, PlanConfig } from '../../domain/types';

type ProfileSubPage = 'dados' | 'fotos' | 'divulgacao';

interface ClinicProfilePageProps {
  clinic: Clinic;
  plan: PlanConfig;
  appointmentsCount: number;
  isApprovedProf: boolean;
  onUpdateInfo: (patch: Partial<Clinic>) => Promise<{ ok: boolean; error?: string }>;
  onUploadPhoto: (file: File) => Promise<{ ok: boolean; error?: string }>;
  onExportCsv: () => void;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export function ClinicProfilePage({
  clinic,
  plan,
  appointmentsCount,
  isApprovedProf,
  onUpdateInfo,
  onUploadPhoto,
  onExportCsv,
  onFeedback,
}: ClinicProfilePageProps) {
  const [subPage, setSubPage] = useState<ProfileSubPage>('dados');
  const [copiedLink, setCopiedLink] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [draft, setDraft] = useState<{
    clinicId: string;
    phone: string;
    whatsapp: string;
    description: string;
    specialties: string[];
  } | null>(null);

  const activeDraft =
    draft && draft.clinicId === clinic.id
      ? draft
      : {
          clinicId: clinic.id,
          phone: clinic.phone,
          whatsapp: clinic.whatsapp,
          description: clinic.description,
          specialties: clinic.specialties,
        };

  const clinicPublicUrl = `${window.location.origin}/?clinic=${clinic.id}`;

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Sub-páginas do perfil da clínica"
        className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl"
      >
        {(
          [
            ['dados', 'Dados públicos'],
            ['fotos', `Fotos (${clinic.photoUrls.length}/${plan.maxPhotos})`],
            ['divulgacao', 'Relatórios e QR Code'],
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

      {/* SUB-PAGE 1: DADOS PÚBLICOS */}
      {subPage === 'dados' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Dados públicos e especialidades</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Telefone</label>
              <input
                type="tel"
                value={activeDraft.phone}
                onChange={(e) => setDraft({ ...activeDraft, phone: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp</label>
              <input
                type="tel"
                value={activeDraft.whatsapp}
                onChange={(e) => setDraft({ ...activeDraft, whatsapp: e.target.value })}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Descrição da clínica</label>
            <textarea
              rows={2}
              value={activeDraft.description}
              onChange={(e) => setDraft({ ...activeDraft, description: e.target.value })}
              className="w-full rounded-xl border border-slate-300 p-2.5 text-xs"
            />
          </div>
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">Especialidades oferecidas</span>
            <div className="flex flex-wrap gap-1.5">
              {DENTAL_SPECIALTIES.map((spec) => {
                const active = activeDraft.specialties.includes(spec);
                return (
                  <button
                    key={spec}
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...activeDraft,
                        specialties: active
                          ? activeDraft.specialties.filter((s) => s !== spec)
                          : [...activeDraft.specialties, spec],
                      })
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    {spec}
                  </button>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            disabled={savingInfo}
            onClick={async () => {
              setSavingInfo(true);
              const res = await onUpdateInfo({
                phone: activeDraft.phone,
                whatsapp: activeDraft.whatsapp,
                description: activeDraft.description,
                specialties: activeDraft.specialties,
              });
              setSavingInfo(false);
              onFeedback(
                res.ok ? 'ok' : 'err',
                res.ok
                  ? 'Dados públicos da clínica atualizados.'
                  : res.error || 'Erro ao atualizar dados públicos.'
              );
            }}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {savingInfo ? 'Salvando...' : 'Salvar dados públicos'}
          </button>
        </div>
      )}

      {/* SUB-PAGE 2: FOTOS DA CLÍNICA */}
      {subPage === 'fotos' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Galeria da clínica ({clinic.photoUrls.length}/{plan.maxPhotos})
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Imagens comprimidas automaticamente para carregamento rápido.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer">
              <Upload className="w-4 h-4" />
              {uploadingPhoto ? 'Enviando...' : 'Enviar nova foto'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploadingPhoto(true);
                  const res = await onUploadPhoto(file);
                  setUploadingPhoto(false);
                  onFeedback(
                    res.ok ? 'ok' : 'err',
                    res.ok ? 'Foto adicionada com sucesso.' : res.error || 'Erro ao enviar foto.'
                  );
                }}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {clinic.photoUrls.map((url, idx) => (
              <div key={`${url}-${idx}`} className="h-32 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={url}
                  alt={`Foto ${idx + 1} da clínica`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-PAGE 3: RELATÓRIOS & QR CODE */}
      {subPage === 'divulgacao' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-700" />
                Desempenho e relatórios
              </h2>
              <button
                type="button"
                onClick={onExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar CSV
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100">
                <div className="text-[11px] text-slate-600">Visualizações</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums">{clinic.viewsCount}</div>
              </div>
              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100">
                <div className="text-[11px] text-slate-600">Cliques</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums">{clinic.clicksCount}</div>
              </div>
              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100">
                <div className="text-[11px] text-slate-600">Consultas</div>
                <div className="text-xl font-bold text-slate-900 tabular-nums">{appointmentsCount}</div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-blue-700" />
              Link exclusivo e QR Code
            </h2>
            {!isApprovedProf ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
                O link público e o QR Code são liberados após aprovação profissional.
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="p-2.5 bg-white border border-slate-200 rounded-2xl shrink-0">
                  <QRCodeSVG value={clinicPublicUrl} size={104} fgColor="#1D4ED8" />
                </div>
                <div className="space-y-2 flex-1 min-w-0 w-full">
                  <p className="text-xs text-slate-600">
                    Compartilhe para agendamento direto dos seus pacientes:
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={clinicPublicUrl}
                      className="flex-1 h-9 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-mono truncate"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(clinicPublicUrl);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      }}
                      className="h-9 px-3 rounded-xl bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedLink ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
