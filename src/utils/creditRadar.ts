import { FALLBACK_USD_MXN_RATE } from '../lib/exchangeRate';
import type { CreditCard, Subscription, Transaction } from '../types/finance';
import { getMonthKey, parseISODate } from './format';

const MS_PER_DAY = 86400000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function clampedDate(year: number, monthIndex: number, day: number): Date {
  const maxDay = daysInMonth(year, monthIndex);
  return new Date(year, monthIndex, Math.min(Math.max(1, day), maxDay));
}

function diffDays(a: Date, b: Date): number {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / MS_PER_DAY);
}

export function getNextDayOccurrence(dayOfMonth: number, ref: Date = new Date()): Date {
  const today = startOfDay(ref);
  const thisMonth = clampedDate(today.getFullYear(), today.getMonth(), dayOfMonth);
  if (thisMonth >= today) return thisMonth;
  return clampedDate(today.getFullYear(), today.getMonth() + 1, dayOfMonth);
}

export function getLastDayOccurrence(dayOfMonth: number, ref: Date = new Date()): Date {
  const today = startOfDay(ref);
  const thisMonth = clampedDate(today.getFullYear(), today.getMonth(), dayOfMonth);
  if (thisMonth <= today) return thisMonth;
  return clampedDate(today.getFullYear(), today.getMonth() - 1, dayOfMonth);
}

export function getSubscriptionAmountInMxn(
  sub: Subscription,
  usdToMxnRate: number = FALLBACK_USD_MXN_RATE
): number {
  return sub.currency === 'USD' ? sub.amount * usdToMxnRate : sub.amount;
}

export function getSubscriptionGrossMonthlyMxn(
  sub: Subscription,
  usdToMxnRate: number = FALLBACK_USD_MXN_RATE
): number {
  if (!sub.active) return 0;
  const mxnAmount = getSubscriptionAmountInMxn(sub, usdToMxnRate);
  return sub.cycle === 'annual' ? mxnAmount / 12 : mxnAmount;
}

/**
 * Returns the user's real net monthly MXN cost for a subscription,
 * accounting for USD -> MXN conversion, annual amortization, and shared split count.
 */
export function getSubscriptionMonthlyAmount(
  sub: Subscription,
  usdToMxnRate: number = FALLBACK_USD_MXN_RATE
): number {
  const gross = getSubscriptionGrossMonthlyMxn(sub, usdToMxnRate);
  if (gross <= 0) return 0;
  const people = sub.isShared && sub.splitCount && sub.splitCount > 1 ? sub.splitCount : 1;
  return gross / people;
}

export function getDaysUntilTrialEnd(
  sub: Subscription,
  ref: Date = new Date()
): number | null {
  if (!sub.isTrial || !sub.trialEndDate) return null;
  const end = parseISODate(sub.trialEndDate);
  return diffDays(end, startOfDay(ref));
}

export interface ExpiringTrialItem {
  subscription: Subscription;
  trialEndDate: Date;
  daysLeft: number;
}

export function getExpiringTrials(
  subscriptions: Subscription[],
  withinDays = 14,
  ref: Date = new Date()
): ExpiringTrialItem[] {
  const results: ExpiringTrialItem[] = [];
  for (const sub of subscriptions) {
    if (!sub.active || !sub.isTrial || !sub.trialEndDate) continue;
    const daysLeft = getDaysUntilTrialEnd(sub, ref);
    if (daysLeft === null || daysLeft > withinDays) continue;
    results.push({
      subscription: sub,
      trialEndDate: parseISODate(sub.trialEndDate),
      daysLeft,
    });
  }
  return results.sort((a, b) => a.daysLeft - b.daysLeft);
}

export interface UpcomingSubscriptionCharge {
  subscription: Subscription;
  nextChargeDate: Date;
  daysUntilCharge: number;
  monthlyEquivalent: number;
  grossAmountMxn: number;
}

export function getSubscriptionSchedule(
  subscriptions: Subscription[],
  usdToMxnRate: number = FALLBACK_USD_MXN_RATE,
  ref: Date = new Date()
): UpcomingSubscriptionCharge[] {
  const today = startOfDay(ref);
  return subscriptions
    .filter((s) => s.active)
    .map((subscription) => {
      const nextChargeDate = getNextDayOccurrence(subscription.billingDay, today);
      const daysUntilCharge = diffDays(nextChargeDate, today);
      return {
        subscription,
        nextChargeDate,
        daysUntilCharge,
        monthlyEquivalent: getSubscriptionMonthlyAmount(subscription, usdToMxnRate),
        grossAmountMxn: getSubscriptionAmountInMxn(subscription, usdToMxnRate),
      };
    })
    .sort((a, b) => a.daysUntilCharge - b.daysUntilCharge);
}

export function getUpcomingSubscriptionsThisWeek(
  subscriptions: Subscription[],
  usdToMxnRate: number = FALLBACK_USD_MXN_RATE,
  ref: Date = new Date()
): UpcomingSubscriptionCharge[] {
  return getSubscriptionSchedule(subscriptions, usdToMxnRate, ref).filter(
    (item) => item.daysUntilCharge <= 7
  );
}

