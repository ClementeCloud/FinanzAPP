import {
  ChevronLeft,
  ChevronRight,
  CreditCard as CardIcon,
  FileSpreadsheet,
  Filter,
  Layers,
  MoreHorizontal,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ActionSheetDialog } from '../components/ActionSheetDialog';
import { BottomSheetDialog } from '../components/BottomSheetDialog';
import { CategoryIcon } from '../components/CategoryIcon';
import { Money } from '../components/Money';
import { SwipeableTransactionRow } from '../components/SwipeableTransactionRow';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type Category,
  type CreditCard,
  type CustomCategoryItem,
  type Transaction,
  type TransactionType,
} from '../types/finance';
import { getMsiInstallmentAmount } from '../utils/cardBilling';
import { computeMonthlyCashFlow, summarizeTransactionsCashFlow } from '../utils/creditRadar';
import {
  formatMonthLabel,
  formatRelativeDayHeader,
  getMonthKey,
  shiftMonthKey,
} from '../utils/format';

interface MovementsViewProps {
  transactions: Transaction[];
  cards: CreditCard[];
  customCategories?: CustomCategoryItem[];
  privacyMode: boolean;
  onEditTransaction: (tx: Transaction) => void;
  onDeferTransactionToMsi: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onOpenImport: () => void;
}

