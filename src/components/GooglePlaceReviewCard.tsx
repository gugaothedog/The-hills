import React from 'react';
import { ExternalLink, MapPin, MessageSquareQuote, Star } from 'lucide-react';
import type { GoogleTopRatedPlace } from '../domain/googlePlaces';

interface GooglePlaceReviewCardProps {
  place: GoogleTopRatedPlace;
}

export const GooglePlaceReviewCard = React.memo(function GooglePlaceReviewCard({
  place,
}: GooglePlaceReviewCardProps) {
  return (
    <article className="w-[288px] sm:w-[320px] shrink-0 snap-start bg-white rounded-2xl border border-slate-200 hover:border-blue-300 md:hover:shadow-sm transition-colors duration-150 p-4 flex flex-col justify-between gap-3">
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 leading-snug line-clamp-1">
              {place.name}
            </h3>
            {place.address && (
              <p className="text-xs text-slate-500 mt-0.5 line-clamp-1 flex items-center gap-1">
                <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                <span className="truncate">{place.address}</span>
              </p>
            )}
          </div>

          <div className="shrink-0 bg-amber-50 border border-amber-200 text-amber-900 px-2 py-1 rounded-xl text-xs font-extrabold tabular-nums inline-flex items-center gap-1">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
            <span>{place.rating.toFixed(1)}</span>
          </div>
        </div>

        <div className="text-[11px] font-medium text-slate-600 tabular-nums">
          {place.userRatingCount > 0
            ? `${place.userRatingCount.toLocaleString('pt-BR')} avaliações no Google`
            : 'Avaliação verificada no Google'}
        </div>

        {place.topReview ? (
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-1.5">
            {place.topReview.text ? (
              <div className="flex items-start gap-1.5">
                <MessageSquareQuote className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                <p className="text-xs text-slate-700 leading-relaxed line-clamp-3">
                  “{place.topReview.text}”
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-600 italic">
                Avaliação com {place.topReview.rating ?? place.rating} estrelas no Google.
              </p>
            )}

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pt-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                {place.topReview.authorAttribution.photoUri && (
                  <img
                    src={place.topReview.authorAttribution.photoUri}
                    alt={place.topReview.authorAttribution.displayName}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full object-cover shrink-0"
                  />
                )}
                {place.topReview.authorAttribution.uri ? (
                  <a
                    href={place.topReview.authorAttribution.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-slate-700 hover:text-blue-700 hover:underline truncate"
                  >
                    {place.topReview.authorAttribution.displayName}
                  </a>
                ) : (
                  <span className="font-semibold text-slate-700 truncate">
                    {place.topReview.authorAttribution.displayName}
                  </span>
                )}
              </div>
              {place.topReview.relativePublishTimeDescription && (
                <span className="shrink-0 text-[10px] text-slate-400">
                  {place.topReview.relativePublishTimeDescription}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs text-slate-500">
            Consulte comentários e detalhes completos diretamente no Google Maps.
          </div>
        )}
      </div>

      <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-500">
          Via Google Maps
        </span>
        <a
          href={place.reviewsUri || place.placeUri}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold transition-colors whitespace-nowrap"
        >
          Ver no Google
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </article>
  );
});
