import {
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard as CardIcon,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Layers,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ActionSheetDialog } from '../components/ActionSheetDialog';
import { BrandLogo } from '../components/BrandLogo';
import { CardCycleDetailModal } from '../components/CardCycleDetailModal';
import { CardFormModal } from '../components/CardFormModal';
import { CardPaymentModal } from '../components/CardPaymentModal';
import { CardStatementModal } from '../components/CardStatementModal';
import { CategoryIcon } from '../components/CategoryIcon';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Money } from '../components/Money';
import { WalletCardFace } from '../components/WalletCardFace';
import type {
  BudgetItem,
  CardStatement,
  CardStatementMode,
  CardStatementStatus,
  CreditCard,
  CustomCategoryItem,
  Subscription,
  Transaction,
} from '../types/finance';
import {
  computeAllCardBanking,
  formatCycleDateShort,
  formatCycleDateWithYear,
  type CardBillingCycleSummary,
  type CycleLinkedService,
} from '../utils/cardBilling';

interface CardsViewProps {
  cards: CreditCard[];
  transactions: Transaction[];
  subscriptions: Subscription[];
  budgetItems: BudgetItem[];
  cardStatements: CardStatement[];
  customCategories?: CustomCategoryItem[];
  usdToMxnRate: number;
  privacyMode: boolean;
  focusedCardId?: string | null;
  onClearFocusedCard?: () => void;
  onAddCard: (card: Omit<CreditCard, 'id'>, localImageDataUrl?: string | null) => void;
  onUpdateCard: (card: CreditCard, localImageDataUrl?: string | null) => void;
  onDeleteCard: (id: string) => void;
  onSaveCardStatement: (payload: {
    cardId: string;
    cycleKey: string;
    cutoffDate: string;
    dueDate: string;
    statementAmount: number;
    mode: CardStatementMode;
    status: CardStatementStatus;
    paidAmount?: number;
    note?: string;
  }) => void;
  onRecordCardPayment: (params: {
    cardId: string;
    cycleKey: string;
    cutoffDate: string;
    dueDate: string;
    effectiveCycleAmount: number;
    paymentAmount: number;
    markFullyPaid: boolean;
  }) => void;
  onMarkCycleStatus: (params: {
    cardId: string;
    cycleKey: string;
    cutoffDate: string;
    dueDate: string;
    effectiveCycleAmount: number;
    status: CardStatementStatus;
  }) => void;
  onDeleteCardStatement: (cardId: string, cycleKey: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onEditSubscription: (subscriptionId: string) => void;
  onEditFixedBudget: (budgetId: string) => void;
  onOpenImport: () => void;
  onExportCard: (card: CreditCard) => void;
}

function getLinkedServiceStatusPill(svc: CycleLinkedService) {
  if (svc.cycleStatus === 'recent') {
    return { label: 'Reciente', bg: 'var(--accent-soft)', color: 'var(--accent)' };
  }
  if (svc.cycleStatus === 'upcoming') {
    const label =
      svc.daysFromToday === 0
        ? 'Hoy'
        : svc.daysFromToday === 1
          ? 'Mañana'
          : `En ${svc.daysFromToday} días`;
    return { label, bg: 'var(--warning-soft)', color: 'var(--warning)' };
  }
  if (svc.cycleStatus === 'charged') {
    return { label: 'Cobrado este ciclo', bg: 'var(--positive-soft)', color: 'var(--positive)' };
  }
  return { label: 'Por cobrar', bg: 'var(--bg-grouped)', color: 'var(--text-secondary)' };
}

export function CardsView({
  cards,
  transactions,
  subscriptions,
  budgetItems,
  cardStatements,
  customCategories = [],
  usdToMxnRate,
  privacyMode,
  focusedCardId,
  onClearFocusedCard,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
  onSaveCardStatement,
  onRecordCardPayment,
  onMarkCycleStatus,
  onDeleteCardStatement,
  onEditTransaction,
  onEditSubscription,
  onEditFixedBudget,
  onOpenImport,
  onExportCard,
}: CardsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [deletingCard, setDeletingCard] = useState<CreditCard | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(() => cards[0]?.id ?? null);
  const [servicesExpanded, setServicesExpanded] = useState(false);

  // iOS Action Sheet & Banking Modals
  const [cardMenuOpen, setCardMenuOpen] = useState(false);
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [statementInitialCycleKey, setStatementInitialCycleKey] = useState<string | null>(null);
  const [paymentCycleKey, setPaymentCycleKey] = useState<string | null>(null);
  const [detailCycleKey, setDetailCycleKey] = useState<string | null>(null);

  useEffect(() => {
    if (cards.length === 0) {
      setSelectedCardId(null);
    } else if (!selectedCardId || !cards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(cards[0].id);
    }
  }, [cards, selectedCardId]);

  useEffect(() => {
    if (focusedCardId && cards.some((c) => c.id === focusedCardId)) {
      setSelectedCardId(focusedCardId);
      onClearFocusedCard?.();
    }
  }, [focusedCardId, cards, onClearFocusedCard]);

  const banking = useMemo(
    () =>
      computeAllCardBanking(
        cards,
        transactions,
        cardStatements,
        subscriptions,
        budgetItems,
        usdToMxnRate
      ),
    [cards, transactions, cardStatements, subscriptions, budgetItems, usdToMxnRate]
  );

  const bestCard = banking.find((b) => b.isBestCardToday) ?? null;
  const selectedBanking = banking.find((b) => b.card.id === selectedCardId) ?? banking[0] ?? null;

  const activePaymentCycle: CardBillingCycleSummary | null = useMemo(() => {
    if (!selectedBanking || !paymentCycleKey) return null;
    return selectedBanking.history.find((h) => h.cycleKey === paymentCycleKey) ?? null;
  }, [selectedBanking, paymentCycleKey]);

  const activeDetailCycle: CardBillingCycleSummary | null = useMemo(() => {
    if (!selectedBanking || !detailCycleKey) return null;
    return selectedBanking.history.find((h) => h.cycleKey === detailCycleKey) ?? null;
  }, [selectedBanking, detailCycleKey]);

  const selectedCardMsi = selectedBanking?.openCycle.msiInstallments ?? [];
  const selectedCardMonthlyMsi = selectedBanking?.openCycleMsiDue ?? 0;

  const openNewCard = () => {
    setEditingCard(null);
    setFormOpen(true);
  };

  const openEditCard = (card: CreditCard) => {
    setEditingCard(card);
    setFormOpen(true);
  };

  const openStatementForCycle = (cycleKey?: string) => {
    setStatementInitialCycleKey(cycleKey ?? null);
    setStatementModalOpen(true);
  };

  const openPaymentForCycle = (cycle: CardBillingCycleSummary) => {
    setPaymentCycleKey(cycle.cycleKey);
  };

  const handleSelectLinkedService = (svc: CycleLinkedService) => {
    if (svc.subscription) {
      onEditSubscription(svc.subscription.id);
    } else if (svc.budgetItem) {
      onEditFixedBudget(svc.budgetItem.id);
    }
  };

  const getLastClosedStatusBadge = (cycle: CardBillingCycleSummary) => {
    if (cycle.status === 'paid') {
      return { label: 'Pagado', bg: 'var(--positive-soft)', color: 'var(--positive)' };
    }
    if (cycle.status === 'empty') {
      return { label: 'Sin saldo al corte', bg: 'var(--bg-grouped)', color: 'var(--text-secondary)' };
    }
    if (cycle.daysUntilDue < 0) {
      return { label: 'Vencido', bg: 'var(--danger-soft)', color: 'var(--danger)' };
    }
    if (cycle.daysUntilDue <= 3) {
      return { label: 'Pendiente', bg: 'var(--danger-soft)', color: 'var(--danger)' };
    }
    return { label: 'Pendiente', bg: 'var(--warning-soft)', color: 'var(--warning)' };
  };

  const getHistoryStatusBadge = (cycle: CardBillingCycleSummary) => {
    if (cycle.status === 'open') {
      return { label: 'En curso', bg: 'var(--accent-soft)', color: 'var(--accent)' };
    }
    if (cycle.status === 'paid') {
      return { label: 'Pagado', bg: 'var(--positive-soft)', color: 'var(--positive)' };
    }
    if (cycle.status === 'empty') {
      return { label: 'Sin saldo', bg: 'var(--bg-grouped)', color: 'var(--text-secondary)' };
    }
    return {
      label: 'Por pagar',
      bg: cycle.daysUntilDue <= 3 ? 'var(--danger-soft)' : 'var(--warning-soft)',
      color: cycle.daysUntilDue <= 3 ? 'var(--danger)' : 'var(--warning)',
    };
  };

  return (
    <div className="space-y-4 tab-enter">
      {/* Compact Best Card Highlight */}
      {bestCard && cards.length > 1 && (
        <button
          type="button"
          onClick={() => setSelectedCardId(bestCard.card.id)}
          className="w-full rounded-[18px] px-3.5 py-3 flex items-center gap-3 text-left transition-transform active:scale-[0.99] cursor-pointer"
          style={{
            backgroundColor: 'var(--positive-soft)',
            border: '1px solid rgba(48, 209, 88, 0.24)',
          }}
        >
          <span
            className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--positive)', color: '#05220D' }}
          >
            <Sparkles size={16} strokeWidth={2.3} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold truncate">
              Mejor hoy: <span>{bestCard.card.name}</span>
            </p>
            <p className="text-[11.5px] truncate" style={{ color: 'var(--text-secondary)' }}>
              {bestCard.financingDaysIfBoughtToday} días sin intereses antes de pagar
            </p>
          </div>
          <ChevronRight size={16} style={{ color: 'var(--positive)' }} className="shrink-0" />
        </button>
      )}

      {/* Minimalist Wallet Header */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Apple Wallet</h2>
          <p className="text-[12px] truncate" style={{ color: 'var(--text-secondary)' }}>
            {cards.length === 0
              ? 'Agrega tus tarjetas de crédito'
              : 'Toca una tarjeta para ver cortes e historial'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenImport}
            aria-label="Importar tarjetas desde hoja o CSV"
            className="h-9 w-9 rounded-full inline-flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <FileSpreadsheet size={16} />
          </button>
          <button
            type="button"
            onClick={openNewCard}
            className="h-9 px-3.5 rounded-full inline-flex items-center gap-1 text-[13px] font-semibold transition-transform active:scale-95 cursor-pointer"
            style={{
              backgroundColor: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-fg)',
            }}
          >
            <Plus size={15} strokeWidth={2.5} />
            Agregar
          </button>
        </div>
      </div>

      {/* Wallet Deck + Selected Card Banking Detail */}
      {banking.length === 0 ? (
        <div className="surface-card rounded-[24px] p-8 text-center">
          <CardIcon size={32} className="mx-auto mb-2.5" style={{ color: 'var(--text-tertiary)' }} />
          <p className="text-[15px] font-semibold">Tu Wallet está vacía</p>
          <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
            Agrega tus tarjetas para calcular fechas de corte, estados de cuenta y deuda real.
          </p>
          <button type="button" onClick={openNewCard} className="btn-primary mt-4 w-full">
            <Plus size={16} strokeWidth={2.5} />
            Agregar primera tarjeta
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Interactive Stacked Wallet Deck */}
          <div className="relative" role="tablist" aria-label="Tarjetas en Wallet">
            {banking.map((item, idx) => {
              const isSelected = selectedBanking?.card.id === item.card.id;
              return (
                <div
                  key={item.card.id}
                  style={{
                    marginTop: idx === 0 ? 0 : isSelected ? -18 : -44,
                    zIndex: isSelected ? 20 : idx + 1,
                    position: 'relative',
                  }}
                  className="transition-all duration-300"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      setSelectedCardId(item.card.id);
                      setServicesExpanded(false);
                    }}
                    className={`w-full text-left rounded-[22px] transition-transform duration-300 cursor-pointer ${
                      isSelected ? 'scale-[1.005] my-2' : 'hover:-translate-y-1 active:scale-[0.99]'
                    }`}
                  >
                    <WalletCardFace
                      card={item.card}
                      isBestToday={item.isBestCardToday}
                      privacyMode={privacyMode}
                      compact={!isSelected}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Selected Card Real Banking Panel */}
          {selectedBanking && (() => {
            const { card, lastClosedCycle, openCycle } = selectedBanking;
            const lastBadge = getLastClosedStatusBadge(lastClosedCycle);
            const dueCountdown =
              lastClosedCycle.status !== 'pending'
                ? null
                : lastClosedCycle.daysUntilDue < 0
                  ? `Venció hace ${Math.abs(lastClosedCycle.daysUntilDue)} días`
                  : lastClosedCycle.daysUntilDue === 0
                    ? 'Vence hoy'
                    : lastClosedCycle.daysUntilDue === 1
                      ? 'Vence mañana'
                      : `En ${lastClosedCycle.daysUntilDue} días`;

            const displayClosedAmount =
              lastClosedCycle.status === 'pending'
                ? lastClosedCycle.remainingToPay
                : lastClosedCycle.cycleAmount;

            const utilColor =
              selectedBanking.utilizationPercent >= 80
                ? 'var(--danger)'
                : selectedBanking.utilizationPercent >= 50
                  ? 'var(--warning)'
                  : 'var(--accent)';

            const linkedServices = openCycle.linkedServices;
            const linkedServicesTotal = openCycle.linkedServicesTotal;
            const absLastDelta = Math.abs(lastClosedCycle.statementDelta);

            return (
              <>
                <article className="surface-card rounded-[24px] p-4.5 space-y-4 tab-enter">
                  {/* Card Header with Single Clean ••• Action Sheet Trigger */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-[17px] font-bold tracking-[-0.015em] truncate">
                        {card.name}
                      </h3>
                      <p className="text-[12px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                        {card.bank} · Corte día {card.cutoffDay} · Pago día {card.paymentDueDay}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCardMenuOpen(true)}
                      aria-label={`Opciones de ${card.name}`}
                      className="h-9 w-9 rounded-full inline-flex items-center justify-center shrink-0 transition-transform active:scale-90 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-grouped)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <MoreHorizontal size={18} strokeWidth={2.1} />
                    </button>
                  </div>

                  {/* METRIC 1: Pago para no generar intereses (Último corte cerrado) */}
                  <div
                    className="rounded-[18px] p-4 space-y-3"
                    style={{
                      backgroundColor: 'var(--bg-card-subtle)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className="text-[11px] font-semibold uppercase tracking-[0.04em] block"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Pago para no generar intereses
                        </span>
                        <span
                          className="text-[11.5px] mt-0.5 block truncate"
                          style={{ color: 'var(--text-tertiary)' }}
                        >
                          Corte {formatCycleDateShort(lastClosedCycle.dates.cutoffDate)} (
                          {formatCycleDateShort(lastClosedCycle.dates.startDate)} –{' '}
                          {formatCycleDateShort(lastClosedCycle.dates.cutoffDate)})
                        </span>
                      </div>
                      <span
                        className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0"
                        style={{ backgroundColor: lastBadge.bg, color: lastBadge.color }}
                      >
                        {lastBadge.label}
                      </span>
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[28px] font-bold tracking-[-0.03em] leading-none tabular-nums">
                          <Money amount={displayClosedAmount} privacyMode={privacyMode} />
                        </p>
                        <p
                          className="text-[12px] mt-1.5 truncate"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Límite:{' '}
                          <strong style={{ color: 'var(--text-primary)' }}>
                            {formatCycleDateShort(lastClosedCycle.dates.dueDate)}
                          </strong>
                          {dueCountdown ? ` · ${dueCountdown}` : ''}
                        </p>
                        {lastClosedCycle.status === 'pending' && lastClosedCycle.paidAmount > 0 && (
                          <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--positive)' }}>
                            Abonado{' '}
                            <Money amount={lastClosedCycle.paidAmount} privacyMode={privacyMode} />{' '}
                            de{' '}
                            <Money amount={lastClosedCycle.cycleAmount} privacyMode={privacyMode} />
                          </p>
                        )}
                      </div>

                      {lastClosedCycle.status === 'pending' &&
                        lastClosedCycle.remainingToPay > 0 && (
                          <button
                            type="button"
                            onClick={() => openPaymentForCycle(lastClosedCycle)}
                            className="h-9 px-3.5 rounded-full text-[12.5px] font-semibold shrink-0 transition-transform active:scale-95 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--accent)',
                              color: '#FFFFFF',
                            }}
                          >
                            Registrar pago
                          </button>
                        )}
                    </div>

                    {/* Independent Comparison Line (when a manual bank statement exists) */}
                    {lastClosedCycle.statement && (
                      <div
                        className="pt-2.5 space-y-0.5 text-[11.5px] leading-snug"
                        style={{
                          borderTop: '1px solid var(--border-hairline)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <p>
                          Estado de cuenta:{' '}
                          <Money
                            amount={lastClosedCycle.cycleAmount}
                            privacyMode={privacyMode}
                            className="font-semibold text-[var(--text-primary)]"
                          />
                          {' · '}
                          Rastreado por Money:{' '}
                          <Money
                            amount={lastClosedCycle.trackedTotal}
                            privacyMode={privacyMode}
                            className="font-semibold text-[var(--text-primary)]"
                          />
                          {lastClosedCycle.linkedSubscriptionsTotal > 0 && (
                            <>
                              {' '}
                              (incluye{' '}
                              <Money
                                amount={lastClosedCycle.linkedSubscriptionsTotal}
                                privacyMode={privacyMode}
                                className="font-semibold"
                              />{' '}
                              en suscripciones)
                            </>
                          )}
                        </p>
                        {absLastDelta >= 0.5 && (
                          <p
                            style={{
                              color:
                                lastClosedCycle.statementDelta > 0
                                  ? 'var(--warning)'
                                  : 'var(--text-tertiary)',
                            }}
                          >
                            {lastClosedCycle.statementDelta > 0 ? (
                              <>
                                +<Money amount={absLastDelta} privacyMode={privacyMode} /> en cargos
                                no reflejados o recientes
                              </>
                            ) : (
                              <>
                                <Money amount={absLastDelta} privacyMode={privacyMode} /> sin
                                desglosar en Money
                              </>
                            )}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Clean Direct Action: + Estado de cuenta */}
                    <div
                      className="pt-2.5 flex items-center justify-between gap-2"
                      style={{ borderTop: '1px solid var(--border-hairline)' }}
                    >
                      <span
                        className="text-[11.5px] truncate"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        {lastClosedCycle.statement
                          ? lastClosedCycle.statement.mode === 'override'
                            ? 'Saldo oficial del banco'
                            : 'Estado manual sumado'
                          : 'Calculado por Money (gastos + servicios)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => openStatementForCycle(lastClosedCycle.cycleKey)}
                        className="inline-flex items-center gap-1 text-[12.5px] font-semibold shrink-0 cursor-pointer active:opacity-70"
                        style={{ color: 'var(--accent)' }}
                      >
                        <Plus size={14} strokeWidth={2.5} />
                        Estado de cuenta
                      </button>
                    </div>
                  </div>

                  {/* METRIC 2: Saldo acumulado total (Deuda actual) + Credit Line Bar */}
                  <div className="space-y-3 pt-0.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className="text-[11px] font-semibold uppercase tracking-[0.04em] block"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Saldo acumulado total
                        </span>
                        <p className="text-[22px] font-bold tracking-[-0.025em] mt-0.5 tabular-nums">
                          <Money
                            amount={selectedBanking.totalAccumulatedDebt}
                            privacyMode={privacyMode}
                          />
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className="text-[11px] block"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Disponible real
                        </span>
                        <Money
                          amount={selectedBanking.availableCredit}
                          privacyMode={privacyMode}
                          className="text-[14.5px] font-bold tabular-nums text-[var(--positive)]"
                        />
                      </div>
                    </div>

                    {/* Credit Line Utilization Bar */}
                    <div>
                      <div
                        className="h-2 w-full rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--bg-grouped)' }}
                        role="progressbar"
                        aria-valuenow={Math.round(selectedBanking.utilizationPercent)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Uso de línea de crédito de ${card.name}`}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(100, selectedBanking.utilizationPercent)}%`,
                            backgroundColor: utilColor,
                          }}
                        />
                      </div>
                      <div
                        className="flex items-center justify-between gap-2 mt-1.5 text-[11px] tabular-nums"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <span>
                          {Math.round(selectedBanking.utilizationPercent)}% utilizado · Corte{' '}
                          {formatCycleDateShort(openCycle.dates.cutoffDate)}
                        </span>
                        <span>
                          Límite <Money amount={card.limit} privacyMode={privacyMode} />
                        </span>
                      </div>
                    </div>

                    {/* Clean 4-Column Breakdown: Gastos · Suscripciones/Fijos · MSI · Disponible */}
                    <div
                      className="grid grid-cols-4 gap-1.5 pt-3 text-[10.5px]"
                      style={{ borderTop: '1px solid var(--border-hairline)' }}
                    >
                      <div className="min-w-0">
                        <span style={{ color: 'var(--text-tertiary)' }} className="block truncate">
                          Gastos
                        </span>
                        <Money
                          amount={selectedBanking.expensesBreakdown}
                          privacyMode={privacyMode}
                          className="font-semibold text-[11.5px] mt-0.5 block truncate"
                        />
                      </div>
                      <div className="min-w-0">
                        <span style={{ color: 'var(--text-tertiary)' }} className="block truncate">
                          Susc./Fijos
                        </span>
                        <Money
                          amount={selectedBanking.servicesBreakdown}
                          privacyMode={privacyMode}
                          className="font-semibold text-[11.5px] mt-0.5 block truncate"
                        />
                      </div>
                      <div className="min-w-0">
                        <span style={{ color: 'var(--text-tertiary)' }} className="block truncate">
                          MSI
                        </span>
                        <Money
                          amount={selectedBanking.remainingMsiBalance}
                          privacyMode={privacyMode}
                          className="font-semibold text-[11.5px] mt-0.5 block truncate"
                        />
                      </div>
                      <div className="min-w-0 text-right">
                        <span style={{ color: 'var(--text-tertiary)' }} className="block truncate">
                          Disponible
                        </span>
                        <Money
                          amount={selectedBanking.availableCredit}
                          privacyMode={privacyMode}
                          className="font-semibold text-[11.5px] mt-0.5 block truncate text-[var(--positive)]"
                        />
                      </div>
                    </div>
                  </div>
                </article>

                {/* Minimalist Expandable Linked Services Row (only when card has linked services) */}
                {linkedServices.length > 0 && (
                  <section className="surface-card rounded-[20px] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setServicesExpanded((v) => !v)}
                      aria-expanded={servicesExpanded}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-2.5 text-left transition-opacity active:opacity-75 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-semibold truncate">
                          Servicios vinculados ({linkedServices.length}) ·{' '}
                          <Money
                            amount={linkedServicesTotal}
                            privacyMode={privacyMode}
                            className="font-bold tabular-nums"
                          />
                          <span
                            className="text-[11.5px] font-normal"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            /mes
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {/* Compact overlapping brand icons preview */}
                        <div className="flex items-center -space-x-1.5">
                          {linkedServices.slice(0, 4).map((svc) => (
                            <span
                              key={svc.id}
                              className="inline-flex rounded-[7px] ring-2 ring-[var(--bg-surface)]"
                            >
                              {svc.subscription ? (
                                <BrandLogo
                                  name={svc.subscription.name}
                                  brandColor={svc.subscription.color}
                                  logoSlug={svc.subscription.logoSlug}
                                  customLogoUrl={svc.subscription.customLogoUrl}
                                  badgeText={svc.subscription.badgeText}
                                  size="xs"
                                />
                              ) : (
                                <CategoryIcon
                                  category={svc.name}
                                  size="sm"
                                  customCategories={customCategories}
                                  overrideColor={svc.budgetItem?.color}
                                  overrideIcon={svc.budgetItem?.icon}
                                />
                              )}
                            </span>
                          ))}
                        </div>

                        <ChevronDown
                          size={16}
                          style={{ color: 'var(--text-tertiary)' }}
                          className={`transition-transform duration-200 ${servicesExpanded ? 'rotate-180' : ''}`}
                        />
                      </div>
                    </button>

                    {servicesExpanded && (
                      <ul
                        className="hairline-list"
                        style={{ borderTop: '1px solid var(--border-hairline)' }}
                      >
                        {linkedServices.map((svc) => {
                          const pill = getLinkedServiceStatusPill(svc);
                          return (
                            <li key={svc.id}>
                              <button
                                type="button"
                                onClick={() => handleSelectLinkedService(svc)}
                                className="w-full px-4 py-3 flex items-center gap-3 text-left transition-opacity active:opacity-70 cursor-pointer"
                              >
                                {svc.subscription ? (
                                  <BrandLogo
                                    name={svc.subscription.name}
                                    brandColor={svc.subscription.color}
                                    logoSlug={svc.subscription.logoSlug}
                                    customLogoUrl={svc.subscription.customLogoUrl}
                                    badgeText={svc.subscription.badgeText}
                                    size="sm"
                                  />
                                ) : (
                                  <CategoryIcon
                                    category={svc.name}
                                    size="sm"
                                    customCategories={customCategories}
                                    overrideColor={svc.budgetItem?.color}
                                    overrideIcon={svc.budgetItem?.icon}
                                  />
                                )}

                                <div className="min-w-0 flex-1">
                                  <p className="text-[13.5px] font-semibold truncate">{svc.name}</p>
                                  <p
                                    className="text-[11.5px] mt-0.5 truncate"
                                    style={{ color: 'var(--text-secondary)' }}
                                  >
                                    {svc.kind === 'fixed' ? 'Gasto fijo · ' : ''}
                                    Día {svc.billingDay} · {formatCycleDateShort(svc.chargeDate)}
                                  </p>
                                </div>

                                <div className="text-right shrink-0">
                                  <Money
                                    amount={svc.amountMxn}
                                    privacyMode={privacyMode}
                                    className="text-[13.5px] font-semibold tabular-nums block"
                                  />
                                  <span
                                    className="inline-block mt-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
                                    style={{ backgroundColor: pill.bg, color: pill.color }}
                                  >
                                    {pill.label}
                                  </span>
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                )}

                {/* Active MSI Section (collapses to 1 subtle line when 0 active plans) */}
                {selectedCardMsi.length === 0 ? (
                  <div className="surface-card rounded-[16px] px-4 py-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Layers size={15} style={{ color: 'var(--text-tertiary)' }} />
                      <span className="text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                        Meses sin intereses
                      </span>
                    </div>
                    <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                      0 planes activos
                    </span>
                  </div>
                ) : (
                  <section className="surface-card rounded-[22px] p-4.5 space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Layers size={15} style={{ color: 'var(--accent)' }} />
                        <h3 className="text-[15px] font-semibold tracking-[-0.01em] truncate">
                          Meses sin intereses ({selectedCardMsi.length})
                        </h3>
                      </div>
                      <span
                        className="text-[13px] font-bold tabular-nums shrink-0"
                        style={{ color: 'var(--accent)' }}
                      >
                        <Money amount={selectedCardMonthlyMsi} privacyMode={privacyMode} />
                        <span className="text-[11px] font-normal">/mes</span>
                      </span>
                    </div>

                    <div
                      className="hairline-list"
                      style={{ borderTop: '1px solid var(--border-hairline)' }}
                    >
                      {selectedCardMsi.map((msi) => {
                        const progressPct = Math.min(
                          100,
                          Math.round((msi.installmentNumber / msi.totalInstallments) * 100)
                        );
                        const remainingAmount =
                          msi.monthlyAmount * msi.remainingInstallmentsFromHere;
                        return (
                          <button
                            key={msi.transaction.id}
                            type="button"
                            onClick={() => onEditTransaction(msi.transaction)}
                            className="w-full text-left py-3 transition-opacity active:opacity-75 cursor-pointer"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-[13.5px] font-semibold truncate">
                                  {msi.transaction.description}
                                </p>
                                <p
                                  className="text-[11.5px] mt-0.5"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  Mes {msi.installmentNumber} de {msi.totalInstallments} · Restan{' '}
                                  <Money amount={remainingAmount} privacyMode={privacyMode} />
                                </p>
                              </div>
                              <Money
                                amount={msi.monthlyAmount}
                                privacyMode={privacyMode}
                                className="text-[13.5px] font-bold tabular-nums shrink-0"
                              />
                            </div>
                            <div
                              className="mt-2 h-1 w-full rounded-full overflow-hidden"
                              style={{ backgroundColor: 'var(--bg-grouped)' }}
                            >
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${progressPct}%`,
                                  backgroundColor: 'var(--accent)',
                                }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Historial de cortes (Specific to Selected Card) */}
                <section className="surface-card rounded-[22px] overflow-hidden">
                  <div className="px-4.5 pt-4 pb-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-[15.5px] font-semibold tracking-[-0.01em] truncate">
                        Historial de cortes
                      </h3>
                      <p className="text-[11.5px] truncate" style={{ color: 'var(--text-secondary)' }}>
                        {card.name} · Toca un periodo para ver el detalle
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openStatementForCycle(lastClosedCycle.cycleKey)}
                      className="text-[12.5px] font-semibold inline-flex items-center gap-0.5 shrink-0 cursor-pointer active:opacity-70"
                      style={{ color: 'var(--accent)' }}
                    >
                      <Plus size={14} strokeWidth={2.4} />
                      Cargar
                    </button>
                  </div>

                  <ul
                    className="hairline-list"
                    style={{ borderTop: '1px solid var(--border-hairline)' }}
                  >
                    {selectedBanking.history.map((cycle) => {
                      const badge = getHistoryStatusBadge(cycle);
                      const subtitleLabel = cycle.isOpen
                        ? `Periodo en curso · Límite ${formatCycleDateShort(cycle.dates.dueDate)}`
                        : cycle.isLastClosed
                          ? `Último corte · Límite ${formatCycleDateShort(cycle.dates.dueDate)}`
                          : `Límite ${formatCycleDateShort(cycle.dates.dueDate)}`;

                      return (
                        <li key={cycle.cycleKey}>
                          <button
                            type="button"
                            onClick={() => setDetailCycleKey(cycle.cycleKey)}
                            className="w-full px-4.5 py-3.5 flex items-center justify-between gap-3 text-left transition-colors active:opacity-70 cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[14px] font-semibold truncate">
                                  Corte {formatCycleDateWithYear(cycle.dates.cutoffDate)}
                                </span>
                                {cycle.statement && (
                                  <FileText
                                    size={12}
                                    style={{ color: 'var(--accent)' }}
                                    className="shrink-0"
                                    aria-label="Estado de cuenta capturado"
                                  />
                                )}
                              </div>
                              <p
                                className="text-[11.5px] mt-0.5 truncate"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {subtitleLabel}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right">
                                <Money
                                  amount={cycle.cycleAmount}
                                  privacyMode={privacyMode}
                                  className="text-[14px] font-bold tabular-nums block"
                                />
                                <span
                                  className="inline-block mt-0.5 text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
                                  style={{ backgroundColor: badge.bg, color: badge.color }}
                                >
                                  {badge.label}
                                </span>
                              </div>
                              <ChevronRight
                                size={16}
                                style={{ color: 'var(--text-tertiary)' }}
                                className="shrink-0"
                              />
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </>
            );
          })()}
        </div>
      )}

      {/* iOS Action Sheet for Selected Card (•••) */}
      {selectedBanking && (
        <ActionSheetDialog
          open={cardMenuOpen}
          onClose={() => setCardMenuOpen(false)}
          title={selectedBanking.card.name}
          subtitle={`${selectedBanking.card.bank} · Corte día ${selectedBanking.card.cutoffDay}`}
          items={[
            {
              id: 'load-statement',
              label: 'Cargar estado de cuenta (monto total)',
              icon: <FileText size={18} />,
              onSelect: () => openStatementForCycle(selectedBanking.lastClosedCycle.cycleKey),
            },
            {
              id: 'register-payment',
              label: 'Registrar pago de tarjeta',
              icon: <CheckCircle2 size={18} />,
              onSelect: () => openPaymentForCycle(selectedBanking.lastClosedCycle),
            },
            {
              id: 'toggle-digits',
              label: selectedBanking.card.hideLast4 ? 'Mostrar dígitos' : 'Ocultar dígitos',
              icon: selectedBanking.card.hideLast4 ? <Eye size={18} /> : <EyeOff size={18} />,
              onSelect: () =>
                onUpdateCard({
                  ...selectedBanking.card,
                  hideLast4: !selectedBanking.card.hideLast4,
                }),
            },
            {
              id: 'export-ics',
              label: 'Exportar recordatorios (.ics)',
              icon: <CalendarPlus size={18} />,
              onSelect: () => onExportCard(selectedBanking.card),
            },
            {
              id: 'edit-card',
              label: 'Editar tarjeta',
              icon: <Pencil size={18} />,
              onSelect: () => openEditCard(selectedBanking.card),
            },
            {
              id: 'delete-card',
              label: 'Eliminar tarjeta',
              icon: <Trash2 size={18} />,
              destructive: true,
              onSelect: () => setDeletingCard(selectedBanking.card),
            },
          ]}
        />
      )}

      {/* Load / Edit Bank Statement Modal */}
      <CardStatementModal
        open={statementModalOpen}
        onClose={() => setStatementModalOpen(false)}
        card={selectedBanking?.card ?? null}
        cycles={selectedBanking?.history ?? []}
        initialCycleKey={statementInitialCycleKey}
        privacyMode={privacyMode}
        onSave={onSaveCardStatement}
        onDeleteStatement={onDeleteCardStatement}
      />

      {/* Register Card Payment Modal */}
      <CardPaymentModal
        open={Boolean(activePaymentCycle)}
        onClose={() => setPaymentCycleKey(null)}
        cycle={activePaymentCycle}
        privacyMode={privacyMode}
        onConfirmPayment={onRecordCardPayment}
      />

      {/* Cycle History Detail Bottom Sheet */}
      <CardCycleDetailModal
        open={Boolean(activeDetailCycle)}
        onClose={() => setDetailCycleKey(null)}
        cycle={activeDetailCycle}
        customCategories={customCategories}
        privacyMode={privacyMode}
        onEditStatement={(cycle) => openStatementForCycle(cycle.cycleKey)}
        onRegisterPayment={(cycle) => openPaymentForCycle(cycle)}
        onTogglePaidStatus={(cycle, nextStatus) =>
          onMarkCycleStatus({
            cardId: cycle.card.id,
            cycleKey: cycle.cycleKey,
            cutoffDate: cycle.dates.cutoffISO,
            dueDate: cycle.dates.dueISO,
            effectiveCycleAmount: cycle.cycleAmount,
            status: nextStatus,
          })
        }
        onEditTransaction={onEditTransaction}
        onSelectLinkedService={handleSelectLinkedService}
      />

      {/* Create / Edit Card Modal */}
      <CardFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingCard={editingCard}
        onSave={(data, existingId, localImageDataUrl) => {
          if (existingId) onUpdateCard({ ...data, id: existingId }, localImageDataUrl);
          else onAddCard(data, localImageDataUrl);
        }}
      />

      {/* Delete Card Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(deletingCard)}
        title="Eliminar tarjeta"
        message={
          deletingCard
            ? `¿Eliminar "${deletingCard.name}"? Sus movimientos y suscripciones se conservarán como Débito.`
            : ''
        }
        confirmLabel="Eliminar"
        destructive
        onCancel={() => setDeletingCard(null)}
        onConfirm={() => {
          if (deletingCard) onDeleteCard(deletingCard.id);
          setDeletingCard(null);
        }}
      />
    </div>
  );
}
