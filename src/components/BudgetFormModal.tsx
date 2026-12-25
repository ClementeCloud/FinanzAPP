import {
  CalendarClock,
  Check,
  CheckCircle2,
  Loader2,
  Plus,
  Receipt,
  SlidersHorizontal,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { resolveCardTemplate } from '../data/bankTemplates';
import {
  BUDGET_COLOR_PALETTE,
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  type BudgetIconKey,
  type BudgetItem,
  type BudgetType,
  type CreditCard,
  type CustomCategoryItem,
} from '../types/finance';
import { sanitizeDecimalInput, sanitizeIntegerInput } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { BUDGET_ICON_COMPONENTS, BUDGET_ICON_OPTIONS, CategoryIcon } from './CategoryIcon';

export interface BudgetSavePayload {
  category: string;
  limit: number;
  type: BudgetType;
  dueDay?: number;
  paymentMethodId?: string;
  color: string;
  icon: BudgetIconKey;
  isCustomCategory: boolean;
}

interface BudgetFormModalProps {
  open: boolean;
  onClose: () => void;
  cards?: CreditCard[];
  editingBudget: BudgetItem | null;
  editingFixedPaid?: boolean;
  existingBudgets: BudgetItem[];
  customCategories: CustomCategoryItem[];
  onSave: (payload: BudgetSavePayload, existingId?: string) => void;
  onRegisterFixedPayment?: (budget: BudgetItem, amount: number) => Promise<boolean>;
}

export function BudgetFormModal({
  open,
  onClose,
  cards = [],
  editingBudget,
  editingFixedPaid = false,
  existingBudgets,
  customCategories,
  onSave,
  onRegisterFixedPayment,
}: BudgetFormModalProps) {
  const [budgetType, setBudgetType] = useState<BudgetType>('variable');
  const [categoryMode, setCategoryMode] = useState<'existing' | 'custom'>('existing');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [customName, setCustomName] = useState<string>('');
  const [limitStr, setLimitStr] = useState<string>('');
  const [dueDayStr, setDueDayStr] = useState<string>('');
  const [paymentMethodId, setPaymentMethodId] = useState<string>('debit');
  const [color, setColor] = useState<string>(BUDGET_COLOR_PALETTE[0].hex);
  const [icon, setIcon] = useState<BudgetIconKey>('tag');
  const [error, setError] = useState<string | null>(null);
  const [payingNow, setPayingNow] = useState(false);

  const usedCategoryKeys = useMemo(() => {
    return new Set(
      existingBudgets
        .filter((b) => b.id !== editingBudget?.id)
        .map((b) => b.category.trim().toLowerCase())
    );
  }, [existingBudgets, editingBudget]);

  const availableExistingCategories = useMemo(() => {
    const combined: string[] = [...EXPENSE_CATEGORIES];
    for (const c of customCategories) {
      if (!combined.some((x) => x.toLowerCase() === c.name.toLowerCase())) {
        combined.push(c.name);
      }
    }
    return combined.filter((cat) => !usedCategoryKeys.has(cat.toLowerCase()));
  }, [customCategories, usedCategoryKeys]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPayingNow(false);

    if (editingBudget) {
      setBudgetType(editingBudget.type === 'fixed' ? 'fixed' : 'variable');
      setDueDayStr(editingBudget.dueDay ? String(editingBudget.dueDay) : '');
      setPaymentMethodId(editingBudget.paymentMethodId ?? 'debit');
      const isBuiltin = EXPENSE_CATEGORIES.some(
        (c) => c.toLowerCase() === editingBudget.category.toLowerCase()
      );
      const isKnownCustom = customCategories.some(
        (c) => c.name.toLowerCase() === editingBudget.category.toLowerCase()
      );
      if (isBuiltin || isKnownCustom) {
        setCategoryMode('existing');
        setSelectedCategory(editingBudget.category);
        setCustomName(editingBudget.category);
      } else {
        setCategoryMode('custom');
        setCustomName(editingBudget.category);
        setSelectedCategory(availableExistingCategories[0] ?? '');
      }
      setLimitStr(String(editingBudget.limit));
      setColor(
        editingBudget.color ??
          CATEGORY_COLORS[editingBudget.category] ??
          BUDGET_COLOR_PALETTE[0].hex
      );
      setIcon(editingBudget.icon ?? 'tag');
    } else {
      setBudgetType('fixed');
      setDueDayStr('');
      setPaymentMethodId('debit');
      const firstAvail = availableExistingCategories[0] ?? '';
      if (firstAvail) {
        setCategoryMode('existing');
        setSelectedCategory(firstAvail);
        const matchCustom = customCategories.find(
          (c) => c.name.toLowerCase() === firstAvail.toLowerCase()
        );
        setColor(matchCustom?.color ?? CATEGORY_COLORS[firstAvail] ?? BUDGET_COLOR_PALETTE[0].hex);
        setIcon(matchCustom?.icon ?? 'tag');
      } else {
        setCategoryMode('custom');
        setSelectedCategory('');
        setColor(BUDGET_COLOR_PALETTE[0].hex);
        setIcon('sparkles');
      }
      setCustomName('');
      setLimitStr('');
    }
  }, [open, editingBudget, availableExistingCategories, customCategories]);

  const handleSelectExistingCategory = (cat: string) => {
    setSelectedCategory(cat);
    const matchCustom = customCategories.find((c) => c.name.toLowerCase() === cat.toLowerCase());
    setColor(matchCustom?.color ?? CATEGORY_COLORS[cat] ?? BUDGET_COLOR_PALETTE[0].hex);
    if (matchCustom?.icon) setIcon(matchCustom.icon);
    setError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const finalName =
      categoryMode === 'custom' ? customName.trim().slice(0, 32) : selectedCategory.trim();

    if (!finalName) {
      setError(
        categoryMode === 'custom'
          ? 'Escribe un nombre para tu categoría personalizada'
          : 'Selecciona una categoría'
      );
      return;
    }

    if (usedCategoryKeys.has(finalName.toLowerCase())) {
      setError(`Ya existe una categoría activa para "${finalName}".`);
      return;
    }

    const parsedLimit = Number.parseFloat(limitStr.replace(',', '.'));
    if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
      setError(
        budgetType === 'fixed'
          ? 'Ingresa un monto fijo mensual mayor a $0 MXN'
          : 'Ingresa un tope máximo mensual mayor a $0 MXN'
      );
      return;
    }

    let parsedDueDay: number | undefined;
    if (budgetType === 'fixed' && dueDayStr.trim() !== '') {
      const n = Number.parseInt(dueDayStr.trim(), 10);
      if (!Number.isInteger(n) || n < 1 || n > 31) {
        setError('El día límite de pago debe ser un número entre 1 y 31');
        return;
      }
      parsedDueDay = n;
    }

    const isBuiltin = EXPENSE_CATEGORIES.some(
      (c) => c.toLowerCase() === finalName.toLowerCase()
    );

    onSave(
      {
        category: finalName,
        limit: Math.min(100000000, Math.round(parsedLimit * 100) / 100),
        type: budgetType,
        ...(parsedDueDay !== undefined ? { dueDay: parsedDueDay } : {}),
        ...(budgetType === 'fixed' && paymentMethodId ? { paymentMethodId } : {}),
        color,
        icon,
        isCustomCategory: !isBuiltin,
      },
      editingBudget?.id
    );
    onClose();
  };

  const handleQuickPay = async () => {
    if (!editingBudget || !onRegisterFixedPayment || payingNow) return;
    const parsedLimit = Number.parseFloat(limitStr.replace(',', '.'));
    const payAmount =
      Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : editingBudget.limit;

    setPayingNow(true);
    try {
      const ok = await onRegisterFixedPayment(editingBudget, payAmount);
      if (ok) onClose();
    } finally {
      setPayingNow(false);
    }
  };

  const isFixed = budgetType === 'fixed';
  const previewCategory =
    categoryMode === 'custom'
      ? customName.trim() || (isFixed ? 'Apartado nuevo' : 'Categoría nueva')
      : selectedCategory || 'Presupuesto';

  const parsedPreviewAmount = Number.parseFloat(limitStr.replace(',', '.'));
  const previewDueDay = Number.parseInt(dueDayStr.trim(), 10);
  const showQuickPay =
    Boolean(editingBudget) &&
    editingBudget?.type === 'fixed' &&
    !editingFixedPaid &&
    Boolean(onRegisterFixedPayment);

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title={editingBudget ? 'Editar categoría' : 'Añadir categoría'}
      subtitle={
        isFixed
          ? 'Aparta un gasto fijo mensual para evaluar su cobertura con tus ingresos'
          : 'Define un tope máximo mensual en MXN para gastos variables'
      }
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {/* Segmented Type Selector: Fixed vs Variable */}
        <div
          className="grid grid-cols-2 p-1 rounded-[14px]"
          style={{ backgroundColor: 'var(--bg-grouped)' }}
          role="tablist"
          aria-label="Tipo de presupuesto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isFixed}
            onClick={() => {
              setBudgetType('fixed');
              setError(null);
            }}
            className="min-h-[42px] px-2 rounded-[10px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            style={{
              backgroundColor: isFixed ? 'var(--bg-surface)' : 'transparent',
              color: isFixed ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: isFixed ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            <CalendarClock size={14} />
            Gasto fijo / Apartado
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isFixed}
            onClick={() => {
              setBudgetType('variable');
              setError(null);
            }}
            className="min-h-[42px] px-2 rounded-[10px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            style={{
              backgroundColor: !isFixed ? 'var(--bg-surface)' : 'transparent',
              color: !isFixed ? 'var(--text-primary)' : 'var(--text-secondary)',
              boxShadow: !isFixed ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            <SlidersHorizontal size={14} />
            Presupuesto variable
          </button>
        </div>

        {/* Live Preview Pill */}
        <div
          className="rounded-[16px] p-3.5 flex items-center gap-3"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <CategoryIcon
            category={previewCategory}
            size="lg"
            customCategories={customCategories}
            overrideColor={color}
            overrideIcon={icon}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="text-[15px] font-bold truncate">{previewCategory}</p>
              {isFixed && Number.isInteger(previewDueDay) && previewDueDay >= 1 && previewDueDay <= 31 && (
                <span
                  className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  Día {previewDueDay}
                </span>
              )}
            </div>
            <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {isFixed ? 'Monto fijo mensual:' : 'Tope máximo mensual:'}{' '}
              <strong style={{ color: 'var(--text-primary)' }} className="tabular-nums">
                {Number.isFinite(parsedPreviewAmount) && parsedPreviewAmount > 0
                  ? `$${parsedPreviewAmount.toLocaleString('es-MX', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })} MXN`
                  : '$0.00 MXN'}
              </strong>
            </p>
          </div>
          {editingBudget?.type === 'fixed' && editingFixedPaid && (
            <span
              className="text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 inline-flex items-center gap-1"
              style={{ backgroundColor: 'var(--positive-soft)', color: 'var(--positive)' }}
            >
              <CheckCircle2 size={12} />
              Pagado
            </span>
          )}
        </div>

        {/* Category Mode Toggle */}
        <div
          className="grid grid-cols-2 p-1 rounded-[13px]"
          style={{ backgroundColor: 'var(--bg-grouped)' }}
          role="group"
          aria-label="Origen de la categoría"
        >
          <button
            type="button"
            disabled={availableExistingCategories.length === 0}
            onClick={() => {
              setCategoryMode('existing');
              setError(null);
            }}
            className="min-h-[38px] rounded-[9px] text-[12.5px] font-semibold transition-all cursor-pointer disabled:opacity-45"
            style={{
              backgroundColor: categoryMode === 'existing' ? 'var(--bg-surface)' : 'transparent',
              color: categoryMode === 'existing' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            Categoría existente
          </button>
          <button
            type="button"
            onClick={() => {
              setCategoryMode('custom');
              setError(null);
            }}
            className="min-h-[38px] rounded-[9px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1 transition-all cursor-pointer"
            style={{
              backgroundColor: categoryMode === 'custom' ? 'var(--bg-surface)' : 'transparent',
              color: categoryMode === 'custom' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <Sparkles size={13} />
            Personalizada
          </button>
        </div>

        {/* Category Input or Selector */}
        {categoryMode === 'existing' ? (
          <div>
            <label
              htmlFor="budget-existing-cat"
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Nombre / Categoría
            </label>
            <select
              id="budget-existing-cat"
              value={selectedCategory}
              onChange={(e) => handleSelectExistingCategory(e.target.value)}
              className="w-full rounded-[13px] px-3.5 py-2.5 text-[14.5px] font-medium outline-none"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {availableExistingCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div>
            <label
              htmlFor="budget-custom-name"
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Nombre de categoría personalizada
            </label>
            <input
              id="budget-custom-name"
              type="text"
              maxLength={32}
              autoFocus
              placeholder={
                isFixed
                  ? 'Ej. Renta, Luz, Internet, Gimnasio...'
                  : 'Ej. Súper, Mascotas, Viajes, Café...'
              }
              value={customName}
              onChange={(e) => {
                setCustomName(e.target.value);
                setError(null);
              }}
              className="w-full rounded-[13px] px-3.5 py-2.5 text-[14.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            />
            <p className="text-[11px] mt-1.5" style={{ color: 'var(--text-tertiary)' }}>
              Se agregará automáticamente a tu lista de categorías en Registro Rápido.
            </p>
          </div>
        )}

        {/* Monthly Amount / Limit Input */}
        <div>
          <label
            htmlFor="budget-limit-input"
            className="block text-[12px] font-medium mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            {isFixed ? 'Monto fijo mensual (MXN)' : 'Tope máximo mensual (MXN)'}
          </label>
          <div
            className="flex items-center rounded-[14px] px-3.5 py-2.5 gap-1.5"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <span className="text-[18px] font-bold" style={{ color: 'var(--text-secondary)' }}>
              $
            </span>
            <input
              id="budget-limit-input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={isFixed ? '8500' : '3500'}
              value={limitStr}
              onChange={(e) => {
                setLimitStr(sanitizeDecimalInput(e.target.value));
                setError(null);
              }}
              className="w-full bg-transparent text-[20px] font-bold tabular-nums outline-none"
            />
            <span className="text-[12px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
              MXN
            </span>
          </div>
        </div>

        {/* Optional Due Day + Associated Card/Account for Fixed Expenses */}
        {isFixed && (
          <div className="space-y-3.5">
            <div>
              <label
                htmlFor="budget-due-day-input"
                className="block text-[12px] font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Día límite / de pago (opcional, 1–31)
              </label>
              <input
                id="budget-due-day-input"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Ej. 5 (ordena qué se cubre primero)"
                value={dueDayStr}
                onChange={(e) => {
                  setDueDayStr(sanitizeIntegerInput(e.target.value, 2));
                  setError(null);
                }}
                className="w-full rounded-[13px] px-3.5 py-2.5 text-[16px] font-medium tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--bg-card-subtle)',
                  border: '1px solid var(--border-hairline)',
                }}
              />
              <p className="text-[11px] mt-1.5" style={{ color: 'var(--text-tertiary)' }}>
                Tus ingresos se asignan en cascada empezando por los apartados con fecha más cercana.
              </p>
            </div>

            <div>
              <span
                className="block text-[12px] font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}
              >
                Tarjeta / Cuenta asociada (opcional)
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethodId('debit')}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-semibold cursor-pointer"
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
                  <Wallet size={13} />
                  Débito / Efectivo
                </button>

                {cards.map((card) => {
                  const selected = paymentMethodId === card.id;
                  const tpl = resolveCardTemplate(card.bankTemplateId, card.bank);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setPaymentMethodId(card.id)}
                      className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-semibold cursor-pointer"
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
                        style={{ backgroundColor: tpl.swatch }}
                      />
                      <span className="truncate max-w-[130px]">{card.name}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] mt-1.5" style={{ color: 'var(--text-tertiary)' }}>
                Si lo asignas a una tarjeta de crédito, se sumará automáticamente a su corte sin
                duplicarse al registrar el pago.
              </p>
            </div>
          </div>
        )}

        {/* Optional Color & Icon Picker */}
        <div
          className="rounded-[16px] p-3.5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div>
            <span
              className="block text-[11.5px] font-medium mb-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              Color (opcional)
            </span>
            <div className="grid grid-cols-8 gap-2">
              {BUDGET_COLOR_PALETTE.map((swatch) => {
                const selected = color.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => setColor(swatch.hex)}
                    aria-label={swatch.label}
                    title={swatch.label}
                    className="h-8 w-full rounded-full transition-transform active:scale-90 cursor-pointer"
                    style={{
                      backgroundColor: swatch.hex,
                      outline: selected ? '2.5px solid var(--text-primary)' : 'none',
                      outlineOffset: '2px',
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div>
            <span
              className="block text-[11.5px] font-medium mb-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              Icono (opcional)
            </span>
            <div className="grid grid-cols-7 gap-1.5">
              {BUDGET_ICON_OPTIONS.map((opt) => {
                const IconComp = BUDGET_ICON_COMPONENTS[opt.key];
                const selected = icon === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setIcon(opt.key)}
                    aria-label={opt.label}
                    title={opt.label}
                    className="h-9 rounded-[10px] flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
                    style={{
                      backgroundColor: selected ? `${color}28` : 'var(--bg-surface)',
                      color: selected ? color : 'var(--text-secondary)',
                      border: selected
                        ? `1.5px solid ${color}`
                        : '1px solid var(--border-hairline)',
                    }}
                  >
                    <IconComp size={16} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="text-[12.5px] font-medium px-3 py-2 rounded-[11px]"
            style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
          >
            {error}
          </p>
        )}

        <div className="space-y-2.5 pt-1">
          {showQuickPay && (
            <button
              type="button"
              disabled={payingNow}
              onClick={() => void handleQuickPay()}
              className="btn-secondary w-full"
            >
              {payingNow ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Registrando pago...
                </>
              ) : (
                <>
                  <Receipt size={16} />
                  Registrar pago ahora
                </>
              )}
            </button>
          )}

          <button type="submit" className="btn-primary w-full">
            {editingBudget ? <Check size={17} /> : <Plus size={17} strokeWidth={2.5} />}
            {editingBudget
              ? 'Guardar cambios'
              : isFixed
                ? 'Guardar gasto fijo'
                : 'Crear presupuesto'}
          </button>
        </div>
      </form>
    </BottomSheetDialog>
  );
}
