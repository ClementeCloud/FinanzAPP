import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Info,
  Plus,
  SlidersHorizontal,
  Target,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { BudgetFormModal, type BudgetSavePayload } from '../components/BudgetFormModal';
import { CategoryIcon } from '../components/CategoryIcon';
import { Money } from '../components/Money';
import { SubscriptionsSection } from '../components/SubscriptionsSection';
import { SwipeableBudgetCard } from '../components/SwipeableBudgetCard';
import type { PriceIncreaseAlert } from '../lib/catalogSync';
import type {
  BudgetItem,
  CreditCard,
  CustomCategoryItem,
  StreamingCatalog,
  Subscription,
  Transaction,
} from '../types/finance';
import { computeMonthlySummary, getSubscriptionMonthlyAmount } from '../utils/creditRadar';
import { formatMonthLabel, getMonthKey } from '../utils/format';

export type BudgetsSubView = 'presupuestos' | 'suscripciones';

interface BudgetsViewProps {
  transactions: Transaction[];
  cards: CreditCard[];
  subscriptions: Subscription[];
  catalog: StreamingCatalog | null;
  usdToMxnRate: number;
  priceAlerts: PriceIncreaseAlert[];
  budgetItems: BudgetItem[];
  customCategories: CustomCategoryItem[];
  privacyMode: boolean;
  activeSegment: BudgetsSubView;
  onChangeSegment: (segment: BudgetsSubView) => void;
  focusedSubscriptionId?: string | null;
  onClearFocusedSubscription?: () => void;
  focusedBudgetId?: string | null;
  onClearFocusedBudget?: () => void;
  onSaveBudgetItem: (payload: BudgetSavePayload, existingId?: string) => void;
  onDeleteBudgetItem: (id: string) => void;
  onRegisterFixedPayment: (budget: BudgetItem, amount: number) => Promise<boolean>;
  onAddSubscription: (sub: Omit<Subscription, 'id'>) => void;
  onUpdateSubscription: (sub: Subscription) => void;
  onDeleteSubscription: (id: string) => void;
  onExportSubscription: (sub: Subscription) => void;
  onExportTrialReminder: (sub: Subscription) => void;
  onAcceptNewPrice: (alert: PriceIncreaseAlert) => void;
  onKeepCurrentPrice: (alert: PriceIncreaseAlert) => void;
  onMarkForCancel: (alert: PriceIncreaseAlert) => void;
}

type FixedCoverageStatus = 'paid' | 'covered' | 'partial' | 'unfunded';

interface EvaluatedFixedItem {
  item: BudgetItem;
  spent: number;
  status: FixedCoverageStatus;
  coveredAmount: number;
  missingAmount: number;
  coveragePct: number;
}

function getTrafficLight(pct: number) {
  if (pct >= 100) {
    return {
      color: 'var(--danger)',
      soft: 'var(--danger-soft)',
      label: 'Excedido',
    };
  }
  if (pct >= 80) {
    return {
      color: 'var(--warning)',
      soft: 'var(--warning-soft)',
      label: 'Alerta',
    };
  }
  return {
    color: 'var(--positive)',
    soft: 'var(--positive-soft)',
    label: 'En control',
  };
}

