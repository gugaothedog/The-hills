import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ClinicPaginationBarProps {
  page: number;
  totalPages: number;
  totalCount: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
}

export function ClinicPaginationBar({
  page,
  totalPages,
  totalCount,
  itemLabel = 'itens',
  onPageChange,
}: ClinicPaginationBarProps) {
  if (totalCount === 0 && totalPages <= 1) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
      <span className="text-slate-500 tabular-nums">
        Página <strong className="text-slate-900">{page}</strong> de{' '}
        <strong className="text-slate-900">{totalPages}</strong> · {totalCount} {itemLabel}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Anterior
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
        >
          Próxima
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
