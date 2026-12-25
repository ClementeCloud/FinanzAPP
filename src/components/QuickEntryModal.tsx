import { Calendar, Check, CreditCard as CardIcon, Minus, Plus, Trash2, Wallet } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CARD_THEMES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MSI_MAX_MONTHS,
  MSI_MIN_MONTHS,
  MSI_TERMS,
  type Category,
  type CreditCard,
  type CustomCategoryItem,
  type Transaction,
  type TransactionType,
} from '../types/finance';
import {
  formatCycleDateShort,
  getBillingCycleDates,
  getCurrentAndLastClosedCycleKeys,
  getCycleKeyForDate,
  getMsiInstallmentAmount,
  monthsBetweenCycleKeys,
  sumMsiInstallmentsRange,
} from '../utils/cardBilling';
import {
  formatMonthLabel,
  formatMXN,
  parseISODate,
  sanitizeDecimalInput,
  shiftMonthKey,
  toISODate,
} from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { CategoryIcon } from './CategoryIcon';

export interface QuickEntryPreset {
  paymentMethodId?: string;
  isMsi?: boolean;
  deferMode?: boolean;
}

interface QuickEntryModalProps {
  open: boolean;
  onClose: () => void;
  cards: CreditCard[];
  customCategories?: CustomCategoryItem[];
  editingTransaction: Transaction | null;
  preset?: QuickEntryPreset | null;
  onSave: (data: Omit<Transaction, 'id'>, existingId?: string) => void;
  onDelete?: (id: string) => void;
}

