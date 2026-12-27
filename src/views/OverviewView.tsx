import { ArrowDownLeft, ArrowUpRight, ChevronRight, CreditCard as CardIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Money } from '../components/Money';
import type {
  BudgetItem,
  CreditCard,
  Subscription,
  TabId,
  Transaction,
} from '../types/finance';
import { formatCycleDateShort, type CardBankingSummary } from '../utils/cardBilling';
import {
  computeMonthlyCashFlow,
  computeMonthlySummary,
  getSubscriptionMonthlyAmount,
} from '../utils/creditRadar';
import { formatMonthLabel, getMonthKey } from '../utils/format';

interface OverviewViewProps {
  transactions: Transaction[];
  cards: CreditCard[];
  banking: CardBankingSummary[];
  subscriptions: Subscription[];
  budgetItems: BudgetItem[];
  usdToMxnRate: number;
  privacyMode: boolean;
  onNavigate: (tab: TabId) => void;
  onOpenCard: (cardId: string) => void;
  onOpenSubscriptions: () => void;
}

export function OverviewView({
  transactions,
  cards,
  banking,
  subscriptions,
  budgetItems,
  usdToMxnRate,
  privacyMode,
  onNavigate,
  onOpenCard,
  onOpenSubscriptions,
}: OverviewViewProps) {
  const currentMonthKey = getMonthKey(new Date());

  const cashFlow = useMemo(
    () => computeMonthlyCashFlow(transactions, currentMonthKey),
    [transactions, currentMonthKey]
  );

  const summary = useMemo(
    () => computeMonthlySummary(transactions, cards, currentMonthKey),
    [transactions, cards, currentMonthKey]
  );

  const cardsCutoffSummary = useMemo(() => {
    const totalPendingAtCutoff = banking.reduce((sum, b) => sum + b.unpaidClosedBalance, 0);
    const pendingCards = banking
      .filter((b) => b.lastClosedCycle.status === 'pending' && b.lastClosedCycle.remainingToPay > 0)
      .sort((a, b) => a.lastClosedCycle.daysUntilDue - b.lastClosedCycle.daysUntilDue);

    const nearestPending = pendingCards[0] ?? null;
    const nearestFallback =
      banking.length > 0
        ? [...banking].sort((a, b) => a.openCycle.daysUntilDue - b.openCycle.daysUntilDue)[0]
        : null;

    return {
      totalPendingAtCutoff,
      pendingCount: pendingCards.length,
      nearestPending,
      nearestFallback,
    };
  }, [banking]);

  const monthProgress = useMemo(() => {
    const activeSubs = subscriptions.filter((s) => s.active);
    const monthlySubsTotal = activeSubs.reduce(
      (sum, s) => sum + getSubscriptionMonthlyAmount(s, usdToMxnRate),
      0
    );

    const fixedItems = budgetItems.filter((item) => item.type === 'fixed');
    const variableItems = budgetItems.filter((item) => item.type !== 'fixed');

    const totalFixedBudgets = fixedItems.reduce((sum, item) => sum + item.limit, 0);
    const totalFixedCommitments = totalFixedBudgets + monthlySubsTotal;

    const fixedCovered = summary.totalIncome >= totalFixedCommitments;
    const fixedShortfall = Math.max(0, totalFixedCommitments - summary.totalIncome);
    const fixedCoveragePct =
      totalFixedCommitments > 0
        ? Math.min(100, (summary.totalIncome / totalFixedCommitments) * 100)
        : summary.totalIncome > 0
          ? 100
          : 0;

    const totalVariableLimit = variableItems.reduce((sum, item) => sum + item.limit, 0);
    const totalVariableSpent = variableItems.reduce(
      (sum, item) => sum + (summary.expensesByCategory[item.category] ?? 0),
      0
    );
    const variablePct =
      totalVariableLimit > 0 ? Math.min(100, (totalVariableSpent / totalVariableLimit) * 100) : 0;
    const variableRawPct =
      totalVariableLimit > 0 ? Math.round((totalVariableSpent / totalVariableLimit) * 100) : 0;

    return {
      activeSubsCount: activeSubs.length,
      fixedCount: fixedItems.length,
      totalFixedCommitments,
      fixedCovered,
      fixedShortfall,
      fixedCoveragePct,
      variableCount: variableItems.length,
      totalVariableLimit,
      totalVariableSpent,
      variablePct,
      variableRawPct,
    };
  }, [subscriptions, usdToMxnRate, budgetItems, summary.totalIncome, summary.expensesByCategory]);

  const dueBadge = useMemo(() => {
    const target = cardsCutoffSummary.nearestPending;
    if (!target) {
      return cards.length > 0
        ? { label: 'Al corriente', bg: 'var(--positive-soft)', color: 'var(--positive)' }
        : null;
    }
    const days = target.lastClosedCycle.daysUntilDue;
    if (days < 0) {
      return {
        label: `Vencido hace ${Math.abs(days)}d`,
        bg: 'var(--danger-soft)',
        color: 'var(--danger)',
      };
    }
    if (days === 0) {
      return { label: 'Vence hoy', bg: 'var(--danger-soft)', color: 'var(--danger)' };
    }
    if (days === 1) {
      return { label: 'Vence mañana', bg: 'var(--danger-soft)', color: 'var(--danger)' };
    }
    if (days <= 5) {
      return { label: `En ${days} días`, bg: 'var(--warning-soft)', color: 'var(--warning)' };
    }
    return { label: `En ${days} días`, bg: 'var(--accent-soft)', color: 'var(--accent)' };
  }, [cardsCutoffSummary.nearestPending, cards.length]);

  const variableBarColor =
    monthProgress.variableRawPct >= 100
      ? 'var(--danger)'
      : monthProgress.variableRawPct >= 80
        ? 'var(--warning)'
        : 'var(--positive)';

  return (
    <div className="space-y-3.5 tab-enter">
      {/* 1. Tarjeta Hero de Dinero en Cuenta */}
      <section className="surface-card rounded-[24px] p-5" aria-label="Dinero en cuenta">
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-[12px] font-medium truncate"
            style={{ color: 'var(--text-secondary)' }}
          >
            <strong className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              Dinero en cuenta
            </strong>{' '}
            · {formatMonthLabel(currentMonthKey)}
          </span>
          <span
            className="text-[11px] font-semibold tracking-[0.04em] uppercase shrink-0"
            style={{ color: 'var(--text-tertiary)' }}
          >
            MXN
          </span>
        </div>

        <p
          className="text-[38px] font-bold tracking-[-0.038em] leading-none mt-2 tabular-nums"
          style={{
            color: cashFlow.realAccountBalance < 0 ? 'var(--danger)' : 'var(--text-primary)',
          }}
        >
          <Money amount={cashFlow.realAccountBalance} privacyMode={privacyMode} />
        </p>

        <div
          className="grid grid-cols-2 gap-4 mt-5 pt-4"
          style={{ borderTop: '1px solid var(--border-hairline)' }}
        >
          <div className="min-w-0">
            <div
              className="flex items-center gap-1 text-[11.5px] font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ArrowDownLeft size={13} style={{ color: 'var(--positive)' }} className="shrink-0" />
              <span>Ingresos</span>
            </div>
            <p className="text-[16px] font-semibold tracking-[-0.015em] mt-0.5 tabular-nums truncate">
              <Money amount={cashFlow.totalIncome} privacyMode={privacyMode} />
            </p>
          </div>

          <div className="min-w-0">
            <div
              className="flex items-center gap-1 text-[11.5px] font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ArrowUpRight size={13} style={{ color: 'var(--danger)' }} className="shrink-0" />
              <span>Pagado este mes</span>
            </div>
            <p className="text-[16px] font-semibold tracking-[-0.015em] mt-0.5 tabular-nums truncate">
              <Money amount={cashFlow.cashPaidOut} privacyMode={privacyMode} />
            </p>
          </div>
        </div>

        {cardsCutoffSummary.totalPendingAtCutoff > 0 && (
          <p
            className="text-[11.5px] mt-3 pt-2.5 truncate tabular-nums"
            style={{
              borderTop: '1px solid var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            Pendiente en tarjetas:{' '}
            <Money
              amount={cardsCutoffSummary.totalPendingAtCutoff}
              privacyMode={privacyMode}
              className="font-semibold"
            />
          </p>
        )}
      </section>

      {/* 2. Tarjetas · Pago al corte */}
      <button
        type="button"
        onClick={() => {
          if (cardsCutoffSummary.nearestPending) {
            onOpenCard(cardsCutoffSummary.nearestPending.card.id);
          } else {
            onNavigate('tarjetas');
          }
        }}
        className="w-full surface-card rounded-[22px] p-4.5 text-left transition-transform active:scale-[0.985] cursor-pointer block"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <CardIcon size={14} style={{ color: 'var(--accent)' }} className="shrink-0" />
            <span
              className="text-[12px] font-semibold leading-tight"
              style={{ color: 'var(--text-secondary)' }}
            >
              Tarjetas · Pago al corte
            </span>
          </div>
          {dueBadge && (
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap shrink-0"
              style={{ backgroundColor: dueBadge.bg, color: dueBadge.color }}
            >
              {dueBadge.label}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 mt-2">
          <div className="min-w-0">
            <p className="text-[24px] font-bold tracking-[-0.03em] leading-tight tabular-nums">
              <Money amount={cardsCutoffSummary.totalPendingAtCutoff} privacyMode={privacyMode} />
            </p>
            <p className="text-[12px] mt-1 truncate" style={{ color: 'var(--text-secondary)' }}>
              {cards.length === 0 ? (
                'Agrega tus tarjetas para calcular cortes y pagos'
              ) : cardsCutoffSummary.nearestPending ? (
                <>
                  {cardsCutoffSummary.nearestPending.card.name} · límite{' '}
                  {formatCycleDateShort(cardsCutoffSummary.nearestPending.lastClosedCycle.dates.dueDate)}
                  {cardsCutoffSummary.pendingCount > 1
                    ? ` (+${cardsCutoffSummary.pendingCount - 1})`
                    : ''}
                </>
              ) : cardsCutoffSummary.nearestFallback ? (
                <>
                  Sin saldo pendiente · Próx. corte{' '}
                  {formatCycleDateShort(cardsCutoffSummary.nearestFallback.openCycle.dates.cutoffDate)}
                </>
              ) : (
                'Sin saldo pendiente al corte'
              )}
            </p>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-tertiary)' }} className="shrink-0" />
        </div>
      </button>

      {/* 3. Resumen del Mes (Fijos/Suscripciones + Presupuestos) */}
      <section className="surface-card rounded-[22px] p-5" aria-label="Resumen del mes">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Resumen del mes</h2>
          <button
            type="button"
            onClick={() => onNavigate('presupuestos')}
            className="text-[12.5px] font-semibold inline-flex items-center gap-0.5 cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            Ver detalle
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="space-y-4">
          {/* Fijos y Suscripciones */}
          <button
            type="button"
            onClick={() =>
              monthProgress.fixedCount === 0 && monthProgress.activeSubsCount > 0
                ? onOpenSubscriptions()
                : onNavigate('presupuestos')
            }
            className="w-full text-left cursor-pointer active:opacity-75 transition-opacity block"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13.5px] font-semibold">Fijos y suscripciones</span>
              <span className="text-[12.5px] font-semibold tabular-nums">
                <Money amount={monthProgress.totalFixedCommitments} privacyMode={privacyMode} />
              </span>
            </div>

            <div
              className="mt-2 h-1.5 w-full rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--bg-grouped)' }}
              role="progressbar"
              aria-valuenow={Math.round(monthProgress.fixedCoveragePct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Cobertura de gastos fijos y suscripciones"
            >
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${monthProgress.fixedCoveragePct}%`,
                  backgroundColor: monthProgress.fixedCovered
                    ? 'var(--positive)'
                    : 'var(--warning)',
                }}
              />
            </div>

            <div
              className="flex items-center justify-between gap-2 mt-1.5 text-[11.5px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="truncate">
                {monthProgress.totalFixedCommitments === 0
                  ? 'Sin fijos ni suscripciones activas'
                  : monthProgress.fixedCovered
                    ? 'Cubiertos con tus ingresos del mes'
                    : (
                        <>
                          Faltan{' '}
                          <Money amount={monthProgress.fixedShortfall} privacyMode={privacyMode} />{' '}
                          por cubrir
                        </>
                      )}
              </span>
              {monthProgress.totalFixedCommitments > 0 && (
                <span
                  className="font-semibold tabular-nums shrink-0"
                  style={{
                    color: monthProgress.fixedCovered ? 'var(--positive)' : 'var(--warning)',
                  }}
                >
                  {Math.round(monthProgress.fixedCoveragePct)}%
                </span>
              )}
            </div>
          </button>

          <div style={{ borderTop: '1px solid var(--border-hairline)' }} />

          {/* Presupuestos del mes */}
          <button
            type="button"
            onClick={() => onNavigate('presupuestos')}
            className="w-full text-left cursor-pointer active:opacity-75 transition-opacity block"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13.5px] font-semibold">Presupuestos del mes</span>
              {monthProgress.variableCount > 0 ? (
                <span className="text-[12.5px] font-semibold tabular-nums">
                  <Money amount={monthProgress.totalVariableSpent} privacyMode={privacyMode} />
                  <span className="font-normal" style={{ color: 'var(--text-secondary)' }}>
                    {' '}
                    / <Money amount={monthProgress.totalVariableLimit} privacyMode={privacyMode} />
                  </span>
                </span>
              ) : (
                <span className="text-[12px] font-semibold" style={{ color: 'var(--accent)' }}>
                  Configurar
                </span>
              )}
            </div>

            {monthProgress.variableCount > 0 ? (
              <>
                <div
                  className="mt-2 h-1.5 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-grouped)' }}
                  role="progressbar"
                  aria-valuenow={Math.min(100, monthProgress.variableRawPct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Uso de presupuestos variables del mes"
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${monthProgress.variablePct}%`,
                      backgroundColor: variableBarColor,
                    }}
                  />
                </div>
                <div
                  className="flex items-center justify-between gap-2 mt-1.5 text-[11.5px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span>
                    {monthProgress.variableCount}{' '}
                    {monthProgress.variableCount === 1
                      ? 'categoría monitoreada'
                      : 'categorías monitoreadas'}
                  </span>
                  <span
                    className="font-semibold tabular-nums shrink-0"
                    style={{ color: variableBarColor }}
                  >
                    {monthProgress.variableRawPct}%
                  </span>
                </div>
              </>
            ) : (
              <p className="text-[12px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                Define límites mensuales para tus gastos variables.
              </p>
            )}
          </button>
        </div>
      </section>
    </div>
  );
}
