import type { CardStatement, CreditCard, Transaction } from '../types/finance';
import { clampedDate } from './creditRadar';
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

export type BillingCycleDisplayStatus = 'open' | 'pending' | 'paid' | 'empty';

export interface CardBillingCycleSummary {
  card: CreditCard;
  cycleKey: string;
  dates: BillingCycleDates;
  isOpen: boolean;
  isLastClosed: boolean;
  regularTransactions: Transaction[];
  msiInstallments: CycleMsiInstallment[];
  trackedRegularSpend: number;
  trackedMsiDue: number;
  trackedTotal: number;
  statement: CardStatement | null;
  /** Final official amount for this cycle (combining tracked spend & statement mode). */
  cycleAmount: number;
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
  /** Non-MSI expenses (and any manual adjustment) accumulated in the currently open cycle. */
  openCycleAccumulated: number;
  /** Remaining MSI principal starting from the current open cycle onward (no double counting with closed statements). */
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

function buildCycleSummary(
  card: CreditCard,
  cycleKey: string,
  openCycleKey: string,
  lastClosedCycleKey: string,
  cardTransactions: Transaction[],
  statementMap: Map<string, CardStatement>,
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

  const trackedRegularSpend = roundMoney(
    regularTransactions.reduce((sum, tx) => sum + tx.amount, 0)
  );
  const trackedMsiDue = roundMoney(
    msiInstallments.reduce((sum, item) => sum + item.monthlyAmount, 0)
  );
  const trackedTotal = roundMoney(trackedRegularSpend + trackedMsiDue);

  let cycleAmount = trackedTotal;
  if (statement) {
    if (statement.mode === 'override') {
      cycleAmount = roundMoney(statement.statementAmount);
    } else {
      cycleAmount = roundMoney(trackedTotal + statement.statementAmount);
    }
  }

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
    // Most recent closed cycle without manual confirmation is pending payment
    status = 'pending';
    remainingToPay = cycleAmount;
  } else {
    // Older cycles without an explicit pending manual statement default to settled
    // so historical expenses do not create phantom overdue debt.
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
    trackedRegularSpend,
    trackedMsiDue,
    trackedTotal,
    statement,
    cycleAmount,
    paidAmount,
    remainingToPay,
    status,
    daysUntilDue: diffDays(dates.dueDate, today),
    daysUntilCutoff: diffDays(dates.cutoffDate, today),
  };
}

/**
 * Computes the complete real banking state for every credit card, including:
 * - Last closed statement ("Pago para no generar intereses")
 * - Open cycle spend (after last cutoff)
 * - Remaining MSI balance (from open cycle onward, without double counting closed cycles)
 * - Total accumulated debt & real available credit
 * - Monthly billing cycle history sorted newest -> oldest
 */
export function computeAllCardBanking(
  cards: CreditCard[],
  transactions: Transaction[],
  cardStatements: CardStatement[],
  ref: Date = new Date()
): CardBankingSummary[] {
  const today = startOfDay(ref);

  const results: CardBankingSummary[] = cards.map((card) => {
    const { openCycleKey, lastClosedCycleKey } = getCurrentAndLastClosedCycleKeys(card, today);
    const cardTransactions = transactions.filter(
      (tx) => tx.type === 'expense' && tx.paymentMethodId === card.id
    );
    const cardStatementList = cardStatements.filter((s) => s.cardId === card.id);
    const statementMap = new Map(cardStatementList.map((s) => [s.cycleKey, s]));

    // Build set of cycle keys to show in history:
    // Always open cycle + last 4 closed cycles + any cycle with transactions or statements (up to 12 cycles back)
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
        statementMap,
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
    // Also check if there is any pending manual statement older than 12 months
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

    // Remaining MSI balance starting from openCycle onward (so closed installments in unpaidClosedBalance aren't double-counted)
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

    // Open cycle spend excluding MSI (because MSI from open cycle onward is already in remainingMsiBalance)
    let openCycleAccumulated = openCycle.trackedRegularSpend;
    if (openCycle.statement) {
      if (openCycle.statement.mode === 'override') {
        openCycleAccumulated = Math.max(
          0,
          roundMoney(openCycle.statement.statementAmount - openCycle.trackedMsiDue)
        );
      } else {
        openCycleAccumulated = roundMoney(
          openCycle.trackedRegularSpend + openCycle.statement.statementAmount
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

    const daysUntilNextCutoff = diffDays(openCycle.dates.cutoffDate, today);
    const daysSinceLastCutoff = Math.max(0, diffDays(today, lastClosedCycle.dates.cutoffDate));

    // If bought today: if today === cutoffDate, purchase enters openCycle (due on openCycle.dueDate);
    // otherwise also enters openCycle (due on openCycle.dueDate).
    const financingDaysIfBoughtToday = Math.max(0, diffDays(openCycle.dates.dueDate, today));

    return {
      card,
      openCycle,
      lastClosedCycle,
      history,
      unpaidClosedBalance,
      openCycleAccumulated,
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

/**
 * Generates selectable billing cycles for the "Cargar estado de cuenta" modal
 * (open cycle + last 11 closed cycles).
 */
export function getSelectableCyclesForCard(
  card: CreditCard,
  ref: Date = new Date()
): { cycleKey: string; label: string; dates: BillingCycleDates; isOpen: boolean; isLastClosed: boolean }[] {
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
