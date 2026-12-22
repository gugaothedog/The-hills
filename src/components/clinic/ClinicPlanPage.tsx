import React, { useState } from 'react';
import { Check, CheckCircle2, CreditCard } from 'lucide-react';
import { paginateItems } from '../../domain/clinicWorkspace';
import type { PaymentMethodType, PlanConfig, Subscription } from '../../domain/types';
import { ClinicPaginationBar } from './ClinicPaginationBar';

type PlanSubPage = 'assinatura' | 'historico';

interface ClinicPlanPageProps {
  plan: PlanConfig;
  subscription?: Subscription;
  onUpdatePaymentMethod: (method: PaymentMethodType) => Promise<{ ok: boolean; error?: string }>;
  onFeedback: (type: 'ok' | 'err', text: string) => void;
}

export function ClinicPlanPage({
  plan,
  subscription,
  onUpdatePaymentMethod,
  onFeedback,
}: ClinicPlanPageProps) {
  const [subPage, setSubPage] = useState<PlanSubPage>('assinatura');
  const [payPage, setPayPage] = useState(1);
  const [subMethodBusy, setSubMethodBusy] = useState(false);

  const pagedHistory = paginateItems(subscription?.paymentHistory ?? [], payPage, 5);

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Sub-páginas da assinatura"
        className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl"
      >
        {(
          [
            ['assinatura', `Assinatura (R$ ${plan.priceMonthly.toFixed(2).replace('.', ',')})`],
            ['historico', `Histórico (${subscription?.paymentHistory.length ?? 0})`],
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

      {/* SUB-PAGE 1: ASSINATURA ÚNICA */}
      {subPage === 'assinatura' && (
        <div className="rounded-2xl border-2 border-blue-700 bg-blue-50/40 p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">{plan.name}</h2>
              <p className="text-xs text-slate-600 mt-0.5">{plan.tagline}</p>
            </div>
            <div className="text-3xl font-extrabold text-blue-700 tabular-nums">
              R$ {plan.priceMonthly.toFixed(2).replace('.', ',')}
              <span className="text-xs font-normal text-slate-500">/mês</span>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs text-slate-700">
            <div className="flex items-center gap-1.5">
              <Check className="w-4 h-4 text-blue-700" /> Até {plan.maxProfessionals} profissionais
            </div>
            <div className="flex items-center gap-1.5">
              <Check className="w-4 h-4 text-blue-700" /> Até {plan.maxStaff} funcionários
            </div>
            <div className="flex items-center gap-1.5">
              <Check className="w-4 h-4 text-blue-700" /> Até {plan.maxPhotos} fotos ({plan.maxStorageMb} MB)
            </div>
            <div className="flex items-center gap-1.5">
              <Check className="w-4 h-4 text-blue-700" /> Agenda diária, semanal e mensal
            </div>
            <div className="flex items-center gap-1.5">
              <Check className="w-4 h-4 text-blue-700" /> Lista de espera, QR Code e link exclusivo
            </div>
            <div className="flex items-center gap-1.5">
              <Check className="w-4 h-4 text-blue-700" /> Estatísticas, relatórios e exportação CSV
            </div>
          </div>

          <div className="pt-4 border-t border-blue-200/80 space-y-2.5">
            <div className="text-xs font-bold text-slate-900">
              Meio de pagamento (configuração de chave PIX ou Cartão será feita posteriormente)
            </div>
            <div className="flex flex-wrap gap-2.5">
              {(
                [
                  ['pix', 'PIX (configurar chave depois)'],
                  ['credit_card', 'Cartão de Crédito (configurar gateway depois)'],
                ] as const
              ).map(([method, label]) => {
                const selected = (subscription?.paymentMethodType || 'pending_setup') === method;
                return (
                  <button
                    key={method}
                    type="button"
                    disabled={subMethodBusy}
                    onClick={async () => {
                      setSubMethodBusy(true);
                      const res = await onUpdatePaymentMethod(method);
                      setSubMethodBusy(false);
                      onFeedback(
                        res.ok ? 'ok' : 'err',
                        res.ok
                          ? `Forma de pagamento atualizada para ${label}.`
                          : res.error || 'Erro ao atualizar.'
                      );
                    }}
                    className={`px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-PAGE 2: HISTÓRICO DE FATURAS */}
      {subPage === 'historico' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-blue-700" />
              Histórico da assinatura mensal
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Valor mensal fixo de R$ {plan.priceMonthly.toFixed(2).replace('.', ',')}, sem comissão por consulta.
              {subscription ? ` · Próxima renovação: ${subscription.renewalDate}` : ''}
            </p>
          </div>

          {pagedHistory.totalCount === 0 ? (
            <p className="text-xs text-slate-500 py-4">Nenhuma cobrança registrada.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {pagedHistory.items.map((pay) => (
                <div key={pay.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{pay.methodLabel}</div>
                    <div className="text-slate-500 tabular-nums">{pay.date}</div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-bold text-slate-900">
                      R$ {pay.amountBrl.toFixed(2).replace('.', ',')}
                    </div>
                    <div className="text-emerald-700 font-semibold flex items-center gap-1 justify-end">
                      <CheckCircle2 className="w-3 h-3" />
                      {pay.status === 'paid' ? 'Pago' : pay.status}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <ClinicPaginationBar
            page={pagedHistory.page}
            totalPages={pagedHistory.totalPages}
            totalCount={pagedHistory.totalCount}
            itemLabel="faturas"
            onPageChange={setPayPage}
          />
        </div>
      )}
    </div>
  );
}
