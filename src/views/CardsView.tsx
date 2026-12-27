import {
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard as CardIcon,
  Eye,
  EyeOff,
  FastForward,
  FileSpreadsheet,
  FileText,
  History,
  Info,
  Layers,
  MoreHorizontal,
  Pencil,
  PieChart,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  X,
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
import type { CycleMsiAdvanceTarget } from '../store/useFinanceStore';
import type {
  CardStatementMode,
  CardStatementSnapshot,
  CardStatementStatus,
  CreditCard,
  CustomCategoryItem,
  Transaction,
} from '../types/finance';
import {
  computeOptionalBureauAdvice,
  formatCycleDateShort,
  formatCycleDateWithYear,
  type ActiveCardMsiPlan,
  type CardBankingSummary,
  type CardBillingCycleSummary,
  type CycleLinkedService,
} from '../utils/cardBilling';
import { formatMonthLabel, formatShortDate } from '../utils/format';

interface CardsViewProps {
  cards: CreditCard[];
  banking: CardBankingSummary[];
  monthlyAvailableIncome: number;
  customCategories?: CustomCategoryItem[];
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
    snapshot?: Omit<CardStatementSnapshot, 'msiIdsAdvanced'>;
    msiPlansInCycle?: CycleMsiAdvanceTarget[];
  }) => void;
  onRecordCardPayment: (params: {
    cardId: string;
    cycleKey: string;
    cutoffDate: string;
    dueDate: string;
    effectiveCycleAmount: number;
    paymentAmount: number;
    markFullyPaid: boolean;
    snapshot?: Omit<CardStatementSnapshot, 'msiIdsAdvanced'>;
    msiPlansInCycle?: CycleMsiAdvanceTarget[];
  }) => Promise<void> | void;
  onMarkCycleStatus: (params: {
    cardId: string;
    cycleKey: string;
    cutoffDate: string;
    dueDate: string;
    effectiveCycleAmount: number;
    status: CardStatementStatus;
    snapshot?: Omit<CardStatementSnapshot, 'msiIdsAdvanced'>;
    msiPlansInCycle?: CycleMsiAdvanceTarget[];
  }) => void;
  onDeleteCardStatement: (cardId: string, cycleKey: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenNewMsi: (cardId: string) => void;
  onDeferToMsi: (tx: Transaction) => void;
  onDeferClosedCycle: (
    cardBanking: CardBankingSummary,
    cycle: CardBillingCycleSummary,
    existingTransaction?: Transaction
  ) => void;
  onAdvanceMsi: (plan: ActiveCardMsiPlan) => void;
  onLiquidateMsi: (tx: Transaction) => void;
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
    return { label: 'Cobrado', bg: 'var(--positive-soft)', color: 'var(--positive)' };
  }
  return { label: 'Por cobrar', bg: 'var(--bg-grouped)', color: 'var(--text-secondary)' };
}