export function MovementsView({
  transactions,
  cards,
  customCategories = [],
  privacyMode,
  onEditTransaction,
  onDeferTransactionToMsi,
  onDeleteTransaction,
  onOpenImport,
}: MovementsViewProps) {
  const [search, setSearch] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getMonthKey(new Date()));
  const [showAllMonths, setShowAllMonths] = useState(false);

  // Active secondary filters (applied)
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all'); // 'all' | 'debit' | card.id
  const [categoryFilters, setCategoryFilters] = useState<Category[]>([]);

  // Bottom sheet & menu state
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Draft filter state inside Bottom Sheet
  const [draftType, setDraftType] = useState<'all' | TransactionType>('all');
  const [draftAccount, setDraftAccount] = useState<string>('all');
  const [draftCategories, setDraftCategories] = useState<Category[]>([]);
  const [draftAllMonths, setDraftAllMonths] = useState(false);

  // Swipe-to-delete state (only one row open at a time)
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);

  useEffect(() => {
    if (!openSwipeId) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-swipe-card]')) {
        setOpenSwipeId(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [openSwipeId]);

  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const allExpenseCategories = useMemo<Category[]>(() => {
    const list: Category[] = [...EXPENSE_CATEGORIES];
    for (const c of customCategories) {
      if (!list.some((x) => x.toLowerCase() === c.name.toLowerCase())) list.push(c.name);
    }
    for (const tx of transactions) {
      if (
        tx.type === 'expense' &&
        !list.some((x) => x.toLowerCase() === tx.category.toLowerCase())
      ) {
        list.push(tx.category);
      }
    }
    return list;
  }, [customCategories, transactions]);

  const draftAvailableCategories: Category[] =
    draftType === 'income'
      ? INCOME_CATEGORIES
      : draftType === 'expense'
        ? allExpenseCategories
        : [...allExpenseCategories, ...INCOME_CATEGORIES];

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (accountFilter !== 'all' ? 1 : 0) +
    categoryFilters.length +
    (showAllMonths ? 1 : 0);

  const openFiltersSheet = () => {
    setDraftType(typeFilter);
    setDraftAccount(accountFilter);
    setDraftCategories(categoryFilters);
    setDraftAllMonths(showAllMonths);
    setFiltersOpen(true);
  };

  const applyDraftFilters = () => {
    setTypeFilter(draftType);
    setAccountFilter(draftAccount);
    setCategoryFilters(draftCategories);
    setShowAllMonths(draftAllMonths);
    setFiltersOpen(false);
  };

  const clearDraftFilters = () => {
    setDraftType('all');
    setDraftAccount('all');
    setDraftCategories([]);
    setDraftAllMonths(false);
  };

  const toggleDraftCategory = (cat: Category) => {
    setDraftCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (!showAllMonths && getMonthKey(tx.date) !== selectedMonth) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (accountFilter !== 'all' && tx.paymentMethodId !== accountFilter) return false;
        if (categoryFilters.length > 0 && !categoryFilters.includes(tx.category)) return false;
        if (query) {
          const cardName = cardMap.get(tx.paymentMethodId)?.name.toLowerCase() ?? 'efectivo débito';
          const matches =
            tx.description.toLowerCase().includes(query) ||
            tx.category.toLowerCase().includes(query) ||
            cardName.includes(query);
          if (!matches) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    transactions,
    showAllMonths,
    selectedMonth,
    typeFilter,
    accountFilter,
    categoryFilters,
    search,
    cardMap,
  ]);

  const cashSummary = useMemo(() => {
    if (!showAllMonths && activeFilterCount === 0 && !search.trim()) {
      return computeMonthlyCashFlow(transactions, selectedMonth);
    }
    return summarizeTransactionsCashFlow(filtered);
  }, [transactions, selectedMonth, showAllMonths, activeFilterCount, search, filtered]);

  const groupedByDate = useMemo(() => {
    const groups: { date: string; items: Transaction[] }[] = [];
    for (const tx of filtered) {
      const last = groups[groups.length - 1];
      if (last && last.date === tx.date) {
        last.items.push(tx);
      } else {
        groups.push({ date: tx.date, items: [tx] });
      }
    }
    return groups;
  }, [filtered]);

  const activeAccountLabel =
    accountFilter === 'debit'
      ? 'Efectivo / Débito'
      : accountFilter !== 'all'
        ? (cardMap.get(accountFilter)?.name ?? 'Tarjeta')
        : null;

  return (
    <div className="space-y-3 tab-enter">
      {/* Control 1: Compact iOS Search Bar + Filtros Button + ••• Menu */}
      <search aria-label="Buscar y filtrar movimientos" className="space-y-2">
        <div className="flex items-center gap-2">
          <div
            className="flex-1 flex items-center gap-2 rounded-[13px] px-3 h-[42px] min-w-0"
            style={{
              backgroundColor: 'var(--bg-grouped)',
            }}
          >
            <Search size={16} style={{ color: 'var(--text-tertiary)' }} className="shrink-0" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar..."
              aria-label="Buscar movimientos"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full bg-transparent text-[16px] outline-none placeholder:opacity-60 min-w-0"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpiar búsqueda"
                className="h-5 w-5 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--border-strong)', color: 'var(--bg-surface)' }}
              >
                <X size={11} strokeWidth={2.5} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openFiltersSheet}
            aria-label={
              activeFilterCount > 0 ? `Filtros (${activeFilterCount} activos)` : 'Abrir filtros'
            }
            className="relative h-[42px] px-3 rounded-[13px] inline-flex items-center gap-1.5 text-[13px] font-semibold shrink-0 transition-transform active:scale-95 cursor-pointer"
            style={{
              backgroundColor: activeFilterCount > 0 ? 'var(--accent-soft)' : 'var(--bg-surface)',
              color: activeFilterCount > 0 ? 'var(--accent)' : 'var(--text-primary)',
              border:
                activeFilterCount > 0
                  ? '1px solid var(--accent)'
                  : '1px solid var(--border-hairline)',
            }}
          >
            <Filter size={15} strokeWidth={2} />
            <span>Filtros</span>
            {activeFilterCount > 0 && (
              <span
                className="min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold text-white inline-flex items-center justify-center tabular-nums"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Más opciones de movimientos"
            className="h-[42px] w-[42px] rounded-[13px] inline-flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <MoreHorizontal size={18} strokeWidth={2} />
          </button>
        </div>

        {/* Removable active filter chips (rendered ONLY when filters are active) */}
        {activeFilterCount > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
            {showAllMonths && (
              <button
                type="button"
                onClick={() => setShowAllMonths(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer active:opacity-75"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                Todos los meses
                <X size={12} strokeWidth={2.5} />
              </button>
            )}
            {typeFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setTypeFilter('all')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer active:opacity-75"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {typeFilter === 'expense' ? 'Gastos' : 'Ingresos'}
                <X size={12} strokeWidth={2.5} />
              </button>
            )}
            {activeAccountLabel && (
              <button
                type="button"
                onClick={() => setAccountFilter('all')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer active:opacity-75"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {activeAccountLabel}
                <X size={12} strokeWidth={2.5} />
              </button>
            )}
            {categoryFilters.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilters((prev) => prev.filter((c) => c !== cat))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer active:opacity-75"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {cat}
                <X size={12} strokeWidth={2.5} />
              </button>
            ))}
          </div>
        )}
      </search>

      {/* Control 2: Compact Month Stepper + Real Cash-Flow Summary */}
      <div className="surface-card rounded-[16px] px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setShowAllMonths(false);
              setSelectedMonth((m) => shiftMonthKey(m, -1));
            }}
            aria-label="Mes anterior"
            className="h-8 w-8 rounded-[10px] flex items-center justify-center active:scale-90 transition-transform cursor-pointer shrink-0"
            style={{ color: 'var(--text-primary)' }}
          >
            <ChevronLeft size={18} />
          </button>

          <div className="min-w-0 text-center">
            <p className="text-[14px] font-semibold tracking-[-0.01em] truncate">
              {showAllMonths ? 'Todos los meses' : formatMonthLabel(selectedMonth)}
            </p>
            <div
              className="text-[11.5px] mt-0.5 flex items-center justify-center gap-1.5 tabular-nums flex-wrap"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span style={{ color: 'var(--positive)' }} className="font-semibold">
                +<Money amount={cashSummary.totalIncome} privacyMode={privacyMode} />
              </span>
              <span style={{ color: 'var(--text-tertiary)' }}>·</span>
              <span style={{ color: 'var(--danger)' }} className="font-semibold">
                -<Money amount={cashSummary.cashPaidOut} privacyMode={privacyMode} />{' '}
                <span className="font-normal text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Pagado en cuenta
                </span>
              </span>
              {cashSummary.creditChargedThisMonth > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                  style={{ backgroundColor: 'var(--bg-grouped)', color: 'var(--text-secondary)' }}
                >
                  Crédito: <Money amount={cashSummary.creditChargedThisMonth} privacyMode={privacyMode} />
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowAllMonths(false);
              setSelectedMonth((m) => shiftMonthKey(m, 1));
            }}
            aria-label="Mes siguiente"
            className="h-8 w-8 rounded-[10px] flex items-center justify-center active:scale-90 transition-transform cursor-pointer shrink-0"
            style={{ color: 'var(--text-primary)' }}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Grouped Transactions List with iOS Swipe-to-Delete */}
      {groupedByDate.length === 0 ? (
        <div className="surface-card rounded-[22px] p-8 text-center">
          <p className="text-[15px] font-semibold">Sin movimientos</p>
          <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
            {activeFilterCount > 0 || search
              ? 'Ajusta tus filtros o limpia la búsqueda.'
              : 'Registra un movimiento con el botón +.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {groupedByDate.map((group) => (
            <section key={group.date}>
              <h3
                className="text-[11.5px] font-semibold uppercase tracking-[0.04em] px-1.5 mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                {formatRelativeDayHeader(group.date)}
              </h3>
              <ul className="surface-card rounded-[20px] overflow-hidden hairline-list">
                {group.items.map((tx) => {
                  const card =
                    tx.paymentMethodId !== 'debit' ? cardMap.get(tx.paymentMethodId) : undefined;
                  const isIncome = tx.type === 'income';
                  const isCardPayment = tx.category === 'Pago de tarjeta';
                  const canDeferToMsi =
                    tx.type === 'expense' &&
                    tx.paymentMethodId !== 'debit' &&
                    Boolean(card) &&
                    !tx.isMsi &&
                    !isCardPayment;
                  const msiMonthly =
                    tx.isMsi && tx.msiMonths
                      ? getMsiInstallmentAmount(tx.amount, tx.msiMonths, 1)
                      : 0;
                  return (
                    <li key={tx.id}>
                      <SwipeableTransactionRow
                        ariaLabel={tx.description}
                        open={openSwipeId === tx.id}
                        onOpen={() => setOpenSwipeId(tx.id)}
                        onClose={() =>
                          setOpenSwipeId((curr) => (curr === tx.id ? null : curr))
                        }
                        onTap={() => onEditTransaction(tx)}
                        canDeferToMsi={canDeferToMsi}
                        onDeferToMsi={() => onDeferTransactionToMsi(tx)}
                        onDelete={() => {
                          setOpenSwipeId((curr) => (curr === tx.id ? null : curr));
                          onDeleteTransaction(tx.id);
                        }}
                      >
                        <div className="px-4 py-3.5 flex items-center gap-3">
                          <CategoryIcon
                            category={tx.category}
                            size="md"
                            customCategories={customCategories}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[14.5px] font-semibold truncate">{tx.description}</p>
                            <div
                              className="flex items-center gap-1.5 text-[11.5px] mt-0.5 truncate"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <span className="truncate">
                                {card ? card.name : isCardPayment ? 'Dinero en cuenta' : 'Débito'}
                              </span>
                              {isCardPayment && (
                                <span
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0"
                                  style={{
                                    backgroundColor: 'rgba(94, 92, 230, 0.14)',
                                    color: '#5E5CE6',
                                  }}
                                >
                                  <CardIcon size={10} />
                                  Pago de tarjeta
                                </span>
                              )}
                              {tx.isMsi && tx.msiMonths && (
                                <span
                                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0"
                                  style={{
                                    backgroundColor: tx.msiSettled
                                      ? 'var(--positive-soft)'
                                      : 'var(--accent-soft)',
                                    color: tx.msiSettled ? 'var(--positive)' : 'var(--accent)',
                                  }}
                                >
                                  <Layers size={10} />
                                  {tx.msiSettled ? 'MSI liquidado' : `${tx.msiMonths} MSI`}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p
                              className="text-[14.5px] font-semibold tabular-nums"
                              style={{
                                color: isIncome ? 'var(--positive)' : 'var(--text-primary)',
                              }}
                            >
                              <Money
                                amount={isIncome ? tx.amount : -tx.amount}
                                privacyMode={privacyMode}
                                showSign
                              />
                            </p>
                            {tx.isMsi && tx.msiMonths && !tx.msiSettled && (
                              <p
                                className="text-[11px] tabular-nums"
                                style={{ color: 'var(--text-tertiary)' }}
                              >
                                <Money amount={msiMonthly} privacyMode={privacyMode} />
                                /mes
                              </p>
                            )}
                          </div>
                        </div>
                      </SwipeableTransactionRow>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Secondary Filters Bottom Sheet */}
      <BottomSheetDialog
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filtros"
        subtitle="Refina los movimientos mostrados"
      >
        <div className="space-y-5">
          {/* Tipo */}
          <div>
            <p
              className="text-[12px] font-semibold uppercase tracking-[0.04em] mb-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              Tipo
            </p>
            <div
              className="grid grid-cols-3 p-1 rounded-[12px]"
              style={{ backgroundColor: 'var(--bg-grouped)' }}
            >
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'expense', label: 'Gastos' },
                  { id: 'income', label: 'Ingresos' },
                ] as const
              ).map((item) => {
                const active = draftType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setDraftType(item.id);
                      setDraftCategories([]);
                    }}
                    className="py-2 rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      boxShadow: active ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Periodo */}
          <div>
            <p
              className="text-[12px] font-semibold uppercase tracking-[0.04em] mb-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              Periodo
            </p>
            <div
              className="grid grid-cols-2 p-1 rounded-[12px]"
              style={{ backgroundColor: 'var(--bg-grouped)' }}
            >
              <button
                type="button"
                onClick={() => setDraftAllMonths(false)}
                className="py-2 rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
                style={{
                  backgroundColor: !draftAllMonths ? 'var(--bg-surface)' : 'transparent',
                  color: !draftAllMonths ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: !draftAllMonths ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
                }}
              >
                {formatMonthLabel(selectedMonth)}
              </button>
              <button
                type="button"
                onClick={() => setDraftAllMonths(true)}
                className="py-2 rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
                style={{
                  backgroundColor: draftAllMonths ? 'var(--bg-surface)' : 'transparent',
                  color: draftAllMonths ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: draftAllMonths ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
                }}
              >
                Todos los meses
              </button>
            </div>
          </div>

          {/* Tarjeta / Cuenta */}
          <div>
            <p
              className="text-[12px] font-semibold uppercase tracking-[0.04em] mb-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              Tarjeta / Cuenta
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: 'Todas' },
                { id: 'debit', label: 'Efectivo / Débito' },
                ...cards.map((c) => ({ id: c.id, label: c.name })),
              ].map((acc) => {
                const active = draftAccount === acc.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setDraftAccount(acc.id)}
                    className="px-3.5 py-2 rounded-full text-[13px] font-semibold transition-all cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent)' : 'var(--bg-card-subtle)',
                      color: active ? '#FFFFFF' : 'var(--text-primary)',
                      border: active
                        ? '1px solid var(--accent)'
                        : '1px solid var(--border-hairline)',
                    }}
                  >
                    {acc.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Categorías */}
          <div>
            <p
              className="text-[12px] font-semibold uppercase tracking-[0.04em] mb-2"
              style={{ color: 'var(--text-secondary)' }}
            >
              Categorías
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDraftCategories([])}
                className="px-3.5 py-2 rounded-full text-[13px] font-semibold transition-all cursor-pointer"
                style={{
                  backgroundColor:
                    draftCategories.length === 0 ? 'var(--accent)' : 'var(--bg-card-subtle)',
                  color: draftCategories.length === 0 ? '#FFFFFF' : 'var(--text-primary)',
                  border:
                    draftCategories.length === 0
                      ? '1px solid var(--accent)'
                      : '1px solid var(--border-hairline)',
                }}
              >
                Todas
              </button>
              {draftAvailableCategories.map((cat) => {
                const active = draftCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleDraftCategory(cat)}
                    className="px-3.5 py-2 rounded-full text-[13px] font-semibold transition-all cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent)' : 'var(--bg-card-subtle)',
                      color: active ? '#FFFFFF' : 'var(--text-primary)',
                      border: active
                        ? '1px solid var(--accent)'
                        : '1px solid var(--border-hairline)',
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Actions: Limpiar + Aplicar */}
          <div
            className="grid grid-cols-2 gap-2.5 pt-3"
            style={{ borderTop: '1px solid var(--border-hairline)' }}
          >
            <button type="button" onClick={clearDraftFilters} className="btn-secondary">
              Limpiar
            </button>
            <button type="button" onClick={applyDraftFilters} className="btn-primary">
              Aplicar
            </button>
          </div>
        </div>
      </BottomSheetDialog>

      {/* Discreet ••• Action Sheet */}
      <ActionSheetDialog
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        items={[
          {
            id: 'import-sheet',
            label: 'Importar hoja/CSV',
            subtitle: 'Google Sheets, Excel o archivo CSV',
            icon: <FileSpreadsheet size={18} />,
            onSelect: onOpenImport,
          },
        ]}
      />
    </div>
  );
}
