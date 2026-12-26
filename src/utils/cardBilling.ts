import { FALLBACK_USD_MXN_RATE } from '../lib/exchangeRate';
import {
  MSI_MAX_MONTHS,
  MSI_MIN_MONTHS,
  type BudgetItem,
  type CardStatement,
  type CardStatementMode,
  type CardStatementStatus,
  type CreditCard,
  type Subscription,
  type Transaction,
} from '../types/finance';
import {
  clampedDate,
  getNextDayOccurrence,
  getSubscriptionGrossMonthlyMxn,
  getSubscriptionMonthlyAmount,
} from './creditRadar';
import { getMonthKey, parseISODate, shiftMonthKey, toISODate } from './format';

const MS_PER_DAY = 86400000;
const CYCLE_KEY_PATTERN = /^[0-9]{4}-(0[1-9]|1[0-2])$/;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

function diffDays(a: Date, b: Date): number {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / MS_PER_DAY);
}

export function roundMoney(value: number): number {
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
 * Exact per-installment MSI amount absorbing rounding cents on the final installment
 * so the sum of installments 1..months equals `total` to the exact cent.
 */
export function getMsiInstallmentAmount(
  total: number,
  months: number,
  installmentIndex1Based: number
): number {
  const cleanTotal = roundMoney(Math.max(0, total));
  const cleanMonths = Math.max(1, Math.round(months));
  if (cleanMonths <= 1) return cleanTotal;
  const base = Math.floor((cleanTotal / cleanMonths) * 100) / 100;
  if (installmentIndex1Based >= cleanMonths) {
    return roundMoney(Math.max(0, cleanTotal - base * (cleanMonths - 1)));
  }
  return base;
}

/**
 * Sums exact MSI installments from `fromIndex1Based` through `toIndex1Based` (inclusive).
 */
export function sumMsiInstallmentsRange(
  total: number,
  months: number,
  fromIndex1Based: number,
  toIndex1Based: number
): number {
  const cleanMonths = Math.max(1, Math.round(months));
  const start = Math.max(1, Math.round(fromIndex1Based));
  const end = Math.min(cleanMonths, Math.round(toIndex1Based));
  if (start > end) return 0;
  let sum = 0;
  for (let i = start; i <= end; i++) {
    sum += getMsiInstallmentAmount(total, cleanMonths, i);
  }
  return roundMoney(sum);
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

export interface ResolvedMsiState {
  transaction: Transaction;
  totalMonths: number;
  startCycleKey: string; // Cycle of installment #1
  paidCount: number; // 0..totalMonths
  remainingInstallments: number;
  remainingBalance: number;
  isSettled: boolean;
  isExplicitTracking: boolean;
}

/**
 * Resolves the canonical MSI state for a credit card transaction, supporting:
 * - New MSI purchases (`msiPaidMonths = 0`, `msiStartCycleKey = purchaseCycle`)
 * - In-progress MSI plans (`msiPaidMonths > 0`, `msiStartCycleKey` aligned to paid/unpaid current month)
 * - Settled / liquidated MSI plans (`msiSettled = true` or `msiPaidMonths >= msiMonths`)
 * - Legacy MSI transactions (no `msiPaidMonths` / `msiStartCycleKey`) without breaking existing data
 */
export function resolveMsiPlanState(
  tx: Transaction,
  card: CreditCard,
  lastClosedCycleKey: string,
  statementMap?: Map<string, CardStatement>
): ResolvedMsiState | null {
  if (
    tx.type !== 'expense' ||
    !tx.isMsi ||
    typeof tx.msiMonths !== 'number' ||
    !Number.isFinite(tx.msiMonths) ||
    tx.msiMonths < MSI_MIN_MONTHS
  ) {
    return null;
  }

  const totalMonths = Math.min(MSI_MAX_MONTHS, Math.max(MSI_MIN_MONTHS, Math.round(tx.msiMonths)));
  const startCycleKey =
    tx.msiStartCycleKey && CYCLE_KEY_PATTERN.test(tx.msiStartCycleKey)
      ? tx.msiStartCycleKey
      : getCycleKeyForDate(parseISODate(tx.date), card.cutoffDay);

  const isExplicitTracking =
    typeof tx.msiPaidMonths === 'number' || Boolean(tx.msiStartCycleKey) || Boolean(tx.msiSettled);

  let paidCount: number;
  if (tx.msiSettled === true) {
    paidCount = totalMonths;
  } else if (typeof tx.msiPaidMonths === 'number' && Number.isFinite(tx.msiPaidMonths)) {
    paidCount = Math.min(totalMonths, Math.max(0, Math.round(tx.msiPaidMonths)));
  } else {
    // Legacy compatibility: cycles strictly older than lastClosedCycleKey are already paid
    const installmentsBeforeLastClosed = monthsBetweenCycleKeys(startCycleKey, lastClosedCycleKey);
    let legacyPaid = Math.max(0, Math.min(totalMonths, installmentsBeforeLastClosed));
    const lastClosedStmt = statementMap?.get(lastClosedCycleKey);
    const lastClosedInstallment = installmentsBeforeLastClosed + 1;
    if (
      lastClosedStmt?.status === 'paid' &&
      lastClosedInstallment >= 1 &&
      lastClosedInstallment <= totalMonths
    ) {
      legacyPaid = Math.min(totalMonths, Math.max(legacyPaid, lastClosedInstallment));
    }
    paidCount = legacyPaid;
  }

  const isSettled = Boolean(tx.msiSettled) || paidCount >= totalMonths;
  const effectivePaid = isSettled ? totalMonths : paidCount;
  const remainingInstallments = Math.max(0, totalMonths - effectivePaid);
  const remainingBalance = isSettled
    ? 0
    : sumMsiInstallmentsRange(tx.amount, totalMonths, effectivePaid + 1, totalMonths);

  return {
    transaction: tx,
    totalMonths,
    startCycleKey,
    paidCount: effectivePaid,
    remainingInstallments,
    remainingBalance,
    isSettled,
    isExplicitTracking,
  };
}

export interface CycleMsiInstallment {
  transaction: Transaction;
  monthlyAmount: number;
  installmentNumber: number;
  totalInstallments: number;
  remainingInstallmentsFromHere: number;
  paidCount: number;
  startCycleKey: string;
}

export interface ActiveCardMsiPlan {
  transaction: Transaction;
  startCycleKey: string;
  paidCount: number;
  totalInstallments: number;
  remainingInstallments: number;
  remainingBalance: number;
  currentCycleInstallmentAmount: number;
  nextInstallmentAmount: number;
  nextInstallmentNumber: number;
  nextChargeCycleKey: string;
  isCurrentCyclePaid: boolean;
  displayProgressLabel: string;
}

export interface MsiProjectionMonth {
  cycleKey: string;
  label: string;
  amount: number;
  activePlans: number;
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
  /** Pure expenses breakdown (unpaid closed + non-service open cycle spend). */
  expensesBreakdown: number;
  /** Linked subscriptions + fixed budgets total on this card. */
  servicesBreakdown: number;
  /** Remaining MSI principal NOT already counted inside unpaidClosedBalance (used in total debt). */
  remainingMsiBalance: number;
  /** Total remaining MSI principal across all active plans on this card (exact unpaid installments). */
  totalActiveMsiRemaining: number;
  /** Monthly MSI installment sum due in the open cycle. */
  openCycleMsiDue: number;
  /** All active (non-settled) MSI plans for this card, including plans whose current month is already paid. */
  activeMsiPlans: ActiveCardMsiPlan[];
  /** Settled / liquidated MSI plans on this card. */
  settledMsiPlans: Transaction[];
  /** 6-month MSI commitment projection starting from the open cycle. */
  msiProjection6m: MsiProjectionMonth[];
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
    if (tx.subscriptionId && tx.subscriptionId === sub.id) {
      return tx;
    }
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
    if (daysFromToday >= -3 && daysFromToday <= -1) {
      return { cycleStatus: 'recent', daysFromToday, isNewlyAddedInCycle };
    }
    return { cycleStatus: 'charged', daysFromToday, isNewlyAddedInCycle };
  }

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
  resolvedMsiMap: Map<string, ResolvedMsiState>,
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
  const advancedIdsInSnapshot = new Set(statement?.snapshot?.msiIdsAdvanced ?? []);

  const regularTransactions: Transaction[] = [];
  const msiInstallments: CycleMsiInstallment[] = [];

  for (const tx of cardTransactions) {
    if (tx.type !== 'expense') continue;

    if (tx.isMsi && tx.msiMonths && tx.msiMonths >= MSI_MIN_MONTHS) {
      const msi = resolvedMsiMap.get(tx.id);
      if (!msi) continue;
      const diff = monthsBetweenCycleKeys(msi.startCycleKey, cycleKey);
      const installmentNumber = diff + 1;
      if (installmentNumber < 1 || installmentNumber > msi.totalMonths) continue;

      let shouldIncludeInCycle = false;
      if (isOpen) {
        shouldIncludeInCycle = !msi.isSettled && installmentNumber > msi.paidCount;
      } else if (advancedIdsInSnapshot.has(tx.id)) {
        // Explicitly recorded in this closed cycle's closing snapshot
        shouldIncludeInCycle = true;
      } else if (msi.isExplicitTracking) {
        // For explicitly tracked plans (new or in-progress): only bill installments not already paid
        // prior to this cycle, so "Ya en curso" plans never fabricate past unpaid debt.
        shouldIncludeInCycle = !msi.isSettled && installmentNumber > msi.paidCount;
      } else {
        // Legacy MSI transaction without explicit msiPaidMonths
        shouldIncludeInCycle = !tx.msiSettled;
      }

      if (shouldIncludeInCycle) {
        const monthlyAmount = getMsiInstallmentAmount(
          tx.amount,
          msi.totalMonths,
          installmentNumber
        );
        msiInstallments.push({
          transaction: tx,
          monthlyAmount,
          installmentNumber,
          totalInstallments: msi.totalMonths,
          remainingInstallmentsFromHere: msi.totalMonths - diff,
          paidCount: msi.paidCount,
          startCycleKey: msi.startCycleKey,
        });
      }
    } else {
      const txCycleKey = getCycleKeyForDate(parseISODate(tx.date), card.cutoffDay);
      if (txCycleKey === cycleKey) {
        regularTransactions.push(tx);
      }
    }
  }

  regularTransactions.sort((a, b) => b.date.localeCompare(a.date));
  msiInstallments.sort((a, b) => b.monthlyAmount - a.monthlyAmount);

  const linkedServices: CycleLinkedService[] = [];
  const matchedTxIds = new Set<string>();
  const shouldIncludeRecurringServices = isOpen || isLastClosed;

  for (const sub of cardSubscriptions) {
    if (!sub.active) continue;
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

  // If this closed cycle was archived with an immutable snapshot, respect its tracked values
  // when computing live trackedTotal only if no current data exists; otherwise live tracked is exact.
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
    status = statement?.status === 'paid' ? 'paid' : 'empty';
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

function formatProjectionMonthLabel(cycleKey: string, includeYear: boolean): string {
  const [year, month] = cycleKey.split('-').map(Number);
  const d = new Date(year, (month || 1) - 1, 1);
  const shortMonth = d
    .toLocaleDateString('es-MX', { month: 'short' })
    .replace(/\./g, '')
    .trim();
  const cap = shortMonth.charAt(0).toUpperCase() + shortMonth.slice(1);
  return includeYear ? `${cap} '${String(year).slice(-2)}` : cap;
}

/**
 * Single source of truth computing the complete real banking state for every credit card:
 * - Last closed statement ("Pago para no generar intereses")
 * - Open cycle spend (regular expenses + linked subscriptions/fixed budgets, anti-duplicated)
 * - Active & settled MSI plans (supporting new & in-progress MSI with exact rounding)
 * - 6-month MSI commitment projection
 * - Total real accumulated debt & real available credit (only unpaid MSI blocks credit)
 * - Monthly billing cycle history sorted newest -> oldest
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

    // Resolve all MSI plans for this card once
    const resolvedMsiMap = new Map<string, ResolvedMsiState>();
    for (const tx of cardTransactions) {
      const resolved = resolveMsiPlanState(tx, card, lastClosedCycleKey, statementMap);
      if (resolved) resolvedMsiMap.set(tx.id, resolved);
    }

    const cycleKeySet = new Set<string>([openCycleKey, lastClosedCycleKey]);
    for (let i = 1; i <= 5; i++) {
      cycleKeySet.add(shiftMonthKey(openCycleKey, -i));
    }

    const minAllowedCycle = shiftMonthKey(openCycleKey, -24);
    for (const stmt of cardStatementList) {
      if (stmt.cycleKey <= openCycleKey && stmt.cycleKey >= minAllowedCycle) {
        cycleKeySet.add(stmt.cycleKey);
      }
    }
    for (const tx of cardTransactions) {
      if (tx.isMsi) continue;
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
        resolvedMsiMap,
        cardSubscriptions,
        cardFixedBudgets,
        statementMap,
        usdToMxnRate,
        today
      )
    );

    const openCycle = history.find((h) => h.isOpen)!;
    const lastClosedCycle = history.find((h) => h.isLastClosed)!;

    // Track pending closed cycle keys so we never double-count closed-cycle MSI installments
    let unpaidClosedBalance = 0;
    const pendingClosedKeys = new Set<string>();
    const countedClosedKeys = new Set<string>();
    for (const cycle of history) {
      if (!cycle.isOpen && cycle.status === 'pending') {
        unpaidClosedBalance += cycle.remainingToPay;
        pendingClosedKeys.add(cycle.cycleKey);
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
        if (rem > 0) pendingClosedKeys.add(stmt.cycleKey);
      }
    }
    unpaidClosedBalance = roundMoney(unpaidClosedBalance);

    // Build active & settled MSI plan lists and compute exact remaining MSI credit block
    const activeMsiPlans: ActiveCardMsiPlan[] = [];
    const settledMsiPlans: Transaction[] = [];
    let remainingMsiBalance = 0;
    let totalActiveMsiRemaining = 0;

    for (const msi of resolvedMsiMap.values()) {
      if (msi.isSettled) {
        settledMsiPlans.push(msi.transaction);
        continue;
      }

      totalActiveMsiRemaining += msi.remainingBalance;

      // Sum only unpaid installments NOT already counted inside unpaidClosedBalance
      let unbilledRemainingForDebt = 0;
      for (let k = msi.paidCount + 1; k <= msi.totalMonths; k++) {
        const kCycleKey = shiftMonthKey(msi.startCycleKey, k - 1);
        const alreadyInPendingClosed = kCycleKey < openCycleKey && pendingClosedKeys.has(kCycleKey);
        if (!alreadyInPendingClosed) {
          unbilledRemainingForDebt += getMsiInstallmentAmount(
            msi.transaction.amount,
            msi.totalMonths,
            k
          );
        }
      }
      remainingMsiBalance += unbilledRemainingForDebt;

      const openInstallmentNum = monthsBetweenCycleKeys(msi.startCycleKey, openCycleKey) + 1;
      const isCurrentCyclePaid = msi.paidCount >= openInstallmentNum;
      const currentCycleInstallmentAmount =
        !isCurrentCyclePaid && openInstallmentNum >= 1 && openInstallmentNum <= msi.totalMonths
          ? getMsiInstallmentAmount(msi.transaction.amount, msi.totalMonths, openInstallmentNum)
          : 0;
      const nextInstallmentNumber = Math.min(msi.totalMonths, msi.paidCount + 1);
      const nextInstallmentAmount = getMsiInstallmentAmount(
        msi.transaction.amount,
        msi.totalMonths,
        nextInstallmentNumber
      );
      const nextChargeCycleKey = shiftMonthKey(msi.startCycleKey, nextInstallmentNumber - 1);

      const displayProgressLabel = isCurrentCyclePaid
        ? `${msi.paidCount}/${msi.totalMonths} pagadas`
        : `Mes ${nextInstallmentNumber} de ${msi.totalMonths}`;

      activeMsiPlans.push({
        transaction: msi.transaction,
        startCycleKey: msi.startCycleKey,
        paidCount: msi.paidCount,
        totalInstallments: msi.totalMonths,
        remainingInstallments: msi.remainingInstallments,
        remainingBalance: msi.remainingBalance,
        currentCycleInstallmentAmount,
        nextInstallmentAmount,
        nextInstallmentNumber,
        nextChargeCycleKey,
        isCurrentCyclePaid,
        displayProgressLabel,
      });
    }

    activeMsiPlans.sort((a, b) => b.nextInstallmentAmount - a.nextInstallmentAmount);
    settledMsiPlans.sort((a, b) => b.date.localeCompare(a.date));
    remainingMsiBalance = roundMoney(remainingMsiBalance);
    totalActiveMsiRemaining = roundMoney(totalActiveMsiRemaining);

    // 6-month MSI commitment projection starting at openCycleKey
    const openYear = openCycleKey.slice(0, 4);
    const msiProjection6m: MsiProjectionMonth[] = [];
    for (let offset = 0; offset < 6; offset++) {
      const projKey = shiftMonthKey(openCycleKey, offset);
      let amount = 0;
      let activePlans = 0;
      for (const msi of resolvedMsiMap.values()) {
        if (msi.isSettled) continue;
        const k = monthsBetweenCycleKeys(msi.startCycleKey, projKey) + 1;
        if (k > msi.paidCount && k >= 1 && k <= msi.totalMonths) {
          amount += getMsiInstallmentAmount(msi.transaction.amount, msi.totalMonths, k);
          activePlans += 1;
        }
      }
      msiProjection6m.push({
        cycleKey: projKey,
        label: formatProjectionMonthLabel(projKey, projKey.slice(0, 4) !== openYear),
        amount: roundMoney(amount),
        activePlans,
      });
    }

    // Open cycle spend excluding MSI (MSI from open cycle onward is in remainingMsiBalance)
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
      totalActiveMsiRemaining,
      openCycleMsiDue: openCycle.trackedMsiDue,
      activeMsiPlans,
      settledMsiPlans,
      msiProjection6m,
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

/**
 * Computes the user's real free monthly margin after debit expenses, fixed budgets,
 * active subscriptions, and pending credit card statement payments.
 * Returns 0 if no income is registered in `monthKey`.
 */
export function computeMonthlyAvailableIncome(
  transactions: Transaction[],
  subscriptions: Subscription[],
  budgetItems: BudgetItem[],
  bankingSummaries: CardBankingSummary[],
  usdToMxnRate: number = FALLBACK_USD_MXN_RATE,
  monthKey: string = getMonthKey(new Date())
): number {
  let monthlyIncome = 0;
  let debitExpenses = 0;

  for (const tx of transactions) {
    if (getMonthKey(tx.date) !== monthKey) continue;
    if (tx.type === 'income') {
      monthlyIncome += tx.amount;
    } else if (tx.paymentMethodId === 'debit') {
      debitExpenses += tx.amount;
    }
  }

  if (monthlyIncome <= 0) return 0;

  const fixedBudgetsTotal = budgetItems
    .filter((b) => b.type === 'fixed')
    .reduce((sum, b) => sum + b.limit, 0);

  const activeSubsTotal = subscriptions
    .filter((s) => s.active)
    .reduce((sum, s) => sum + getSubscriptionMonthlyAmount(s, usdToMxnRate), 0);

  const totalPendingCards = bankingSummaries.reduce((sum, b) => sum + b.unpaidClosedBalance, 0);

  return Math.max(
    0,
    roundMoney(monthlyIncome - debitExpenses - (fixedBudgetsTotal + activeSubsTotal) - totalPendingCards)
  );
}

export interface OptionalBureauAdvice {
  currentUtilizationPct: number;
  targetUtilizationPct: number;
  suggestedPrepay: number;
  monthlyAvailableIncome: number;
}

/**
 * Strictly income-conditioned optional credit utilization tip:
 * Only returns advice when utilization > 30% AND the user has sufficient real monthly
 * available income to prepay down to 20% comfortably. Returns `null` otherwise.
 */
export function computeOptionalBureauAdvice(
  cardSummary: CardBankingSummary,
  monthlyAvailableIncome: number
): OptionalBureauAdvice | null {
  if (cardSummary.card.limit <= 0) return null;
  if (cardSummary.utilizationPercent <= 30) return null;

  const targetDebt = cardSummary.card.limit * 0.2;
  const suggestedPrepay = roundMoney(cardSummary.totalAccumulatedDebt - targetDebt);
  if (suggestedPrepay <= 0) return null;

  if (!Number.isFinite(monthlyAvailableIncome) || monthlyAvailableIncome < suggestedPrepay) {
    return null;
  }

  return {
    currentUtilizationPct: Math.round(cardSummary.utilizationPercent),
    targetUtilizationPct: 20,
    suggestedPrepay,
    monthlyAvailableIncome: roundMoney(monthlyAvailableIncome),
  };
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

export type DeferFirstInstallmentTiming = 'this_cycle' | 'next_cycle';

export function nextCycleKey(cycleKey: string): string {
  return shiftMonthKey(cycleKey, 1);
}

export interface ClosedCycleDeferralPreview {
  amountToDefer: number;
  msiMonths: number;
  firstQuota: number;
  lastQuota: number;
  startCycleKey: string;
  previousCycleAmount: number;
  nextCycleAmount: number;
  previousRemainingToPay: number;
  nextRemainingToPay: number;
  nextStatus: CardStatementStatus;
  futureInstallmentsCount: number;
  futureInstallmentsTotal: number;
  firstFutureCycleKey: string;
  statementAction: 'none' | 'upsert';
  nextStatementMode: CardStatementMode;
  nextStatementAmount: number;
  initialPaidMonths: number;
}

/**
 * Pure, single-source-of-truth math for deferring a closed cycle balance or expense to MSI
 * without double-counting debt in `totalAccumulatedDebt` or `availableCredit`.
 */
export function computeClosedCycleMsiDeferral(params: {
  cycleKey: string;
  currentCycleAmount: number;
  paidAmount: number;
  existingStatement: CardStatement | null;
  amountToDefer: number;
  msiMonths: number;
  firstInstallmentTiming: DeferFirstInstallmentTiming;
  hasExistingTransaction: boolean;
}): ClosedCycleDeferralPreview {
  const cleanMonths = Math.min(MSI_MAX_MONTHS, Math.max(MSI_MIN_MONTHS, Math.round(params.msiMonths)));
  const cleanAmount = roundMoney(Math.max(0, params.amountToDefer));
  const previousCycleAmount = roundMoney(Math.max(0, params.currentCycleAmount));
  const paidAmount = roundMoney(Math.max(0, params.paidAmount));
  const previousRemainingToPay = roundMoney(Math.max(0, previousCycleAmount - paidAmount));

  const firstQuota = getMsiInstallmentAmount(cleanAmount, cleanMonths, 1);
  const lastQuota = getMsiInstallmentAmount(cleanAmount, cleanMonths, cleanMonths);
  const followingCycleKey = nextCycleKey(params.cycleKey);
  const startCycleKey =
    params.firstInstallmentTiming === 'this_cycle' ? params.cycleKey : followingCycleKey;

  const nextCycleAmount =
    params.firstInstallmentTiming === 'this_cycle'
      ? roundMoney(Math.max(0, previousCycleAmount - cleanAmount + firstQuota))
      : roundMoney(Math.max(0, previousCycleAmount - cleanAmount));

  const nextRemainingToPay = roundMoney(Math.max(0, nextCycleAmount - paidAmount));
  const isAutoPaid = nextCycleAmount <= 0.005 || nextRemainingToPay <= 0.005;
  const nextStatus: CardStatementStatus = isAutoPaid ? 'paid' : 'pending';
  const initialPaidMonths =
    params.firstInstallmentTiming === 'this_cycle' && isAutoPaid ? 1 : 0;

  let statementAction: 'none' | 'upsert';
  let nextStatementMode: CardStatementMode;
  let nextStatementAmount: number;

  if (params.existingStatement) {
    if (params.existingStatement.mode === 'override') {
      statementAction = 'upsert';
      nextStatementMode = 'override';
      nextStatementAmount = nextCycleAmount;
    } else if (params.hasExistingTransaction) {
      // `mode === 'add'`: converting the existing transaction automatically reduces `trackedTotal`
      // by `cleanAmount - (this_cycle ? firstQuota : 0)`, so keep the add-on delta intact and
      // only update status (e.g., auto-mark paid if effective cycle dropped to <= paidAmount).
      statementAction = 'upsert';
      nextStatementMode = 'add';
      nextStatementAmount = params.existingStatement.statementAmount;
    } else {
      // Free-amount deferral on an `add` statement: switch to `override` with exact `nextCycleAmount`
      // so the newly created MSI's installment #1 is not added on top of tracked regular expenses.
      statementAction = 'upsert';
      nextStatementMode = 'override';
      nextStatementAmount = nextCycleAmount;
    }
  } else if (params.hasExistingTransaction) {
    // No manual statement: converting the existing transaction lets `cardBilling.ts` recalculate automatically.
    statementAction = 'none';
    nextStatementMode = 'override';
    nextStatementAmount = nextCycleAmount;
  } else {
    // Free-amount deferral on a Money-calculated cycle: persist adjusted override statement.
    statementAction = 'upsert';
    nextStatementMode = 'override';
    nextStatementAmount = nextCycleAmount;
  }

  const futureInstallmentsCount =
    params.firstInstallmentTiming === 'this_cycle' ? cleanMonths - 1 : cleanMonths;
  const futureInstallmentsTotal =
    params.firstInstallmentTiming === 'this_cycle'
      ? sumMsiInstallmentsRange(cleanAmount, cleanMonths, 2, cleanMonths)
      : cleanAmount;

  return {
    amountToDefer: cleanAmount,
    msiMonths: cleanMonths,
    firstQuota,
    lastQuota,
    startCycleKey,
    previousCycleAmount,
    nextCycleAmount,
    previousRemainingToPay,
    nextRemainingToPay,
    nextStatus,
    futureInstallmentsCount,
    futureInstallmentsTotal,
    firstFutureCycleKey: followingCycleKey,
    statementAction,
    nextStatementMode,
    nextStatementAmount,
    initialPaidMonths,
  };
}