export function BudgetsView({
  transactions,
  cards,
  subscriptions,
  catalog,
  usdToMxnRate,
  priceAlerts,
  budgetItems,
  customCategories,
  privacyMode,
  activeSegment,
  onChangeSegment,
  focusedSubscriptionId,
  onClearFocusedSubscription,
  focusedBudgetId,
  onClearFocusedBudget,
  onSaveBudgetItem,
  onDeleteBudgetItem,
  onRegisterFixedPayment,
  onAddSubscription,
  onUpdateSubscription,
  onDeleteSubscription,
  onExportSubscription,
  onExportTrialReminder,
  onAcceptNewPrice,
  onKeepCurrentPrice,
  onMarkForCancel,
}: BudgetsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetItem | null>(null);
  const [openCardId, setOpenCardId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusedBudgetId) return;
    const target = budgetItems.find((b) => b.id === focusedBudgetId);
    if (target) {
      setEditingBudget(target);
      setFormOpen(true);
    }
    onClearFocusedBudget?.();
  }, [focusedBudgetId, budgetItems, onClearFocusedBudget]);

  const presupuestosTabRef = useRef<HTMLButtonElement>(null);
  const suscripcionesTabRef = useRef<HTMLButtonElement>(null);

  const currentMonthKey = getMonthKey(new Date());
  const summary = useMemo(
    () => computeMonthlySummary(transactions, cards, currentMonthKey),
    [transactions, cards, currentMonthKey]
  );

  const monthlyIncome = summary.totalIncome;

  const { activeSubsCount, totalSubscriptionsMonthly } = useMemo(() => {
    const active = subscriptions.filter((s) => s.active);
    const total = active.reduce(
      (sum, s) => sum + getSubscriptionMonthlyAmount(s, usdToMxnRate),
      0
    );
    return { activeSubsCount: active.length, totalSubscriptionsMonthly: total };
  }, [subscriptions, usdToMxnRate]);

  const {
    fixedEvaluated,
    variableItems,
    totalFixedCategories,
    totalFixedCommitments,
    totalVariableLimits,
    totalPlanned,
  } = useMemo(() => {
    const fixedRaw: BudgetItem[] = [];
    const variableRaw: BudgetItem[] = [];

    for (const item of budgetItems) {
      if (item.type === 'fixed') fixedRaw.push(item);
      else variableRaw.push(item);
    }

    // Order fixed expenses by nearest dueDay first (items without dueDay at the end)
    const sortedFixed = [...fixedRaw].sort((a, b) => (a.dueDay ?? 99) - (b.dueDay ?? 99));

    // Deduct already-paid fixed commitments and active subscriptions from the monthly income pool
    // so remaining income cascades across unpaid fixed apartados cleanly.
    let paidFixedCommitment = 0;
    for (const item of sortedFixed) {
      const spent = summary.expensesByCategory[item.category] ?? 0;
      if (spent >= item.limit) {
        paidFixedCommitment += item.limit;
      }
    }

    let remainingIncome = Math.max(0, monthlyIncome - paidFixedCommitment);

    const evaluated: EvaluatedFixedItem[] = sortedFixed.map((item) => {
      const spent = summary.expensesByCategory[item.category] ?? 0;
      if (spent >= item.limit) {
        return {
          item,
          spent,
          status: 'paid',
          coveredAmount: item.limit,
          missingAmount: 0,
          coveragePct: 100,
        };
      }

      if (remainingIncome >= item.limit) {
        remainingIncome -= item.limit;
        return {
          item,
          spent,
          status: 'covered',
          coveredAmount: item.limit,
          missingAmount: 0,
          coveragePct: 100,
        };
      }

      if (remainingIncome > 0) {
        const coveredAmount = remainingIncome;
        const missingAmount = Math.max(0, item.limit - coveredAmount);
        const coveragePct = Math.min(99, Math.round((coveredAmount / item.limit) * 100));
        remainingIncome = 0;
        return {
          item,
          spent,
          status: 'partial',
          coveredAmount,
          missingAmount,
          coveragePct,
        };
      }

      return {
        item,
        spent,
        status: 'unfunded',
        coveredAmount: 0,
        missingAmount: item.limit,
        coveragePct: 0,
      };
    });

    const fixedCatSum = sortedFixed.reduce((sum, it) => sum + it.limit, 0);
    const fixedTotal = fixedCatSum + totalSubscriptionsMonthly;
    const variableSum = variableRaw.reduce((sum, it) => sum + it.limit, 0);

    return {
      fixedEvaluated: evaluated,
      variableItems: variableRaw,
      totalFixedCategories: fixedCatSum,
      totalFixedCommitments: fixedTotal,
      totalVariableLimits: variableSum,
      totalPlanned: fixedTotal + variableSum,
    };
  }, [budgetItems, summary.expensesByCategory, monthlyIncome, totalSubscriptionsMonthly]);

  const fixedCovered = monthlyIncome >= totalFixedCommitments;
  const fixedShortfall = Math.max(0, totalFixedCommitments - monthlyIncome);
  const freeAfterFixed = Math.max(0, monthlyIncome - totalFixedCommitments);
  const fixedCoveragePct =
    totalFixedCommitments > 0
      ? Math.min(100, (monthlyIncome / totalFixedCommitments) * 100)
      : monthlyIncome > 0
        ? 100
        : 0;
  const planExcess = Math.max(0, totalPlanned - monthlyIncome);

  const openNewBudget = () => {
    setEditingBudget(null);
    setFormOpen(true);
  };

  const openEditBudget = (item: BudgetItem) => {
    setEditingBudget(item);
    setFormOpen(true);
  };

  const handleSegmentKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next: BudgetsSubView =
        activeSegment === 'presupuestos' ? 'suscripciones' : 'presupuestos';
      onChangeSegment(next);
      if (next === 'presupuestos') presupuestosTabRef.current?.focus();
      else suscripcionesTabRef.current?.focus();
    }
  };

  const editingFixedPaid =
    editingBudget?.type === 'fixed' &&
    (summary.expensesByCategory[editingBudget.category] ?? 0) >= editingBudget.limit;

  return (
    <div className="space-y-4 tab-enter pb-28">
      {/* iOS Segmented Control: Presupuestos | Suscripciones */}
      <div
        role="tablist"
        aria-label="Secciones de presupuestos y suscripciones"
        onKeyDown={handleSegmentKeyDown}
        className="grid grid-cols-2 p-1 rounded-[14px]"
        style={{ backgroundColor: 'var(--bg-grouped)' }}
      >
        <button
          ref={presupuestosTabRef}
          id="segment-tab-presupuestos"
          type="button"
          role="tab"
          aria-selected={activeSegment === 'presupuestos'}
          tabIndex={activeSegment === 'presupuestos' ? 0 : -1}
          onClick={() => onChangeSegment('presupuestos')}
          className="relative min-h-[38px] px-2.5 rounded-[10px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          style={{
            backgroundColor:
              activeSegment === 'presupuestos' ? 'var(--bg-surface)' : 'transparent',
            color:
              activeSegment === 'presupuestos' ? 'var(--text-primary)' : 'var(--text-secondary)',
            boxShadow:
              activeSegment === 'presupuestos' ? '0 1px 3px rgba(0, 0, 0, 0.14)' : 'none',
          }}
        >
          <span>Presupuestos</span>
          <span
            className="text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full"
            style={{
              backgroundColor:
                activeSegment === 'presupuestos' ? 'var(--accent-soft)' : 'transparent',
              color:
                activeSegment === 'presupuestos' ? 'var(--accent)' : 'var(--text-tertiary)',
            }}
          >
            {budgetItems.length}
          </span>
        </button>

        <button
          ref={suscripcionesTabRef}
          id="segment-tab-suscripciones"
          type="button"
          role="tab"
          aria-selected={activeSegment === 'suscripciones'}
          tabIndex={activeSegment === 'suscripciones' ? 0 : -1}
          onClick={() => onChangeSegment('suscripciones')}
          className="relative min-h-[38px] px-2.5 rounded-[10px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          style={{
            backgroundColor:
              activeSegment === 'suscripciones' ? 'var(--bg-surface)' : 'transparent',
            color:
              activeSegment === 'suscripciones' ? 'var(--text-primary)' : 'var(--text-secondary)',
            boxShadow:
              activeSegment === 'suscripciones' ? '0 1px 3px rgba(0, 0, 0, 0.14)' : 'none',
          }}
        >
          <span>Suscripciones</span>
          <span
            className="text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full"
            style={{
              backgroundColor:
                activeSegment === 'suscripciones' ? 'var(--accent-soft)' : 'transparent',
              color:
                activeSegment === 'suscripciones' ? 'var(--accent)' : 'var(--text-tertiary)',
            }}
          >
            {activeSubsCount > 0 ? (
              <Money amount={Math.round(totalSubscriptionsMonthly)} privacyMode={privacyMode} />
            ) : (
              '0'
            )}
          </span>
        </button>
      </div>

      {/* Tab Panel 1: Presupuestos */}
      {activeSegment === 'presupuestos' ? (
        <div
          role="tabpanel"
          aria-labelledby="segment-tab-presupuestos"
          className="space-y-4"
        >
          {/* Top Action Header */}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Mis presupuestos</h2>
              <p className="text-[12px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {formatMonthLabel(currentMonthKey)} · Fijos y variables
              </p>
            </div>
            <button
              type="button"
              onClick={openNewBudget}
              className="btn-primary text-[13px] px-3.5 shrink-0"
            >
              <Plus size={16} strokeWidth={2.5} />
              Añadir categoría
            </button>
          </div>

          {budgetItems.length > 0 && (
            <p
              className="text-[11.5px] px-1 -mt-1.5 text-center"
              style={{ color: 'var(--text-tertiary)' }}
            >
              Toca para editar · Desliza a la izquierda para eliminar
            </p>
          )}

          {/* Top Summary Card: Ingresos Reales vs. Compromisos del Mes (shown whenever budgets OR active subscriptions exist) */}
          {(budgetItems.length > 0 || totalSubscriptionsMonthly > 0) && (
            <section className="surface-card rounded-[24px] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-[11px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Ingresos Reales vs. Compromisos del Mes
                </span>
                <span
                  className="text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                  style={{ backgroundColor: 'var(--bg-grouped)', color: 'var(--text-secondary)' }}
                >
                  {budgetItems.length} {budgetItems.length === 1 ? 'categoría' : 'categorías'}
                </span>
              </div>

              {/* Key Cash Flow Figures (flat layout with subtle divider, no nested boxes) */}
              <div className="grid grid-cols-2 gap-4">
                <div className="min-w-0">
                  <span
                    className="block text-[11.5px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Ingresos reales recibidos
                  </span>
                  <p
                    className="text-[20px] font-bold tracking-[-0.02em] mt-1 tabular-nums"
                    style={{ color: monthlyIncome > 0 ? 'var(--positive)' : 'var(--text-primary)' }}
                  >
                    <Money amount={monthlyIncome} privacyMode={privacyMode} />
                  </p>
                </div>

                <div
                  className="min-w-0 pl-4"
                  style={{ borderLeft: '1px solid var(--border-hairline)' }}
                >
                  <span
                    className="block text-[11.5px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Gastos fijos / Apartados
                  </span>
                  <p className="text-[20px] font-bold tracking-[-0.02em] mt-1 tabular-nums">
                    <Money amount={totalFixedCommitments} privacyMode={privacyMode} />
                  </p>
                  {totalSubscriptionsMonthly > 0 && (
                    <button
                      type="button"
                      onClick={() => onChangeSegment('suscripciones')}
                      className="text-[10.5px] font-medium mt-0.5 text-left cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      Incl. <Money amount={totalSubscriptionsMonthly} privacyMode={privacyMode} /> en
                      suscripciones →
                    </button>
                  )}
                </div>
              </div>

              {/* Fixed Coverage Bar & Status */}
              <div className="space-y-2">
                {totalFixedCommitments > 0 ? (
                  <>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      {fixedCovered ? (
                        <span
                          className="inline-flex items-center gap-1.5 text-[12px] font-bold px-2.5 py-1 rounded-full"
                          style={{
                            backgroundColor: 'var(--positive-soft)',
                            color: 'var(--positive)',
                          }}
                        >
                          <CheckCircle2 size={13} />
                          Fijos cubiertos (100%)
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1.5 text-[12px] font-bold px-2.5 py-1 rounded-full"
                          style={{
                            backgroundColor:
                              monthlyIncome > 0 ? 'var(--warning-soft)' : 'var(--danger-soft)',
                            color: monthlyIncome > 0 ? 'var(--warning)' : 'var(--danger)',
                          }}
                        >
                          <AlertTriangle size={13} />
                          Te faltan <Money amount={fixedShortfall} privacyMode={privacyMode} /> para
                          cubrir tus fijos
                        </span>
                      )}

                      <span
                        className="text-[12px] font-bold tabular-nums"
                        style={{
                          color: fixedCovered
                            ? 'var(--positive)'
                            : monthlyIncome > 0
                              ? 'var(--warning)'
                              : 'var(--danger)',
                        }}
                      >
                        {Math.round(fixedCoveragePct)}%
                      </span>
                    </div>

                    <div
                      className="h-2.5 w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-grouped)' }}
                      role="progressbar"
                      aria-valuenow={Math.round(fixedCoveragePct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Cobertura de gastos fijos con ingresos del mes"
                    >
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${fixedCoveragePct}%`,
                          backgroundColor: fixedCovered
                            ? 'var(--positive)'
                            : monthlyIncome > 0
                              ? 'var(--warning)'
                              : 'var(--danger)',
                        }}
                      />
                    </div>

                    {fixedCovered && (
                      <div className="flex items-center justify-between text-[12.5px] pt-0.5">
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Libre tras fijos (para variables):
                        </span>
                        <strong className="font-bold tabular-nums" style={{ color: 'var(--positive)' }}>
                          <Money amount={freeAfterFixed} privacyMode={privacyMode} />
                        </strong>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span style={{ color: 'var(--text-secondary)' }}>Libre tras fijos:</span>
                    <strong className="font-bold tabular-nums" style={{ color: 'var(--positive)' }}>
                      <Money amount={monthlyIncome} privacyMode={privacyMode} />
                    </strong>
                  </div>
                )}

                {/* Compact Planned Breakdown */}
                <div
                  className="flex items-center justify-between text-[11.5px] pt-2"
                  style={{
                    color: 'var(--text-secondary)',
                    borderTop: '1px solid var(--border-hairline)',
                  }}
                >
                  <span>
                    Total planeado ({fixedEvaluated.length} fijos
                    {activeSubsCount > 0 ? ` · ${activeSubsCount} susc.` : ''} ·{' '}
                    {variableItems.length} variables)
                  </span>
                  <strong style={{ color: 'var(--text-primary)' }} className="tabular-nums">
                    <Money amount={totalPlanned} privacyMode={privacyMode} />
                  </strong>
                </div>
              </div>

              {/* No Income Notice OR Plan vs Reality Excess Warning */}
              {monthlyIncome <= 0 ? (
                <div
                  className="rounded-[14px] px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] leading-snug"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  <Info size={16} className="shrink-0 mt-0.5" />
                  <span>
                    Registra tus ingresos del mes con <strong>+</strong> para calcular si alcanzas a
                    cubrir tus apartados.
                  </span>
                </div>
              ) : planExcess > 0 ? (
                <div
                  className="rounded-[14px] px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] leading-snug"
                  style={{
                    backgroundColor: 'var(--warning-soft)',
                    color: 'var(--warning)',
                  }}
                >
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                  <span>
                    Tus límites (
                    <Money amount={totalPlanned} privacyMode={privacyMode} className="font-bold" />)
                    superan tus ingresos actuales (
                    <Money
                      amount={monthlyIncome}
                      privacyMode={privacyMode}
                      className="font-bold"
                    />
                    ) por{' '}
                    <Money amount={planExcess} privacyMode={privacyMode} className="font-bold" />.
                  </span>
                </div>
              ) : null}
            </section>
          )}

          {/* Empty State when no budget categories exist */}
          {budgetItems.length === 0 ? (
            <section className="surface-card rounded-[24px] px-6 py-8 text-center space-y-4">
              <span
                className="h-14 w-14 rounded-[18px] mx-auto flex items-center justify-center"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Target size={28} strokeWidth={2} />
              </span>
              <div className="space-y-1.5">
                <h3 className="text-[17px] font-bold tracking-[-0.02em]">
                  Aún no tienes presupuestos definidos
                </h3>
                <p
                  className="text-[13px] leading-relaxed max-w-[290px] mx-auto"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Crea apartados para tus gastos fijos y topes variables para saber si tus ingresos
                  del mes los cubren por completo.
                </p>
              </div>
              <button type="button" onClick={openNewBudget} className="btn-primary w-full">
                <Plus size={18} strokeWidth={2.5} />
                Crear mi primer presupuesto
              </button>
            </section>
          ) : (
            <>
              {/* Section 1: Gastos Fijos y Apartados (only when items exist) */}
              {fixedEvaluated.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-1.5">
                      <CalendarClock size={14} style={{ color: 'var(--accent)' }} />
                      <h3 className="text-[13.5px] font-bold tracking-[-0.01em]">
                        Gastos Fijos y Apartados
                      </h3>
                    </div>
                    <span
                      className="text-[11.5px] font-semibold tabular-nums"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <Money amount={totalFixedCategories} privacyMode={privacyMode} />
                    </span>
                  </div>

                  <div>
                    {fixedEvaluated.map(
                      ({ item, spent, status, coveredAmount, missingAmount, coveragePct }) => {
                        const key = item.id || item.category;

                        const barColor =
                          status === 'paid'
                            ? 'var(--positive)'
                            : status === 'covered'
                              ? 'var(--accent)'
                              : status === 'partial'
                                ? 'var(--warning)'
                                : 'var(--danger)';

                        const badgeStyle =
                          status === 'paid'
                            ? { backgroundColor: 'var(--positive-soft)', color: 'var(--positive)' }
                            : status === 'covered'
                              ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                              : status === 'partial'
                                ? {
                                    backgroundColor: 'var(--warning-soft)',
                                    color: 'var(--warning)',
                                  }
                                : { backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' };

                        return (
                          <SwipeableBudgetCard
                            key={key}
                            ariaLabel={item.category}
                            open={openCardId === key}
                            onOpen={() => setOpenCardId(key)}
                            onClose={() => setOpenCardId((cur) => (cur === key ? null : cur))}
                            onTap={() => {
                              setOpenCardId(null);
                              openEditBudget(item);
                            }}
                            onDelete={() => {
                              setOpenCardId(null);
                              onDeleteBudgetItem(key);
                            }}
                          >
                            <article className="surface-card rounded-[20px] p-4 space-y-3">
                              <div className="flex items-start justify-between gap-2.5">
                                <div className="flex items-center gap-3 min-w-0">
                                  <CategoryIcon
                                    category={item.category}
                                    size="md"
                                    customCategories={customCategories}
                                    overrideColor={item.color}
                                    overrideIcon={item.icon}
                                  />
                                  <div className="min-w-0">
                                    <h4 className="text-[15px] font-semibold truncate">
                                      {item.category}
                                    </h4>
                                    <p
                                      className="text-[12px] truncate"
                                      style={{ color: 'var(--text-secondary)' }}
                                    >
                                      {item.dueDay
                                        ? `Día límite: ${item.dueDay} del mes`
                                        : 'Apartado fijo mensual'}
                                      {item.paymentMethodId &&
                                        item.paymentMethodId !== 'debit' &&
                                        (() => {
                                          const linkedCard = cards.find(
                                            (c) => c.id === item.paymentMethodId
                                          );
                                          return linkedCard ? ` · ${linkedCard.name}` : '';
                                        })()}
                                    </p>
                                  </div>
                                </div>

                                <span
                                  className="text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 text-right leading-tight max-w-[58%]"
                                  style={badgeStyle}
                                >
                                  {status === 'paid' && 'Pagado'}
                                  {status === 'covered' && 'Cubierto · Listo para pagar'}
                                  {status === 'partial' && `Cobertura parcial (${coveragePct}%)`}
                                  {status === 'unfunded' && (
                                    <>
                                      Sin fondos aún · Faltan{' '}
                                      <Money amount={item.limit} privacyMode={privacyMode} />
                                    </>
                                  )}
                                </span>
                              </div>

                              {/* Coverage Progress Bar */}
                              <div
                                className="h-2 w-full rounded-full overflow-hidden"
                                style={{ backgroundColor: 'var(--bg-grouped)' }}
                                role="progressbar"
                                aria-valuenow={coveragePct}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`Cobertura de ${item.category}`}
                              >
                                <div
                                  className="h-full rounded-full transition-all duration-500"
                                  style={{
                                    width: `${coveragePct}%`,
                                    backgroundColor: barColor,
                                  }}
                                />
                              </div>

                              {/* Bottom Row */}
                              <div className="flex items-center justify-between gap-2 text-[12px]">
                                {status === 'paid' && (
                                  <span
                                    className="font-semibold tabular-nums"
                                    style={{ color: 'var(--positive)' }}
                                  >
                                    Pagado: <Money amount={spent} privacyMode={privacyMode} />
                                  </span>
                                )}
                                {status === 'covered' && (
                                  <span
                                    className="font-semibold tabular-nums"
                                    style={{ color: 'var(--accent)' }}
                                  >
                                    Apartado:{' '}
                                    <Money amount={coveredAmount} privacyMode={privacyMode} />
                                  </span>
                                )}
                                {status === 'partial' && (
                                  <span
                                    className="font-semibold tabular-nums"
                                    style={{ color: 'var(--warning)' }}
                                  >
                                    Faltan{' '}
                                    <Money amount={missingAmount} privacyMode={privacyMode} /> en
                                    ingresos
                                  </span>
                                )}
                                {status === 'unfunded' && (
                                  <span
                                    className="font-semibold"
                                    style={{ color: 'var(--danger)' }}
                                  >
                                    Cobertura: 0%
                                  </span>
                                )}

                                <span
                                  style={{ color: 'var(--text-secondary)' }}
                                  className="shrink-0 tabular-nums"
                                >
                                  Fijo:{' '}
                                  <Money
                                    amount={item.limit}
                                    privacyMode={privacyMode}
                                    className="font-semibold text-[var(--text-primary)]"
                                  />
                                </span>
                              </div>
                            </article>
                          </SwipeableBudgetCard>
                        );
                      }
                    )}
                  </div>
                </section>
              )}

              {/* Section 2: Presupuestos Variables (only when items exist) */}
              {variableItems.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-1.5">
                      <SlidersHorizontal size={14} style={{ color: 'var(--text-secondary)' }} />
                      <h3 className="text-[13.5px] font-bold tracking-[-0.01em]">
                        Presupuestos Variables
                      </h3>
                    </div>
                    <span
                      className="text-[11.5px] font-semibold tabular-nums"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <Money amount={totalVariableLimits} privacyMode={privacyMode} />
                    </span>
                  </div>

                  <div>
                    {variableItems.map((item) => {
                      const spent = summary.expensesByCategory[item.category] ?? 0;
                      const cap = item.limit;
                      const pct = cap > 0 ? (spent / cap) * 100 : spent > 0 ? 100 : 0;
                      const status = getTrafficLight(pct);
                      const diff = cap - spent;
                      const key = item.id || item.category;

                      return (
                        <SwipeableBudgetCard
                          key={key}
                          ariaLabel={item.category}
                          open={openCardId === key}
                          onOpen={() => setOpenCardId(key)}
                          onClose={() => setOpenCardId((cur) => (cur === key ? null : cur))}
                          onTap={() => {
                            setOpenCardId(null);
                            openEditBudget(item);
                          }}
                          onDelete={() => {
                            setOpenCardId(null);
                            onDeleteBudgetItem(key);
                          }}
                        >
                          <article className="surface-card rounded-[20px] p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-3 min-w-0">
                                <CategoryIcon
                                  category={item.category}
                                  size="md"
                                  customCategories={customCategories}
                                  overrideColor={item.color}
                                  overrideIcon={item.icon}
                                />
                                <div className="min-w-0">
                                  <h4 className="text-[15px] font-semibold truncate">
                                    {item.category}
                                  </h4>
                                  <p
                                    className="text-[12px] tabular-nums"
                                    style={{ color: 'var(--text-secondary)' }}
                                  >
                                    {diff >= 0 ? (
                                      <>
                                        Disponible:{' '}
                                        <Money
                                          amount={diff}
                                          privacyMode={privacyMode}
                                          className="font-semibold text-[var(--text-primary)]"
                                        />
                                      </>
                                    ) : (
                                      <span
                                        style={{ color: 'var(--danger)' }}
                                        className="font-semibold"
                                      >
                                        Excedido por{' '}
                                        <Money amount={Math.abs(diff)} privacyMode={privacyMode} />
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>

                              <span
                                className="text-[12px] font-bold tabular-nums px-2.5 py-1 rounded-full shrink-0"
                                style={{ backgroundColor: status.soft, color: status.color }}
                              >
                                {Math.round(pct)}%
                              </span>
                            </div>

                            {/* Progress Bar */}
                            <div
                              className="h-2 w-full rounded-full overflow-hidden"
                              style={{ backgroundColor: 'var(--bg-grouped)' }}
                              role="progressbar"
                              aria-valuenow={Math.min(100, Math.round(pct))}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`Presupuesto de ${item.category}`}
                            >
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${Math.min(100, pct)}%`,
                                  backgroundColor: status.color,
                                }}
                              />
                            </div>

                            {/* Spent vs Cap Row */}
                            <div className="flex items-center justify-between text-[12px] tabular-nums">
                              <span className="font-semibold">
                                <Money amount={spent} privacyMode={privacyMode} />{' '}
                                <span
                                  className="font-normal"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  gastado
                                </span>
                              </span>
                              <span style={{ color: 'var(--text-secondary)' }}>
                                Tope:{' '}
                                <Money
                                  amount={cap}
                                  privacyMode={privacyMode}
                                  className="font-semibold text-[var(--text-primary)]"
                                />
                              </span>
                            </div>
                          </article>
                        </SwipeableBudgetCard>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      ) : (
        /* Tab Panel 2: Suscripciones y Streaming */
        <div
          role="tabpanel"
          aria-labelledby="segment-tab-suscripciones"
          className="space-y-4"
        >
          <SubscriptionsSection
            subscriptions={subscriptions}
            cards={cards}
            catalog={catalog}
            usdToMxnRate={usdToMxnRate}
            priceAlerts={priceAlerts}
            privacyMode={privacyMode}
            focusedSubscriptionId={focusedSubscriptionId}
            onClearFocusedSubscription={onClearFocusedSubscription}
            onAddSubscription={onAddSubscription}
            onUpdateSubscription={onUpdateSubscription}
            onDeleteSubscription={onDeleteSubscription}
            onExportSubscription={onExportSubscription}
            onExportTrialReminder={onExportTrialReminder}
            onAcceptNewPrice={onAcceptNewPrice}
            onKeepCurrentPrice={onKeepCurrentPrice}
            onMarkForCancel={onMarkForCancel}
          />
        </div>
      )}

      <BudgetFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        cards={cards}
        editingBudget={editingBudget}
        editingFixedPaid={editingFixedPaid}
        existingBudgets={budgetItems}
        customCategories={customCategories}
        onSave={onSaveBudgetItem}
        onRegisterFixedPayment={onRegisterFixedPayment}
      />
    </div>
  );
}