export function QuickEntryModal({
  open,
  onClose,
  cards,
  customCategories = [],
  editingTransaction,
  preset = null,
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
  const [msiMonths, setMsiMonths] = useState<number>(6);
  const [customTermMode, setCustomTermMode] = useState(false);
  const [customTermStr, setCustomTermStr] = useState('6');
  const [msiOriginMode, setMsiOriginMode] = useState<'new' | 'in_progress'>('new');
  const [msiPaidMonths, setMsiPaidMonths] = useState<number>(1);
  const [thisMonthAlreadyPaid, setThisMonthAlreadyPaid] = useState<boolean>(false);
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

      const forceDefer = Boolean(preset?.deferMode);
      const activeMsi = forceDefer || Boolean(editingTransaction.isMsi);
      const months =
        editingTransaction.msiMonths &&
        editingTransaction.msiMonths >= MSI_MIN_MONTHS &&
        editingTransaction.msiMonths <= MSI_MAX_MONTHS
          ? Math.round(editingTransaction.msiMonths)
          : 6;

      setIsMsi(activeMsi);
      setMsiMonths(months);
      const isPresetTerm = (MSI_TERMS as readonly number[]).includes(months);
      setCustomTermMode(!isPresetTerm);
      setCustomTermStr(String(months));

      const existingPaid =
        !forceDefer &&
        typeof editingTransaction.msiPaidMonths === 'number' &&
        editingTransaction.msiPaidMonths > 0
          ? Math.min(months - 1, Math.max(1, Math.round(editingTransaction.msiPaidMonths)))
          : 0;

      if (existingPaid > 0) {
        setMsiOriginMode('in_progress');
        setMsiPaidMonths(existingPaid);
        const card = cards.find((c) => c.id === editingTransaction.paymentMethodId);
        if (card) {
          const { openCycleKey } = getCurrentAndLastClosedCycleKeys(card);
          const startKey =
            editingTransaction.msiStartCycleKey ??
            getCycleKeyForDate(parseISODate(editingTransaction.date), card.cutoffDay);
          const openInstallmentNum = monthsBetweenCycleKeys(startKey, openCycleKey) + 1;
          setThisMonthAlreadyPaid(existingPaid >= openInstallmentNum);
        } else {
          setThisMonthAlreadyPaid(false);
        }
      } else {
        setMsiOriginMode('new');
        setMsiPaidMonths(1);
        setThisMonthAlreadyPaid(false);
      }
    } else {
      const presetCardValid =
        preset?.paymentMethodId && cards.some((c) => c.id === preset.paymentMethodId)
          ? preset.paymentMethodId
          : 'debit';
      setType('expense');
      setAmountStr('');
      setDescription('');
      setCategory('Comida');
      setDate(toISODate(new Date()));
      setPaymentMethodId(presetCardValid);
      setIsMsi(Boolean(preset?.isMsi && presetCardValid !== 'debit'));
      setMsiMonths(6);
      setCustomTermMode(false);
      setCustomTermStr('6');
      setMsiOriginMode('new');
      setMsiPaidMonths(1);
      setThisMonthAlreadyPaid(false);
    }
  }, [open, editingTransaction, preset, cards]);

  // Keep msiPaidMonths strictly < msiMonths when user lowers plazo
  useEffect(() => {
    if (msiOriginMode === 'in_progress') {
      const maxPaid = Math.max(1, msiMonths - 1);
      if (msiPaidMonths > maxPaid) setMsiPaidMonths(maxPaid);
      if (msiPaidMonths < 1) setMsiPaidMonths(1);
    }
  }, [msiMonths, msiOriginMode, msiPaidMonths]);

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
  const selectedCard = useMemo(
    () => (paymentMethodId !== 'debit' ? cards.find((c) => c.id === paymentMethodId) ?? null : null),
    [cards, paymentMethodId]
  );
  const canUseMsi = type === 'expense' && Boolean(selectedCard);
  const parsedAmount = Number.parseFloat(amountStr.replace(',', '.'));
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;

  // Compute exact live MSI preview & target startCycleKey
  const msiPreview = useMemo(() => {
    if (!canUseMsi || !isMsi || !selectedCard) return null;
    const cleanMonths = Math.min(MSI_MAX_MONTHS, Math.max(MSI_MIN_MONTHS, Math.round(msiMonths)));
    const paidCount =
      msiOriginMode === 'in_progress'
        ? Math.min(cleanMonths - 1, Math.max(1, Math.round(msiPaidMonths)))
        : 0;
    const remainingCount = Math.max(0, cleanMonths - paidCount);
    const { openCycleKey } = getCurrentAndLastClosedCycleKeys(selectedCard);

    let startCycleKey: string;
    if (msiOriginMode === 'new') {
      startCycleKey = getCycleKeyForDate(parseISODate(date || toISODate(new Date())), selectedCard.cutoffDay);
    } else if (thisMonthAlreadyPaid) {
      // Installment `paidCount` fell in openCycleKey (already paid), so next charge is openCycleKey + 1
      startCycleKey = shiftMonthKey(openCycleKey, -(paidCount - 1));
    } else {
      // Installment `paidCount + 1` enters openCycleKey right now
      startCycleKey = shiftMonthKey(openCycleKey, -paidCount);
    }

    const nextInstallmentNumber = Math.min(cleanMonths, paidCount + 1);
    const nextChargeCycleKey = shiftMonthKey(startCycleKey, nextInstallmentNumber - 1);
    const nextChargeDates = getBillingCycleDates(selectedCard, nextChargeCycleKey);

    const monthlyAmount =
      validAmount > 0
        ? getMsiInstallmentAmount(validAmount, cleanMonths, nextInstallmentNumber)
        : 0;
    const paidAmount =
      validAmount > 0 && paidCount > 0
        ? sumMsiInstallmentsRange(validAmount, cleanMonths, 1, paidCount)
        : 0;
    const remainingAmount =
      validAmount > 0 && remainingCount > 0
        ? sumMsiInstallmentsRange(validAmount, cleanMonths, paidCount + 1, cleanMonths)
        : 0;

    return {
      cleanMonths,
      paidCount,
      remainingCount,
      startCycleKey,
      nextInstallmentNumber,
      nextChargeCycleKey,
      nextChargeDates,
      monthlyAmount,
      paidAmount,
      remainingAmount,
    };
  }, [canUseMsi, isMsi, selectedCard, msiMonths, msiOriginMode, msiPaidMonths, thisMonthAlreadyPaid, date, validAmount]);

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

  const handleSelectPresetTerm = (term: number) => {
    setCustomTermMode(false);
    setMsiMonths(term);
    setCustomTermStr(String(term));
    setError(null);
  };

  const handleCustomTermChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    setCustomTermStr(digits);
    const num = Number.parseInt(digits, 10);
    if (Number.isFinite(num) && num >= MSI_MIN_MONTHS && num <= MSI_MAX_MONTHS) {
      setMsiMonths(num);
      setError(null);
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

    if (canUseMsi && isMsi) {
      const parsedTerm = customTermMode ? Number.parseInt(customTermStr, 10) : msiMonths;
      if (!Number.isFinite(parsedTerm) || parsedTerm < MSI_MIN_MONTHS || parsedTerm > MSI_MAX_MONTHS) {
        setError(`El plazo MSI debe estar entre ${MSI_MIN_MONTHS} y ${MSI_MAX_MONTHS} meses.`);
        return;
      }
    }

    const useMsi = Boolean(canUseMsi && isMsi && msiPreview);
    const payload: Omit<Transaction, 'id'> = {
      type,
      amount: Math.round(parsedAmount * 100) / 100,
      description: cleanDesc,
      category,
      date,
      paymentMethodId: type === 'income' ? 'debit' : paymentMethodId,
      ...(editingTransaction?.subscriptionId && type === 'expense'
        ? { subscriptionId: editingTransaction.subscriptionId }
        : {}),
      ...(useMsi && msiPreview
        ? {
            isMsi: true,
            msiMonths: msiPreview.cleanMonths,
            msiPaidMonths: msiPreview.paidCount,
            msiStartCycleKey: msiPreview.startCycleKey,
            msiSettled: false,
          }
        : {}),
    };

    onSave(payload, editingTransaction?.id);
    onClose();
  };

  const isDeferMode = Boolean(preset?.deferMode && editingTransaction);
  const modalTitle = isDeferMode
    ? 'Diferir compra a MSI'
    : editingTransaction
      ? 'Editar movimiento'
      : preset?.isMsi
        ? 'Nuevo plan MSI'
        : 'Registro rápido';
  const modalSubtitle = isDeferMode
    ? `${editingTransaction?.description ?? ''} · Configura plazo y cuotas`
    : editingTransaction
      ? 'Modifica los datos de tu movimiento'
      : preset?.isMsi
        ? 'Registra una compra nueva o un MSI que ya viene en curso'
        : 'Agrega un gasto o ingreso en MXN';

  return (
    <BottomSheetDialog open={open} onClose={onClose} title={modalTitle} subtitle={modalSubtitle}>
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {/* Segmented Control: Gasto / Ingreso (hidden in deferMode) */}
        {!isDeferMode && (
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
        )}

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
            {isMsi ? 'Monto total de la compra (MXN)' : 'Monto (MXN)'}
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
              autoFocus={!isDeferMode}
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
              placeholder={
                isMsi
                  ? 'Ej. MacBook Air, Boletos de avión, Sillón...'
                  : type === 'expense'
                    ? 'Ej. Súper semanal, Uber, Café...'
                    : 'Ej. Nómina quincenal, Bono...'
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-[13px] px-3.5 py-2.5 text-[16px] outline-none transition-colors"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>

          {!isDeferMode && (
            <div>
              <label
                htmlFor="tx-date"
                className="flex items-center gap-1.5 text-[12px] font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Calendar size={13} />
                Fecha de compra
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-[13px] px-3.5 py-2.5 text-[16px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-card-subtle)',
                  border: '1px solid var(--border-hairline)',
                }}
              />
            </div>
          )}
        </div>

        {/* Category Picker (compactly hidden when deferring an existing categorized tx) */}
        {!isDeferMode && (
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
                      border: selected
                        ? '1.5px solid var(--accent)'
                        : '1px solid var(--border-hairline)',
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
        )}

        {/* Payment Method */}
        {type === 'expense' && (
          <div>
            <span
              className="block text-[12px] font-medium mb-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              {isDeferMode ? 'Tarjeta del plan MSI' : 'Método de pago'}
            </span>
            <div className="flex flex-wrap gap-2">
              {!isDeferMode && (
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethodId('debit');
                    setIsMsi(false);
                  }}
                  className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-medium transition-all active:scale-95 cursor-pointer"
                  style={{
                    backgroundColor:
                      paymentMethodId === 'debit' ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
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
              )}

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
                      border: selected
                        ? '1.5px solid var(--accent)'
                        : '1px solid var(--border-hairline)',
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

        {/* Smart MSI Configuration */}
        {canUseMsi && (
          <div
            className="rounded-[18px] p-3.5 space-y-3.5"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: isMsi ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
            }}
          >
            <label
              htmlFor="tx-msi-switch"
              className="flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[14px] font-semibold">
                  <CardIcon size={15} style={{ color: 'var(--accent)' }} />
                  <span>Diferir a Meses Sin Intereses (MSI)</span>
                </div>
                <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Compra nueva o plan MSI ya en curso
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
                className="pt-3 space-y-3.5"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                {/* Plazo Chips: 3, 6, 9, 12, 15, 18, 24 + Otro */}
                <div className="space-y-2">
                  <span
                    className="block text-[11.5px] font-semibold uppercase tracking-[0.04em]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Plazo (meses)
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {MSI_TERMS.map((term) => {
                      const active = !customTermMode && msiMonths === term;
                      return (
                        <button
                          key={term}
                          type="button"
                          onClick={() => handleSelectPresetTerm(term)}
                          className="py-2 rounded-[10px] text-[13px] font-semibold tabular-nums transition-all cursor-pointer"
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
                      onClick={() => {
                        setCustomTermMode(true);
                        setCustomTermStr(String(msiMonths));
                      }}
                      className="py-2 rounded-[10px] text-[13px] font-semibold transition-all cursor-pointer"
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
                        htmlFor="tx-msi-custom-term"
                        className="text-[12px] font-medium shrink-0"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Meses ({MSI_MIN_MONTHS}–{MSI_MAX_MONTHS}):
                      </label>
                      <input
                        id="tx-msi-custom-term"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={customTermStr}
                        onChange={(e) => handleCustomTermChange(e.target.value)}
                        className="w-20 rounded-[10px] px-3 py-1.5 text-[16px] font-bold text-center tabular-nums outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Segmented Control: Compra nueva vs Ya en curso */}
                <div className="space-y-1.5">
                  <span
                    className="block text-[11.5px] font-semibold uppercase tracking-[0.04em]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Estado del plan
                  </span>
                  <div
                    className="grid grid-cols-2 p-1 rounded-[12px]"
                    style={{ backgroundColor: 'var(--bg-grouped)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setMsiOriginMode('new')}
                      className="py-2 rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
                      style={{
                        backgroundColor:
                          msiOriginMode === 'new' ? 'var(--bg-surface)' : 'transparent',
                        color:
                          msiOriginMode === 'new'
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                        boxShadow: msiOriginMode === 'new' ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
                      }}
                    >
                      Compra nueva
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMsiOriginMode('in_progress');
                        setMsiPaidMonths((prev) =>
                          Math.min(Math.max(1, msiMonths - 1), Math.max(1, prev))
                        );
                      }}
                      className="py-2 rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
                      style={{
                        backgroundColor:
                          msiOriginMode === 'in_progress' ? 'var(--bg-surface)' : 'transparent',
                        color:
                          msiOriginMode === 'in_progress'
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                        boxShadow:
                          msiOriginMode === 'in_progress' ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
                      }}
                    >
                      Ya en curso
                    </button>
                  </div>
                </div>

                {/* In-progress MSI Controls */}
                {msiOriginMode === 'in_progress' && (
                  <div
                    className="rounded-[14px] p-3 space-y-3"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold">Cuotas ya pagadas</p>
                        <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          De 1 hasta {Math.max(1, msiMonths - 1)} de {msiMonths}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label="Restar una cuota pagada"
                          disabled={msiPaidMonths <= 1}
                          onClick={() => setMsiPaidMonths((v) => Math.max(1, v - 1))}
                          className="h-9 w-9 rounded-[10px] flex items-center justify-center cursor-pointer disabled:opacity-35"
                          style={{ backgroundColor: 'var(--bg-grouped)' }}
                        >
                          <Minus size={15} />
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label="Número de cuotas ya pagadas"
                          value={String(msiPaidMonths)}
                          onChange={(e) => {
                            const n = Number.parseInt(e.target.value.replace(/\D/g, ''), 10);
                            if (Number.isFinite(n)) {
                              setMsiPaidMonths(Math.min(Math.max(1, msiMonths - 1), Math.max(1, n)));
                            }
                          }}
                          className="w-12 text-center text-[16px] font-bold tabular-nums rounded-[10px] py-1 outline-none"
                          style={{
                            backgroundColor: 'var(--bg-card-subtle)',
                            border: '1px solid var(--border-hairline)',
                          }}
                        />
                        <button
                          type="button"
                          aria-label="Sumar una cuota pagada"
                          disabled={msiPaidMonths >= msiMonths - 1}
                          onClick={() =>
                            setMsiPaidMonths((v) => Math.min(Math.max(1, msiMonths - 1), v + 1))
                          }
                          className="h-9 w-9 rounded-[10px] flex items-center justify-center cursor-pointer disabled:opacity-35"
                          style={{ backgroundColor: 'var(--bg-grouped)' }}
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                    </div>

                    <label
                      htmlFor="tx-msi-this-month-paid"
                      className="flex items-center justify-between gap-3 pt-2.5 cursor-pointer"
                      style={{ borderTop: '1px solid var(--border-hairline)' }}
                    >
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-semibold leading-snug">
                          ¿La cuota de este mes ya está pagada?
                        </p>
                        <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                          {thisMonthAlreadyPaid
                            ? 'El siguiente cobro entrará hasta el próximo corte.'
                            : `La cuota ${msiPaidMonths + 1} entra en el corte actual.`}
                        </p>
                      </div>
                      <input
                        id="tx-msi-this-month-paid"
                        type="checkbox"
                        checked={thisMonthAlreadyPaid}
                        onChange={(e) => setThisMonthAlreadyPaid(e.target.checked)}
                        {...({ switch: '' } as Record<string, string>)}
                      />
                    </label>
                  </div>
                )}

                {/* Live MSI Preview Card */}
                {msiPreview && (
                  <div
                    className="rounded-[14px] p-3 space-y-1.5 text-[12px]"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-secondary)' }}>Mensualidad</span>
                      <span className="text-[14px] font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                        {formatMXN(msiPreview.monthlyAmount)} / mes
                      </span>
                    </div>

                    {msiPreview.paidCount > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span style={{ color: 'var(--text-secondary)' }}>Ya pagado</span>
                        <span className="font-semibold tabular-nums" style={{ color: 'var(--positive)' }}>
                          {msiPreview.paidCount}/{msiPreview.cleanMonths} ({formatMXN(msiPreview.paidAmount)})
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--text-secondary)' }}>Restan (bloqueado en línea)</span>
                      <span className="font-semibold tabular-nums">
                        {msiPreview.remainingCount}{' '}
                        {msiPreview.remainingCount === 1 ? 'cuota' : 'cuotas'} (
                        {formatMXN(msiPreview.remainingAmount)})
                      </span>
                    </div>

                    <div
                      className="flex items-center justify-between gap-2 pt-1.5"
                      style={{ borderTop: '1px solid var(--border-hairline)' }}
                    >
                      <span style={{ color: 'var(--text-secondary)' }}>Próximo cobro</span>
                      <span className="font-semibold">
                        Corte {formatMonthLabel(msiPreview.nextChargeCycleKey)} (
                        {formatCycleDateShort(msiPreview.nextChargeDates.cutoffDate)})
                      </span>
                    </div>
                  </div>
                )}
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
          {editingTransaction && onDelete && !isDeferMode && (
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
            {isDeferMode
              ? 'Diferir a MSI'
              : editingTransaction
                ? 'Guardar cambios'
                : type === 'income'
                  ? 'Registrar ingreso'
                  : isMsi
                    ? 'Guardar plan MSI'
                    : 'Registrar gasto'}
          </button>
        </div>
      </form>
    </BottomSheetDialog>
  );
}
