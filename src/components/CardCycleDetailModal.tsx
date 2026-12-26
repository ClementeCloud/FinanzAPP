import { CheckCircle2, FileText, Layers, Pencil, Repeat, RotateCcw } from 'lucide-react';
import type { CustomCategoryItem, Transaction } from '../types/finance';
import {
  formatCycleDateShort,
  formatCycleDateWithYear,
  type CardBillingCycleSummary,
  type CycleLinkedService,
} from '../utils/cardBilling';
import { formatShortDate } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { BrandLogo } from './BrandLogo';
import { CategoryIcon } from './CategoryIcon';
import { Money } from './Money';

interface CardCycleDetailModalProps {
  open: boolean;
  onClose: () => void;
  cycle: CardBillingCycleSummary | null;
  customCategories: CustomCategoryItem[];
  privacyMode: boolean;
  onEditStatement: (cycle: CardBillingCycleSummary) => void;
  onRegisterPayment: (cycle: CardBillingCycleSummary) => void;
  onTogglePaidStatus: (cycle: CardBillingCycleSummary, nextStatus: 'paid' | 'pending') => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeferCycleToMsi?: (cycle: CardBillingCycleSummary) => void;
  onDeferTransactionToMsi?: (cycle: CardBillingCycleSummary, tx: Transaction) => void;
  onSelectLinkedService?: (svc: CycleLinkedService) => void;
}

function getServiceBadge(svc: CycleLinkedService) {
  if (svc.cycleStatus === 'recent') {
    return { label: 'Reciente', bg: 'var(--accent-soft)', color: 'var(--accent)' };
  }
  if (svc.cycleStatus === 'upcoming') {
    const label =
      svc.daysFromToday === 0
        ? 'Hoy'
        : svc.daysFromToday === 1
          ? 'Mañana'
          : `En ${svc.daysFromToday} días`;
    return { label, bg: 'var(--warning-soft)', color: 'var(--warning)' };
  }
  if (svc.cycleStatus === 'charged') {
    return { label: 'Cobrado', bg: 'var(--positive-soft)', color: 'var(--positive)' };
  }
  return { label: 'Por cobrar', bg: 'var(--bg-grouped)', color: 'var(--text-secondary)' };
}

