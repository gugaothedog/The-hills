import type { Appointment, ScheduleConfig } from './types';

export const DEFAULT_SCHEDULE_CONFIG: ScheduleConfig = {
  slotDurationMinutes: 30,
  minAdvanceHours: 2,
  maxAdvanceDays: 30,
  cancellationMinHours: 4,
  days: {
    '0': { enabled: false, start: '08:00', end: '12:00' },
    '1': { enabled: true, start: '08:00', end: '18:00', breakStart: '12:00', breakEnd: '13:30' },
    '2': { enabled: true, start: '08:00', end: '18:00', breakStart: '12:00', breakEnd: '13:30' },
    '3': { enabled: true, start: '08:00', end: '18:00', breakStart: '12:00', breakEnd: '13:30' },
    '4': { enabled: true, start: '08:00', end: '18:00', breakStart: '12:00', breakEnd: '13:30' },
    '5': { enabled: true, start: '08:00', end: '17:00', breakStart: '12:00', breakEnd: '13:30' },
    '6': { enabled: true, start: '08:00', end: '12:00' },
  },
};

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function formatMinutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function buildSlotKey(dateStr: string, timeSlot: string, professionalId?: string): string {
  const cleanTime = timeSlot.replace(':', '-');
  return professionalId ? `${dateStr}_${cleanTime}_${professionalId}` : `${dateStr}_${cleanTime}`;
}

export interface TimeSlotOption {
  time: string;
  slotKey: string;
  available: boolean;
  reason?: 'occupied' | 'past_min_advance' | 'break';
}

/**
 * Generates deterministic time slots for a clinic on a given YYYY-MM-DD date,
 * respecting breaks, min/max advance window, and already reserved appointments.
 */
export function generateAvailableSlots(
  schedule: ScheduleConfig,
  dateStr: string,
  existingAppointments: Pick<Appointment, 'date' | 'timeSlot' | 'professionalId' | 'status'>[],
  now: Date = new Date(),
  professionalId?: string
): TimeSlotOption[] {
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return [];

  const targetDateLocal = new Date(year, month - 1, day, 0, 0, 0, 0);
  const dayOfWeek = String(targetDateLocal.getDay());
  const dayCfg = schedule.days[dayOfWeek];
  if (!dayCfg || !dayCfg.enabled) return [];

  // Check maxAdvanceDays
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const diffDays = Math.round((targetDateLocal.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0 || diffDays > schedule.maxAdvanceDays) {
    return [];
  }

  const startMin = parseTimeToMinutes(dayCfg.start);
  const endMin = parseTimeToMinutes(dayCfg.end);
  const duration = Math.max(15, schedule.slotDurationMinutes || 30);

  const breakStartMin = dayCfg.breakStart ? parseTimeToMinutes(dayCfg.breakStart) : null;
  const breakEndMin = dayCfg.breakEnd ? parseTimeToMinutes(dayCfg.breakEnd) : null;

  const activeBookedSlots = new Set(
    existingAppointments
      .filter(
        (a) =>
          a.date === dateStr &&
          a.status !== 'canceled_patient' &&
          a.status !== 'canceled_clinic' &&
          (!professionalId || !a.professionalId || a.professionalId === professionalId)
      )
      .map((a) => a.timeSlot)
  );

  const minAdvanceMs = schedule.minAdvanceHours * 60 * 60 * 1000;
  const slots: TimeSlotOption[] = [];

  for (let t = startMin; t + duration <= endMin; t += duration) {
    if (
      breakStartMin !== null &&
      breakEndMin !== null &&
      t < breakEndMin &&
      t + duration > breakStartMin
    ) {
      continue;
    }

    const timeStr = formatMinutesToTime(t);
    const slotDateTime = new Date(year, month - 1, day, Math.floor(t / 60), t % 60, 0, 0);

    const isTooSoon = slotDateTime.getTime() - now.getTime() < minAdvanceMs;
    const isOccupied = activeBookedSlots.has(timeStr);

    slots.push({
      time: timeStr,
      slotKey: buildSlotKey(dateStr, timeStr, professionalId),
      available: !isTooSoon && !isOccupied,
      reason: isOccupied ? 'occupied' : isTooSoon ? 'past_min_advance' : undefined,
    });
  }

  return slots;
}

export function canPatientCancelAppointment(
  appointment: Pick<Appointment, 'date' | 'timeSlot' | 'status'>,
  schedule: ScheduleConfig,
  now: Date = new Date()
): { allowed: boolean; reason?: string } {
  if (appointment.status !== 'pending' && appointment.status !== 'confirmed') {
    return { allowed: false, reason: 'Apenas agendamentos pendentes ou confirmados podem ser cancelados.' };
  }
  const [y, m, d] = appointment.date.split('-').map(Number);
  const [hh, mm] = appointment.timeSlot.split(':').map(Number);
  const apptTime = new Date(y, m - 1, d, hh, mm, 0, 0);
  const hoursRemaining = (apptTime.getTime() - now.getTime()) / (1000 * 60 * 60);
  if (hoursRemaining < schedule.cancellationMinHours) {
    return {
      allowed: false,
      reason: `Cancelamento permitido apenas com no mínimo ${schedule.cancellationMinHours}h de antecedência.`,
    };
  }
  return { allowed: true };
}
