import React, { useState } from 'react';
import { MapPin, Navigation, ShieldCheck, Star } from 'lucide-react';
import type { ClinicWithDistance } from '../domain/types';

interface InteractiveClinicMapProps {
  clinics: ClinicWithDistance[];
  userLat: number | null;
  userLng: number | null;
  radiusKm: number;
  onSelectClinic: (clinic: ClinicWithDistance) => void;
}

export function InteractiveClinicMap({
  clinics,
  userLat,
  userLng,
  radiusKm,
  onSelectClinic,
}: InteractiveClinicMapProps) {
  const [focusedId, setFocusedId] = useState<string | null>(clinics[0]?.id ?? null);

  const centerLat = userLat ?? clinics[0]?.lat ?? -23.5614;
  const centerLng = userLng ?? clinics[0]?.lng ?? -46.6559;

  // Scale map span proportionally to visible clinics or radius so pins distribute cleanly
  const maxDelta = clinics.reduce((acc, c) => {
    const dLat = Math.abs(c.lat - centerLat);
    const dLng = Math.abs(c.lng - centerLng);
    return Math.max(acc, dLat, dLng);
  }, 0);
  const degreeSpan = Math.max(0.025, Math.min((radiusKm / 111) * 1.4, Math.max(maxDelta * 2.6, 0.06)));

  const project = (lat: number, lng: number, idx: number) => {
    let x = 50 + ((lng - centerLng) / degreeSpan) * 38;
    let y = 50 - ((lat - centerLat) / degreeSpan) * 38;
    // Slight deterministic spiral nudge when a clinic is right at user center so it never covers user marker
    const distFromCenter = Math.hypot(x - 50, y - 50);
    if (distFromCenter < 6) {
      const angle = (idx * 135 * Math.PI) / 180;
      x += Math.cos(angle) * 8;
      y += Math.sin(angle) * 8;
    }
    return {
      x: Math.max(12, Math.min(88, x)),
      y: Math.max(16, Math.min(86, y)),
    };
  };

  const focusedClinic = clinics.find((c) => c.id === focusedId) ?? clinics[0] ?? null;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
        <div className="flex items-center gap-2 text-xs text-slate-700 font-medium">
          <Navigation className="w-4 h-4 text-blue-700" />
          <span>Mapa interativo de proximidade (raio de {radiusKm} km)</span>
        </div>
        <span className="text-xs text-slate-500 tabular-nums">
          {clinics.length} {clinics.length === 1 ? 'clínica' : 'clínicas'} no raio
        </span>
      </div>

      <div className="relative h-[340px] sm:h-[400px] w-full bg-gradient-to-br from-blue-50 via-sky-50/60 to-slate-100 select-none overflow-hidden">
        {/* Clean proportional cartographic grid */}
        <div
          className="absolute inset-0 opacity-40 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(37,99,235,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,99,235,0.12) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        {/* True circular radius rings */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-64 h-64 sm:w-72 sm:h-72 rounded-full border-2 border-dashed border-blue-500/35 bg-blue-500/5 flex items-center justify-center">
            <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full border border-blue-400/25" />
          </div>
        </div>

        {/* User location marker */}
        {userLat !== null && userLng !== null && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center pointer-events-none"
            style={{ left: '50%', top: '50%' }}
          >
            <div className="w-4 h-4 rounded-full bg-blue-700 border-2 border-white shadow-md" />
            <span className="mt-1 text-[10px] font-semibold bg-white/95 text-slate-800 px-1.5 py-0.5 rounded border border-slate-200 whitespace-nowrap shadow-xs">
              Você
            </span>
          </div>
        )}

        {/* Clinic pins (compact markers + floating label only on selected pin to avoid overlaps) */}
        {clinics.map((clinic, idx) => {
          const pos = project(clinic.lat, clinic.lng, idx);
          const isSelected = focusedClinic?.id === clinic.id;
          return (
            <button
              key={clinic.id}
              type="button"
              onClick={() => setFocusedId(clinic.id)}
              aria-label={`Selecionar ${clinic.name} no mapa`}
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-full transition-transform duration-150 flex flex-col items-center ${
                isSelected ? 'scale-105 z-30' : 'z-20 hover:scale-105'
              }`}
            >
              {isSelected ? (
                <span className="mb-0.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold shadow-md border bg-blue-700 text-white border-blue-800 whitespace-nowrap max-w-[190px] truncate">
                  {clinic.isSponsored ? 'Patrocinado · ' : ''}
                  {clinic.name}
                </span>
              ) : (
                <span
                  className={`mb-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold shadow-xs border tabular-nums ${
                    clinic.isSponsored
                      ? 'bg-sky-50 text-blue-800 border-blue-300'
                      : 'bg-white text-slate-800 border-slate-300'
                  }`}
                >
                  {clinic.distanceKm !== null ? `${clinic.distanceKm.toFixed(1)} km` : idx + 1}
                </span>
              )}
              <MapPin
                className={`w-6 h-6 drop-shadow-sm ${
                  isSelected
                    ? 'text-blue-700 fill-blue-100'
                    : clinic.isSponsored
                      ? 'text-sky-600 fill-white'
                      : 'text-slate-700 fill-white'
                }`}
              />
            </button>
          );
        })}

        {clinics.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="bg-white/95 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-600 text-center max-w-sm">
              Nenhuma clínica encontrada dentro do raio de {radiusKm} km para os filtros atuais.
            </div>
          </div>
        )}
      </div>

      {/* Selected clinic quick bar */}
      {focusedClinic && (
        <div className="p-4 border-t border-slate-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-slate-900 truncate">{focusedClinic.name}</h4>
              {focusedClinic.isSponsored && (
                <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                  Patrocinado
                </span>
              )}
              {focusedClinic.clinicVerifiedBadge && (
                <span className="inline-flex items-center gap-1 text-xs text-blue-700 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Cadastro verificado
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              {focusedClinic.address} · {focusedClinic.neighborhood}, {focusedClinic.city}
              {focusedClinic.distanceKm !== null ? ` · ${focusedClinic.distanceKm.toFixed(1)} km` : ''}
              {focusedClinic.ratingCount > 0 ? (
                <span className="inline-flex items-center gap-0.5 ml-2 text-slate-800 font-medium">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                  {focusedClinic.ratingAvg.toFixed(1)}
                </span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectClinic(focusedClinic)}
            className="px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            Abrir perfil e horários
          </button>
        </div>
      )}
    </div>
  );
}