export function CardCycleDetailModal({
  open,
  onClose,
  cycle,
  customCategories,
  privacyMode,
  onEditStatement,
  onRegisterPayment,
  onTogglePaidStatus,
  onEditTransaction,
  onDeferCycleToMsi,
  onDeferTransactionToMsi,
  onSelectLinkedService,
}: CardCycleDetailModalProps) {
  if (!cycle) return null;

  const statusMeta =
    cycle.status === 'open'
      ? { label: 'En curso', bg: 'var(--accent-soft)', color: 'var(--accent)' }
      : cycle.status === 'paid'
        ? { label: 'Pagado', bg: 'var(--positive-soft)', color: 'var(--positive)' }
        : cycle.status === 'empty'
          ? { label: 'Sin saldo', bg: 'var(--bg-grouped)', color: 'var(--text-secondary)' }
          : { label: 'Por pagar', bg: 'var(--warning-soft)', color: 'var(--warning)' };

  const hasTrackedTransactions =
    cycle.regularTransactions.length > 0 || cycle.msiInstallments.length > 0;
  const hasLinkedServices = cycle.linkedServices.length > 0;
  const absDelta = Math.abs(cycle.statementDelta);

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title={`Corte ${formatCycleDateWithYear(cycle.dates.cutoffDate)}`}
      subtitle={`${cycle.card.name} · Periodo ${formatCycleDateShort(cycle.dates.startDate)} – ${formatCycleDateShort(cycle.dates.cutoffDate)}`}
    >
      <div className="space-y-4">
        {/* Main Cycle Summary */}
        <div
          className="rounded-[18px] p-4 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              {cycle.isOpen ? 'Acumulado del ciclo en curso' : 'Monto al corte'}
            </span>
            <span
              className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
              style={{ backgroundColor: statusMeta.bg, color: statusMeta.color }}
            >
              {statusMeta.label}
            </span>
          </div>

          <p className="text-[28px] font-bold tracking-[-0.03em] leading-none tabular-nums">
            <Money amount={cycle.cycleAmount} privacyMode={privacyMode} />
          </p>

          <div
            className="flex items-center justify-between gap-2 pt-2 text-[12px]"
            style={{
              borderTop: '1px solid var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            <span>Límite de pago</span>
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {formatCycleDateWithYear(cycle.dates.dueDate)}
            </span>
          </div>

          {cycle.paidAmount > 0 && (
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span style={{ color: 'var(--text-secondary)' }}>
                Pagado
                {cycle.statement?.paidAt ? ` (${formatShortDate(cycle.statement.paidAt)})` : ''}
              </span>
              <Money
                amount={cycle.paidAmount}
                privacyMode={privacyMode}
                className="font-semibold text-[var(--positive)]"
              />
            </div>
          )}

          {!cycle.isOpen && cycle.status === 'pending' && cycle.paidAmount > 0 && (
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span style={{ color: 'var(--text-secondary)' }}>Restante por pagar</span>
              <Money
                amount={cycle.remainingToPay}
                privacyMode={privacyMode}
                className="font-semibold text-[var(--warning)]"
              />
            </div>
          )}
        </div>

        {/* Independent Comparison: Bank Statement vs. Money Tracking */}
        {cycle.statement && (
          <div
            className="rounded-[16px] p-3.5 space-y-1.5"
            style={{
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold"
                style={{ color: 'var(--accent)' }}
              >
                <FileText size={13} />
                Comparativa del corte
              </span>
              <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                {cycle.statement.mode === 'override'
                  ? 'Monto oficial del corte'
                  : 'Ajuste adicional'}
              </span>
            </div>

            <p className="text-[12px] leading-snug" style={{ color: 'var(--text-primary)' }}>
              Estado de cuenta:{' '}
              <Money amount={cycle.cycleAmount} privacyMode={privacyMode} className="font-bold" />
              {' · '}
              Rastreado por Money:{' '}
              <Money amount={cycle.trackedTotal} privacyMode={privacyMode} className="font-bold" />
              {cycle.linkedSubscriptionsTotal > 0 && (
                <span style={{ color: 'var(--text-secondary)' }}>
                  {' '}
                  (incluye{' '}
                  <Money
                    amount={cycle.linkedSubscriptionsTotal}
                    privacyMode={privacyMode}
                    className="font-semibold"
                  />{' '}
                  en suscripciones)
                </span>
              )}
            </p>

            {cycle.statement.snapshot && cycle.status === 'paid' && (
              <div
                className="grid grid-cols-3 gap-2 pt-1.5 text-[11px]"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                <div>
                  <span className="block" style={{ color: 'var(--text-secondary)' }}>
                    Gastos al cierre
                  </span>
                  <Money
                    amount={cycle.statement.snapshot.trackedExpenses}
                    privacyMode={privacyMode}
                    className="font-semibold tabular-nums"
                  />
                </div>
                <div>
                  <span className="block" style={{ color: 'var(--text-secondary)' }}>
                    Servicios
                  </span>
                  <Money
                    amount={cycle.statement.snapshot.trackedServices}
                    privacyMode={privacyMode}
                    className="font-semibold tabular-nums"
                  />
                </div>
                <div className="text-right">
                  <span className="block" style={{ color: 'var(--text-secondary)' }}>
                    MSI del corte
                  </span>
                  <Money
                    amount={cycle.statement.snapshot.trackedMsi}
                    privacyMode={privacyMode}
                    className="font-semibold tabular-nums"
                  />
                </div>
              </div>
            )}

            {absDelta >= 0.5 && (
              <p
                className="text-[11.5px] font-medium"
                style={{
                  color: cycle.statementDelta > 0 ? 'var(--warning)' : 'var(--text-secondary)',
                }}
              >
                {cycle.statementDelta > 0 ? (
                  <>
                    +<Money amount={absDelta} privacyMode={privacyMode} /> en cargos no reflejados
                    en el estado o recientes
                  </>
                ) : (
                  <>
                    <Money amount={absDelta} privacyMode={privacyMode} /> en el estado sin desglosar
                    en Money
                  </>
                )}
              </p>
            )}

            {cycle.statement.note && (
              <p className="text-[11.5px] italic pt-0.5" style={{ color: 'var(--text-secondary)' }}>
                “{cycle.statement.note}”
              </p>
            )}
          </div>
        )}

        {/* Cycle Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEditStatement(cycle);
            }}
            className="btn-secondary text-[13px]"
          >
            <Pencil size={14} style={{ color: 'var(--accent)' }} />
            {cycle.statement ? 'Editar monto' : 'Cargar estado'}
          </button>

          {!cycle.isOpen && cycle.status === 'pending' && cycle.remainingToPay > 0 ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRegisterPayment(cycle);
              }}
              className="btn-primary text-[13px]"
            >
              <CheckCircle2 size={15} />
              Registrar pago
            </button>
          ) : !cycle.isOpen && cycle.cycleAmount > 0 ? (
            <button
              type="button"
              onClick={() => {
                onTogglePaidStatus(cycle, cycle.status === 'paid' ? 'pending' : 'paid');
                onClose();
              }}
              className="btn-secondary text-[13px]"
            >
              {cycle.status === 'paid' ? (
                <>
                  <RotateCcw size={14} />
                  Marcar pendiente
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} style={{ color: 'var(--positive)' }} />
                  Marcar pagado
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onTogglePaidStatus(cycle, 'paid');
                onClose();
              }}
              className="btn-secondary text-[13px]"
              disabled={cycle.cycleAmount <= 0}
            >
              <CheckCircle2 size={14} style={{ color: 'var(--positive)' }} />
              Marcar pagado
            </button>
          )}
        </div>

        {!cycle.isOpen &&
          cycle.status === 'pending' &&
          cycle.remainingToPay > 0 &&
          onDeferCycleToMsi && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onDeferCycleToMsi(cycle);
              }}
              className="btn-secondary w-full text-[13px]"
            >
              <Layers size={14} style={{ color: 'var(--accent)' }} />
              Diferir a MSI
            </button>
          )}

        {/* Linked Subscriptions & Fixed Services in this Cycle */}
        {hasLinkedServices && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-[12px] font-semibold uppercase tracking-[0.04em] inline-flex items-center gap-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Repeat size={12} style={{ color: 'var(--accent)' }} />
                Servicios vinculados ({cycle.linkedServices.length})
              </h2>
              <Money
                amount={cycle.linkedServicesTotal}
                privacyMode={privacyMode}
                className="text-[12px] font-semibold"
              />
            </div>

            <ul
              className="rounded-[16px] overflow-hidden hairline-list"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {cycle.linkedServices.map((svc) => {
                const badge = getServiceBadge(svc);
                return (
                  <li key={svc.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (onSelectLinkedService) {
                          onClose();
                          onSelectLinkedService(svc);
                        }
                      }}
                      className="w-full px-3.5 py-3 flex items-center gap-2.5 text-left active:opacity-75 cursor-pointer"
                    >
                      {svc.subscription ? (
                        <BrandLogo
                          name={svc.subscription.name}
                          brandColor={svc.subscription.color}
                          logoSlug={svc.subscription.logoSlug}
                          customLogoUrl={svc.subscription.customLogoUrl}
                          badgeText={svc.subscription.badgeText}
                          size="sm"
                        />
                      ) : (
                        <CategoryIcon
                          category={svc.name}
                          size="sm"
                          customCategories={customCategories}
                          overrideColor={svc.budgetItem?.color}
                          overrideIcon={svc.budgetItem?.icon}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold truncate">{svc.name}</p>
                        <p
                          className="text-[11px] mt-0.5 truncate"
                          style={{ color: 'var(--text-tertiary)' }}
                        >
                          {svc.kind === 'fixed' ? 'Gasto fijo · ' : ''}
                          Cobro {formatCycleDateShort(svc.chargeDate)}
                          {svc.alreadyInTransactions ? ' · En movimientos' : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <Money
                          amount={svc.amountMxn}
                          privacyMode={privacyMode}
                          className="text-[13px] font-semibold tabular-nums block"
                        />
                        <span
                          className="inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                          style={{ backgroundColor: badge.bg, color: badge.color }}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Specific Tracked Expenses in this Cycle */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <h2
              className="text-[12px] font-semibold uppercase tracking-[0.04em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Movimientos registrados en este ciclo
            </h2>
            {hasTrackedTransactions && (
              <Money
                amount={cycle.trackedRegularSpend + cycle.trackedMsiDue}
                privacyMode={privacyMode}
                className="text-[12px] font-semibold"
              />
            )}
          </div>

          {!hasTrackedTransactions ? (
            <div
              className="rounded-[16px] p-4 text-center text-[12.5px]"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              No hay movimientos individuales registrados en este periodo.
            </div>
          ) : (
            <ul
              className="rounded-[16px] overflow-hidden hairline-list"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {cycle.msiInstallments.map((msi) => (
                <li key={`msi-${msi.transaction.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEditTransaction(msi.transaction);
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-2.5 text-left active:opacity-75 cursor-pointer"
                  >
                    <CategoryIcon
                      category={msi.transaction.category}
                      size="sm"
                      customCategories={customCategories}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold truncate">
                        {msi.transaction.description}
                      </p>
                      <p
                        className="text-[11px] inline-flex items-center gap-1 mt-0.5"
                        style={{ color: 'var(--accent)' }}
                      >
                        <Layers size={10} />
                        MSI {msi.installmentNumber}/{msi.totalInstallments}
                      </p>
                    </div>
                    <Money
                      amount={msi.monthlyAmount}
                      privacyMode={privacyMode}
                      className="text-[13px] font-semibold tabular-nums shrink-0"
                    />
                  </button>
                </li>
              ))}

              {cycle.regularTransactions.map((tx) => (
                <li key={tx.id} className="px-3.5 py-3 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEditTransaction(tx);
                    }}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left active:opacity-75 cursor-pointer"
                  >
                    <CategoryIcon
                      category={tx.category}
                      size="sm"
                      customCategories={customCategories}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold truncate">{tx.description}</p>
                      <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-tertiary)' }}>
                        {formatShortDate(tx.date)} · {tx.category}
                      </p>
                    </div>
                    <Money
                      amount={tx.amount}
                      privacyMode={privacyMode}
                      className="text-[13px] font-semibold tabular-nums shrink-0"
                    />
                  </button>

                  {!tx.isMsi && onDeferTransactionToMsi && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onDeferTransactionToMsi(cycle, tx);
                      }}
                      className="px-2.5 min-h-[30px] rounded-full text-[11px] font-semibold shrink-0 cursor-pointer active:scale-95"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      Diferir a MSI
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </BottomSheetDialog>
  );
}