export interface ActiveMsiItem {
  transaction: Transaction;
  card: CreditCard | undefined;
  monthlyAmount: number;
  currentInstallment: number;
  totalInstallments: number;
  remainingInstallments: number;
  remainingBalance: number;
}

export function getActiveMsiForMonth(
  transactions: Transaction[],
  cards: CreditCard[],
  targetMonthKey: string
): ActiveMsiItem[] {
  const [targetY, targetM] = targetMonthKey.split('-').map(Number);
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const items: ActiveMsiItem[] = [];

  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.isMsi || !tx.msiMonths || tx.msiMonths < 2) continue;
    if (tx.msiSettled === true) continue;
    const totalMonths = Math.min(48, Math.max(2, Math.round(tx.msiMonths)));
    const paidCount =
      typeof tx.msiPaidMonths === 'number' && Number.isFinite(tx.msiPaidMonths)
        ? Math.min(totalMonths, Math.max(0, Math.round(tx.msiPaidMonths)))
        : null;
    if (paidCount !== null && paidCount >= totalMonths) continue;

    let monthDiff: number;
    if (tx.msiStartCycleKey && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(tx.msiStartCycleKey)) {
      const [sy, sm] = tx.msiStartCycleKey.split('-').map(Number);
      monthDiff = (targetY - sy) * 12 + (targetM - sm);
    } else {
      const txDate = parseISODate(tx.date);
      monthDiff = (targetY - txDate.getFullYear()) * 12 + (targetM - (txDate.getMonth() + 1));
    }

    const currentInstallment = monthDiff + 1;
    if (monthDiff >= 0 && monthDiff < totalMonths) {
      if (paidCount !== null && currentInstallment <= paidCount) continue;
      const base = Math.floor((tx.amount / totalMonths) * 100) / 100;
      const monthlyAmount =
        currentInstallment >= totalMonths
          ? Math.round((tx.amount - base * (totalMonths - 1)) * 100) / 100
          : base;
      const effectivePaid = paidCount ?? monthDiff;
      const remainingInstallments = Math.max(0, totalMonths - effectivePaid);
      const remainingBalance =
        Math.round(
          (tx.amount - base * Math.min(effectivePaid, totalMonths - 1)) * 100
        ) / 100;
      items.push({
        transaction: tx,
        card: cardMap.get(tx.paymentMethodId),
        monthlyAmount,
        currentInstallment,
        totalInstallments: totalMonths,
        remainingInstallments,
        remainingBalance: Math.max(0, remainingBalance),
      });
    }
  }

  return items.sort((a, b) => b.monthlyAmount - a.monthlyAmount);
}

export interface CardRadarMetrics {
  card: CreditCard;
  nextCutoffDate: Date;
  nextPaymentDate: Date;
  daysUntilCutoff: number;
  daysSinceCutoff: number;
  daysUntilPayment: number;
  financingDaysIfBoughtToday: number;
  currentCycleSpend: number;
  monthlyMsiDue: number;
  monthlySubscriptionsDue: number;
  totalDueThisMonth: number;
  remainingMsiBalance: number;
  totalUsedCredit: number;
  availableCredit: number;
  utilizationPercent: number;
  isBestCardToday: boolean;
}

