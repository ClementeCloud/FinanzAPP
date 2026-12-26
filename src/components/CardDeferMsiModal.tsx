import { Layers } from 'lucide-react';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type { DeferClosedCycleToMsiParams } from '../store/useFinanceStore';
import {
  MSI_MAX_MONTHS,
  MSI_MIN_MONTHS,
  MSI_TERMS,
  type Category,
  type Transaction,
} from '../types/finance';
import {
  computeClosedCycleMsiDeferral,
  formatCycleDateShort,
  type CardBankingSummary,
  type CardBillingCycleSummary,
  type DeferFirstInstallmentTiming,
} from '../utils/cardBilling';
import { formatMonthLabel, formatShortDate, sanitizeDecimalInput } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { Money } from './Money';

interface CardDeferMsiModalProps {
  open: boolean;
  onClose: () => void;
  cardBanking: CardBankingSummary | null;
  cycle: CardBillingCycleSummary | null;
  existingTransaction?: Transaction | null;
  privacyMode: boolean;
  onConfirm: (params: DeferClosedCycleToMsiParams) => void;
}

interface CardDeferMsiFormProps {
  cardBanking: CardBankingSummary;
  cycle: CardBillingCycleSummary;
  existingTransaction: Transaction | null;
  privacyMode: boolean;
  onClose: () => void;
  onConfirm: (params: DeferClosedCycleToMsiParams) => void;
}

