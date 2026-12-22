import type { Clinic, PlanConfig, PlanFeatures, PlanId } from './types';

export const UNIFIED_PLAN: PlanConfig = {
  id: 'completo',
  name: 'Plano Único OdontoConnect',
  tagline:
    'Acesso completo ao aplicativo, agenda inteligente, equipe, QR Code, destaque e relatórios por um valor mensal único.',
  priceMonthly: 49.99,
  active: true,
  maxProfessionals: 20,
  maxStaff: 15,
  maxUnits: 5,
  maxStorageMb: 500,
  maxPhotos: 20,
  features: {
    publicProfile: true,
    organicSearch: true,
    proximitySearch: true,
    basicSchedule: true,
    basicNotifications: true,
    featuredCarousel: true,
    featuredCardHighlight: true,
    expandedPhotos: true,
    weeklyMonthlyCalendar: true,
    calendarFilters: true,
    basicStats: true,
    sponsoredHomeSlots: true,
    sponsoredSearchBoost: true,
    sponsoredRotation: true,
    advancedReports: true,
    waitlist: true,
    multiProfessionals: true,
    staffPermissions: true,
    uniqueLink: true,
    exclusiveQrCode: true,
    exportReports: true,
  },
  updatedAt: '2026-12-09T00:00:00.000Z',
};

export const DEFAULT_PLANS: Record<PlanId, PlanConfig> = {
  completo: UNIFIED_PLAN,
  essencial: { ...UNIFIED_PLAN, id: 'essencial' },
  destaque: { ...UNIFIED_PLAN, id: 'destaque' },
  premium: { ...UNIFIED_PLAN, id: 'premium' },
};

export function resolvePlan(plans: Record<PlanId, PlanConfig>, planId: PlanId | string): PlanConfig {
  return plans[planId as PlanId] ?? plans.completo ?? UNIFIED_PLAN;
}

export interface FeatureAccessResult {
  allowed: boolean;
  reason?: string;
  requiredPlan?: PlanId;
}

const FEATURE_LABELS: Record<keyof PlanFeatures, string> = {
  publicProfile: 'Perfil público da clínica',
  organicSearch: 'Aparecer nas pesquisas orgânicas',
  proximitySearch: 'Pesquisa por proximidade',
  basicSchedule: 'Agenda diária e agendamentos',
  basicNotifications: 'Notificações básicas',
  featuredCarousel: 'Carrosséis de clínicas em destaque',
  featuredCardHighlight: 'Cartão de apresentação em destaque',
  expandedPhotos: 'Exibição ampliada de fotos',
  weeklyMonthlyCalendar: 'Agenda semanal e mensal',
  calendarFilters: 'Filtros avançados da agenda',
  basicStats: 'Estatísticas de visualizações e cliques',
  sponsoredHomeSlots: 'Espaços patrocinados na página inicial',
  sponsoredSearchBoost: 'Exposição patrocinada em pesquisas',
  sponsoredRotation: 'Sistema de rodízio patrocinado',
  advancedReports: 'Relatórios avançados de desempenho',
  waitlist: 'Lista de espera de pacientes',
  multiProfessionals: 'Cadastro de múltiplos profissionais',
  staffPermissions: 'Funcionários com permissões individuais',
  uniqueLink: 'Link exclusivo da clínica',
  exclusiveQrCode: 'QR Code exclusivo de agendamento',
  exportReports: 'Exportação de informações e relatórios',
};

/**
 * Central permission gate: active R$ 49,99 subscription unlocks all dashboard capabilities.
 * Public visibility & verified badges remain separately gated by Dentist Verification ('aprovado').
 */
export function checkClinicFeatureAccess(
  clinic: Pick<Clinic, 'planId' | 'subscriptionStatus' | 'isSuspended'>,
  plans: Record<PlanId, PlanConfig>,
  feature: keyof PlanFeatures
): FeatureAccessResult {
  if (clinic.isSuspended) {
    return {
      allowed: false,
      reason: 'Esta clínica está temporariamente suspensa pela administração.',
    };
  }
  if (clinic.subscriptionStatus !== 'active') {
    return {
      allowed: false,
      requiredPlan: 'completo',
      reason: `Sua assinatura de R$ 49,99/mês está com status "${clinic.subscriptionStatus}". Regularize a mensalidade para liberar todos os recursos.`,
    };
  }
  const plan = resolvePlan(plans, clinic.planId);
  if (!plan || !plan.active) {
    return {
      allowed: false,
      requiredPlan: 'completo',
      reason: 'Plano não encontrado ou inativo.',
    };
  }

  if (!plan.features[feature]) {
    const label = FEATURE_LABELS[feature];
    return {
      allowed: false,
      requiredPlan: 'completo',
      reason: `"${label}" está temporariamente desabilitado na configuração do plano.`,
    };
  }

  return { allowed: true };
}

export function checkNumericLimit(
  clinic: Pick<Clinic, 'planId' | 'subscriptionStatus' | 'isSuspended'>,
  plans: Record<PlanId, PlanConfig>,
  limitKey: 'maxProfessionals' | 'maxStaff' | 'maxPhotos' | 'maxUnits',
  currentCount: number
): FeatureAccessResult {
  if (clinic.isSuspended || clinic.subscriptionStatus !== 'active') {
    return {
      allowed: false,
      requiredPlan: 'completo',
      reason: 'Assinatura inativa ou clínica suspensa.',
    };
  }
  const plan = resolvePlan(plans, clinic.planId);
  const maxAllowed = plan[limitKey];
  if (currentCount >= maxAllowed) {
    return {
      allowed: false,
      reason: `Limite máximo de ${maxAllowed} registros atingido neste item.`,
    };
  }
  return { allowed: true };
}
