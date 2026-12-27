import { CheckCircle2, Layers } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import type { CycleMsiAdvanceTarget } from '../store/useFinanceStore';
import type { CardStatementSnapshot } from '../types/finance';
import { formatCycleDateShort, type CardBillingCycleSummary } from '../utils/cardBilling';
import { sanitizeDecimalInput } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { Money } from './Money';

export interface ConfirmCardPaymentParams {
  cardId: string;
  cycleKey: string;
  cutoffDate: string;
  dueDate: string;
  effectiveCycleAmount: number;
  paymentAmount: number;
  markFullyPaid: boolean;
  snapshot?: Omit<CardStatementSnapshot, 'msiIdsAdvanced'>;
  msiPlansInCycle?: CycleMsiAdvanceTarget[];
}

interface CardPaymentModalProps {
  open: boolean;
  onClose: () => void;
  cycle: CardBillingCycleSummary | null;
  privacyMode: boolean;
  onConfirmPayment: (params: ConfirmCardPaymentParams) => Promise<void> | void;
}

interface CardPaymentFormProps {
  cycle: CardBillingCycleSummary;
  privacyMode: boolean;
  onClose: () => void;
  onConfirmPayment: (params: ConfirmCardPaymentParams) => Promise<void> | void;
}

function CardPaymentForm({
  cycle,
  privacyMode,
  onClose,
  onConfirmPayment,
}: CardPaymentFormProps) {
  const formId = useId();
  const pendingAmount = cycle.remainingToPay;

  const [paymentMode, setPaymentMode] = useState<'full' | 'partial'>('full');
  const [amountInput, setAmountInput] = useState<string>(() =>
    pendingAmount > 0 ? String(pendingAmount) : ''
  );
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const alreadyAdvanced = new Set(cycle.statement?.snapshot?.msiIdsAdvanced ?? []);
  const msiToAdvanceCount = cycle.msiInstallments.filter(
    (m) => !alreadyAdvanced.has(m.transaction.id)
  ).length;
  const parsedAmount = Number.parseFloat(amountInput);
  const willMarkFullyPaid =
    paymentMode === 'full' ||
    (Number.isFinite(parsedAmount) && parsedAmount >= pendingAmount - 0.005);

  const handleSelectMode = (next: 'full' | 'partial') => {
    setPaymentMode(next);
    setError(null);
    if (next === 'full') {
      setAmountInput(pendingAmount > 0 ? String(pendingAmount) : '');
    } else {
      setAmountInput('');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const amount = Number.parseFloat(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Ingresa un monto mayor a $0.00.');
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    const isFull = paymentMode === 'full' || amount >= pendingAmount - 0.005;
    try {
      await onConfirmPayment({
        cardId: cycle.card.id,
        cycleKey: cycle.cycleKey,
        cutoffDate: cycle.dates.cutoffISO,
        dueDate: cycle.dates.dueISO,
        effectiveCycleAmount: cycle.cycleAmount,
        paymentAmount: amount,
        markFullyPaid: isFull,
        snapshot: {
          trackedExpenses: cycle.trackedPureExpenses,
          trackedServices: cycle.linkedServicesTotal,
          trackedMsi: cycle.trackedMsiDue,
        },
        msiPlansInCycle: cycle.msiInstallments.map((m) => ({
          txId: m.transaction.id,
          currentPaidCount: m.paidCount,
          installmentNumber: m.installmentNumber,
          startCycleKey: m.startCycleKey,
        })),
      });
      onClose();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
      {/* Summary strip */}
      <div
        className="rounded-[16px] p-3.5 space-y-1.5"
        style={{
          backgroundColor: 'var(--bg-card-subtle)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        <div className="flex items-center justify-between text-[12.5px]">
          <span style={{ color: 'var(--text-secondary)' }}>Saldo del corte</span>
          <Money amount={cycle.cycleAmount} privacyMode={privacyMode} className="font-semibold" />
        </div>
        {cycle.paidAmount > 0 && (
          <div className="flex items-center justify-between text-[12.5px]">
            <span style={{ color: 'var(--text-secondary)' }}>Ya pagado</span>
            <Money
              amount={cycle.paidAmount}
              privacyMode={privacyMode}
              className="font-semibold text-[var(--positive)]"
            />
          </div>
        )}
        <div
          className="flex items-center justify-between pt-1.5 text-[13.5px]"
          style={{ borderTop: '1px solid var(--border-hairline)' }}
        >
          <span className="font-semibold">Restante por pagar</span>
          <Money
            amount={pendingAmount}
            privacyMode={privacyMode}
            className="text-[16px] font-bold"
          />
        </div>
      </div>

      {/* Full vs Partial selector */}
      <div
        className="grid grid-cols-2 p-1 rounded-[12px]"
        style={{ backgroundColor: 'var(--bg-grouped)' }}
      >
        <button
          type="button"
          onClick={() => handleSelectMode('full')}
          className="py-2 rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
          style={{
            backgroundColor: paymentMode === 'full' ? 'var(--bg-surface)' : 'transparent',
            color: paymentMode === 'full' ? 'var(--text-primary)' : 'var(--text-secondary)',
            boxShadow: paymentMode === 'full' ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
          }}
        >
          Pago total
        </button>
        <button
          type="button"
          onClick={() => handleSelectMode('partial')}
          className="py-2 rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
          style={{
            backgroundColor: paymentMode === 'partial' ? 'var(--bg-surface)' : 'transparent',
            color: paymentMode === 'partial' ? 'var(--text-primary)' : 'var(--text-secondary)',
            boxShadow: paymentMode === 'partial' ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
          }}
        >
          Pago parcial
        </button>
      </div>

      {/* Amount Input */}
      <div>
        <label
          htmlFor={`${formId}-pay`}
          className="block text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
          style={{ color: 'var(--text-secondary)' }}
        >
          Monto a pagar (MXN)
        </label>
        <div
          className="flex items-center gap-2 rounded-[14px] px-3.5 min-h-[50px]"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: error ? '1px solid var(--danger)' : '1px solid var(--border-strong)',
          }}
        >
          <span className="text-[18px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            $
          </span>
          <input
            id={`${formId}-pay`}
            name="paymentAmount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="0.00"
            value={amountInput}
            onChange={(e) => {
              setAmountInput(sanitizeDecimalInput(e.target.value));
              setPaymentMode('partial');
              if (error) setError(null);
            }}
            aria-invalid={error ? 'true' : 'false'}
            className="w-full bg-transparent text-[22px] font-bold tracking-[-0.02em] outline-none tabular-nums"
          />
          <span className="text-[12px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
            MXN
          </span>
        </div>
        {error && (
          <p role="alert" className="text-[12px] mt-1 font-medium" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
      </div>

      {willMarkFullyPaid && msiToAdvanceCount > 0 && (
        <div
          className="rounded-[13px] px-3 py-2.5 flex items-start gap-2 text-[12px] leading-snug"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          <Layers size={14} className="shrink-0 mt-0.5" />
          <span>
            También avanzará <strong>+1 cuota</strong> en{' '}
            {msiToAdvanceCount === 1
              ? '1 plan MSI activo'
              : `${msiToAdvanceCount} planes MSI activos`}{' '}
            de este corte (y liquidará los que lleguen a su última mensualidad).
          </span>
        </div>
      )}

      <p className="text-[12px] leading-snug px-0.5" style={{ color: 'var(--text-secondary)' }}>
        Este pago se descontará automáticamente de tu dinero en cuenta y aparecerá en Movimientos.
      </p>

      <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
        <CheckCircle2 size={16} />
        {isSubmitting
          ? 'Guardando pago...'
          : willMarkFullyPaid
            ? 'Confirmar pago total'
            : 'Registrar pago parcial'}
      </button>
    </form>
  );
}

export function CardPaymentModal({
  open,
  onClose,
  cycle,
  privacyMode,
  onConfirmPayment,
}: CardPaymentModalProps) {
  if (!cycle) return null;

  const formKey = `${cycle.card.id}:${cycle.cycleKey}:${cycle.remainingToPay}`;

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title="Marcar corte como pagado"
      subtitle={`${cycle.card.name} · Corte ${formatCycleDateShort(cycle.dates.cutoffDate)}`}
    >
      {open && (
        <CardPaymentForm
          key={formKey}
          cycle={cycle}
          privacyMode={privacyMode}
          onClose={onClose}
          onConfirmPayment={onConfirmPayment}
        />
      )}
    </BottomSheetDialog>
  );
}