function CardDeferMsiForm({
  cardBanking,
  cycle,
  existingTransaction,
  privacyMode,
  onClose,
  onConfirm,
}: CardDeferMsiFormProps) {
  const formId = useId();
  const amountInputRef = useRef<HTMLInputElement>(null);
  const customTermInputRef = useRef<HTMLInputElement>(null);

  const isExistingTxMode = Boolean(existingTransaction);
  const maxDeferrable = cycle.remainingToPay;
  const defaultDesc = existingTransaction
    ? existingTransaction.description
    : `Compra diferida · Corte ${formatCycleDateShort(cycle.dates.cutoffDate)}`;

  const [scope, setScope] = useState<'full' | 'partial'>(isExistingTxMode ? 'partial' : 'full');
  const [amountInput, setAmountInput] = useState<string>(() =>
    existingTransaction
      ? String(existingTransaction.amount)
      : maxDeferrable > 0
        ? String(maxDeferrable)
        : ''
  );
  const [description, setDescription] = useState<string>(defaultDesc);
  const [msiMonths, setMsiMonths] = useState<number>(3);
  const [customTermMode, setCustomTermMode] = useState(false);
  const [customTermStr, setCustomTermStr] = useState('3');
  const [timing, setTiming] = useState<DeferFirstInstallmentTiming>('this_cycle');
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<'amount' | 'term' | null>(null);

  const parsedAmount = Number.parseFloat(amountInput.replace(',', '.'));
  const effectiveAmount = isExistingTxMode
    ? (existingTransaction?.amount ?? 0)
    : Number.isFinite(parsedAmount) && parsedAmount > 0
      ? parsedAmount
      : 0;

  const parsedTerm = customTermMode ? Number.parseInt(customTermStr, 10) : msiMonths;
  const validTerm =
    Number.isFinite(parsedTerm) && parsedTerm >= MSI_MIN_MONTHS && parsedTerm <= MSI_MAX_MONTHS
      ? parsedTerm
      : msiMonths;

  const preview = useMemo(() => {
    if (effectiveAmount <= 0) return null;
    return computeClosedCycleMsiDeferral({
      cycleKey: cycle.cycleKey,
      currentCycleAmount: cycle.cycleAmount,
      paidAmount: cycle.paidAmount,
      existingStatement: cycle.statement,
      amountToDefer: effectiveAmount,
      msiMonths: validTerm,
      firstInstallmentTiming: timing,
      hasExistingTransaction: isExistingTxMode,
    });
  }, [cycle, effectiveAmount, validTerm, timing, isExistingTxMode]);

  const handleSelectScope = (nextScope: 'full' | 'partial') => {
    setScope(nextScope);
    setError(null);
    setErrorField(null);
    if (nextScope === 'full') {
      setAmountInput(maxDeferrable > 0 ? String(maxDeferrable) : '');
    } else {
      setAmountInput('');
      window.requestAnimationFrame(() => amountInputRef.current?.focus());
    }
  };

  const handleSelectPresetTerm = (term: number) => {
    setCustomTermMode(false);
    setMsiMonths(term);
    setCustomTermStr(String(term));
    if (errorField === 'term') {
      setError(null);
      setErrorField(null);
    }
  };

  const handleCustomTermChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    setCustomTermStr(digits);
    const num = Number.parseInt(digits, 10);
    if (Number.isFinite(num) && num >= MSI_MIN_MONTHS && num <= MSI_MAX_MONTHS) {
      setMsiMonths(num);
      if (errorField === 'term') {
        setError(null);
        setErrorField(null);
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    if (!isExistingTxMode) {
      if (!Number.isFinite(parsedAmount) || parsedAmount < 1) {
        setError('Ingresa un monto válido de al menos $1.00.');
        setErrorField('amount');
        amountInputRef.current?.focus();
        return;
      }
      if (parsedAmount > maxDeferrable + 0.005) {
        setError('El monto a diferir no puede superar el saldo pendiente del corte.');
        setErrorField('amount');
        amountInputRef.current?.focus();
        return;
      }
    }

    const finalTerm = customTermMode ? Number.parseInt(customTermStr, 10) : msiMonths;
    if (!Number.isFinite(finalTerm) || finalTerm < MSI_MIN_MONTHS || finalTerm > MSI_MAX_MONTHS) {
      setError(`El plazo debe estar entre ${MSI_MIN_MONTHS} y ${MSI_MAX_MONTHS} meses.`);
      setErrorField('term');
      customTermInputRef.current?.focus();
      return;
    }

    const finalAmount = isExistingTxMode
      ? existingTransaction!.amount
      : Math.min(maxDeferrable, Math.round(parsedAmount * 100) / 100);
    const cleanDesc = description.trim() || defaultDesc;
    const category: Category = existingTransaction?.category ?? 'Otros';

    onConfirm({
      cardId: cardBanking.card.id,
      cycleKey: cycle.cycleKey,
      amountToDefer: finalAmount,
      description: cleanDesc,
      category,
      msiMonths: finalTerm,
      firstInstallmentTiming: timing,
      ...(existingTransaction ? { existingTransactionId: existingTransaction.id } : {}),
      currentCycleAmount: cycle.cycleAmount,
    });
    onClose();
  };

  const amountErrorId = `${formId}-amount-error`;
  const termErrorId = `${formId}-term-error`;
  const nextCycleMonthLabel = preview ? formatMonthLabel(preview.firstFutureCycleKey) : '';

  return (
    <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
      {/* Existing transaction summary OR What to defer selector */}
      {isExistingTxMode && existingTransaction ? (
        <div
          className="rounded-[16px] p-3.5 space-y-1"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.04em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Gasto seleccionado
            </span>
            <span className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
              {formatShortDate(existingTransaction.date)} · {existingTransaction.category}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[14px] font-semibold truncate">{existingTransaction.description}</p>
            <Money
              amount={existingTransaction.amount}
              privacyMode={privacyMode}
              className="text-[18px] font-bold tabular-nums shrink-0"
            />
          </div>
        </div>
      ) : (
        <fieldset className="space-y-2.5 border-0 p-0 m-0">
          <legend
            className="text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            ¿Qué vas a diferir?
          </legend>

          <div
            className="grid grid-cols-2 p-1 rounded-[12px]"
            style={{ backgroundColor: 'var(--bg-grouped)' }}
          >
            <button
              type="button"
              aria-pressed={scope === 'full'}
              onClick={() => handleSelectScope('full')}
              className="py-2 px-2 rounded-[9px] text-[12.5px] font-semibold transition-all cursor-pointer"
              style={{
                backgroundColor: scope === 'full' ? 'var(--bg-surface)' : 'transparent',
                color: scope === 'full' ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: scope === 'full' ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
              }}
            >
              Todo el saldo del corte
            </button>
            <button
              type="button"
              aria-pressed={scope === 'partial'}
              onClick={() => handleSelectScope('partial')}
              className="py-2 px-2 rounded-[9px] text-[12.5px] font-semibold transition-all cursor-pointer"
              style={{
                backgroundColor: scope === 'partial' ? 'var(--bg-surface)' : 'transparent',
                color: scope === 'partial' ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: scope === 'partial' ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
              }}
            >
              Compra / monto parcial
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor={`${formId}-amount`}
                className="text-[12px] font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Monto a diferir (MXN)
              </label>
              <span className="text-[11.5px] tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                Máx. <Money amount={maxDeferrable} privacyMode={privacyMode} />
              </span>
            </div>
            <div
              className="flex items-center gap-2 rounded-[14px] px-3.5 min-h-[48px]"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border:
                  errorField === 'amount'
                    ? '1px solid var(--danger)'
                    : '1px solid var(--border-strong)',
              }}
            >
              <span className="text-[18px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                $
              </span>
              <input
                ref={amountInputRef}
                id={`${formId}-amount`}
                name="amountToDefer"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="next"
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => {
                  const sanitized = sanitizeDecimalInput(e.target.value);
                  setAmountInput(sanitized);
                  const nextNum = Number.parseFloat(sanitized);
                  setScope(
                    Number.isFinite(nextNum) && Math.abs(nextNum - maxDeferrable) < 0.005
                      ? 'full'
                      : 'partial'
                  );
                  if (errorField === 'amount') {
                    setError(null);
                    setErrorField(null);
                  }
                }}
                aria-invalid={errorField === 'amount' ? 'true' : 'false'}
                aria-describedby={errorField === 'amount' ? amountErrorId : undefined}
                className="w-full bg-transparent text-[22px] font-bold tracking-[-0.02em] outline-none tabular-nums"
              />
              <span className="text-[12px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                MXN
              </span>
            </div>
            {errorField === 'amount' && error && (
              <p
                id={amountErrorId}
                role="alert"
                className="text-[12px] mt-1 font-medium"
                style={{ color: 'var(--danger)' }}
              >
                {error}
              </p>
            )}
          </div>
        </fieldset>
      )}

      {/* Description */}
      <div>
        <label
          htmlFor={`${formId}-desc`}
          className="block text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
          style={{ color: 'var(--text-secondary)' }}
        >
          Descripción
        </label>
        <input
          id={`${formId}-desc`}
          name="description"
          type="text"
          maxLength={100}
          enterKeyHint="done"
          placeholder={defaultDesc}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full min-h-[44px] rounded-[13px] px-3.5 text-[16px] outline-none"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        />
      </div>

      {/* Plazo (meses) */}
      <fieldset className="space-y-2 border-0 p-0 m-0">
        <legend
          className="text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
          style={{ color: 'var(--text-secondary)' }}
        >
          Plazo (meses)
        </legend>
        <div className="grid grid-cols-4 gap-1.5">
          {MSI_TERMS.map((term) => {
            const active = !customTermMode && msiMonths === term;
            return (
              <button
                key={term}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectPresetTerm(term)}
                className="min-h-[38px] py-2 rounded-[10px] text-[13px] font-semibold tabular-nums transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-grouped)',
                  color: active ? '#FFFFFF' : 'var(--text-primary)',
                }}
              >
                {term}m
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={customTermMode}
            onClick={() => {
              setCustomTermMode(true);
              setCustomTermStr(String(msiMonths));
              window.requestAnimationFrame(() => customTermInputRef.current?.focus());
            }}
            className="min-h-[38px] py-2 rounded-[10px] text-[13px] font-semibold transition-all cursor-pointer"
            style={{
              backgroundColor: customTermMode ? 'var(--accent)' : 'var(--bg-grouped)',
              color: customTermMode ? '#FFFFFF' : 'var(--text-primary)',
            }}
          >
            Otro
          </button>
        </div>

        {customTermMode && (
          <div className="flex items-center gap-2 pt-1">
            <label
              htmlFor={`${formId}-custom-term`}
              className="text-[12px] font-medium shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              Meses ({MSI_MIN_MONTHS}–{MSI_MAX_MONTHS}):
            </label>
            <input
              ref={customTermInputRef}
              id={`${formId}-custom-term`}
              name="customMsiMonths"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="done"
              value={customTermStr}
              onChange={(e) => handleCustomTermChange(e.target.value)}
              aria-invalid={errorField === 'term' ? 'true' : 'false'}
              aria-describedby={errorField === 'term' ? termErrorId : undefined}
              className="w-20 min-h-[38px] rounded-[10px] px-3 py-1.5 text-[16px] font-bold text-center tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border:
                  errorField === 'term'
                    ? '1px solid var(--danger)'
                    : '1px solid var(--border-strong)',
              }}
            />
          </div>
        )}

        {errorField === 'term' && error && (
          <p
            id={termErrorId}
            role="alert"
            className="text-[12px] mt-1 font-medium"
            style={{ color: 'var(--danger)' }}
          >
            {error}
          </p>
        )}
      </fieldset>

      {/* ¿Cuándo se cobra la 1.ª mensualidad? */}
      <fieldset className="space-y-1.5 border-0 p-0 m-0">
        <legend
          className="text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
          style={{ color: 'var(--text-secondary)' }}
        >
          ¿Cuándo se cobra la 1.ª mensualidad?
        </legend>
        <div
          className="grid grid-cols-2 p-1 rounded-[12px]"
          style={{ backgroundColor: 'var(--bg-grouped)' }}
        >
          <button
            type="button"
            aria-pressed={timing === 'this_cycle'}
            onClick={() => setTiming('this_cycle')}
            className="py-2 px-2 rounded-[9px] text-[12.5px] font-semibold transition-all cursor-pointer"
            style={{
              backgroundColor: timing === 'this_cycle' ? 'var(--bg-surface)' : 'transparent',
              color: timing === 'this_cycle' ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: timing === 'this_cycle' ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
            }}
          >
            En este corte
          </button>
          <button
            type="button"
            aria-pressed={timing === 'next_cycle'}
            onClick={() => setTiming('next_cycle')}
            className="py-2 px-2 rounded-[9px] text-[12.5px] font-semibold transition-all cursor-pointer"
            style={{
              backgroundColor: timing === 'next_cycle' ? 'var(--bg-surface)' : 'transparent',
              color: timing === 'next_cycle' ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: timing === 'next_cycle' ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
            }}
          >
            En el próximo corte
          </button>
        </div>
        <p className="text-[11.5px] leading-snug px-0.5" style={{ color: 'var(--text-secondary)' }}>
          {timing === 'this_cycle'
            ? 'Descuenta el total diferido de este corte y deja únicamente la 1.ª cuota.'
            : 'Descuenta el total diferido completo de este corte y la 1.ª cuota inicia en el siguiente periodo.'}
        </p>
      </fieldset>

      {/* Live Mathematical Preview */}
      {preview && (
        <div
          className="rounded-[16px] p-3.5 space-y-2 text-[12.5px]"
          style={{
            backgroundColor: 'var(--accent-soft)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold" style={{ color: 'var(--accent)' }}>
              Vista previa del ajuste
            </span>
            <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
              {preview.msiMonths} MSI ·{' '}
              <Money amount={preview.firstQuota} privacyMode={privacyMode} />/mes
            </span>
          </div>

          <div className="space-y-1.5 text-[12px] leading-snug">
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--text-secondary)' }}>Pago de este corte</span>
              <span className="font-semibold tabular-nums text-right">
                <Money
                  amount={preview.previousRemainingToPay}
                  privacyMode={privacyMode}
                  className="line-through opacity-60 mr-1.5"
                />
                <Money
                  amount={preview.nextRemainingToPay}
                  privacyMode={privacyMode}
                  className="font-bold text-[var(--text-primary)]"
                />
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--text-secondary)' }}>Disponible real</span>
              <span className="font-semibold tabular-nums text-[var(--positive)]">
                Se mantiene en{' '}
                <Money amount={cardBanking.availableCredit} privacyMode={privacyMode} />
              </span>
            </div>

            <p
              className="pt-1.5 text-[11.5px]"
              style={{
                borderTop: '1px solid var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              {timing === 'this_cycle' ? (
                <>
                  1.ª cuota de{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    <Money amount={preview.firstQuota} privacyMode={privacyMode} />
                  </strong>{' '}
                  en este corte · Quedan{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {preview.futureInstallmentsCount}{' '}
                    {preview.futureInstallmentsCount === 1 ? 'cuota futura' : 'cuotas futuras'}
                  </strong>{' '}
                  de{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    <Money amount={preview.firstQuota} privacyMode={privacyMode} />
                  </strong>{' '}
                  desde {nextCycleMonthLabel}.
                </>
              ) : (
                <>
                  {preview.nextRemainingToPay <= 0.005
                    ? 'Este corte queda en $0.00 (marcado como pagado). '
                    : ''}
                  Las{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {preview.futureInstallmentsCount} cuotas
                  </strong>{' '}
                  de{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    <Money amount={preview.firstQuota} privacyMode={privacyMode} />
                  </strong>{' '}
                  arrancan en {nextCycleMonthLabel}.
                </>
              )}
            </p>
          </div>
        </div>
      )}

      <button type="submit" className="btn-primary w-full">
        <Layers size={16} />
        Confirmar {validTerm} MSI
      </button>
    </form>
  );
}

export function CardDeferMsiModal({
  open,
  onClose,
  cardBanking,
  cycle,
  existingTransaction = null,
  privacyMode,
  onConfirm,
}: CardDeferMsiModalProps) {
  if (!cardBanking || !cycle) return null;

  const isExistingTxMode = Boolean(existingTransaction);
  const formKey = `${cardBanking.card.id}:${cycle.cycleKey}:${existingTransaction?.id ?? 'balance'}:${cycle.remainingToPay}`;

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title={isExistingTxMode ? 'Diferir compra a MSI' : 'Diferir corte a MSI'}
      subtitle={`${cardBanking.card.name} · Corte ${formatCycleDateShort(cycle.dates.cutoffDate)}`}
    >
      {open && (
        <CardDeferMsiForm
          key={formKey}
          cardBanking={cardBanking}
          cycle={cycle}
          existingTransaction={existingTransaction}
          privacyMode={privacyMode}
          onClose={onClose}
          onConfirm={onConfirm}
        />
      )}
    </BottomSheetDialog>
  );
}
