import { ChevronLeft, ChevronRight, FileSpreadsheet, Layers, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CategoryIcon } from '../components/CategoryIcon';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Money } from '../components/Money';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type Category,
  type CreditCard,
  type CustomCategoryItem,
  type Transaction,
  type TransactionType,
} from '../types/finance';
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
  onDeleteTransaction: (id: string) => void;
  onOpenImport: () => void;
}

export function MovementsView({
  transactions,
  cards,
  customCategories = [],
  privacyMode,
  onEditTransaction,
  onDeleteTransaction,
  onOpenImport,
}: MovementsViewProps) {
  const [search, setSearch] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getMonthKey(new Date()));
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Category>('all');
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);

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

  const availableCategories: Category[] =
    typeFilter === 'income'
      ? INCOME_CATEGORIES
      : typeFilter === 'expense'
        ? allExpenseCategories
        : [...allExpenseCategories, ...INCOME_CATEGORIES];

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (!showAllMonths && getMonthKey(tx.date) !== selectedMonth) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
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
  }, [transactions, showAllMonths, selectedMonth, typeFilter, categoryFilter, search, cardMap]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense };
  }, [filtered]);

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

  return (
    <div className="space-y-3.5 tab-enter">
      {/* Search Bar + Sheets Import Trigger */}
      <div className="flex items-center gap-2">
        <div
          className="flex-1 flex items-center gap-2.5 rounded-[14px] px-3.5 py-2.5 min-w-0"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <Search size={17} style={{ color: 'var(--text-tertiary)' }} className="shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar comercio, categoría..."
            aria-label="Buscar movimientos"
            className="w-full bg-transparent text-[14px] outline-none placeholder:opacity-55 min-w-0"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Limpiar búsqueda"
              className="h-5 w-5 rounded-full flex items-center justify-center cursor-pointer shrink-0"
              style={{ backgroundColor: 'var(--bg-grouped)', color: 'var(--text-secondary)' }}
            >
              <X size={12} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenImport}
          aria-label="Importar desde Google Sheets, Excel o CSV"
          className="h-[44px] px-3 rounded-[14px] inline-flex items-center gap-1.5 text-[12.5px] font-semibold shrink-0 transition-transform active:scale-95 cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <FileSpreadsheet size={15} style={{ color: 'var(--accent)' }} />
          Importar
        </button>
      </div>

      {/* Month Filter Bar */}
      <div className="flex items-center gap-2">
        <div
          className="flex-1 flex items-center justify-between rounded-[14px] px-2 py-1.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-hairline)',
            opacity: showAllMonths ? 0.55 : 1,
          }}
        >
          <button
            type="button"
            onClick={() => {
              setShowAllMonths(false);
              setSelectedMonth((m) => shiftMonthKey(m, -1));
            }}
            aria-label="Mes anterior"
            className="h-8 w-8 rounded-[10px] flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <ChevronLeft size={18} />
          </button>
          <span className="text-[14px] font-semibold truncate px-1">
            {showAllMonths ? 'Todos los meses' : formatMonthLabel(selectedMonth)}
          </span>
          <button
            type="button"
            onClick={() => {
              setShowAllMonths(false);
              setSelectedMonth((m) => shiftMonthKey(m, 1));
            }}
            aria-label="Mes siguiente"
            className="h-8 w-8 rounded-[10px] flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
            style={{ color: 'var(--text-primary)' }}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAllMonths((v) => !v)}
          className="h-[46px] px-3.5 rounded-[14px] text-[13px] font-semibold transition-all cursor-pointer shrink-0"
          style={{
            backgroundColor: showAllMonths ? 'var(--accent)' : 'var(--bg-surface)',
            color: showAllMonths ? '#FFFFFF' : 'var(--text-secondary)',
            border: showAllMonths ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
          }}
        >
          Todos
        </button>
      </div>

      {/* Type Filter Segmented Control */}
      <div
        className="grid grid-cols-3 p-1 rounded-[13px]"
        style={{ backgroundColor: 'var(--bg-grouped)' }}
      >
        {(
          [
            { id: 'all', label: 'Todos' },
            { id: 'expense', label: 'Gastos' },
            { id: 'income', label: 'Ingresos' },
          ] as const
        ).map((item) => {
          const active = typeFilter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTypeFilter(item.id);
                setCategoryFilter('all');
              }}
              className="py-1.5 rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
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

      {/* Category Filter Horizontal Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-4 px-4">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className="px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer"
          style={{
            backgroundColor: categoryFilter === 'all' ? 'var(--accent)' : 'var(--bg-surface)',
            color: categoryFilter === 'all' ? '#FFFFFF' : 'var(--text-secondary)',
            border:
              categoryFilter === 'all'
                ? '1px solid var(--accent)'
                : '1px solid var(--border-hairline)',
          }}
        >
          Todas
        </button>
        {availableCategories.map((cat) => {
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(active ? 'all' : cat)}
              className="px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                color: active ? '#FFFFFF' : 'var(--text-secondary)',
                border: active ? '1px solid var(--accent)' : '1px solid var(--border-hairline)',
              }}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Filtered Summary Strip */}
      <div
        className="surface-card rounded-[16px] px-4 py-3 flex items-center justify-between text-[12px]"
      >
        <span style={{ color: 'var(--text-secondary)' }}>
          {filtered.length} {filtered.length === 1 ? 'registro' : 'registros'}
        </span>
        <div className="flex items-center gap-3.5">
          <span style={{ color: 'var(--positive)' }} className="font-semibold">
            +<Money amount={totals.income} privacyMode={privacyMode} />
          </span>
          <span style={{ color: 'var(--danger)' }} className="font-semibold">
            -<Money amount={totals.expense} privacyMode={privacyMode} />
          </span>
        </div>
      </div>

      {/* Grouped Transactions List */}
      {groupedByDate.length === 0 ? (
        <div className="surface-card rounded-[22px] p-8 text-center">
          <p className="text-[15px] font-semibold">Sin movimientos encontrados</p>
          <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
            Prueba ajustando los filtros o registra un nuevo movimiento con el botón +.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {groupedByDate.map((group) => (
            <section key={group.date}>
              <h3
                className="text-[12px] font-semibold uppercase tracking-[0.04em] px-1.5 mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                {formatRelativeDayHeader(group.date)}
              </h3>
              <ul className="surface-card rounded-[20px] overflow-hidden hairline-list">
                {group.items.map((tx) => {
                  const card = tx.paymentMethodId !== 'debit' ? cardMap.get(tx.paymentMethodId) : undefined;
                  const isIncome = tx.type === 'income';
                  return (
                    <li
                      key={tx.id}
                      className="px-4 py-3.5 flex items-center gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer active:opacity-75"
                      >
                        <CategoryIcon
                          category={tx.category}
                          size="md"
                          customCategories={customCategories}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[14px] font-semibold truncate">{tx.description}</p>
                          <div
                            className="flex items-center gap-1.5 text-[11.5px] mt-0.5 truncate"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <span className="truncate">{card ? card.name : 'Débito'}</span>
                            {tx.isMsi && tx.msiMonths && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent)',
                                }}
                              >
                                <Layers size={10} />
                                {tx.msiMonths} MSI
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className="text-[14px] font-semibold tabular-nums"
                            style={{ color: isIncome ? 'var(--positive)' : 'var(--text-primary)' }}
                          >
                            <Money
                              amount={isIncome ? tx.amount : -tx.amount}
                              privacyMode={privacyMode}
                              showSign
                            />
                          </p>
                          {tx.isMsi && tx.msiMonths && (
                            <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                              <Money amount={tx.amount / tx.msiMonths} privacyMode={privacyMode} />/mes
                            </p>
                          )}
                        </div>
                      </button>

                      {/* Minimalist Delete Action (no heavy colored box) */}
                      <button
                        type="button"
                        onClick={() => setDeletingTx(tx)}
                        aria-label={`Eliminar ${tx.description}`}
                        className="h-8 w-8 rounded-[9px] flex items-center justify-center shrink-0 transition-opacity active:scale-90 active:opacity-60 cursor-pointer"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingTx)}
        title="Eliminar movimiento"
        message={
          deletingTx
            ? `¿Deseas eliminar "${deletingTx.description}"? Esta acción actualizará tu balance y tarjetas.`
            : ''
        }
        confirmLabel="Eliminar"
        destructive
        onCancel={() => setDeletingTx(null)}
        onConfirm={() => {
          if (deletingTx) onDeleteTransaction(deletingTx.id);
          setDeletingTx(null);
        }}
      />
    </div>
  );
}
