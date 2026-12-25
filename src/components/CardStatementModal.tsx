import { CheckCircle2, FileText, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import type {
  CardStatement,
  CardStatementMode,
  CardStatementSnapshot,
  CardStatementStatus,
  CreditCard,
} from '../types/finance';
import type { CycleMsiAdvanceTarget } from '../store/useFinanceStore';
import {
  formatCycleDateShort,
  getSelectableCyclesForCard,
  type CardBillingCycleSummary,
} from '../utils/cardBilling';
import { sanitizeDecimalInput } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { Money } from './Money';

interface CardStatementModalProps {
  open: boolean;
  onClose: () => void;
  card: CreditCard | null;
  cycles: CardBillingCycleSummary[];
  initialCycleKey?: string | null;
  privacyMode: boolean;
  onSave: (payload: {
    cardId: string;
    cycleKey: string;
    cutoffDate: string;
    dueDate: string;
    statementAmount: number;
    mode: CardStatementMode;
    status: CardStatementStatus;
    paidAmount?: number;
    note?: string;
    snapshot?: Omit<CardStatementSnapshot, 'msiIdsAdvanced'>;
    msiPlansInCycle?: CycleMsiAdvanceTarget[];
  }) => void;
  onDeleteStatement?: (cardId: string, cycleKey: string) => void;
}

export function CardStatementModal({
  open,
  onClose,
  card,
  cycles,
  initialCycleKey,
  privacyMode,
  onSave,
  onDeleteStatement,
}: CardStatementModalProps) {
  const formId = useId();
  const selectableCycles = useMemo(
    () => (card ? getSelectableCyclesForCard(card) : []),
    [card]
  );

  const defaultCycleKey = useMemo(() => {
    if (initialCycleKey) return initialCycleKey;
    const lastClosed = selectableCycles.find((c) => c.isLastClosed);
    return lastClosed?.cycleKey ?? selectableCycles[0]?.cycleKey ?? '';
  }, [initialCycleKey, selectableCycles]);

  const [cycleKey, setCycleKey] = useState(defaultCycleKey);
  const [amountInput, setAmountInput] = useState('');
  const [status, setStatus] = useState<CardStatementStatus>('pending');
  const [mode, setMode] = useState<CardStatementMode>('override');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const cycleSummaryMap = useMemo(
    () => new Map(cycles.map((c) => [c.cycleKey, c])),
    [cycles]
  );

  const selectedCycleSummary = cycleSummaryMap.get(cycleKey) ?? null;
  const selectedCycleOption =
    selectableCycles.find((c) => c.cycleKey === cycleKey) ?? selectableCycles[0] ?? null;
  const existingStatement: CardStatement | null = selectedCycleSummary?.statement ?? null;

  useEffect(() => {
    if (!open || !card) return;
    const targetKey = defaultCycleKey;
    setCycleKey(targetKey);
    const existing = cycleSummaryMap.get(targetKey)?.statement ?? null;
    if (existing) {
      setAmountInput(existing.statementAmount > 0 ? String(existing.statementAmount) : '');
      setStatus(existing.status);
      setMode(existing.mode);
      setNote(existing.note ?? '');
    } else {
      const tracked = cycleSummaryMap.get(targetKey)?.trackedTotal ?? 0;
      setAmountInput(tracked > 0 ? String(tracked) : '');
      setStatus('pending');
      setMode('override');
      setNote('');
    }
    setError(null);
  }, [open, card, defaultCycleKey, cycleSummaryMap]);

  const handleCycleChange = (nextKey: string) => {
    setCycleKey(nextKey);
    const existing = cycleSummaryMap.get(nextKey)?.statement ?? null;
    if (existing) {
      setAmountInput(existing.statementAmount > 0 ? String(existing.statementAmount) : '');
      setStatus(existing.status);
      setMode(existing.mode);
      setNote(existing.note ?? '');
    } else {
      const tracked = cycleSummaryMap.get(nextKey)?.trackedTotal ?? 0;
      setAmountInput(tracked > 0 ? String(tracked) : '');
      setStatus('pending');
      setMode('override');
      setNote('');
    }
    setError(null);
  };

  const parsedAmount = Number.parseFloat(amountInput);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount >= 0 ? parsedAmount : 0;
  const trackedTotal = selectedCycleSummary?.trackedTotal ?? 0;
  const previewCycleTotal = mode === 'override' ? validAmount : trackedTotal + validAmount;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!card || !selectedCycleOption) return;

    const amount = Number.parseFloat(amountInput);
    if (!Number.isFinite(amount) || amount < 0) {
      setError('Ingresa un monto válido en MXN (puede ser 0 o mayor).');
      return;
    }

    const effectiveTotal = mode === 'override' ? amount : trackedTotal + amount;
    onSave({
      cardId: card.id,
      cycleKey: selectedCycleOption.cycleKey,
      cutoffDate: selectedCycleOption.dates.cutoffISO,
      dueDate: selectedCycleOption.dates.dueISO,
      statementAmount: amount,
      mode,
      status,
      paidAmount: status === 'paid' ? effectiveTotal : (existingStatement?.paidAmount ?? 0),
      note: note.trim() || undefined,
      ...(selectedCycleSummary
        ? {
            snapshot: {
              trackedExpenses: selectedCycleSummary.trackedPureExpenses,
              trackedServices: selectedCycleSummary.linkedServicesTotal,
              trackedMsi: selectedCycleSummary.trackedMsiDue,
            },
            msiPlansInCycle: selectedCycleSummary.msiInstallments.map((m) => ({
              txId: m.transaction.id,
              currentPaidCount: m.paidCount,
              installmentNumber: m.installmentNumber,
              startCycleKey: m.startCycleKey,
            })),
          }
        : {}),
    });
    onClose();
  };

  if (!card) return null;

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title={existingStatement ? 'Editar estado de cuenta' : 'Cargar estado de cuenta'}
      subtitle={`${card.name} · ${card.bank}`}
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Periodo / Mes de corte */}
        <div>
          <label
            htmlFor={`${formId}-cycle`}
            className="block text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Periodo / Mes de corte
          </label>
          <select
            id={`${formId}-cycle`}
            name="cycleKey"
            value={cycleKey}
            onChange={(e) => handleCycleChange(e.target.value)}
            className="w-full min-h-[46px] rounded-[13px] px-3.5 text-[16px] font-medium outline-none"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-strong)',
            }}
          >
            {selectableCycles.map((opt) => (
              <option key={opt.cycleKey} value={opt.cycleKey}>
                {opt.label}
              </option>
            ))}
          </select>
          {selectedCycleOption && (
            <p className="text-[11.5px] mt-1.5" style={{ color: 'var(--text-secondary)' }}>
              Periodo: {formatCycleDateShort(selectedCycleOption.dates.startDate)} –{' '}
              {formatCycleDateShort(selectedCycleOption.dates.cutoffDate)} · Límite de pago:{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                {formatCycleDateShort(selectedCycleOption.dates.dueDate)}
              </strong>
            </p>
          )}
        </div>

        {/* Monto total del estado de cuenta */}
        <div>
          <label
            htmlFor={`${formId}-amount`}
            className="block text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Monto total del estado de cuenta (MXN)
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
              id={`${formId}-amount`}
              name="statementAmount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              placeholder="0.00"
              value={amountInput}
              onChange={(e) => {
                setAmountInput(sanitizeDecimalInput(e.target.value));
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
        </div>

        {/* Estado: Por pagar / Ya pagado */}
        <div>
          <span
            className="block text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Estado
          </span>
          <div
            className="grid grid-cols-2 p-1 rounded-[12px]"
            style={{ backgroundColor: 'var(--bg-grouped)' }}
          >
            {(
              [
                { id: 'pending', label: 'Por pagar' },
                { id: 'paid', label: 'Ya pagado' },
              ] as const
            ).map((opt) => {
              const active = status === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatus(opt.id)}
                  className="py-2 rounded-[9px] text-[13.5px] font-semibold transition-all cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                    color: active
                      ? opt.id === 'paid'
                        ? 'var(--positive)'
                        : 'var(--text-primary)'
                      : 'var(--text-secondary)',
                    boxShadow: active ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Cómo aplicar este monto */}
        <fieldset className="space-y-2 border-0 p-0 m-0">
          <legend
            className="text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Cómo aplicar este monto
          </legend>

          <button
            type="button"
            onClick={() => setMode('override')}
            className="w-full rounded-[14px] p-3 text-left transition-all cursor-pointer flex items-start gap-2.5"
            style={{
              backgroundColor:
                mode === 'override' ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
              border:
                mode === 'override'
                  ? '1px solid var(--accent)'
                  : '1px solid var(--border-hairline)',
            }}
          >
            <CheckCircle2
              size={18}
              className="shrink-0 mt-0.5"
              style={{
                color: mode === 'override' ? 'var(--accent)' : 'var(--text-tertiary)',
              }}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold leading-snug">
                Usar como monto oficial del corte
              </p>
              <p className="text-[11.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                Toma esta cifra como la verdad oficial del banco sin duplicar los gastos ya
                capturados en el periodo.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMode('add')}
            className="w-full rounded-[14px] p-3 text-left transition-all cursor-pointer flex items-start gap-2.5"
            style={{
              backgroundColor: mode === 'add' ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
              border:
                mode === 'add' ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
            }}
          >
            <CheckCircle2
              size={18}
              className="shrink-0 mt-0.5"
              style={{
                color: mode === 'add' ? 'var(--accent)' : 'var(--text-tertiary)',
              }}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold leading-snug">
                Sumar como ajuste adicional
              </p>
              <p className="text-[11.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                Agrega este importe encima de los{' '}
                <Money amount={trackedTotal} privacyMode={privacyMode} className="font-semibold" />{' '}
                rastreados por Money (gastos + servicios).
              </p>
            </div>
          </button>

          {/* Transparent live total preview */}
          <div
            className="rounded-[12px] px-3.5 py-2.5 flex items-center justify-between text-[12px]"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <span style={{ color: 'var(--text-secondary)' }}>Total oficial de este corte</span>
            <Money
              amount={previewCycleTotal}
              privacyMode={privacyMode}
              className="text-[14px] font-bold tabular-nums"
            />
          </div>
        </fieldset>

        {/* Nota opcional */}
        <div>
          <label
            htmlFor={`${formId}-note`}
            className="block text-[12px] font-semibold uppercase tracking-[0.04em] mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Nota (opcional)
          </label>
          <input
            id={`${formId}-note`}
            name="note"
            type="text"
            maxLength={140}
            placeholder="Ej. Estado PDF diciembre"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full min-h-[44px] rounded-[13px] px-3.5 text-[16px] outline-none"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-strong)',
            }}
          />
        </div>

        {/* Actions */}
        <div className="space-y-2 pt-1">
          <button type="submit" className="btn-primary w-full">
            <FileText size={16} />
            Guardar estado de cuenta
          </button>

          {existingStatement && onDeleteStatement && (
            <button
              type="button"
              onClick={() => {
                onDeleteStatement(card.id, existingStatement.cycleKey);
                onClose();
              }}
              className="btn-destructive w-full text-[13px]"
            >
              <Trash2 size={15} />
              Quitar monto manual (volver a cálculo por movimientos)
            </button>
          )}
        </div>
      </form>
    </BottomSheetDialog>
  );
}
