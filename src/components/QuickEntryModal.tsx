import { Calendar, Check, CreditCard as CardIcon, Trash2, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CARD_THEMES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MSI_TERMS,
  type Category,
  type CreditCard,
  type CustomCategoryItem,
  type MsiTerm,
  type Transaction,
  type TransactionType,
} from '../types/finance';
import { formatMXN, sanitizeDecimalInput, toISODate } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { CategoryIcon } from './CategoryIcon';

interface QuickEntryModalProps {
  open: boolean;
  onClose: () => void;
  cards: CreditCard[];
  customCategories?: CustomCategoryItem[];
  editingTransaction: Transaction | null;
  onSave: (data: Omit<Transaction, 'id'>, existingId?: string) => void;
  onDelete?: (id: string) => void;
}

export function QuickEntryModal({
  open,
  onClose,
  cards,
  customCategories = [],
  editingTransaction,
  onSave,
  onDelete,
}: QuickEntryModalProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Category>('Comida');
  const [date, setDate] = useState(() => toISODate(new Date()));
  const [paymentMethodId, setPaymentMethodId] = useState<string>('debit');
  const [isMsi, setIsMsi] = useState(false);
  const [msiMonths, setMsiMonths] = useState<MsiTerm>(6);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingTransaction) {
      setType(editingTransaction.type);
      setAmountStr(String(editingTransaction.amount));
      setDescription(editingTransaction.description);
      setCategory(editingTransaction.category);
      setDate(editingTransaction.date);
      setPaymentMethodId(editingTransaction.paymentMethodId);
      setIsMsi(Boolean(editingTransaction.isMsi));
      setMsiMonths(editingTransaction.msiMonths ?? 6);
    } else {
      setType('expense');
      setAmountStr('');
      setDescription('');
      setCategory('Comida');
      setDate(toISODate(new Date()));
      setPaymentMethodId('debit');
      setIsMsi(false);
      setMsiMonths(6);
    }
  }, [open, editingTransaction]);

  const allExpenseCategories = useMemo<Category[]>(() => {
    const list: Category[] = [...EXPENSE_CATEGORIES];
    for (const c of customCategories) {
      if (!list.some((x) => x.toLowerCase() === c.name.toLowerCase())) {
        list.push(c.name);
      }
    }
    if (
      editingTransaction &&
      editingTransaction.type === 'expense' &&
      !list.some((x) => x.toLowerCase() === editingTransaction.category.toLowerCase())
    ) {
      list.push(editingTransaction.category);
    }
    return list;
  }, [customCategories, editingTransaction]);

  const categories: Category[] = type === 'expense' ? allExpenseCategories : INCOME_CATEGORIES;
  const isCreditCardSelected = paymentMethodId !== 'debit' && cards.some((c) => c.id === paymentMethodId);
  const canUseMsi = type === 'expense' && isCreditCardSelected;

  const parsedAmount = Number.parseFloat(amountStr.replace(',', '.'));
  const monthlyPreview =
    canUseMsi && isMsi && Number.isFinite(parsedAmount) && parsedAmount > 0
      ? parsedAmount / msiMonths
      : 0;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === 'income') {
      if (!INCOME_CATEGORIES.includes(category as (typeof INCOME_CATEGORIES)[number])) {
        setCategory('Nómina');
      }
      setPaymentMethodId('debit');
      setIsMsi(false);
    } else {
      if (!allExpenseCategories.some((c) => c.toLowerCase() === category.toLowerCase())) {
        setCategory('Comida');
      }
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Ingresa un monto válido mayor a $0.00');
      return;
    }
    const cleanDesc = description.trim() || category;
    if (!date) {
      setError('Selecciona una fecha válida');
      return;
    }

    const payload: Omit<Transaction, 'id'> = {
      type,
      amount: Math.round(parsedAmount * 100) / 100,
      description: cleanDesc,
      category,
      date,
      paymentMethodId: type === 'income' ? 'debit' : paymentMethodId,
      isMsi: canUseMsi && isMsi ? true : undefined,
      msiMonths: canUseMsi && isMsi ? msiMonths : undefined,
    };

    onSave(payload, editingTransaction?.id);
    onClose();
  };

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title={editingTransaction ? 'Editar movimiento' : 'Registro rápido'}
      subtitle={editingTransaction ? 'Modifica los datos de tu movimiento' : 'Agrega un gasto o ingreso en MXN'}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {/* Segmented Control: Gasto / Ingreso */}
        <div
          className="grid grid-cols-2 p-1 rounded-[14px]"
          style={{ backgroundColor: 'var(--bg-grouped)' }}
          role="group"
          aria-label="Tipo de movimiento"
        >
          <button
            type="button"
            onClick={() => handleTypeChange('expense')}
            className="py-2 rounded-[10px] text-[14px] font-semibold transition-all cursor-pointer"
            style={{
              backgroundColor: type === 'expense' ? 'var(--bg-surface)' : 'transparent',
              color: type === 'expense' ? 'var(--danger)' : 'var(--text-secondary)',
              boxShadow: type === 'expense' ? '0 1px 4px rgba(0,0,0,0.18)' : 'none',
            }}
          >
            Gasto
          </button>
          <button
            type="button"
            onClick={() => handleTypeChange('income')}
            className="py-2 rounded-[10px] text-[14px] font-semibold transition-all cursor-pointer"
            style={{
              backgroundColor: type === 'income' ? 'var(--bg-surface)' : 'transparent',
              color: type === 'income' ? 'var(--positive)' : 'var(--text-secondary)',
              boxShadow: type === 'income' ? '0 1px 4px rgba(0,0,0,0.18)' : 'none',
            }}
          >
            Ingreso
          </button>
        </div>

        {/* Hero Amount Input */}
        <div
          className="rounded-[18px] px-4 py-3.5 text-center"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <label
            htmlFor="tx-amount"
            className="block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1"
            style={{ color: 'var(--text-secondary)' }}
          >
            Monto (MXN)
          </label>
          <div className="flex items-center justify-center gap-1">
            <span
              className="text-[28px] font-bold tracking-tight"
              style={{ color: type === 'income' ? 'var(--positive)' : 'var(--text-secondary)' }}
            >
              $
            </span>
            <input
              id="tx-amount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              placeholder="0.00"
              value={amountStr}
              onChange={(e) => {
                setAmountStr(sanitizeDecimalInput(e.target.value));
                setError(null);
              }}
              className="w-44 bg-transparent text-center text-[34px] font-bold tracking-[-0.03em] tabular-nums outline-none placeholder:opacity-35"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
        </div>

        {/* Description & Date */}
        <div className="grid grid-cols-1 gap-3">
          <div>
            <label
              htmlFor="tx-desc"
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Descripción
            </label>
            <input
              id="tx-desc"
              type="text"
              maxLength={64}
              placeholder={type === 'expense' ? 'Ej. Súper semanal, Uber, Café...' : 'Ej. Nómina quincenal, Bono...'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-[13px] px-3.5 py-2.5 text-[15px] outline-none transition-colors"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>

          <div>
            <label
              htmlFor="tx-date"
              className="flex items-center gap-1.5 text-[12px] font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Calendar size={13} />
              Fecha
            </label>
            <input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-[13px] px-3.5 py-2.5 text-[15px] outline-none"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>
        </div>

        {/* Category Picker */}
        <div>
          <span
            className="block text-[12px] font-medium mb-2"
            style={{ color: 'var(--text-secondary)' }}
          >
            Categoría
          </span>
          <div className="grid grid-cols-4 gap-2">
            {categories.map((cat) => {
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className="flex flex-col items-center gap-1.5 rounded-[14px] py-2.5 px-1 transition-all active:scale-95 cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                    border: selected ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
                  }}
                >
                  <CategoryIcon category={cat} size="sm" customCategories={customCategories} />
                  <span
                    className="text-[10px] font-medium tracking-[-0.02em] leading-tight truncate max-w-full"
                    style={{ color: selected ? 'var(--accent)' : 'var(--text-primary)' }}
                  >
                    {cat}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Payment Method */}
        {type === 'expense' && (
          <div>
            <span
              className="block text-[12px] font-medium mb-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              Método de pago
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setPaymentMethodId('debit');
                  setIsMsi(false);
                }}
                className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-medium transition-all active:scale-95 cursor-pointer"
                style={{
                  backgroundColor: paymentMethodId === 'debit' ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                  border:
                    paymentMethodId === 'debit'
                      ? '1.5px solid var(--accent)'
                      : '1px solid var(--border-hairline)',
                  color: paymentMethodId === 'debit' ? 'var(--accent)' : 'var(--text-primary)',
                }}
              >
                <Wallet size={14} />
                Efectivo / Débito
              </button>

              {cards.map((card) => {
                const selected = paymentMethodId === card.id;
                const theme = CARD_THEMES[card.color] ?? CARD_THEMES.obsidian;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setPaymentMethodId(card.id)}
                    className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-medium transition-all active:scale-95 cursor-pointer"
                    style={{
                      backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                      border: selected ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
                      color: selected ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: theme.swatch }}
                    />
                    <span className="truncate max-w-[140px]">{card.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* MSI Toggle & Term Selector */}
        {canUseMsi && (
          <div
            className="rounded-[16px] p-3.5 space-y-3"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <label
              htmlFor="tx-msi-switch"
              className="flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[14px] font-semibold">
                  <CardIcon size={15} style={{ color: 'var(--accent)' }} />
                  <span>¿Es a Meses Sin Intereses (MSI)?</span>
                </div>
                <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Divide tu compra en pagos mensuales fijos
                </p>
              </div>
              <input
                id="tx-msi-switch"
                type="checkbox"
                checked={isMsi}
                onChange={(e) => setIsMsi(e.target.checked)}
                {...({ switch: '' } as Record<string, string>)}
              />
            </label>

            {isMsi && (
              <div
                className="pt-3 space-y-3"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                <div className="flex items-center justify-between gap-1.5">
                  {MSI_TERMS.map((term) => {
                    const active = msiMonths === term;
                    return (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setMsiMonths(term)}
                        className="flex-1 py-2 rounded-[11px] text-[13px] font-semibold tabular-nums transition-all cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent)' : 'var(--bg-grouped)',
                          color: active ? '#FFFFFF' : 'var(--text-primary)',
                        }}
                      >
                        {term}m
                      </button>
                    );
                  })}
                </div>

                <div
                  className="flex items-center justify-between rounded-[12px] px-3.5 py-2.5 text-[13px]"
                  style={{ backgroundColor: 'var(--accent-soft)' }}
                >
                  <span style={{ color: 'var(--text-secondary)' }}>Mensualidad estimada</span>
                  <span className="font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                    {monthlyPreview > 0 ? `${formatMXN(monthlyPreview)} / mes` : '$0.00 / mes'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="text-[13px] font-medium px-3 py-2 rounded-[11px]"
            style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
          >
            {error}
          </p>
        )}

        {/* Submit / Delete Row */}
        <div className="flex items-center gap-2.5 pt-1">
          {editingTransaction && onDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete(editingTransaction.id);
                onClose();
              }}
              className="btn-destructive px-3.5 shrink-0"
            >
              <Trash2 size={16} />
              Eliminar
            </button>
          )}
          <button type="submit" className="btn-primary flex-1">
            <Check size={17} />
            {editingTransaction
              ? 'Guardar cambios'
              : type === 'income'
                ? 'Registrar ingreso'
                : 'Registrar gasto'}
          </button>
        </div>
      </form>
    </BottomSheetDialog>
  );
}
