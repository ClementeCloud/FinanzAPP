import { CheckCircle2, FileText, Layers, Pencil, RotateCcw } from 'lucide-react';
import type { CustomCategoryItem, Transaction } from '../types/finance';
import {
  formatCycleDateShort,
  formatCycleDateWithYear,
  type CardBillingCycleSummary,
} from '../utils/cardBilling';
import { formatShortDate } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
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

  const hasTrackedItems =
    cycle.regularTransactions.length > 0 || cycle.msiInstallments.length > 0;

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
                Pagado{cycle.statement?.paidAt ? ` (${formatShortDate(cycle.statement.paidAt)})` : ''}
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

        {/* Manual Statement Card (if captured) */}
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
                Estado de cuenta capturado
              </span>
              <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                {cycle.statement.mode === 'override' ? 'Saldo exacto' : 'Sumado a gastos'}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                Monto capturado
              </span>
              <Money
                amount={cycle.statement.statementAmount}
                privacyMode={privacyMode}
                className="text-[14px] font-bold"
              />
            </div>
            {cycle.statement.note && (
              <p className="text-[12px] italic pt-0.5" style={{ color: 'var(--text-secondary)' }}>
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

        {/* Specific Tracked Expenses in this Cycle */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <h2
              className="text-[12px] font-semibold uppercase tracking-[0.04em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Gastos registrados en este ciclo
            </h2>
            {hasTrackedItems && (
              <Money
                amount={cycle.trackedTotal}
                privacyMode={privacyMode}
                className="text-[12px] font-semibold"
              />
            )}
          </div>

          {!hasTrackedItems ? (
            <div
              className="rounded-[16px] p-4 text-center text-[12.5px]"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              No hay gastos individuales registrados en este periodo.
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
                <li key={tx.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEditTransaction(tx);
                    }}
                    className="w-full px-3.5 py-3 flex items-center gap-2.5 text-left active:opacity-75 cursor-pointer"
                  >
                    <CategoryIcon
                      category={tx.category}
                      size="sm"
                      customCategories={customCategories}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold truncate">{tx.description}</p>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                        {formatShortDate(tx.date)} · {tx.category}
                      </p>
                    </div>
                    <Money
                      amount={tx.amount}
                      privacyMode={privacyMode}
                      className="text-[13px] font-semibold tabular-nums shrink-0"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </BottomSheetDialog>
  );
}
