import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Star } from 'lucide-react';
import { paginateItems } from '../../domain/clinicWorkspace';
import type { Appointment, Clinic, Professional, ScheduleConfig } from '../../domain/types';
import { ClinicPaginationBar } from './ClinicPaginationBar';

type AgendaSubPage = 'consultas' | 'calendario' | 'horarios';

interface ClinicAgendaPageProps {
  clinic: Clinic;
  appointments: Appointment[];
  professionals: Professional[];
  onUpdateAppointmentStatus: (
    appointmentId: string,
    status: 'confirmed' | 'canceled_clinic' | 'completed'
  ) => Promise<{ ok: boolean; error?: string }>;
  onSaveSchedule: (scheduleConfig: ScheduleConfig) => Promise<{ ok: boolean; error?: string }>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

const STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  pending: { label: 'Aguardando confirmação', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  confirmed: { label: 'Confirmado', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  completed: { label: 'Concluído', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  canceled_patient: { label: 'Cancelado pelo paciente', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
  canceled_clinic: { label: 'Cancelado pela clínica', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const WEEK_DAY_ENTRIES = [
  ['1', 'Segunda'],
  ['2', 'Terça'],
  ['3', 'Quarta'],
  ['4', 'Quinta'],
  ['5', 'Sexta'],
  ['6', 'Sábado'],
  ['0', 'Domingo'],
] as const;

export function ClinicAgendaPage({
  clinic,
  appointments,
  professionals,
  onUpdateAppointmentStatus,
  onSaveSchedule,
  onFeedback,
}: ClinicAgendaPageProps) {
  const [subPage, setSubPage] = useState<AgendaSubPage>('consultas');
  const [calendarMode, setCalendarMode] = useState<'semanal' | 'mensal'>('semanal');
  const [filterDate, setFilterDate] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterProf, setFilterProf] = useState('all');
  const [aptPage, setAptPage] = useState(1);
  const [hoursGroupPage, setHoursGroupPage] = useState<1 | 2>(1);
  const [editingSchedule, setEditingSchedule] = useState<ScheduleConfig | null>(null);
  const [savingHours, setSavingHours] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);
  const pendingCount = appointments.filter((a) => a.status === 'pending').length;
  const confirmedCount = appointments.filter((a) => a.status === 'confirmed').length;
  const completedCount = appointments.filter((a) => a.status === 'completed').length;
  const todayAppointmentsCount = appointments.filter(
    (a) => a.date === todayStr && (a.status === 'pending' || a.status === 'confirmed')
  ).length;

  const filteredAppointments = useMemo(() => {
    return appointments
      .filter((a) => {
        if (filterDate && a.date !== filterDate) return false;
        if (filterStatus !== 'all' && a.status !== filterStatus) return false;
        if (filterProf !== 'all' && a.professionalId !== filterProf) return false;
        return true;
      })
      .sort((a, b) => `${a.date}T${a.timeSlot}`.localeCompare(`${b.date}T${b.timeSlot}`));
  }, [appointments, filterDate, filterStatus, filterProf]);

  const pagedApts = paginateItems(filteredAppointments, aptPage, 4);

  const weekDays = useMemo(() => {
    const base = filterDate ? new Date(`${filterDate}T12:00:00`) : new Date();
    const dayOfWeek = base.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(base);
    monday.setDate(base.getDate() + diffToMonday);
    const names = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
    return names.map((label, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      const iso = d.toISOString().slice(0, 10);
      return {
        label,
        date: iso,
        shortDate: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
      };
    });
  }, [filterDate]);

  const monthCalendar = useMemo(() => {
    const base = filterDate ? new Date(`${filterDate}T12:00:00`) : new Date();
    const year = base.getFullYear();
    const month = base.getMonth();
    const firstDay = new Date(year, month, 1);
    const totalDays = new Date(year, month + 1, 0).getDate();
    const startPad = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < startPad; i++) cells.push({ day: null, iso: null });
    for (let d = 1; d <= totalDays; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    const monthTitle = base.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return { monthTitle, cells };
  }, [filterDate]);

  const scheduleDraft = editingSchedule || clinic.scheduleConfig;
  const visibleDays =
    hoursGroupPage === 1 ? WEEK_DAY_ENTRIES.slice(0, 4) : WEEK_DAY_ENTRIES.slice(4);

  return (
    <div className="space-y-4">
      {/* Sub-Page Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Sub-páginas da agenda"
          className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl"
        >
          {(
            [
              ['consultas', `Consultas (${appointments.length})`],
              ['calendario', 'Calendário'],
              ['horarios', 'Horários'],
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

        {subPage === 'consultas' && (filterDate || filterStatus !== 'all' || filterProf !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setFilterDate('');
              setFilterStatus('all');
              setFilterProf('all');
              setAptPage(1);
            }}
            className="text-xs font-semibold text-blue-700 hover:underline"
          >
            Limpar filtros ativos
          </button>
        )}
      </div>

      {/* SUB-PAGE 1: CONSULTAS (Compact KPI strip + filters + paginated list) */}
      {subPage === 'consultas' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setFilterDate(filterDate === todayStr ? '' : todayStr);
                setFilterStatus('all');
                setAptPage(1);
              }}
              className={`bg-white border rounded-2xl p-3 text-left transition-colors ${
                filterDate === todayStr ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 hover:border-blue-300'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Consultas hoje</span>
                <Calendar className="w-3.5 h-3.5 text-blue-700" />
              </div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                {todayAppointmentsCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setFilterDate('');
                setFilterStatus(filterStatus === 'pending' ? 'all' : 'pending');
                setAptPage(1);
              }}
              className={`border rounded-2xl p-3 text-left transition-colors ${
                pendingCount > 0
                  ? 'bg-amber-50/70 border-amber-200 hover:border-amber-400'
                  : 'bg-white border-slate-200 hover:border-blue-300'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span>Pendentes</span>
                <Clock className={`w-3.5 h-3.5 ${pendingCount > 0 ? 'text-amber-700' : 'text-slate-400'}`} />
              </div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                {pendingCount}
              </div>
            </button>

            <div className="bg-white border border-slate-200 rounded-2xl p-3">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Confirm. / Concl.</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              </div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                {confirmedCount} <span className="text-xs font-semibold text-slate-400">/ {completedCount}</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-3">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Avaliação média</span>
                <Star className="w-3.5 h-3.5 text-amber-500" />
              </div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                {clinic.ratingAvg > 0 ? clinic.ratingAvg.toFixed(1) : '—'}{' '}
                <span className="text-xs font-normal text-slate-400">({clinic.ratingCount})</span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-700" />
                Lista de agendamentos
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => {
                    setFilterDate(e.target.value);
                    setAptPage(1);
                  }}
                  aria-label="Filtrar por data"
                  className="h-9 rounded-xl border border-slate-300 px-2.5 text-xs"
                />
                <select
                  value={filterStatus}
                  onChange={(e) => {
                    setFilterStatus(e.target.value);
                    setAptPage(1);
                  }}
                  aria-label="Filtrar por situação"
                  className="h-9 rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="all">Todas situações</option>
                  <option value="pending">Aguardando</option>
                  <option value="confirmed">Confirmados</option>
                  <option value="completed">Concluídos</option>
                  <option value="canceled_patient">Canc. paciente</option>
                  <option value="canceled_clinic">Canc. clínica</option>
                </select>
                <select
                  value={filterProf}
                  onChange={(e) => {
                    setFilterProf(e.target.value);
                    setAptPage(1);
                  }}
                  aria-label="Filtrar por profissional"
                  className="h-9 rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="all">Todos dentistas</option>
                  {professionals.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {pagedApts.totalCount === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhum agendamento encontrado para os filtros selecionados.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {pagedApts.items.map((apt) => {
                  const stMeta = STATUS_META[apt.status] || {
                    label: apt.status,
                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  return (
                    <div
                      key={apt.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900">{apt.patientName}</span>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${stMeta.badgeClass}`}>
                            {stMeta.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 tabular-nums">
                          {apt.date} às {apt.timeSlot} · {apt.specialty}
                          {apt.professionalName ? ` · ${apt.professionalName}` : ''}
                        </p>
                        {apt.notes && (
                          <p className="text-[11px] text-slate-500 truncate">Obs.: {apt.notes}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        {apt.status === 'pending' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const r = await onUpdateAppointmentStatus(apt.id, 'confirmed');
                              onFeedback(
                                r.ok ? 'ok' : 'err',
                                r.ok ? 'Agendamento confirmado.' : r.error || 'Erro ao confirmar.'
                              );
                            }}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                          >
                            Confirmar
                          </button>
                        )}
                        {(apt.status === 'pending' || apt.status === 'confirmed') && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                const r = await onUpdateAppointmentStatus(apt.id, 'completed');
                                onFeedback(
                                  r.ok ? 'ok' : 'err',
                                  r.ok
                                    ? 'Atendimento marcado como concluído.'
                                    : r.error || 'Erro ao concluir.'
                                );
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                            >
                              Concluir
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const r = await onUpdateAppointmentStatus(apt.id, 'canceled_clinic');
                                onFeedback(
                                  r.ok ? 'ok' : 'err',
                                  r.ok ? 'Agendamento cancelado.' : r.error || 'Erro ao cancelar.'
                                );
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50"
                            >
                              Cancelar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <ClinicPaginationBar
              page={pagedApts.page}
              totalPages={pagedApts.totalPages}
              totalCount={pagedApts.totalCount}
              itemLabel="consultas"
              onPageChange={setAptPage}
            />
          </div>
        </div>
      )}

      {/* SUB-PAGE 2: CALENDÁRIO SEMANAL / MENSAL */}
      {subPage === 'calendario' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setCalendarMode('semanal')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  calendarMode === 'semanal' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Visão semanal
              </button>
              <button
                type="button"
                onClick={() => setCalendarMode('mensal')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  calendarMode === 'mensal' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Calendário mensal
              </button>
            </div>
            <span className="text-xs text-slate-500">Toque em um dia para abrir suas consultas</span>
          </div>

          {calendarMode === 'semanal' ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {weekDays.map((day) => {
                const dayApts = filteredAppointments.filter((a) => a.date === day.date);
                const isToday = day.date === todayStr;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => {
                      setFilterDate(day.date);
                      setAptPage(1);
                      setSubPage('consultas');
                    }}
                    className={`rounded-xl border p-2.5 space-y-1.5 text-left min-h-[110px] transition-colors ${
                      isToday
                        ? 'border-blue-600 bg-blue-50/40 hover:bg-blue-50'
                        : 'border-slate-200 bg-slate-50/50 hover:border-blue-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs border-b border-slate-200 pb-1">
                      <span className="font-bold text-slate-900">{day.label}</span>
                      <span className="text-slate-500 font-mono tabular-nums">{day.shortDate}</span>
                    </div>
                    {dayApts.length === 0 ? (
                      <p className="text-[11px] text-slate-400">Livre</p>
                    ) : (
                      <div className="space-y-1">
                        {dayApts.slice(0, 2).map((a) => (
                          <div key={a.id} className="p-1.5 rounded-lg bg-white border border-slate-200 text-[11px]">
                            <div className="font-bold text-blue-700 tabular-nums">{a.timeSlot}</div>
                            <div className="font-semibold text-slate-900 truncate">{a.patientName}</div>
                          </div>
                        ))}
                        {dayApts.length > 2 && (
                          <div className="text-[10px] font-semibold text-blue-700">
                            +{dayApts.length - 2} horário(s)
                          </div>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="text-sm font-bold text-slate-900 capitalize">{monthCalendar.monthTitle}</div>
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
                {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => (
                  <div key={d} className="py-1">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {monthCalendar.cells.map((cell, idx) => {
                  if (!cell.day || !cell.iso) {
                    return <div key={`pad-${idx}`} className="h-12 rounded-lg bg-slate-50/40" />;
                  }
                  const count = appointments.filter((a) => a.date === cell.iso).length;
                  const isSelected = filterDate === cell.iso;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => {
                        setFilterDate(cell.iso!);
                        setAptPage(1);
                        setSubPage('consultas');
                      }}
                      className={`h-12 rounded-xl border p-1.5 flex flex-col items-start justify-between text-left transition-colors ${
                        isSelected
                          ? 'border-blue-700 bg-blue-50'
                          : 'border-slate-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-800 tabular-nums">{cell.day}</span>
                      {count > 0 && (
                        <span className="text-[10px] font-semibold text-blue-700 tabular-nums">
                          {count} cons.
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-PAGE 3: HORÁRIOS E INTERVALOS (Split across 2 day-pages to avoid vertical scrolling) */}
      {subPage === 'horarios' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Horários e regras de atendimento</h2>
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setHoursGroupPage(1)}
                className={`px-3 py-1 rounded-lg font-semibold ${
                  hoursGroupPage === 1 ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Seg a Qui (1/2)
              </button>
              <button
                type="button"
                onClick={() => setHoursGroupPage(2)}
                className={`px-3 py-1 rounded-lg font-semibold ${
                  hoursGroupPage === 2 ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Sex a Dom (2/2)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Duração (min)</label>
              <input
                type="number"
                min={15}
                max={120}
                value={scheduleDraft.slotDurationMinutes}
                onChange={(e) =>
                  setEditingSchedule({
                    ...scheduleDraft,
                    slotDurationMinutes: Number(e.target.value),
                  })
                }
                className="w-full h-9 rounded-xl border border-slate-300 px-2.5 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Antec. mín. (h)</label>
              <input
                type="number"
                min={1}
                max={72}
                value={scheduleDraft.minAdvanceHours}
                onChange={(e) =>
                  setEditingSchedule({
                    ...scheduleDraft,
                    minAdvanceHours: Number(e.target.value),
                  })
                }
                className="w-full h-9 rounded-xl border border-slate-300 px-2.5 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Antec. máx. (dias)</label>
              <input
                type="number"
                min={1}
                max={180}
                value={scheduleDraft.maxAdvanceDays}
                onChange={(e) =>
                  setEditingSchedule({
                    ...scheduleDraft,
                    maxAdvanceDays: Number(e.target.value),
                  })
                }
                className="w-full h-9 rounded-xl border border-slate-300 px-2.5 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Cancel. mín. (h)</label>
              <input
                type="number"
                min={1}
                max={72}
                value={scheduleDraft.cancellationMinHours}
                onChange={(e) =>
                  setEditingSchedule({
                    ...scheduleDraft,
                    cancellationMinHours: Number(e.target.value),
                  })
                }
                className="w-full h-9 rounded-xl border border-slate-300 px-2.5 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {visibleDays.map(([dayKey, label]) => {
              const cfg = scheduleDraft.days[dayKey] || { enabled: false, start: '08:00', end: '18:00' };
              return (
                <div
                  key={dayKey}
                  className="grid grid-cols-2 sm:grid-cols-6 items-center gap-2 py-2.5 text-xs"
                >
                  <label className="flex items-center gap-2 font-semibold text-slate-800 col-span-2">
                    <input
                      type="checkbox"
                      checked={cfg.enabled}
                      onChange={(e) =>
                        setEditingSchedule({
                          ...scheduleDraft,
                          days: {
                            ...scheduleDraft.days,
                            [dayKey]: { ...cfg, enabled: e.target.checked },
                          },
                        })
                      }
                      className="w-4 h-4 accent-blue-700"
                    />
                    {label}
                  </label>
                  <input
                    type="time"
                    disabled={!cfg.enabled}
                    value={cfg.start}
                    aria-label={`${label} início`}
                    onChange={(e) =>
                      setEditingSchedule({
                        ...scheduleDraft,
                        days: { ...scheduleDraft.days, [dayKey]: { ...cfg, start: e.target.value } },
                      })
                    }
                    className="h-9 rounded-lg border border-slate-300 px-2 disabled:opacity-40"
                  />
                  <input
                    type="time"
                    disabled={!cfg.enabled}
                    value={cfg.end}
                    aria-label={`${label} término`}
                    onChange={(e) =>
                      setEditingSchedule({
                        ...scheduleDraft,
                        days: { ...scheduleDraft.days, [dayKey]: { ...cfg, end: e.target.value } },
                      })
                    }
                    className="h-9 rounded-lg border border-slate-300 px-2 disabled:opacity-40"
                  />
                  <input
                    type="time"
                    disabled={!cfg.enabled}
                    value={cfg.breakStart || ''}
                    aria-label={`${label} pausa início`}
                    onChange={(e) =>
                      setEditingSchedule({
                        ...scheduleDraft,
                        days: { ...scheduleDraft.days, [dayKey]: { ...cfg, breakStart: e.target.value } },
                      })
                    }
                    className="h-9 rounded-lg border border-slate-300 px-2 disabled:opacity-40"
                  />
                  <input
                    type="time"
                    disabled={!cfg.enabled}
                    value={cfg.breakEnd || ''}
                    aria-label={`${label} pausa fim`}
                    onChange={(e) =>
                      setEditingSchedule({
                        ...scheduleDraft,
                        days: { ...scheduleDraft.days, [dayKey]: { ...cfg, breakEnd: e.target.value } },
                      })
                    }
                    className="h-9 rounded-lg border border-slate-300 px-2 disabled:opacity-40"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={savingHours}
              onClick={async () => {
                setSavingHours(true);
                const res = await onSaveSchedule(scheduleDraft);
                setSavingHours(false);
                if (res.ok) {
                  setEditingSchedule(null);
                  onFeedback('ok', 'Configurações de agenda atualizadas com sucesso.');
                } else {
                  onFeedback('err', res.error || 'Não foi possível salvar os horários.');
                }
              }}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
            >
              {savingHours ? 'Salvando...' : 'Salvar horários e intervalos'}
            </button>
            <button
              type="button"
              onClick={() => setHoursGroupPage(hoursGroupPage === 1 ? 2 : 1)}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              {hoursGroupPage === 1 ? 'Ver Sexta a Domingo →' : '← Voltar para Segunda a Quinta'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
