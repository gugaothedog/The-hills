import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Star,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { checkClinicFeatureAccess } from '../domain/plans';
import { generateAvailableSlots } from '../domain/scheduling';
import type { ClinicWithDistance } from '../domain/types';
import { useAppStore } from '../services/store';

interface ClinicProfileModalProps {
  clinic: ClinicWithDistance;
  onClose: () => void;
  onBooked: () => void;
}

function getNextNDays(count: number): { dateStr: string; label: string; dayLabel: string }[] {
  const days: { dateStr: string; label: string; dayLabel: string }[] = [];
  const weekdayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    days.push({
      dateStr: `${yyyy}-${mm}-${dd}`,
      label: `${dd}/${mm}`,
      dayLabel: i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : weekdayNames[d.getDay()],
    });
  }
  return days;
}

export function ClinicProfileModal({ clinic, onClose, onBooked }: ClinicProfileModalProps) {
  const {
    appointments,
    professionals,
    reviews,
    plans,
    currentUser,
    bookAppointment,
    joinWaitlist,
    signInWithGoogle,
  } = useAppStore();

  const daysList = useMemo(() => getNextNDays(14), []);
  const [selectedDate, setSelectedDate] = useState(daysList[1]?.dateStr ?? daysList[0].dateStr);
  const clinicProfessionals = useMemo(
    () => professionals.filter((p) => p.clinicId === clinic.id && p.active),
    [professionals, clinic.id]
  );
  const [selectedProfessionalId, setSelectedProfessionalId] = useState<string>(
    clinicProfessionals[0]?.id ?? ''
  );
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>(
    clinic.specialties[0] ?? 'Clínica Geral'
  );
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Waitlist state (Premium)
  const [waitlistPhone, setWaitlistPhone] = useState(currentUser?.phone ?? '');
  const [waitlistPeriod, setWaitlistPeriod] = useState<'manha' | 'tarde' | 'qualquer'>('qualquer');
  const [waitlistBusy, setWaitlistBusy] = useState(false);

  const clinicAppointments = useMemo(
    () => appointments.filter((a) => a.clinicId === clinic.id),
    [appointments, clinic.id]
  );

  const clinicReviews = useMemo(
    () => reviews.filter((r) => r.clinicId === clinic.id),
    [reviews, clinic.id]
  );

  const slots = useMemo(
    () =>
      generateAvailableSlots(
        clinic.scheduleConfig,
        selectedDate,
        clinicAppointments,
        new Date(),
        selectedProfessionalId || undefined
      ),
    [clinic.scheduleConfig, selectedDate, clinicAppointments, selectedProfessionalId]
  );

  const hasExpandedPhotos = checkClinicFeatureAccess(clinic, plans, 'expandedPhotos').allowed;
  const hasWaitlist = checkClinicFeatureAccess(clinic, plans, 'waitlist').allowed;
  const photosToShow = hasExpandedPhotos ? clinic.photoUrls : clinic.photoUrls.slice(0, 2);

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!selectedSlot) {
      setFeedback({ type: 'err', text: 'Selecione um horário disponível na agenda.' });
      return;
    }
    setBookingBusy(true);
    const res = await bookAppointment({
      clinicId: clinic.id,
      professionalId: selectedProfessionalId || undefined,
      specialty: selectedSpecialty,
      date: selectedDate,
      timeSlot: selectedSlot,
      notes,
    });
    setBookingBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Não foi possível concluir o agendamento.' });
      return;
    }
    setSelectedSlot('');
    setNotes('');
    setFeedback({
      type: 'ok',
      text: 'Solicitação de agendamento registrada! Acompanhe a confirmação em Meus Agendamentos.',
    });
    onBooked();
  };

  const handleJoinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waitlistPhone.trim()) {
      setFeedback({ type: 'err', text: 'Informe um telefone ou WhatsApp para a lista de espera.' });
      return;
    }
    setWaitlistBusy(true);
    const res = await joinWaitlist({
      clinicId: clinic.id,
      specialty: selectedSpecialty,
      preferredPeriod: waitlistPeriod,
      patientPhone: waitlistPhone.trim(),
    });
    setWaitlistBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error || 'Erro ao entrar na lista de espera.' });
    } else {
      setFeedback({
        type: 'ok',
        text: 'Você entrou na lista de espera desta clínica. Avisaremos quando surgir vaga.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 md:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Perfil de ${clinic.name}`}
    >
      <div className="bg-white w-full sm:max-w-3xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-4 bg-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                {clinic.name}
              </h2>
              {clinic.isSponsored && (
                <span className="text-[11px] font-semibold bg-blue-700 text-white px-2 py-0.5 rounded">
                  Patrocinado
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-1 flex items-center flex-wrap gap-x-2 gap-y-0.5">
              <span>{clinic.address}</span>
              <span aria-hidden="true">·</span>
              <span>
                {clinic.neighborhood}, {clinic.city}/{clinic.state}
              </span>
              {clinic.distanceKm !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-blue-700 tabular-nums">
                    {clinic.distanceKm.toFixed(1)} km de você
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar perfil da clínica"
            className="w-10 h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-6">
          {/* Photos */}
          {photosToShow.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {photosToShow.map((url, idx) => (
                <div
                  key={`${url}-${idx}`}
                  className={`rounded-xl overflow-hidden bg-blue-50 border border-slate-200 ${
                    idx === 0 ? 'col-span-2 sm:col-span-1 h-36 sm:h-32' : 'h-28 sm:h-32'
                  }`}
                >
                  <img
                    src={url}
                    alt={`${clinic.name} foto ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Verification Seals + Legal Disclaimer */}
          {clinic.verificationStatus === 'aprovado' ? (
            <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-blue-900">
                {clinic.clinicVerifiedBadge && (
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-blue-700" />
                    Clínica verificada
                  </span>
                )}
                {clinic.rtVerifiedBadge && (
                  <span className="inline-flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-blue-700" />
                    Dentista verificado: {clinic.technicalResponsibleName} (CRO/{clinic.technicalResponsibleUf}{' '}
                    {clinic.technicalResponsibleCro})
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Os selos acima indicam exclusivamente a verificação cadastral e documental dos registros informados após consulta oficial e aprovação administrativa. Não constituem garantia de qualidade clínica ou de resultados de tratamentos.
              </p>
            </div>
          ) : (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900">
              Este cadastro profissional ainda está em etapa de verificação documental e conferência no CRO.
            </div>
          )}

          {/* Info & Contact */}
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Sobre a clínica</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{clinic.description}</p>
              <p className="text-xs text-slate-500 pt-1">
                <strong className="text-slate-700">Especialidades:</strong>{' '}
                {clinic.specialties.join(' · ')}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <Phone className="w-4 h-4 text-blue-700 shrink-0" />
                <span className="tabular-nums">{clinic.phone}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700">
                <MessageCircle className="w-4 h-4 text-blue-700 shrink-0" />
                <span className="tabular-nums">WhatsApp: {clinic.whatsapp}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700">
                <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
                <span>CEP {clinic.zipCode}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700">
                <Clock className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Cancelamento até {clinic.scheduleConfig.cancellationMinHours}h antes</span>
              </div>
            </div>
          </div>

          {/* Booking Form */}
          <form onSubmit={handleConfirmBooking} className="border-t border-slate-200 pt-5 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-700" />
                Solicitar agendamento
              </h3>
              <span className="text-xs text-slate-500">
                Antecedência mínima: {clinic.scheduleConfig.minAdvanceHours}h
              </span>
            </div>

            {!currentUser && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-900">
                  Entre com sua conta para solicitar consultas e receber confirmações.
                </p>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle('patient')}
                  className="px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap"
                >
                  Entrar com Google
                </button>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="booking-specialty" className="block text-xs font-semibold text-slate-700 mb-1">
                  Especialidade
                </label>
                <select
                  id="booking-specialty"
                  value={selectedSpecialty}
                  onChange={(e) => setSelectedSpecialty(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {clinic.specialties.map((spec) => (
                    <option key={spec} value={spec}>
                      {spec}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="booking-prof" className="block text-xs font-semibold text-slate-700 mb-1">
                  Profissional
                </label>
                <select
                  id="booking-prof"
                  value={selectedProfessionalId}
                  onChange={(e) => {
                    setSelectedProfessionalId(e.target.value);
                    setSelectedSlot('');
                  }}
                  className="w-full h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {clinicProfessionals.length === 0 ? (
                    <option value="">Profissional disponível na clínica</option>
                  ) : (
                    clinicProfessionals.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.specialty}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {/* Date Scroller */}
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-2">Escolha a data</span>
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                {daysList.map((d) => {
                  const active = d.dateStr === selectedDate;
                  return (
                    <button
                      key={d.dateStr}
                      type="button"
                      onClick={() => {
                        setSelectedDate(d.dateStr);
                        setSelectedSlot('');
                      }}
                      className={`px-3.5 py-2 rounded-xl border text-center shrink-0 transition-colors min-w-[72px] ${
                        active
                          ? 'bg-blue-700 text-white border-blue-700 font-semibold'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="text-[11px] opacity-85">{d.dayLabel}</div>
                      <div className="text-xs font-semibold tabular-nums">{d.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Slots Grid */}
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-2">
                Horários disponíveis ({clinic.scheduleConfig.slotDurationMinutes} min)
              </span>
              {slots.length === 0 ? (
                <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  Sem atendimento configurado para esta data. Selecione outro dia.
                </p>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {slots.map((s) => {
                    const isSelected = selectedSlot === s.time;
                    return (
                      <button
                        key={s.slotKey}
                        type="button"
                        disabled={!s.available}
                        onClick={() => setSelectedSlot(s.time)}
                        className={`h-10 rounded-xl text-xs font-semibold tabular-nums border transition-all ${
                          !s.available
                            ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                            : isSelected
                              ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                              : 'bg-white text-slate-800 border-slate-200 hover:border-blue-400 hover:bg-blue-50'
                        }`}
                      >
                        {s.time}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="booking-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                Observações para a clínica (opcional)
              </label>
              <input
                id="booking-notes"
                type="text"
                maxLength={250}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: dor leve no molar direito, primeira avaliação..."
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {feedback && (
              <div
                className={`rounded-xl p-3 text-xs font-medium flex items-center gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}
              >
                {feedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                <span>{feedback.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={bookingBusy || !currentUser || clinic.verificationStatus !== 'aprovado'}
              className="w-full h-12 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 transition-colors"
            >
              {clinic.verificationStatus !== 'aprovado'
                ? 'Agendamento bloqueado até verificação profissional'
                : bookingBusy
                  ? 'Reservando horário...'
                  : 'Confirmar solicitação de agendamento'}
            </button>
          </form>

          {/* Waitlist */}
          {hasWaitlist && clinic.verificationStatus === 'aprovado' && (
            <form
              onSubmit={handleJoinWaitlist}
              className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Users className="w-4 h-4 text-blue-700" />
                Lista de espera inteligente
              </div>
              <p className="text-xs text-slate-600">
                Não encontrou o horário ideal? Entre na lista de espera para ser avisado se houver desistência.
              </p>
              <div className="grid sm:grid-cols-3 gap-2">
                <input
                  type="tel"
                  value={waitlistPhone}
                  onChange={(e) => setWaitlistPhone(e.target.value)}
                  placeholder="Seu WhatsApp"
                  className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs"
                />
                <select
                  value={waitlistPeriod}
                  onChange={(e) =>
                    setWaitlistPeriod(e.target.value as 'manha' | 'tarde' | 'qualquer')
                  }
                  className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs"
                >
                  <option value="qualquer">Qualquer período</option>
                  <option value="manha">Manhã</option>
                  <option value="tarde">Tarde</option>
                </select>
                <button
                  type="submit"
                  disabled={waitlistBusy || !currentUser}
                  className="h-10 rounded-xl bg-white border border-blue-300 text-blue-700 text-xs font-semibold hover:bg-blue-50 disabled:opacity-50"
                >
                  {waitlistBusy ? 'Enviando...' : 'Entrar na lista de espera'}
                </button>
              </div>
            </form>
          )}

          {/* Reviews */}
          <div className="border-t border-slate-200 pt-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
              Avaliações de pacientes ({clinicReviews.length})
            </h3>
            {clinicReviews.length === 0 ? (
              <p className="text-xs text-slate-500">
                Ainda não há avaliações publicadas para esta clínica. Avaliações são liberadas após atendimentos concluídos.
              </p>
            ) : (
              <div className="space-y-2.5">
                {clinicReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="border border-slate-200 rounded-xl p-3 bg-white space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">{rev.patientName}</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-600 tabular-nums">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        {rev.rating.toFixed(1)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
