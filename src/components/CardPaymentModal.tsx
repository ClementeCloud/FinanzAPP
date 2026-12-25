import { CheckCircle2 } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { formatCycleDateShort, type CardBillingCycleSummary } from '../utils/cardBilling';
import { sanitizeDecimalInput } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { Money } from './Money';

interface CardPaymentModalProps {
  open: boolean;
  onClose: () => void;
  cycle: CardBillingCycleSummary | null;
  privacyMode: boolean;
  onConfirmPayment: (params: {
    cardId: string;
    cycleKey: string;
    cutoffDate: string;
    dueDate: string;
    effectiveCycleAmount: number;
    paymentAmount: number;
    markFullyPaid: boolean;
  }) => void;
}

export function CardPaymentModal({
  open,
  onClose,
  cycle,
  privacyMode,
  onConfirmPayment,
}: CardPaymentModalProps) {
  const formId = useId();
  const [paymentMode, setPaymentMode] = useState<'full' | 'partial'>('full');
  const [amountInput, setAmountInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const pendingAmount = cycle ? cycle.remainingToPay : 0;

  useEffect(() => {
    if (!open || !cycle) return;
    setPaymentMode('full');
    setAmountInput(cycle.remainingToPay > 0 ? String(cycle.remainingToPay) : '');
    setError(null);
  }, [open, cycle]);

  if (!cycle) return null;

  const handleSelectMode = (next: 'full' | 'partial') => {
    setPaymentMode(next);
    setError(null);
    if (next === 'full') {
      setAmountInput(pendingAmount > 0 ? String(pendingAmount) : '');
    } else {
      setAmountInput('');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const amount = Number.parseFloat(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Ingresa un monto mayor a $0.00.');
      return;
    }
    const isFull = paymentMode === 'full' || amount >= pendingAmount - 0.005;
    onConfirmPayment({
      cardId: cycle.card.id,
      cycleKey: cycle.cycleKey,
      cutoffDate: cycle.dates.cutoffISO,
      dueDate: cycle.dates.dueISO,
      effectiveCycleAmount: cycle.cycleAmount,
      paymentAmount: amount,
      markFullyPaid: isFull,
    });
    onClose();
  };

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title="Registrar pago de tarjeta"
      subtitle={`${cycle.card.name} · Corte ${formatCycleDateShort(cycle.dates.cutoffDate)}`}
    >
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
              aria-invalid={error ? 'true' : undefined}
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
          <p className="text-[11.5px] mt-1.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
            El pago se descuenta de tu deuda pendiente y libera automáticamente tu crédito disponible.
          </p>
        </div>

        <button type="submit" className="btn-primary w-full">
          <CheckCircle2 size={16} />
          Confirmar pago
        </button>
      </form>
    </BottomSheetDialog>
  );
}