export function CardsView({
  cards,
  banking,
  monthlyAvailableIncome,
  customCategories = [],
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
  onOpenNewMsi,
  onDeferToMsi,
  onDeferClosedCycle,
  onAdvanceMsi,
  onLiquidateMsi,
  onEditSubscription,
  onEditFixedBudget,
  onOpenImport,
  onExportCard,
}: CardsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [deletingCard, setDeletingCard] = useState<CreditCard | null>(null);
  const [liquidatingMsi, setLiquidatingMsi] = useState<ActiveCardMsiPlan | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(() => cards[0]?.id ?? null);

  // 4 independent accordions — ALL CLOSED BY DEFAULT
  const [openBreakdown, setOpenBreakdown] = useState(false);
  const [openMsi, setOpenMsi] = useState(false);
  const [openMovements, setOpenMovements] = useState(false);
  const [openHistory, setOpenHistory] = useState(false);

  // Nested sub-states inside accordions
  const [showSettledMsi, setShowSettledMsi] = useState(false);
  const [expandedHistoryYears, setExpandedHistoryYears] = useState<Record<string, boolean>>({});
  const [dismissedAdviceCardIds, setDismissedAdviceCardIds] = useState<Set<string>>(new Set());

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

  const resetAccordions = () => {
    setOpenBreakdown(false);
    setOpenMsi(false);
    setOpenMovements(false);
    setOpenHistory(false);
    setShowSettledMsi(false);
    setExpandedHistoryYears({});
  };

  const handleSelectCard = (cardId: string) => {
    if (cardId !== selectedCardId) {
      setSelectedCardId(cardId);
      resetAccordions();
    }
  };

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

  const historyByYear = useMemo(() => {
    if (!selectedBanking) return [];
    const groups: { year: string; cycles: CardBillingCycleSummary[] }[] = [];
    for (const cycle of selectedBanking.history) {
      const year = cycle.cycleKey.slice(0, 4);
      const existing = groups.find((g) => g.year === year);
      if (existing) existing.cycles.push(cycle);
      else groups.push({ year, cycles: [cycle] });
    }
    return groups;
  }, [selectedBanking]);

  const bureauAdvice = useMemo(() => {
    if (!selectedBanking) return null;
    if (dismissedAdviceCardIds.has(selectedBanking.card.id)) return null;
    return computeOptionalBureauAdvice(selectedBanking, monthlyAvailableIncome);
  }, [selectedBanking, monthlyAvailableIncome, dismissedAdviceCardIds]);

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
    if (cycle.status === 'pending' && cycle.remainingToPay > 0) {
      return {
        label: 'Pendiente',
        bg: cycle.daysUntilDue <= 3 ? 'var(--danger-soft)' : 'var(--warning-soft)',
        color: cycle.daysUntilDue <= 3 ? 'var(--danger)' : 'var(--warning)',
      };
    }
    return { label: 'Pagado', bg: 'var(--positive-soft)', color: 'var(--positive)' };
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
    <div className="space-y-3.5 tab-enter">
      {/* Compact 1-line "Mejor hoy" pill */}
      {bestCard && cards.length > 1 && (
        <button
          type="button"
          onClick={() => handleSelectCard(bestCard.card.id)}
          className="w-full rounded-full px-3.5 py-2 flex items-center justify-between gap-2 text-left transition-transform active:scale-[0.99] cursor-pointer"
          style={{
            backgroundColor: 'var(--positive-soft)',
            border: '1px solid rgba(48, 209, 88, 0.22)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles size={13} strokeWidth={2.3} style={{ color: 'var(--positive)' }} className="shrink-0" />
            <p className="text-[12px] font-medium truncate">
              <span className="font-semibold" style={{ color: 'var(--positive)' }}>
                Mejor hoy:
              </span>{' '}
              <span className="font-semibold">{bestCard.card.name}</span>
              <span style={{ color: 'var(--text-secondary)' }}>
                {' '}
                · {bestCard.financingDaysIfBoughtToday}d sin intereses
              </span>
            </p>
          </div>
          <ChevronRight size={14} style={{ color: 'var(--positive)' }} className="shrink-0" />
        </button>
      )}

      {/* Minimalist Apple Wallet Header — Single "+ Nueva" Action */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Apple Wallet</h2>
          <p className="text-[12px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
            {cards.length === 0 ? 'Agrega tus tarjetas de crédito' : 'Toca una tarjeta para ver su detalle'}
          </p>
        </div>

        <button
          type="button"
          onClick={openNewCard}
          className="h-9 px-3.5 rounded-full inline-flex items-center gap-1 text-[13px] font-semibold shrink-0 transition-transform active:scale-95 cursor-pointer"
          style={{
            backgroundColor: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-fg)',
          }}
        >
          <Plus size={15} strokeWidth={2.5} />
          Nueva
        </button>
      </div>

      {/* Wallet Deck + Minimalist Card Summary + 4 Collapsible Accordions */}
      {banking.length === 0 ? (
        <div className="surface-card rounded-[24px] p-8 text-center">
          <CardIcon size={32} className="mx-auto mb-2.5" style={{ color: 'var(--text-tertiary)' }} />
          <p className="text-[15px] font-semibold">Tu Wallet está vacía</p>
          <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
            Agrega tus tarjetas para calcular fechas de corte, MSI y disponibilidad real.
          </p>
          <button type="button" onClick={openNewCard} className="btn-primary mt-4 w-full">
            <Plus size={16} strokeWidth={2.5} />
            Agregar primera tarjeta
          </button>
        </div>
      ) : (
        <div className="space-y-3">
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
                    onClick={() => handleSelectCard(item.card.id)}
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

          {/* Selected Card Minimalist Summary + 4 Accordions */}
          {selectedBanking && (() => {
            const { card, lastClosedCycle, openCycle, activeMsiPlans, settledMsiPlans, msiProjection6m } =
              selectedBanking;
            const lastBadge = getLastClosedStatusBadge(lastClosedCycle);

            const utilColor =
              selectedBanking.utilizationPercent >= 80
                ? 'var(--danger)'
                : selectedBanking.utilizationPercent >= 50
                  ? 'var(--warning)'
                  : 'var(--accent)';

            const hasPendingClosed =
              lastClosedCycle.status === 'pending' && lastClosedCycle.remainingToPay > 0;
            const creditAfterPayingCutoff = Math.min(
              card.limit,
              Math.round((selectedBanking.availableCredit + lastClosedCycle.remainingToPay) * 100) /
                100
            );
            const linkedServices = openCycle.linkedServices;
            const maxProjectionAmount = Math.max(
              1,
              ...msiProjection6m.map((m) => m.amount)
            );
            const hasAnyProjection = msiProjection6m.some((m) => m.amount > 0);
            const monthlyActiveMsiSum = activeMsiPlans.reduce(
              (sum, p) => sum + (p.isCurrentCyclePaid ? 0 : p.currentCycleInstallmentAmount),
              0
            );
            const displayMsiHeaderMonthly =
              monthlyActiveMsiSum > 0
                ? monthlyActiveMsiSum
                : activeMsiPlans.reduce((sum, p) => sum + p.nextInstallmentAmount, 0);

            return (
              <div className="space-y-2.5 tab-enter">
                {/* MINIMALIST CARD SUMMARY: 2 BLOCKS (Corte actual + Siguiente estado de cuenta) */}
                <article className="surface-card rounded-[24px] p-4.5 space-y-3.5">
                  {/* Top Row: Name + Dates + ••• Action Sheet */}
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

                  {/* 2 Side-by-Side Blocks (stack cleanly on ultra-narrow viewports) */}
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
                    {/* Bloque 1 — Corte actual (por pagar) */}
                    <div
                      className="rounded-[16px] p-3 flex flex-col justify-between gap-2 min-w-0"
                      style={{
                        backgroundColor: 'var(--bg-card-subtle)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className="text-[11px] font-semibold uppercase tracking-[0.03em] truncate"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Corte actual
                          </span>
                          <span
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0"
                            style={{ backgroundColor: lastBadge.bg, color: lastBadge.color }}
                          >
                            {lastBadge.label}
                          </span>
                        </div>

                        <p className="text-[22px] font-bold tracking-[-0.03em] leading-none pt-0.5 tabular-nums truncate">
                          <Money amount={lastClosedCycle.remainingToPay} privacyMode={privacyMode} />
                        </p>
                      </div>

                      <p
                        className="text-[11.5px] leading-snug truncate"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Límite{' '}
                        <strong style={{ color: 'var(--text-primary)' }}>
                          {formatCycleDateShort(lastClosedCycle.dates.dueDate)}
                        </strong>
                      </p>
                    </div>

                    {/* Bloque 2 — Siguiente estado de cuenta */}
                    <div
                      className="rounded-[16px] p-3 flex flex-col justify-between gap-2 min-w-0"
                      style={{
                        backgroundColor: 'var(--bg-card-subtle)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      <div className="space-y-1.5">
                        <span
                          className="text-[11px] font-semibold uppercase tracking-[0.03em] block truncate"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          Siguiente estado de cuenta
                        </span>

                        <p
                          className="text-[17px] font-bold tracking-[-0.025em] leading-tight tabular-nums truncate"
                          style={{ color: 'var(--positive)' }}
                        >
                          Libre:{' '}
                          <Money
                            amount={selectedBanking.availableCredit}
                            privacyMode={privacyMode}
                          />
                        </p>
                      </div>

                      <div className="space-y-0.5 text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                        <p className="truncate tabular-nums">
                          Llevas{' '}
                          <Money
                            amount={selectedBanking.openCycleAccumulated}
                            privacyMode={privacyMode}
                            className="font-semibold text-[var(--text-primary)]"
                          />{' '}
                          · Corte {formatCycleDateShort(openCycle.dates.cutoffDate)}
                        </p>
                        {lastClosedCycle.remainingToPay > 0 && (
                          <p className="truncate tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                            Al pagar corte:{' '}
                            <Money
                              amount={creditAfterPayingCutoff}
                              privacyMode={privacyMode}
                              className="font-semibold text-[var(--text-secondary)]"
                            />
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Thin Utilization Bar + Límite on right */}
                  <div className="space-y-1.5">
                    <div
                      className="h-1.5 w-full rounded-full overflow-hidden"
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
                      className="flex items-center justify-between gap-2 text-[11px] tabular-nums"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      <span>{Math.round(selectedBanking.utilizationPercent)}% utilizado</span>
                      <span>
                        Límite{' '}
                        <Money
                          amount={card.limit}
                          privacyMode={privacyMode}
                          className="font-semibold text-[var(--text-secondary)]"
                        />
                      </span>
                    </div>
                  </div>

                  {/* Primary Action + Discreet Defer to MSI */}
                  <div className="pt-0.5 space-y-2">
                    {hasPendingClosed ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openPaymentForCycle(lastClosedCycle)}
                          className="btn-primary w-full text-[14px]"
                        >
                          <CheckCircle2 size={16} />
                          Marcar corte como pagado
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeferClosedCycle(selectedBanking, lastClosedCycle)}
                          className="btn-secondary w-full text-[13px]"
                        >
                          <Layers size={14} style={{ color: 'var(--accent)' }} />
                          Diferir a MSI
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openStatementForCycle(lastClosedCycle.cycleKey)}
                        className="btn-secondary w-full text-[13.5px]"
                      >
                        <FileText size={15} style={{ color: 'var(--accent)' }} />
                        {lastClosedCycle.statement
                          ? 'Editar estado de cuenta'
                          : 'Cargar estado de cuenta'}
                      </button>
                    )}
                  </div>

                  {/* Strictly Income-Conditioned Optional Bureau Tip (neutral, dismissible, never alarmist) */}
                  {bureauAdvice && (
                    <div
                      className="rounded-[14px] px-3 py-2.5 flex items-start gap-2.5 text-[11.5px] leading-snug"
                      style={{
                        backgroundColor: 'var(--bg-card-subtle)',
                        border: '1px solid var(--border-hairline)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Info
                        size={14}
                        className="shrink-0 mt-0.5"
                        style={{ color: 'var(--accent)' }}
                      />
                      <p className="flex-1 min-w-0">
                        <strong style={{ color: 'var(--text-primary)' }}>Consejo opcional:</strong>{' '}
                        si deseas optimizar tu uso antes del corte, tienes margen este mes para
                        adelantar{' '}
                        <Money
                          amount={bureauAdvice.suggestedPrepay}
                          privacyMode={privacyMode}
                          className="font-semibold text-[var(--text-primary)]"
                        />{' '}
                        y bajar esta tarjeta al {bureauAdvice.targetUtilizationPct}%.
                      </p>
                      <button
                        type="button"
                        aria-label="Descartar consejo"
                        onClick={() =>
                          setDismissedAdviceCardIds((prev) => {
                            const next = new Set(prev);
                            next.add(card.id);
                            return next;
                          })
                        }
                        className="h-6 w-6 rounded-full flex items-center justify-center shrink-0 cursor-pointer active:opacity-60"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}
                </article>

                {/* ACCORDION 1: Desglose del periodo (closed by default) */}
                <section className="surface-card rounded-[20px] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenBreakdown((v) => !v)}
                    aria-expanded={openBreakdown}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-2.5 text-left active:opacity-75 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <PieChart size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold truncate">Desglose del periodo</p>
                        <p className="text-[11.5px] truncate" style={{ color: 'var(--text-secondary)' }}>
                          Acumulado total:{' '}
                          <Money
                            amount={selectedBanking.totalAccumulatedDebt}
                            privacyMode={privacyMode}
                            className="font-semibold text-[var(--text-primary)]"
                          />
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      size={16}
                      style={{ color: 'var(--text-tertiary)' }}
                      className={`shrink-0 transition-transform duration-200 ${openBreakdown ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {openBreakdown && (
                    <div
                      className="px-4 pb-4 pt-3 space-y-3"
                      style={{ borderTop: '1px solid var(--border-hairline)' }}
                    >
                      <div
                        className="rounded-[14px] p-3 space-y-2 text-[12.5px]"
                        style={{
                          backgroundColor: 'var(--bg-card-subtle)',
                          border: '1px solid var(--border-hairline)',
                        }}
                      >
                        {selectedBanking.unpaidClosedBalance > 0 && (
                          <div className="flex items-center justify-between gap-2">
                            <span style={{ color: 'var(--text-secondary)' }}>
                              Saldo pendiente de cortes cerrados
                            </span>
                            <Money
                              amount={selectedBanking.unpaidClosedBalance}
                              privacyMode={privacyMode}
                              className="font-semibold tabular-nums"
                            />
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--text-secondary)' }}>
                            Gastos corrientes (ciclo en curso)
                          </span>
                          <Money
                            amount={openCycle.trackedPureExpenses}
                            privacyMode={privacyMode}
                            className="font-semibold tabular-nums"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--text-secondary)' }}>
                            Suscripciones y fijos ({linkedServices.length})
                          </span>
                          <Money
                            amount={openCycle.linkedServicesTotal}
                            privacyMode={privacyMode}
                            className="font-semibold tabular-nums"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--text-secondary)' }}>
                            Cuota MSI de este corte
                          </span>
                          <Money
                            amount={selectedBanking.openCycleMsiDue}
                            privacyMode={privacyMode}
                            className="font-semibold tabular-nums"
                          />
                        </div>
                        {selectedBanking.totalActiveMsiRemaining > 0 && (
                          <div
                            className="flex items-center justify-between gap-2 pt-2"
                            style={{ borderTop: '1px solid var(--border-hairline)' }}
                          >
                            <span style={{ color: 'var(--text-secondary)' }}>
                              Saldo MSI pendiente bloqueado
                            </span>
                            <Money
                              amount={selectedBanking.totalActiveMsiRemaining}
                              privacyMode={privacyMode}
                              className="font-semibold tabular-nums"
                            />
                          </div>
                        )}
                      </div>

                      {/* Linked Services inside Desglose del periodo */}
                      {linkedServices.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between px-0.5">
                            <span
                              className="text-[11.5px] font-semibold uppercase tracking-[0.04em]"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              Servicios vinculados ({linkedServices.length})
                            </span>
                            <Money
                              amount={openCycle.linkedServicesTotal}
                              privacyMode={privacyMode}
                              className="text-[12px] font-bold tabular-nums"
                            />
                          </div>
                          <ul
                            className="rounded-[14px] overflow-hidden hairline-list"
                            style={{
                              backgroundColor: 'var(--bg-card-subtle)',
                              border: '1px solid var(--border-hairline)',
                            }}
                          >
                            {linkedServices.map((svc) => {
                              const pill = getLinkedServiceStatusPill(svc);
                              return (
                                <li key={svc.id}>
                                  <button
                                    type="button"
                                    onClick={() => handleSelectLinkedService(svc)}
                                    className="w-full px-3 py-2.5 flex items-center gap-2.5 text-left active:opacity-70 cursor-pointer"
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
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[13px] font-semibold truncate">{svc.name}</p>
                                      <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                                        Día {svc.billingDay} · {formatCycleDateShort(svc.chargeDate)}
                                      </p>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <Money
                                        amount={svc.amountMxn}
                                        privacyMode={privacyMode}
                                        className="text-[12.5px] font-semibold tabular-nums block"
                                      />
                                      <span
                                        className="inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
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
                        </div>
                      )}

                      {lastClosedCycle.statement && (
                        <p className="text-[11.5px] leading-snug px-0.5" style={{ color: 'var(--text-secondary)' }}>
                          Último corte: Estado oficial{' '}
                          <Money
                            amount={lastClosedCycle.cycleAmount}
                            privacyMode={privacyMode}
                            className="font-semibold text-[var(--text-primary)]"
                          />{' '}
                          · Rastreado por Money{' '}
                          <Money
                            amount={lastClosedCycle.trackedTotal}
                            privacyMode={privacyMode}
                            className="font-semibold text-[var(--text-primary)]"
                          />
                        </p>
                      )}
                    </div>
                  )}
                </section>

                {/* ACCORDION 2: Meses sin intereses (closed by default) */}
                <section className="surface-card rounded-[20px] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenMsi((v) => !v)}
                    aria-expanded={openMsi}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-2.5 text-left active:opacity-75 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <Layers size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold truncate">Meses sin intereses</p>
                        <p className="text-[11.5px] truncate" style={{ color: 'var(--text-secondary)' }}>
                          {activeMsiPlans.length > 0 ? (
                            <>
                              {activeMsiPlans.length}{' '}
                              {activeMsiPlans.length === 1 ? 'activo' : 'activos'} ·{' '}
                              <Money
                                amount={displayMsiHeaderMonthly}
                                privacyMode={privacyMode}
                                className="font-semibold text-[var(--accent)]"
                              />
                              /mes
                            </>
                          ) : (
                            '0 planes activos'
                          )}
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      size={16}
                      style={{ color: 'var(--text-tertiary)' }}
                      className={`shrink-0 transition-transform duration-200 ${openMsi ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {openMsi && (
                    <div
                      className="px-4 pb-4 pt-3 space-y-3.5"
                      style={{ borderTop: '1px solid var(--border-hairline)' }}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenNewMsi(card.id)}
                        className="btn-secondary w-full text-[13px]"
                      >
                        <Plus size={15} style={{ color: 'var(--accent)' }} />
                        Agregar MSI en {card.name}
                      </button>

                      {activeMsiPlans.length === 0 ? (
                        <p
                          className="text-[12.5px] text-center py-2"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          No tienes compras activas a meses sin intereses en esta tarjeta.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {activeMsiPlans.map((plan) => {
                            const progressPct = Math.min(
                              100,
                              Math.round((plan.paidCount / plan.totalInstallments) * 100)
                            );
                            return (
                              <div
                                key={plan.transaction.id}
                                className="rounded-[16px] p-3.5 space-y-2.5"
                                style={{
                                  backgroundColor: 'var(--bg-card-subtle)',
                                  border: '1px solid var(--border-hairline)',
                                }}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[13.5px] font-semibold truncate">
                                      {plan.transaction.description}
                                    </p>
                                    <p
                                      className="text-[11.5px] mt-0.5"
                                      style={{ color: 'var(--text-secondary)' }}
                                    >
                                      <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                                        {plan.displayProgressLabel}
                                      </span>
                                      {' · '}Restan{' '}
                                      <Money
                                        amount={plan.remainingBalance}
                                        privacyMode={privacyMode}
                                        className="font-semibold text-[var(--text-primary)]"
                                      />
                                    </p>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <Money
                                      amount={plan.nextInstallmentAmount}
                                      privacyMode={privacyMode}
                                      className="text-[13.5px] font-bold tabular-nums block"
                                    />
                                    <span className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                                      {plan.isCurrentCyclePaid
                                        ? `Próx. ${formatMonthLabel(plan.nextChargeCycleKey).split(' ')[0]}`
                                        : plan.nextChargeCycleKey < openCycle.cycleKey
                                          ? 'Corte por pagar'
                                          : 'En este corte'}
                                    </span>
                                  </div>
                                </div>

                                <div
                                  className="h-1.5 w-full rounded-full overflow-hidden"
                                  style={{ backgroundColor: 'var(--bg-grouped)' }}
                                >
                                  <div
                                    className="h-full rounded-full transition-all duration-300"
                                    style={{
                                      width: `${Math.max(4, progressPct)}%`,
                                      backgroundColor: 'var(--accent)',
                                    }}
                                  />
                                </div>

                                {/* Quick MSI Actions */}
                                <div className="flex items-center gap-1.5 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => onAdvanceMsi(plan)}
                                    className="flex-1 min-h-[34px] px-2 rounded-[10px] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                                    style={{
                                      backgroundColor: 'var(--accent-soft)',
                                      color: 'var(--accent)',
                                    }}
                                  >
                                    <FastForward size={12} />
                                    Adelantar 1
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setLiquidatingMsi(plan)}
                                    className="flex-1 min-h-[34px] px-2 rounded-[10px] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                                    style={{
                                      backgroundColor: 'var(--positive-soft)',
                                      color: 'var(--positive)',
                                    }}
                                  >
                                    <CheckCircle2 size={12} />
                                    Liquidar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onEditTransaction(plan.transaction)}
                                    aria-label={`Editar ${plan.transaction.description}`}
                                    className="min-h-[34px] px-2.5 rounded-[10px] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                                    style={{
                                      backgroundColor: 'var(--bg-grouped)',
                                      color: 'var(--text-secondary)',
                                    }}
                                  >
                                    <Pencil size={12} />
                                    Editar
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* 6-Month MSI Projection */}
                      {hasAnyProjection && (
                        <div
                          className="rounded-[16px] p-3.5 space-y-2.5"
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
                              Proyección MSI (6 cortes)
                            </span>
                            <span className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                              Carga mensual
                            </span>
                          </div>

                          <div className="space-y-2">
                            {msiProjection6m.map((m, idx) => {
                              const widthPct =
                                m.amount > 0
                                  ? Math.max(8, Math.round((m.amount / maxProjectionAmount) * 100))
                                  : 0;
                              return (
                                <div key={m.cycleKey} className="space-y-1">
                                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                                    <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                                      {m.label}
                                      {idx === 0 ? ' (actual)' : ''}
                                    </span>
                                    <span className="font-semibold tabular-nums">
                                      <Money amount={m.amount} privacyMode={privacyMode} />
                                      <span
                                        className="text-[10.5px] font-normal ml-1"
                                        style={{ color: 'var(--text-tertiary)' }}
                                      >
                                        ({m.activePlans})
                                      </span>
                                    </span>
                                  </div>
                                  <div
                                    className="h-1.5 w-full rounded-full overflow-hidden"
                                    style={{ backgroundColor: 'var(--bg-grouped)' }}
                                  >
                                    <div
                                      className="h-full rounded-full transition-all duration-300"
                                      style={{
                                        width: `${widthPct}%`,
                                        backgroundColor:
                                          idx === 0 ? 'var(--accent)' : 'rgba(10, 132, 255, 0.55)',
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Optional Settled MSI Sub-toggle */}
                      {settledMsiPlans.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setShowSettledMsi((v) => !v)}
                            className="w-full py-1.5 flex items-center justify-between text-[12px] font-semibold cursor-pointer"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <span>Ver liquidados ({settledMsiPlans.length})</span>
                            <ChevronDown
                              size={14}
                              className={`transition-transform ${showSettledMsi ? 'rotate-180' : ''}`}
                            />
                          </button>

                          {showSettledMsi && (
                            <ul
                              className="rounded-[14px] overflow-hidden hairline-list"
                              style={{
                                backgroundColor: 'var(--bg-card-subtle)',
                                border: '1px solid var(--border-hairline)',
                              }}
                            >
                              {settledMsiPlans.map((tx) => (
                                <li key={tx.id}>
                                  <button
                                    type="button"
                                    onClick={() => onEditTransaction(tx)}
                                    className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left active:opacity-70 cursor-pointer"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-[12.5px] font-semibold truncate">
                                        {tx.description}
                                      </p>
                                      <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                                        {tx.msiMonths} MSI ·{' '}
                                        <Money amount={tx.amount} privacyMode={privacyMode} />
                                      </p>
                                    </div>
                                    <span
                                      className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                                      style={{
                                        backgroundColor: 'var(--positive-soft)',
                                        color: 'var(--positive)',
                                      }}
                                    >
                                      Liquidado
                                    </span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* ACCORDION 3: Movimientos del periodo (closed by default) */}
                <section className="surface-card rounded-[20px] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenMovements((v) => !v)}
                    aria-expanded={openMovements}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-2.5 text-left active:opacity-75 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <Receipt size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold truncate">Movimientos del periodo</p>
                        <p className="text-[11.5px] truncate" style={{ color: 'var(--text-secondary)' }}>
                          {openCycle.regularTransactions.length}{' '}
                          {openCycle.regularTransactions.length === 1 ? 'cargo' : 'cargos'} ·{' '}
                          <Money
                            amount={openCycle.trackedRegularSpend}
                            privacyMode={privacyMode}
                            className="font-semibold text-[var(--text-primary)]"
                          />
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      size={16}
                      style={{ color: 'var(--text-tertiary)' }}
                      className={`shrink-0 transition-transform duration-200 ${openMovements ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {openMovements && (
                    <div style={{ borderTop: '1px solid var(--border-hairline)' }}>
                      {openCycle.regularTransactions.length === 0 ? (
                        <p
                          className="px-4 py-4 text-[12.5px] text-center"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          No hay gastos corrientes en el periodo abierto ({formatCycleDateShort(openCycle.dates.startDate)} – {formatCycleDateShort(openCycle.dates.cutoffDate)}).
                        </p>
                      ) : (
                        <ul className="hairline-list">
                          {openCycle.regularTransactions.map((tx) => (
                            <li key={tx.id} className="px-4 py-3 flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => onEditTransaction(tx)}
                                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer active:opacity-70"
                              >
                                <CategoryIcon
                                  category={tx.category}
                                  size="sm"
                                  customCategories={customCategories}
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="text-[13px] font-semibold truncate">
                                    {tx.description}
                                  </p>
                                  <p className="text-[11px] truncate" style={{ color: 'var(--text-tertiary)' }}>
                                    {formatShortDate(tx.date)} · {tx.category}
                                  </p>
                                </div>
                                <Money
                                  amount={tx.amount}
                                  privacyMode={privacyMode}
                                  className="text-[13px] font-bold tabular-nums shrink-0"
                                />
                              </button>

                              <button
                                type="button"
                                onClick={() => onDeferToMsi(tx)}
                                className="px-2.5 min-h-[30px] rounded-full text-[11px] font-semibold shrink-0 cursor-pointer active:scale-95"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent)',
                                }}
                              >
                                Diferir MSI
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </section>

                {/* ACCORDION 4: Historial de cortes grouped by Año -> Mes (closed by default) */}
                <section className="surface-card rounded-[20px] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenHistory((v) => !v)}
                    aria-expanded={openHistory}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-2.5 text-left active:opacity-75 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <History size={15} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold truncate">
                          Historial de cortes ({selectedBanking.history.length})
                        </p>
                        <p className="text-[11.5px] truncate" style={{ color: 'var(--text-secondary)' }}>
                          Agrupado por año y mes
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      size={16}
                      style={{ color: 'var(--text-tertiary)' }}
                      className={`shrink-0 transition-transform duration-200 ${openHistory ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {openHistory && (
                    <div
                      className="divide-y"
                      style={{
                        borderTop: '1px solid var(--border-hairline)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      {historyByYear.map((group, groupIdx) => {
                        const isYearOpen = expandedHistoryYears[group.year] ?? groupIdx === 0;
                        return (
                          <div key={group.year}>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedHistoryYears((prev) => ({
                                  ...prev,
                                  [group.year]: !isYearOpen,
                                }))
                              }
                              aria-expanded={isYearOpen}
                              className="w-full px-4 py-2.5 flex items-center justify-between text-left cursor-pointer"
                              style={{ backgroundColor: 'var(--bg-card-subtle)' }}
                            >
                              <span
                                className="text-[12px] font-bold uppercase tracking-[0.05em]"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {group.year} · {group.cycles.length}{' '}
                                {group.cycles.length === 1 ? 'corte' : 'cortes'}
                              </span>
                              <ChevronDown
                                size={15}
                                style={{ color: 'var(--text-tertiary)' }}
                                className={`transition-transform duration-200 ${isYearOpen ? 'rotate-180' : ''}`}
                              />
                            </button>

                            {isYearOpen && (
                              <ul
                                className="hairline-list"
                                style={{ borderTop: '1px solid var(--border-hairline)' }}
                              >
                                {group.cycles.map((cycle) => {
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
                                        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors active:opacity-70 cursor-pointer"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            <span className="text-[13.5px] font-semibold truncate">
                                              Corte {formatCycleDateWithYear(cycle.dates.cutoffDate)}
                                            </span>
                                            {cycle.statement && (
                                              <FileText
                                                size={12}
                                                style={{ color: 'var(--accent)' }}
                                                className="shrink-0"
                                                aria-label="Estado de cuenta archivado"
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
                                              className="text-[13.5px] font-bold tabular-nums block"
                                            />
                                            <span
                                              className="inline-block mt-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full"
                                              style={{ backgroundColor: badge.bg, color: badge.color }}
                                            >
                                              {badge.label}
                                            </span>
                                          </div>
                                          <ChevronRight
                                            size={15}
                                            style={{ color: 'var(--text-tertiary)' }}
                                            className="shrink-0"
                                          />
                                        </div>
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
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
              label: 'Marcar corte como pagado',
              icon: <CheckCircle2 size={18} />,
              onSelect: () => openPaymentForCycle(selectedBanking.lastClosedCycle),
            },
            ...(selectedBanking.lastClosedCycle.status === 'pending' &&
            selectedBanking.lastClosedCycle.remainingToPay > 0
              ? [
                  {
                    id: 'defer-closed-msi',
                    label: 'Diferir a MSI',
                    subtitle: 'Pasa el saldo o una compra del corte a mensualidades',
                    icon: <Layers size={18} />,
                    onSelect: () =>
                      onDeferClosedCycle(selectedBanking, selectedBanking.lastClosedCycle),
                  },
                ]
              : []),
            {
              id: 'import-sheet',
              label: 'Importar / actualizar tarjetas (.xlsx / Sheets)',
              icon: <FileSpreadsheet size={18} />,
              onSelect: onOpenImport,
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
          })
        }
        onEditTransaction={onEditTransaction}
        onDeferCycleToMsi={(cycle) => {
          if (selectedBanking) onDeferClosedCycle(selectedBanking, cycle);
        }}
        onDeferTransactionToMsi={(cycle, tx) => {
          if (
            selectedBanking &&
            !cycle.isOpen &&
            (cycle.status === 'pending' || Boolean(cycle.statement))
          ) {
            onDeferClosedCycle(selectedBanking, cycle, tx);
          } else {
            onDeferToMsi(tx);
          }
        }}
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

      {/* Confirm Liquidate MSI Dialog */}
      <ConfirmDialog
        open={Boolean(liquidatingMsi)}
        title="Liquidar plan MSI"
        message={
          liquidatingMsi
            ? `¿Marcar "${liquidatingMsi.transaction.description}" como liquidado? Se liberará inmediatamente el saldo pendiente de tu línea de crédito.`
            : ''
        }
        confirmLabel="Liquidar plan"
        onCancel={() => setLiquidatingMsi(null)}
        onConfirm={() => {
          if (liquidatingMsi) onLiquidateMsi(liquidatingMsi.transaction);
          setLiquidatingMsi(null);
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
