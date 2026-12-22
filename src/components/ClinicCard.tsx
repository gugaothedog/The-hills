import React from 'react';
import { Navigation, ShieldCheck, Star, ArrowUpRight, Building2 } from 'lucide-react';
import { formatDistanceLabel } from '../domain/geo';
import type { ClinicWithDistance } from '../domain/types';

interface ClinicCardProps {
  clinic: ClinicWithDistance;
  onSelect: (clinic: ClinicWithDistance) => void;
  variant?: 'carousel' | 'list';
}

export const ClinicCard = React.memo(function ClinicCard({
  clinic,
  onSelect,
  variant = 'carousel',
}: ClinicCardProps) {
  const isFeatured =
    clinic.isFeatured || clinic.planId === 'completo' || clinic.planId === 'destaque' || clinic.planId === 'premium';
  const coverPhoto = clinic.photoUrls[0];
  const distanceLabel = formatDistanceLabel(clinic.distanceKm);

  return (
    <article
      className={`group bg-white rounded-2xl border transition-colors duration-150 overflow-hidden flex flex-col ${
        variant === 'carousel' ? 'w-[288px] sm:w-[320px] shrink-0 snap-start' : 'w-full'
      } ${
        clinic.isSponsored
          ? 'border-blue-300 shadow-xs md:hover:shadow-md hover:border-blue-400'
          : isFeatured
            ? 'border-blue-200 shadow-xs md:hover:shadow-md'
            : 'border-slate-200 hover:border-blue-200 md:hover:shadow-sm'
      }`}
    >
      <div className="relative h-40 w-full bg-gradient-to-br from-blue-50 via-slate-50 to-blue-100 overflow-hidden">
        {coverPhoto ? (
          <img
            src={coverPhoto}
            alt={`Foto da clínica ${clinic.name}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover md:group-hover:scale-[1.03] md:transition-transform md:duration-300"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-blue-700/70 gap-2 p-4">
            <Building2 className="w-8 h-8" />
            <span className="text-xs font-medium text-center">{clinic.name}</span>
          </div>
        )}

        {clinic.isSponsored && (
          <div className="absolute top-3 left-3 bg-blue-700 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md shadow-xs">
            Patrocinado
          </div>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-start justify-between gap-2.5">
            <h3 className="text-base font-semibold text-slate-900 leading-snug line-clamp-1 min-w-0">
              {clinic.name}
            </h3>
            {distanceLabel && (
              <span
                className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-blue-50 border border-blue-200/80 px-2 py-1 text-xs font-semibold text-blue-700 tabular-nums whitespace-nowrap"
                title={`Distância aproximada até você: ${distanceLabel}`}
              >
                <Navigation className="w-3 h-3 text-blue-600 shrink-0" />
                <span>{distanceLabel}</span>
              </span>
            )}
          </div>

          <div className="mt-1 flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-600">
            <span>{clinic.neighborhood}</span>
            <span aria-hidden="true">·</span>
            <span>
              {clinic.city}/{clinic.state}
            </span>
            {clinic.ratingCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-slate-800 font-medium tabular-nums">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                  {clinic.ratingAvg.toFixed(1)} ({clinic.ratingCount})
                </span>
              </>
            )}
          </div>

          <p className="mt-2 text-xs text-slate-500 line-clamp-2 leading-relaxed">
            {clinic.specialties.slice(0, 3).join(' · ')}
            {clinic.specialties.length > 3 ? ` · +${clinic.specialties.length - 3}` : ''}
          </p>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs text-blue-700 font-medium truncate">
            {clinic.verificationStatus === 'aprovado' && clinic.clinicVerifiedBadge && (
              <span className="inline-flex items-center gap-1 truncate">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Cadastro verificado</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelect(clinic)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
          >
            Ver perfil
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
});
