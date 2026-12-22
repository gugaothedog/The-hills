import React, { useState } from 'react';
import { Plus, UserPlus, Users } from 'lucide-react';
import { paginateItems } from '../../domain/clinicWorkspace';
import { BRAZIL_UFS } from '../../domain/dentistVerification';
import { DENTAL_SPECIALTIES } from '../../domain/devFixtures';
import type { ClinicMember, PlanConfig, Professional, WaitlistEntry } from '../../domain/types';
import { ClinicPaginationBar } from './ClinicPaginationBar';

type TeamSubPage = 'dentistas' | 'funcionarios' | 'espera';

interface ClinicTeamPageProps {
  professionals: Professional[];
  staff: ClinicMember[];
  waitlist: WaitlistEntry[];
  plan: PlanConfig;
  onAddProfessional: (input: {
    name: string;
    cro: string;
    uf: string;
    specialty: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onAddStaff: (input: {
    name: string;
    email: string;
    roleLabel: string;
    permissions: ClinicMember['permissions'];
  }) => Promise<{ ok: boolean; error?: string }>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export function ClinicTeamPage({
  professionals,
  staff,
  waitlist,
  plan,
  onAddProfessional,
  onAddStaff,
  onFeedback,
}: ClinicTeamPageProps) {
  const [subPage, setSubPage] = useState<TeamSubPage>('dentistas');
  const [profPage, setProfPage] = useState(1);
  const [staffPage, setStaffPage] = useState(1);
  const [waitlistPage, setWaitlistPage] = useState(1);

  const [profName, setProfName] = useState('');
  const [profCro, setProfCro] = useState('');
  const [profUf, setProfUf] = useState('SP');
  const [profSpec, setProfSpec] = useState('Clínica Geral');
  const [savingProf, setSavingProf] = useState(false);

  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState('Recepcionista');
  const [staffPerms, setStaffPerms] = useState({
    viewSchedule: true,
    confirmAppointments: true,
    cancelAppointments: false,
    editClinicInfo: false,
    viewReports: false,
  });
  const [savingStaff, setSavingStaff] = useState(false);

  const pagedProfs = paginateItems(professionals, profPage, 4);
  const pagedStaff = paginateItems(staff, staffPage, 4);
  const pagedWaitlist = paginateItems(waitlist, waitlistPage, 4);

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Sub-páginas da equipe"
        className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl max-w-full overflow-x-auto"
      >
        {(
          [
            ['dentistas', `Dentistas (${professionals.length})`],
            ['funcionarios', `Equipe (${staff.length})`],
            ['espera', `Espera (${waitlist.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subPage === id}
            onClick={() => setSubPage(id)}
            className={`min-h-[36px] px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              subPage === id
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* SUB-PAGE 1: DENTISTAS */}
      {subPage === 'dentistas' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900">
                Profissionais cadastrados ({professionals.length}/{plan.maxProfessionals})
              </h2>
              {pagedProfs.totalCount === 0 ? (
                <p className="text-xs text-slate-500 py-4">Nenhum profissional cadastrado além do responsável.</p>
              ) : (
                <div className="space-y-2">
                  {pagedProfs.items.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{p.name}</div>
                        <div className="text-slate-600 mt-0.5">
                          CRO/{p.uf} {p.cro} · {p.specialty}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <ClinicPaginationBar
              page={pagedProfs.page}
              totalPages={pagedProfs.totalPages}
              totalCount={pagedProfs.totalCount}
              itemLabel="dentistas"
              onPageChange={setProfPage}
            />
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingProf(true);
              const res = await onAddProfessional({
                name: profName,
                cro: profCro,
                uf: profUf,
                specialty: profSpec,
              });
              setSavingProf(false);
              if (!res.ok) {
                onFeedback('err', res.error || 'Erro ao adicionar profissional.');
              } else {
                setProfName('');
                setProfCro('');
                onFeedback('ok', 'Profissional cadastrado com sucesso.');
              }
            }}
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 h-fit"
          >
            <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-blue-700" />
              Adicionar dentista à clínica
            </div>
            <input
              type="text"
              required
              value={profName}
              onChange={(e) => setProfName(e.target.value)}
              placeholder="Nome completo do dentista"
              className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={profCro}
                onChange={(e) => setProfCro(e.target.value)}
                placeholder="CRO"
                className="h-10 rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
              />
              <select
                value={profUf}
                onChange={(e) => setProfUf(e.target.value)}
                aria-label="UF do CRO"
                className="h-10 rounded-xl border border-slate-300 bg-white px-2 text-xs"
              >
                {BRAZIL_UFS.map((u) => (
                  <option key={u.uf} value={u.uf}>
                    {u.uf}
                  </option>
                ))}
              </select>
              <select
                value={profSpec}
                onChange={(e) => setProfSpec(e.target.value)}
                aria-label="Especialidade"
                className="h-10 rounded-xl border border-slate-300 bg-white px-2 text-xs"
              >
                {DENTAL_SPECIALTIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={savingProf}
              className="w-full h-10 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {savingProf ? 'Cadastrando...' : 'Cadastrar profissional'}
            </button>
          </form>
        </div>
      )}

      {/* SUB-PAGE 2: FUNCIONÁRIOS E RECEPÇÃO */}
      {subPage === 'funcionarios' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-slate-900">
                Funcionários e recepcionistas ({staff.length}/{plan.maxStaff})
              </h2>
              {pagedStaff.totalCount === 0 ? (
                <p className="text-xs text-slate-500 py-4">Nenhum funcionário adicionado ainda.</p>
              ) : (
                <div className="space-y-2">
                  {pagedStaff.items.map((m) => (
                    <div key={m.id} className="p-3 rounded-xl border border-slate-200 text-xs">
                      <div className="font-bold text-slate-900">
                        {m.name} · {m.roleLabel}
                      </div>
                      <div className="text-slate-600 mt-0.5">{m.email}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <ClinicPaginationBar
              page={pagedStaff.page}
              totalPages={pagedStaff.totalPages}
              totalCount={pagedStaff.totalCount}
              itemLabel="funcionários"
              onPageChange={setStaffPage}
            />
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingStaff(true);
              const res = await onAddStaff({
                name: staffName,
                email: staffEmail,
                roleLabel: staffRole,
                permissions: staffPerms,
              });
              setSavingStaff(false);
              if (!res.ok) {
                onFeedback('err', res.error || 'Erro ao cadastrar funcionário.');
              } else {
                setStaffName('');
                setStaffEmail('');
                onFeedback('ok', 'Funcionário adicionado com permissões individuais.');
              }
            }}
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 h-fit"
          >
            <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-blue-700" />
              Adicionar funcionário
            </div>
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Nome do funcionário"
              className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="E-mail"
                className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <input
                type="text"
                required
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value)}
                placeholder="Cargo"
                className="h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 pt-1">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={staffPerms.confirmAppointments}
                  onChange={(e) =>
                    setStaffPerms({ ...staffPerms, confirmAppointments: e.target.checked })
                  }
                />
                Confirmar consultas
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={staffPerms.cancelAppointments}
                  onChange={(e) =>
                    setStaffPerms({ ...staffPerms, cancelAppointments: e.target.checked })
                  }
                />
                Cancelar consultas
              </label>
            </div>
            <button
              type="submit"
              disabled={savingStaff}
              className="w-full h-10 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
            >
              {savingStaff ? 'Adicionando...' : 'Adicionar funcionário'}
            </button>
          </form>
        </div>
      )}

      {/* SUB-PAGE 3: LISTA DE ESPERA */}
      {subPage === 'espera' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-700" />
            Pacientes na lista de espera ({waitlist.length})
          </h2>
          {pagedWaitlist.totalCount === 0 ? (
            <p className="text-xs text-slate-500 py-4">Nenhum paciente na lista de espera no momento.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2.5">
              {pagedWaitlist.items.map((w) => (
                <div key={w.id} className="p-3 rounded-xl border border-slate-200 text-xs">
                  <div className="font-bold text-slate-900">{w.patientName}</div>
                  <div className="text-slate-600 mt-0.5">
                    {w.specialty} · Período: {w.preferredPeriod} · {w.patientPhone}
                  </div>
                </div>
              ))}
            </div>
          )}
          <ClinicPaginationBar
            page={pagedWaitlist.page}
            totalPages={pagedWaitlist.totalPages}
            totalCount={pagedWaitlist.totalCount}
            itemLabel="pacientes"
            onPageChange={setWaitlistPage}
          />
        </div>
      )}
    </div>
  );
}
