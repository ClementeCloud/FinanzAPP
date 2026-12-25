import { FALLBACK_USD_MXN_RATE } from '../lib/exchangeRate';
import type {
  BudgetItem,
  CardStatement,
  CreditCard,
  Subscription,
  Transaction,
} from '../types/finance';
import {
  clampedDate,
  getNextDayOccurrence,
  getSubscriptionGrossMonthlyMxn,
} from './creditRadar';
import { getMonthKey, parseISODate, shiftMonthKey, toISODate } from './format';

const MS_PER_DAY = 86400000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

function diffDays(a: Date, b: Date): number {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / MS_PER_DAY);
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeLabel(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function monthsBetweenCycleKeys(fromKey: string, toKey: string): number {
  const [fy, fm] = fromKey.split('-').map(Number);
  const [ty, tm] = toKey.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/**
 * Maps any calendar date to the billing cycle (`YYYY-MM` of its cutoff date)
 * for a card with `cutoffDay`.
 * Example: cutoffDay = 8:
 *   Nov 9 .. Dec 8  -> "2026-12"
 *   Dec 9 .. Jan 8  -> "2027-01"
 */
export function getCycleKeyForDate(date: Date, cutoffDay: number): string {
  const d = startOfDay(date);
  const thisMonthCutoff = clampedDate(d.getFullYear(), d.getMonth(), cutoffDay);
  if (d <= thisMonthCutoff) {
    return getMonthKey(thisMonthCutoff);
  }
  const nextMonthCutoff = clampedDate(d.getFullYear(), d.getMonth() + 1, cutoffDay);
  return getMonthKey(nextMonthCutoff);
}

export interface BillingCycleDates {
  cycleKey: string; // YYYY-MM of cutoffDate
  startDate: Date; // prevCutoff + 1 day
  cutoffDate: Date; // inclusive end of cycle
  dueDate: Date; // payment due date for this cycle
  startISO: string;
  cutoffISO: string;
  dueISO: string;
}

/**
 * Returns the exact start, cutoff, and payment due dates for a given card & cycleKey ("YYYY-MM").
 */
export function getBillingCycleDates(card: CreditCard, cycleKey: string): BillingCycleDates {
  const [year, month] = cycleKey.split('-').map(Number);
  const monthIndex = (month || 1) - 1;
  const cutoffDate = clampedDate(year, monthIndex, card.cutoffDay);
  const prevCutoffDate = clampedDate(year, monthIndex - 1, card.cutoffDay);
  const startDate = addDays(prevCutoffDate, 1);

  let dueDate = clampedDate(cutoffDate.getFullYear(), cutoffDate.getMonth(), card.paymentDueDay);
  if (dueDate <= cutoffDate) {
    dueDate = clampedDate(cutoffDate.getFullYear(), cutoffDate.getMonth() + 1, card.paymentDueDay);
  }

  return {
    cycleKey,
    startDate,
    cutoffDate,
    dueDate,
    startISO: toISODate(startDate),
    cutoffISO: toISODate(cutoffDate),
    dueISO: toISODate(dueDate),
  };
}

/**
 * Finds the exact occurrence date of `dayOfMonth` (1..31) falling inside `[startDate, cutoffDate]`.
 */
export function getOccurrenceInCycle(dates: BillingCycleDates, dayOfMonth: number): Date {
  const safeDay = Math.min(31, Math.max(1, Math.round(dayOfMonth)));
  const candStart = clampedDate(dates.startDate.getFullYear(), dates.startDate.getMonth(), safeDay);
  if (candStart >= dates.startDate && candStart <= dates.cutoffDate) {
    return candStart;
  }
  const candCutoff = clampedDate(
    dates.cutoffDate.getFullYear(),
    dates.cutoffDate.getMonth(),
    safeDay
  );
  if (candCutoff >= dates.startDate && candCutoff <= dates.cutoffDate) {
    return candCutoff;
  }
  return dates.cutoffDate;
}

/**
 * Returns the currently open cycle (which receives purchases made today)
 * and the most recent closed cycle (from previous cutoff + 1 up to last cutoff).
 */
export function getCurrentAndLastClosedCycleKeys(
  card: CreditCard,
  ref: Date = new Date()
): { openCycleKey: string; lastClosedCycleKey: string } {
  const openCycleKey = getCycleKeyForDate(ref, card.cutoffDay);
  const lastClosedCycleKey = shiftMonthKey(openCycleKey, -1);
  return { openCycleKey, lastClosedCycleKey };
}

export interface CycleMsiInstallment {
  transaction: Transaction;
  monthlyAmount: number;
  installmentNumber: number;
  totalInstallments: number;
  remainingInstallmentsFromHere: number;
}

export type LinkedServiceCycleStatus = 'recent' | 'upcoming' | 'charged' | 'scheduled';

export interface CycleLinkedService {
  id: string;
  kind: 'subscription' | 'fixed';
  name: string;
  amountMxn: number;
  billingDay: number;
  chargeDate: Date;
  chargeISO: string;
  /** True if a matching Transaction already exists in this cycle (prevents double-counting). */
  alreadyInTransactions: boolean;
  matchedTransactionId?: string;
  cycleStatus: LinkedServiceCycleStatus;
  /** Days relative to today: negative = days ago, 0 = today, positive = days until charge. */
  daysFromToday: number;
  isNewlyAddedInCycle: boolean;
  subscription?: Subscription;
  budgetItem?: BudgetItem;
}

export type BillingCycleDisplayStatus = 'open' | 'pending' | 'paid' | 'empty';

export interface CardBillingCycleSummary {
  card: CreditCard;
  cycleKey: string;
  dates: BillingCycleDates;
  isOpen: boolean;
  isLastClosed: boolean;
  regularTransactions: Transaction[];
  msiInstallments: CycleMsiInstallment[];
  linkedServices: CycleLinkedService[];
  trackedRegularSpend: number;
  /** Non-MSI transactions that are NOT duplicates of linked services. */
  trackedPureExpenses: number;
  trackedMsiDue: number;
  /** Total monthly amount of ALL linked subscriptions + fixed items on this card in this cycle. */
  linkedServicesTotal: number;
  /** Total monthly amount of linked subscriptions only. */
  linkedSubscriptionsTotal: number;
  /** Linked services not already represented by a transaction in this cycle. */
  unloggedServicesTotal: number;
  /** Independent Money automatic calculation: tracked expenses + MSI + unlogged subscriptions/fixed. */
  trackedTotal: number;
  statement: CardStatement | null;
  /** Final official amount for this cycle (official statement if loaded, else Money's tracked total). */
  cycleAmount: number;
  /** Difference: trackedTotal - cycleAmount when a manual statement exists. */
  statementDelta: number;
  paidAmount: number;
  remainingToPay: number;
  status: BillingCycleDisplayStatus;
  daysUntilDue: number;
  daysUntilCutoff: number;
}

export interface CardBankingSummary {
  card: CreditCard;
  openCycle: CardBillingCycleSummary;
  lastClosedCycle: CardBillingCycleSummary;
  history: CardBillingCycleSummary[];
  /** Unpaid balance across last closed cycle + any older pending statements. */
  unpaidClosedBalance: number;
  /** Non-MSI expenses + linked services accumulated in the currently open cycle. */
  openCycleAccumulated: number;
  /** Pure expenses breakdown (unpaid closed + non-service open cycle spend) for 4-col bar. */
  expensesBreakdown: number;
  /** Linked subscriptions + fixed budgets total on this card for 4-col bar. */
  servicesBreakdown: number;
  /** Remaining MSI principal starting from the current open cycle onward (no double counting). */
  remainingMsiBalance: number;
  /** Monthly MSI installment sum due in the open cycle. */
  openCycleMsiDue: number;
  /** Total real accumulated debt on the credit line. */
  totalAccumulatedDebt: number;
  availableCredit: number;
  utilizationPercent: number;
  daysUntilNextCutoff: number;
  daysSinceLastCutoff: number;
  financingDaysIfBoughtToday: number;
  isBestCardToday: boolean;
}

function findMatchingTransactionForSubscription(
  sub: Subscription,
  chargeAmountMxn: number,
  cycleTransactions: Transaction[],
  usedTxIds: Set<string>
): Transaction | null {
  const normSubName = normalizeLabel(sub.name);

  for (const tx of cycleTransactions) {
    if (usedTxIds.has(tx.id)) continue;
    // 1. Explicit link via subscriptionId
    if (tx.subscriptionId && tx.subscriptionId === sub.id) {
      return tx;
    }
    // 2. Normalized name + matching amount (within $1.50 MXN tolerance for USD rounding)
    const amountClose = Math.abs(tx.amount - chargeAmountMxn) <= 1.5;
    if (!amountClose) continue;
    const normDesc = normalizeLabel(tx.description);
    if (
      normSubName.length >= 2 &&
      (normDesc === normSubName ||
        normDesc.includes(normSubName) ||
        (normDesc.length >= 3 && normSubName.includes(normDesc)))
    ) {
      return tx;
    }
  }
  return null;
}

function findMatchingTransactionForFixedBudget(
  item: BudgetItem,
  cycleTransactions: Transaction[],
  usedTxIds: Set<string>
): Transaction | null {
  const normCat = normalizeLabel(item.category);
  for (const tx of cycleTransactions) {
    if (usedTxIds.has(tx.id)) continue;
    const txCatNorm = normalizeLabel(tx.category);
    const txDescNorm = normalizeLabel(tx.description);
    if (txCatNorm === normCat && Math.abs(tx.amount - item.limit) <= 1.5) {
      return tx;
    }
    if (
      normCat.length >= 3 &&
      txDescNorm.includes(normCat) &&
      Math.abs(tx.amount - item.limit) <= 1.5
    ) {
      return tx;
    }
  }
  return null;
}

function evaluateServiceCycleStatus(
  chargeDate: Date,
  today: Date,
  isOpenCycle: boolean,
  alreadyInTransactions: boolean,
  createdAtISO: string | undefined,
  cycleStartISO: string
): { cycleStatus: LinkedServiceCycleStatus; daysFromToday: number; isNewlyAddedInCycle: boolean } {
  const daysFromToday = diffDays(chargeDate, today);

  let isNewlyAddedInCycle = false;
  if (createdAtISO && createdAtISO >= cycleStartISO) {
    const daysSinceCreated = diffDays(today, parseISODate(createdAtISO));
    if (daysSinceCreated >= 0 && daysSinceCreated <= 3) {
      isNewlyAddedInCycle = true;
    }
  }

  if (!isOpenCycle) {
    // Closed cycle: check if charged within the last 3 days
    if (daysFromToday >= -3 && daysFromToday <= -1) {
      return { cycleStatus: 'recent', daysFromToday, isNewlyAddedInCycle };
    }
    return { cycleStatus: 'charged', daysFromToday, isNewlyAddedInCycle };
  }

  // Open cycle
  if (daysFromToday >= -3 && daysFromToday <= -1) {
    return { cycleStatus: 'recent', daysFromToday, isNewlyAddedInCycle };
  }
  if (daysFromToday >= 0 && daysFromToday <= 3) {
    return { cycleStatus: 'upcoming', daysFromToday, isNewlyAddedInCycle };
  }
  if (isNewlyAddedInCycle) {
    return { cycleStatus: 'recent', daysFromToday, isNewlyAddedInCycle };
  }
  if (daysFromToday < -3 || alreadyInTransactions) {
    return { cycleStatus: 'charged', daysFromToday, isNewlyAddedInCycle };
  }
  return { cycleStatus: 'scheduled', daysFromToday, isNewlyAddedInCycle };
}

function buildCycleSummary(
  card: CreditCard,
  cycleKey: string,
  openCycleKey: string,
  lastClosedCycleKey: string,
  cardTransactions: Transaction[],
  cardSubscriptions: Subscription[],
  cardFixedBudgets: BudgetItem[],
  statementMap: Map<string, CardStatement>,
  usdToMxnRate: number,
  today: Date
): CardBillingCycleSummary {
  const dates = getBillingCycleDates(card, cycleKey);
  const isOpen = cycleKey === openCycleKey;
  const isLastClosed = cycleKey === lastClosedCycleKey;
  const statement = statementMap.get(cycleKey) ?? null;

  const regularTransactions: Transaction[] = [];
  const msiInstallments: CycleMsiInstallment[] = [];

  for (const tx of cardTransactions) {
    if (tx.type !== 'expense') continue;
    const txCycleKey = getCycleKeyForDate(parseISODate(tx.date), card.cutoffDay);

    if (tx.isMsi && tx.msiMonths && tx.msiMonths >= 2) {
      const diff = monthsBetweenCycleKeys(txCycleKey, cycleKey);
      if (diff >= 0 && diff < tx.msiMonths) {
        const monthlyAmount = tx.amount / tx.msiMonths;
        msiInstallments.push({
          transaction: tx,
          monthlyAmount,
          installmentNumber: diff + 1,
          totalInstallments: tx.msiMonths,
          remainingInstallmentsFromHere: tx.msiMonths - diff,
        });
      }
    } else if (txCycleKey === cycleKey) {
      regularTransactions.push(tx);
    }
  }

  regularTransactions.sort((a, b) => b.date.localeCompare(a.date));
  msiInstallments.sort((a, b) => b.monthlyAmount - a.monthlyAmount);

  // Build linked services (active subscriptions + fixed budgets assigned to this card)
  // For older historical cycles (older than lastClosedCycle), only attach services if there's
  // no future-creation conflict (e.g., createdAt <= cutoffISO) and skip unlogged services on
  // very old cycles that have neither transactions nor a statement.
  const linkedServices: CycleLinkedService[] = [];
  const matchedTxIds = new Set<string>();
  const shouldIncludeRecurringServices = isOpen || isLastClosed;

  for (const sub of cardSubscriptions) {
    if (!sub.active) continue;
    // If subscription was explicitly created AFTER this closed cycle ended, don't backfill it into past cycles
    if (!isOpen && sub.createdAt && sub.createdAt > dates.cutoffISO) continue;
    const chargeDate = getOccurrenceInCycle(dates, sub.billingDay);
    const amountMxn = roundMoney(getSubscriptionGrossMonthlyMxn(sub, usdToMxnRate));
    if (amountMxn <= 0) continue;

    const matchedTx = findMatchingTransactionForSubscription(
      sub,
      amountMxn,
      regularTransactions,
      matchedTxIds
    );
    if (matchedTx) matchedTxIds.add(matchedTx.id);

    // For cycles older than lastClosed, only include if matched by a real transaction or manual statement
    if (!shouldIncludeRecurringServices && !matchedTx && !statement) continue;

    const { cycleStatus, daysFromToday, isNewlyAddedInCycle } = evaluateServiceCycleStatus(
      chargeDate,
      today,
      isOpen,
      Boolean(matchedTx),
      sub.createdAt,
      dates.startISO
    );

    linkedServices.push({
      id: `svc-sub-${sub.id}`,
      kind: 'subscription',
      name: sub.name,
      amountMxn,
      billingDay: sub.billingDay,
      chargeDate,
      chargeISO: toISODate(chargeDate),
      alreadyInTransactions: Boolean(matchedTx),
      ...(matchedTx ? { matchedTransactionId: matchedTx.id } : {}),
      cycleStatus,
      daysFromToday,
      isNewlyAddedInCycle,
      subscription: sub,
    });
  }

  for (const fixed of cardFixedBudgets) {
    const billingDay = fixed.dueDay ?? card.cutoffDay;
    const chargeDate = getOccurrenceInCycle(dates, billingDay);
    const amountMxn = roundMoney(fixed.limit);
    if (amountMxn <= 0) continue;

    const matchedTx = findMatchingTransactionForFixedBudget(
      fixed,
      regularTransactions,
      matchedTxIds
    );
    if (matchedTx) matchedTxIds.add(matchedTx.id);

    if (!shouldIncludeRecurringServices && !matchedTx && !statement) continue;

    const { cycleStatus, daysFromToday, isNewlyAddedInCycle } = evaluateServiceCycleStatus(
      chargeDate,
      today,
      isOpen,
      Boolean(matchedTx),
      undefined,
      dates.startISO
    );

    linkedServices.push({
      id: `svc-fix-${fixed.id}`,
      kind: 'fixed',
      name: fixed.category,
      amountMxn,
      billingDay,
      chargeDate,
      chargeISO: toISODate(chargeDate),
      alreadyInTransactions: Boolean(matchedTx),
      ...(matchedTx ? { matchedTransactionId: matchedTx.id } : {}),
      cycleStatus,
      daysFromToday,
      isNewlyAddedInCycle,
      budgetItem: fixed,
    });
  }

  // Sort linked services: recent first, then upcoming, then charged, then scheduled
  const statusOrder: Record<LinkedServiceCycleStatus, number> = {
    recent: 0,
    upcoming: 1,
    charged: 2,
    scheduled: 3,
  };
  linkedServices.sort(
    (a, b) =>
      statusOrder[a.cycleStatus] - statusOrder[b.cycleStatus] ||
      a.chargeDate.getTime() - b.chargeDate.getTime()
  );

  const trackedRegularSpend = roundMoney(
    regularTransactions.reduce((sum, tx) => sum + tx.amount, 0)
  );
  const trackedPureExpenses = roundMoney(
    regularTransactions
      .filter((tx) => !matchedTxIds.has(tx.id))
      .reduce((sum, tx) => sum + tx.amount, 0)
  );
  const trackedMsiDue = roundMoney(
    msiInstallments.reduce((sum, item) => sum + item.monthlyAmount, 0)
  );
  const linkedServicesTotal = roundMoney(
    linkedServices.reduce((sum, svc) => sum + svc.amountMxn, 0)
  );
  const linkedSubscriptionsTotal = roundMoney(
    linkedServices
      .filter((svc) => svc.kind === 'subscription')
      .reduce((sum, svc) => sum + svc.amountMxn, 0)
  );
  const unloggedServicesTotal = roundMoney(
    linkedServices
      .filter((svc) => !svc.alreadyInTransactions)
      .reduce((sum, svc) => sum + svc.amountMxn, 0)
  );

  // Independent automatic Money total (no double-counting of matched service transactions)
  const trackedTotal = roundMoney(trackedRegularSpend + trackedMsiDue + unloggedServicesTotal);

  let cycleAmount = trackedTotal;
  if (statement) {
    if (statement.mode === 'override') {
      cycleAmount = roundMoney(statement.statementAmount);
    } else {
      cycleAmount = roundMoney(trackedTotal + statement.statementAmount);
    }
  }

  const statementDelta = statement ? roundMoney(trackedTotal - cycleAmount) : 0;
  const paidAmount = statement ? roundMoney(Math.max(0, statement.paidAmount)) : 0;

  let status: BillingCycleDisplayStatus;
  let remainingToPay: number;

  if (isOpen) {
    status = 'open';
    remainingToPay = Math.max(0, roundMoney(cycleAmount - paidAmount));
  } else if (cycleAmount <= 0.005) {
    status = 'empty';
    remainingToPay = 0;
  } else if (statement) {
    if (statement.status === 'paid' || paidAmount >= cycleAmount - 0.005) {
      status = 'paid';
      remainingToPay = 0;
    } else {
      status = 'pending';
      remainingToPay = Math.max(0, roundMoney(cycleAmount - paidAmount));
    }
  } else if (isLastClosed) {
    status = 'pending';
    remainingToPay = cycleAmount;
  } else {
    status = 'paid';
    remainingToPay = 0;
  }

  return {
    card,
    cycleKey,
    dates,
    isOpen,
    isLastClosed,
    regularTransactions,
    msiInstallments,
    linkedServices,
    trackedRegularSpend,
    trackedPureExpenses,
    trackedMsiDue,
    linkedServicesTotal,
    linkedSubscriptionsTotal,
    unloggedServicesTotal,
    trackedTotal,
    statement,
    cycleAmount,
    statementDelta,
    paidAmount,
    remainingToPay,
    status,
    daysUntilDue: diffDays(dates.dueDate, today),
    daysUntilCutoff: diffDays(dates.cutoffDate, today),
  };
}

/**
 * Computes the complete real banking state for every credit card, linking:
 * - Credit card transactions (assigned by purchase date vs cutoffDay)
 * - Active subscriptions / streaming assigned to the card (anti-duplicated)
 * - Fixed budgets / apartados assigned to the card (anti-duplicated)
 * - Active MSI installments
 * - Manual bank statements (`override` | `add`) kept independent from Money's calculation
 */
export function computeAllCardBanking(
  cards: CreditCard[],
  transactions: Transaction[],
  cardStatements: CardStatement[],
  subscriptions: Subscription[] = [],
  budgetItems: BudgetItem[] = [],
  usdToMxnRate: number = FALLBACK_USD_MXN_RATE,
  ref: Date = new Date()
): CardBankingSummary[] {
  const today = startOfDay(ref);

  const results: CardBankingSummary[] = cards.map((card) => {
    const { openCycleKey, lastClosedCycleKey } = getCurrentAndLastClosedCycleKeys(card, today);
    const cardTransactions = transactions.filter(
      (tx) => tx.type === 'expense' && tx.paymentMethodId === card.id
    );
    const cardSubscriptions = subscriptions.filter(
      (s) => s.active && s.paymentMethodId === card.id
    );
    const cardFixedBudgets = budgetItems.filter(
      (b) => b.type === 'fixed' && b.paymentMethodId === card.id
    );
    const cardStatementList = cardStatements.filter((s) => s.cardId === card.id);
    const statementMap = new Map(cardStatementList.map((s) => [s.cycleKey, s]));

    const cycleKeySet = new Set<string>([openCycleKey, lastClosedCycleKey]);
    for (let i = 1; i <= 4; i++) {
      cycleKeySet.add(shiftMonthKey(openCycleKey, -i));
    }

    const minAllowedCycle = shiftMonthKey(openCycleKey, -12);
    for (const stmt of cardStatementList) {
      if (stmt.cycleKey <= openCycleKey && stmt.cycleKey >= minAllowedCycle) {
        cycleKeySet.add(stmt.cycleKey);
      }
    }
    for (const tx of cardTransactions) {
      const txCycle = getCycleKeyForDate(parseISODate(tx.date), card.cutoffDay);
      if (txCycle <= openCycleKey && txCycle >= minAllowedCycle) {
        cycleKeySet.add(txCycle);
      }
    }

    const sortedKeys = Array.from(cycleKeySet).sort((a, b) => b.localeCompare(a));
    const history = sortedKeys.map((key) =>
      buildCycleSummary(
        card,
        key,
        openCycleKey,
        lastClosedCycleKey,
        cardTransactions,
        cardSubscriptions,
        cardFixedBudgets,
        statementMap,
        usdToMxnRate,
        today
      )
    );

    const openCycle = history.find((h) => h.isOpen)!;
    const lastClosedCycle = history.find((h) => h.isLastClosed)!;

    // Unpaid closed balance: last closed cycle + any earlier closed cycle explicitly pending
    let unpaidClosedBalance = 0;
    const countedClosedKeys = new Set<string>();
    for (const cycle of history) {
      if (!cycle.isOpen && cycle.status === 'pending') {
        unpaidClosedBalance += cycle.remainingToPay;
        countedClosedKeys.add(cycle.cycleKey);
      }
    }
    for (const stmt of cardStatementList) {
      if (
        stmt.cycleKey < openCycleKey &&
        !countedClosedKeys.has(stmt.cycleKey) &&
        stmt.status === 'pending'
      ) {
        const rem = Math.max(0, stmt.statementAmount - stmt.paidAmount);
        unpaidClosedBalance += rem;
      }
    }
    unpaidClosedBalance = roundMoney(unpaidClosedBalance);

    // Remaining MSI balance starting from openCycle onward (no double counting with closed statements)
    let remainingMsiBalance = 0;
    for (const tx of cardTransactions) {
      if (!tx.isMsi || !tx.msiMonths || tx.msiMonths < 2) continue;
      const txCycleKey = getCycleKeyForDate(parseISODate(tx.date), card.cutoffDay);
      const diffToOpen = monthsBetweenCycleKeys(txCycleKey, openCycleKey);
      if (diffToOpen < tx.msiMonths) {
        const remainingCount = diffToOpen <= 0 ? tx.msiMonths : tx.msiMonths - diffToOpen;
        remainingMsiBalance += (tx.amount / tx.msiMonths) * remainingCount;
      }
    }
    remainingMsiBalance = roundMoney(remainingMsiBalance);

    // Open cycle spend excluding MSI (MSI from open cycle onward is in remainingMsiBalance)
    // Includes pure regular expenses after last cutoff + ALL linked services in open cycle (anti-duplicated!)
    const baseOpenCycleNonMsi = roundMoney(
      openCycle.trackedPureExpenses + openCycle.linkedServicesTotal
    );
    let openCycleAccumulated = baseOpenCycleNonMsi;
    if (openCycle.statement) {
      if (openCycle.statement.mode === 'override') {
        openCycleAccumulated = Math.max(
          0,
          roundMoney(openCycle.statement.statementAmount - openCycle.trackedMsiDue)
        );
      } else {
        openCycleAccumulated = roundMoney(
          baseOpenCycleNonMsi + openCycle.statement.statementAmount
        );
      }
    }
    if (openCycle.paidAmount > 0) {
      openCycleAccumulated = Math.max(0, roundMoney(openCycleAccumulated - openCycle.paidAmount));
    }

    const totalAccumulatedDebt = roundMoney(
      unpaidClosedBalance + openCycleAccumulated + remainingMsiBalance
    );
    const availableCredit = roundMoney(Math.max(0, card.limit - totalAccumulatedDebt));
    const utilizationPercent =
      card.limit > 0 ? Math.min(100, (totalAccumulatedDebt / card.limit) * 100) : 0;

    // 4-column breakdown: Gastos + Suscripciones/Fijos + MSI === totalAccumulatedDebt
    const servicesBreakdown = roundMoney(openCycle.linkedServicesTotal);
    const expensesBreakdown = roundMoney(
      Math.max(0, totalAccumulatedDebt - servicesBreakdown - remainingMsiBalance)
    );

    const daysUntilNextCutoff = diffDays(openCycle.dates.cutoffDate, today);
    const daysSinceLastCutoff = Math.max(0, diffDays(today, lastClosedCycle.dates.cutoffDate));
    const financingDaysIfBoughtToday = Math.max(0, diffDays(openCycle.dates.dueDate, today));

    return {
      card,
      openCycle,
      lastClosedCycle,
      history,
      unpaidClosedBalance,
      openCycleAccumulated,
      expensesBreakdown,
      servicesBreakdown,
      remainingMsiBalance,
      openCycleMsiDue: openCycle.trackedMsiDue,
      totalAccumulatedDebt,
      availableCredit,
      utilizationPercent,
      daysUntilNextCutoff,
      daysSinceLastCutoff,
      financingDaysIfBoughtToday,
      isBestCardToday: false,
    };
  });

  if (results.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < results.length; i++) {
      if (
        results[i].financingDaysIfBoughtToday > results[bestIdx].financingDaysIfBoughtToday ||
        (results[i].financingDaysIfBoughtToday === results[bestIdx].financingDaysIfBoughtToday &&
          results[i].availableCredit > results[bestIdx].availableCredit)
      ) {
        bestIdx = i;
      }
    }
    results[bestIdx].isBestCardToday = true;
  }

  return results;
}

export interface RecentSubscriptionCharge {
  subscription: Subscription;
  card: CreditCard | undefined;
  amountMxn: number;
  chargeDate: Date;
  daysAgo: number;
  isNewlyAdded: boolean;
}

/**
 * Returns active subscriptions that were charged recently (in the last 1..3 days in the current cycle,
 * or newly added within the current open cycle after the last cutoff) without duplicating today/upcoming alerts.
 */
export function getRecentSubscriptionCharges(
  subscriptions: Subscription[],
  cards: CreditCard[],
  usdToMxnRate: number = FALLBACK_USD_MXN_RATE,
  ref: Date = new Date()
): RecentSubscriptionCharge[] {
  const today = startOfDay(ref);
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const items: RecentSubscriptionCharge[] = [];

  for (const sub of subscriptions) {
    if (!sub.active) continue;
    const card = sub.paymentMethodId !== 'debit' ? cardMap.get(sub.paymentMethodId) : undefined;
    const amountMxn = roundMoney(getSubscriptionGrossMonthlyMxn(sub, usdToMxnRate));
    if (amountMxn <= 0) continue;

    let chargeDate: Date;
    let cycleStartISO: string;

    if (card) {
      const { openCycleKey } = getCurrentAndLastClosedCycleKeys(card, today);
      const openDates = getBillingCycleDates(card, openCycleKey);
      chargeDate = getOccurrenceInCycle(openDates, sub.billingDay);
      cycleStartISO = openDates.startISO;
    } else {
      const thisMonthCharge = clampedDate(today.getFullYear(), today.getMonth(), sub.billingDay);
      chargeDate =
        thisMonthCharge <= today
          ? thisMonthCharge
          : clampedDate(today.getFullYear(), today.getMonth() - 1, sub.billingDay);
      cycleStartISO = toISODate(new Date(today.getFullYear(), today.getMonth(), 1));
    }

    const daysAgo = diffDays(today, chargeDate);
    const isRecentlyCharged = daysAgo >= 1 && daysAgo <= 3;

    let isNewlyAdded = false;
    if (sub.createdAt && sub.createdAt >= cycleStartISO) {
      const daysSinceCreated = diffDays(today, parseISODate(sub.createdAt));
      // Only surface as recent if it won't already appear in upcoming (next 0..7 days)
      const nextDate = getNextDayOccurrence(sub.billingDay, today);
      const daysUntilNext = diffDays(nextDate, today);
      if (daysSinceCreated >= 0 && daysSinceCreated <= 3 && daysUntilNext > 7) {
        isNewlyAdded = true;
      }
    }

    if (isRecentlyCharged || isNewlyAdded) {
      items.push({
        subscription: sub,
        card,
        amountMxn,
        chargeDate,
        daysAgo: Math.max(0, daysAgo),
        isNewlyAdded,
      });
    }
  }

  return items.sort((a, b) => a.daysAgo - b.daysAgo);
}

/**
 * Helper to determine a discrete badge for any subscription row (used in SubscriptionsSection too).
 */
export function getSubscriptionTimingBadge(
  sub: Subscription,
  card: CreditCard | undefined,
  ref: Date = new Date()
): { label: string; tone: 'recent' | 'today' | 'upcoming' } | null {
  const today = startOfDay(ref);

  let openChargeDate: Date;
  let cycleStartISO: string;

  if (card) {
    const { openCycleKey } = getCurrentAndLastClosedCycleKeys(card, today);
    const openDates = getBillingCycleDates(card, openCycleKey);
    openChargeDate = getOccurrenceInCycle(openDates, sub.billingDay);
    cycleStartISO = openDates.startISO;
  } else {
    openChargeDate = clampedDate(today.getFullYear(), today.getMonth(), sub.billingDay);
    cycleStartISO = toISODate(new Date(today.getFullYear(), today.getMonth(), 1));
  }

  const diffFromToday = diffDays(openChargeDate, today);
  if (diffFromToday === 0) {
    return { label: 'Hoy', tone: 'today' };
  }
  if (diffFromToday >= 1 && diffFromToday <= 3) {
    return {
      label: diffFromToday === 1 ? 'Mañana' : `En ${diffFromToday} días`,
      tone: 'upcoming',
    };
  }
  if (diffFromToday >= -3 && diffFromToday <= -1) {
    return { label: 'Reciente', tone: 'recent' };
  }

  // Also check next month occurrence for upcoming within 3 days (month boundary)
  const nextDate = getNextDayOccurrence(sub.billingDay, today);
  const daysUntilNext = diffDays(nextDate, today);
  if (daysUntilNext === 0) return { label: 'Hoy', tone: 'today' };
  if (daysUntilNext >= 1 && daysUntilNext <= 3) {
    return {
      label: daysUntilNext === 1 ? 'Mañana' : `En ${daysUntilNext} días`,
      tone: 'upcoming',
    };
  }

  if (sub.createdAt && sub.createdAt >= cycleStartISO) {
    const daysSinceCreated = diffDays(today, parseISODate(sub.createdAt));
    if (daysSinceCreated >= 0 && daysSinceCreated <= 3) {
      return { label: 'Reciente', tone: 'recent' };
    }
  }

  return null;
}

/**
 * Generates selectable billing cycles for the "Cargar estado de cuenta" modal
 * (open cycle + last 11 closed cycles).
 */
export function getSelectableCyclesForCard(
  card: CreditCard,
  ref: Date = new Date()
): {
  cycleKey: string;
  label: string;
  dates: BillingCycleDates;
  isOpen: boolean;
  isLastClosed: boolean;
}[] {
  const { openCycleKey, lastClosedCycleKey } = getCurrentAndLastClosedCycleKeys(card, ref);
  const options: {
    cycleKey: string;
    label: string;
    dates: BillingCycleDates;
    isOpen: boolean;
    isLastClosed: boolean;
  }[] = [];

  for (let offset = 0; offset >= -11; offset--) {
    const key = shiftMonthKey(openCycleKey, offset);
    const dates = getBillingCycleDates(card, key);
    const cutoffShort = dates.cutoffDate.toLocaleDateString('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const isOpen = key === openCycleKey;
    const isLastClosed = key === lastClosedCycleKey;
    const tag = isLastClosed ? ' (Último corte)' : isOpen ? ' (En curso)' : '';
    options.push({
      cycleKey: key,
      label: `Corte ${cutoffShort}${tag}`,
      dates,
      isOpen,
      isLastClosed,
    });
  }

  return options;
}

export function formatCycleDateShort(date: Date): string {
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
}

export function formatCycleDateWithYear(date: Date): string {
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
}