export function computeCardRadar(
  cards: CreditCard[],
  transactions: Transaction[],
  subscriptions: Subscription[] = [],
  usdToMxnRate: number = FALLBACK_USD_MXN_RATE,
  ref: Date = new Date()
): CardRadarMetrics[] {
  const today = startOfDay(ref);
  const currentMonthKey = getMonthKey(today);
  const activeMsi = getActiveMsiForMonth(transactions, cards, currentMonthKey);

  const metrics: CardRadarMetrics[] = cards.map((card) => {
    const nextCutoffDate = getNextDayOccurrence(card.cutoffDay, today);
    const lastCutoffDate = getLastDayOccurrence(card.cutoffDay, today);
    const nextPaymentDate = getNextDayOccurrence(card.paymentDueDay, today);

    const daysUntilCutoff = diffDays(nextCutoffDate, today);
    const daysSinceCutoff = diffDays(today, lastCutoffDate);
    const daysUntilPayment = diffDays(nextPaymentDate, today);

    const purchaseCutoff =
      daysUntilCutoff === 0
        ? clampedDate(today.getFullYear(), today.getMonth() + 1, card.cutoffDay)
        : nextCutoffDate;

    let purchasePaymentDue = clampedDate(
      purchaseCutoff.getFullYear(),
      purchaseCutoff.getMonth(),
      card.paymentDueDay
    );
    if (purchasePaymentDue <= purchaseCutoff) {
      purchasePaymentDue = clampedDate(
        purchaseCutoff.getFullYear(),
        purchaseCutoff.getMonth() + 1,
        card.paymentDueDay
      );
    }

    const financingDaysIfBoughtToday = diffDays(purchasePaymentDue, today);

    const currentCycleSpend = transactions
      .filter(
        (tx) =>
          tx.type === 'expense' &&
          tx.paymentMethodId === card.id &&
          !tx.isMsi &&
          getMonthKey(tx.date) === currentMonthKey
      )
      .reduce((sum, tx) => sum + tx.amount, 0);

    const cardMsi = activeMsi.filter((item) => item.transaction.paymentMethodId === card.id);
    const monthlyMsiDue = cardMsi.reduce((sum, item) => sum + item.monthlyAmount, 0);
    const remainingMsiBalance = cardMsi.reduce((sum, item) => sum + item.remainingBalance, 0);

    const monthlySubscriptionsDue = subscriptions
      .filter((s) => s.active && s.paymentMethodId === card.id)
      .reduce((sum, s) => sum + getSubscriptionMonthlyAmount(s, usdToMxnRate), 0);

    const totalDueThisMonth = currentCycleSpend + monthlyMsiDue + monthlySubscriptionsDue;
    const totalUsedCredit = currentCycleSpend + remainingMsiBalance + monthlySubscriptionsDue;
    const availableCredit = Math.max(0, card.limit - totalUsedCredit);
    const utilizationPercent =
      card.limit > 0 ? Math.min(100, (totalUsedCredit / card.limit) * 100) : 0;

    return {
      card,
      nextCutoffDate,
      nextPaymentDate,
      daysUntilCutoff,
      daysSinceCutoff,
      daysUntilPayment,
      financingDaysIfBoughtToday,
      currentCycleSpend,
      monthlyMsiDue,
      monthlySubscriptionsDue,
      totalDueThisMonth,
      remainingMsiBalance,
      totalUsedCredit,
      availableCredit,
      utilizationPercent,
      isBestCardToday: false,
    };
  });

  if (metrics.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < metrics.length; i++) {
      if (
        metrics[i].financingDaysIfBoughtToday > metrics[bestIdx].financingDaysIfBoughtToday ||
        (metrics[i].financingDaysIfBoughtToday === metrics[bestIdx].financingDaysIfBoughtToday &&
          metrics[i].availableCredit > metrics[bestIdx].availableCredit)
      ) {
        bestIdx = i;
      }
    }
    metrics[bestIdx].isBestCardToday = true;
  }

  return metrics;
}

export interface MonthlySummary {
  monthKey: string;
  totalIncome: number;
  totalExpenses: number;
  availableBalance: number;
  expensesByCategory: Record<string, number>;
}

export function computeMonthlySummary(
  transactions: Transaction[],
  cards: CreditCard[],
  monthKey: string
): MonthlySummary {
  const expensesByCategory: Record<string, number> = {};

  let totalIncome = 0;
  let totalExpenses = 0;

  for (const tx of transactions) {
    if (getMonthKey(tx.date) !== monthKey) continue;
    if (tx.type === 'income') {
      totalIncome += tx.amount;
    } else if (!tx.isMsi) {
      totalExpenses += tx.amount;
      expensesByCategory[tx.category] = (expensesByCategory[tx.category] ?? 0) + tx.amount;
    }
  }

  const activeMsi = getActiveMsiForMonth(transactions, cards, monthKey);
  for (const item of activeMsi) {
    totalExpenses += item.monthlyAmount;
    const cat = item.transaction.category;
    expensesByCategory[cat] = (expensesByCategory[cat] ?? 0) + item.monthlyAmount;
  }

  return {
    monthKey,
    totalIncome,
    totalExpenses,
    availableBalance: totalIncome - totalExpenses,
    expensesByCategory,
  };
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface MonthlyCashFlow {
  monthKey: string;
  totalIncome: number;
  cashPaidOut: number;
  creditChargedThisMonth: number;
  realAccountBalance: number;
}

export function summarizeTransactionsCashFlow(
  transactions: Transaction[]
): Omit<MonthlyCashFlow, 'monthKey'> {
  let totalIncome = 0;
  let cashPaidOut = 0;
  let creditChargedThisMonth = 0;

  for (const tx of transactions) {
    if (tx.type === 'income') {
      totalIncome += tx.amount;
    } else if (tx.paymentMethodId === 'debit') {
      cashPaidOut += tx.amount;
    } else {
      creditChargedThisMonth += tx.amount;
    }
  }

  const cleanIncome = roundMoney(totalIncome);
  const cleanPaidOut = roundMoney(cashPaidOut);
  const cleanCreditCharged = roundMoney(creditChargedThisMonth);

  return {
    totalIncome: cleanIncome,
    cashPaidOut: cleanPaidOut,
    creditChargedThisMonth: cleanCreditCharged,
    realAccountBalance: roundMoney(cleanIncome - cleanPaidOut),
  };
}

/**
 * Pure real cash-flow helper: only debit/cash expenses and credit-card payments (`paymentMethodId === 'debit'`)
 * reduce the user's real money in account; credit-card purchases are tracked informatively until paid.
 */
export function computeMonthlyCashFlow(
  transactions: Transaction[],
  monthKey: string
): MonthlyCashFlow {
  const monthTransactions = transactions.filter((tx) => getMonthKey(tx.date) === monthKey);
  return {
    monthKey,
    ...summarizeTransactionsCashFlow(monthTransactions),
  };
}

