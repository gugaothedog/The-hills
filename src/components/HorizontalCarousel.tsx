import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { findNextCarouselStop } from '../domain/carousel';

interface HorizontalCarouselProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  autoScroll?: boolean;
  ratchetLock?: 'start' | 'end';
  children: React.ReactNode;
  emptyMessage?: string;
  isEmpty?: boolean;
}

export function HorizontalCarousel({
  title,
  subtitle,
  badgeText,
  ratchetLock,
  children,
  emptyMessage = 'Nenhuma clínica disponível nesta seção no momento.',
  isEmpty = false,
}: HorizontalCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [navState, setNavState] = useState({
    canPrev: false,
    canNext: false,
  });

  const syncScrollEdges = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const canPrev = el.scrollLeft > 8;
    const canNext = el.scrollLeft < maxScroll - 8;
    setNavState((prev) =>
      prev.canPrev === canPrev && prev.canNext === canNext ? prev : { canPrev, canNext }
    );
  }, []);

  const handleTrackScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      syncScrollEdges();
    });
  }, [syncScrollEdges]);

  useEffect(() => {
    syncScrollEdges();
    const el = trackRef.current;
    if (!el) return;

    const handleResize = () => syncScrollEdges();
    window.addEventListener('resize', handleResize);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    observer?.observe(el);

    return () => {
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [syncScrollEdges, children, isEmpty]);

  const stepRatchet = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const trackRect = el.getBoundingClientRect();
    const cardOffsets = Array.from(el.children).map((child) => {
      const rect = (child as HTMLElement).getBoundingClientRect();
      return Math.round(rect.left - trackRect.left + el.scrollLeft);
    });
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const targetLeft = findNextCarouselStop(cardOffsets, el.scrollLeft, maxScroll, direction);
    el.scrollTo({
      left: targetLeft,
      behavior: 'smooth',
    });
  };

  const sectionSnapClass =
    ratchetLock === 'end'
      ? 'md:snap-end md:snap-always md:scroll-mb-6'
      : ratchetLock === 'start'
        ? 'md:snap-start md:snap-always scroll-mt-24'
        : '';

  return (
    <section className={`space-y-3 ${sectionSnapClass}`} aria-label={title}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              {title}
            </h2>
            {badgeText && (
              <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                {badgeText}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">{subtitle}</p>
          )}
        </div>

        {!isEmpty && (navState.canPrev || navState.canNext) && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!navState.canPrev}
              onClick={() => stepRatchet('left')}
              aria-label={`Card anterior em ${title}`}
              className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!navState.canNext}
              onClick={() => stepRatchet('right')}
              aria-label={`Próximo card em ${title}`}
              className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center justify-center transition-colors disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {isEmpty ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-500">
          {emptyMessage}
        </div>
      ) : (
        <div
          ref={trackRef}
          onScroll={handleTrackScroll}
          className="flex gap-3.5 sm:gap-4 overflow-x-auto pb-2 snap-x snap-proximity overscroll-x-contain md:scroll-smooth scrollbar-none"
        >
          {children}
        </div>
      )}
    </section>
  );
}
