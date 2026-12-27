import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BANK_CARD_TEMPLATES } from '../data/bankTemplates';
import { createEmptyState, createSeedState } from '../data/seedData';
import { removeCardImage, saveCardImage } from '../lib/cardImages';
import {
  auth,
  db,
  handleFirestoreError,
  isEmbeddedIframe,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import type {
  AppIconVariant,
  BudgetIconKey,
  BudgetItem,
  BudgetsMap,
  BudgetType,
  CardFinish,
  CardNetwork,
  CardStatement,
  CardStatementMode,
  CardStatementSnapshot,
  CardStatementStatus,
  Category,
  ColorSchemePreference,
  CreditCard,
  CurrencyCode,
  CustomCategoryItem,
  FinanceState,
  PriceHistoryEntry,
  SplitMember,
  Subscription,
  SubscriptionCategory,
  SubscriptionCycle,
  Transaction,
} from '../types/finance';
import {
  BUDGET_COLOR_PALETTE,
  CARD_THEMES,
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MSI_MAX_MONTHS,
  MSI_MIN_MONTHS,
} from '../types/finance';
import {
  computeAllCardBanking,
  computeClosedCycleMsiDeferral,
  getBillingCycleDates,
  getCurrentAndLastClosedCycleKeys,
  monthsBetweenCycleKeys,
  resolveMsiPlanState,
  type ClosedCycleDeferralPreview,
  type DeferFirstInstallmentTiming,
} from '../utils/cardBilling';

const PRIVACY_STORAGE_KEY = 'money_privacy_mode';
const SCHEME_STORAGE_KEY = 'money_color_scheme';
const ICON_STORAGE_KEY = 'money_app_icon';
const BUDGET_ITEMS_STORAGE_KEY = 'money_budget_items_v1';
const BUDGET_CARD_LINKS_STORAGE_KEY = 'money_budget_card_links_v1';
const CUSTOM_CATEGORIES_STORAGE_KEY = 'money_custom_categories_v1';
const SUBSCRIPTIONS_STORAGE_KEY = 'money_subscriptions_v1';
const SUBSCRIPTION_META_STORAGE_KEY = 'money_subscription_meta_v1';
const CARD_STATEMENTS_STORAGE_KEY = 'cardStatements';

const VALID_COLORS = Object.keys(CARD_THEMES);
const VALID_NETWORKS: CardNetwork[] = ['visa', 'mastercard', 'amex'];
const VALID_FINISHES: CardFinish[] = ['matte', 'metallic'];
const VALID_SUB_CATEGORIES: SubscriptionCategory[] = ['video', 'music_gaming', 'cloud_ai', 'other'];
const VALID_SUB_CYCLES: SubscriptionCycle[] = ['monthly', 'annual'];
const VALID_CURRENCIES: CurrencyCode[] = ['MXN', 'USD'];
const VALID_BUDGET_ICONS: BudgetIconKey[] = [
  'cart',
  'utensils',
  'car',
  'dumbbell',
  'zap',
  'film',
  'heart',
  'tag',
  'home',
  'plane',
  'paw',
  'gift',
  'graduation',
  'sparkles',
];
const VALID_TEMPLATE_IDS = new Set(BANK_CARD_TEMPLATES.map((t) => t.id));
const CALENDAR_DATE_REGEX = /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

function normalizeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return undefined;
  return trimmed.replace(/^https?:/i, (s) => s.toLowerCase()).slice(0, 500);
}

function loadInitialColorScheme(): ColorSchemePreference {
  try {
    const stored = localStorage.getItem(SCHEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light' || stored === 'light dark') {
      return stored;
    }
  } catch {
    // ignore
  }
  return 'dark';
}

function loadInitialAppIcon(): AppIconVariant {
  try {
    return localStorage.getItem(ICON_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function cleanSingleLine(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function customCategoryDocId(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug ? `cat-${slug}` : `cat-${Date.now().toString(36)}`;
}

function sanitizeBudgetItems(raw: unknown): BudgetItem[] {
  if (!Array.isArray(raw)) return [];
  const items: BudgetItem[] = [];
  const seenCats = new Set<string>();
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const category = cleanSingleLine(obj.category, 40);
    const limit = typeof obj.limit === 'number' && Number.isFinite(obj.limit) ? obj.limit : 0;
    if (!category || limit <= 0) continue;
    const key = category.toLowerCase();
    if (seenCats.has(key)) continue;
    seenCats.add(key);

    const rawId = cleanSingleLine(obj.id, 64).replace(/\//g, '-');
    const id =
      rawId && rawId !== '.' && rawId !== '..'
        ? rawId
        : `budget-${key.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item'}-${items.length + 1}`;
    const color =
      typeof obj.color === 'string' && HEX_COLOR_REGEX.test(obj.color) ? obj.color : undefined;
    const icon = VALID_BUDGET_ICONS.includes(obj.icon as BudgetIconKey)
      ? (obj.icon as BudgetIconKey)
      : undefined;

    const type: BudgetType = obj.type === 'fixed' ? 'fixed' : 'variable';
    const rawDueDay =
      typeof obj.dueDay === 'number' && Number.isFinite(obj.dueDay)
        ? Math.round(obj.dueDay)
        : undefined;
    const dueDay =
      type === 'fixed' && rawDueDay !== undefined && rawDueDay >= 1 && rawDueDay <= 31
        ? rawDueDay
        : undefined;
    const rawPaymentMethodId = cleanSingleLine(obj.paymentMethodId, 64);
    const paymentMethodId =
      type === 'fixed' && rawPaymentMethodId ? rawPaymentMethodId : undefined;

    items.push({
      id,
      category,
      limit: Math.min(100000000, Math.max(1, Math.round(limit * 100) / 100)),
      type,
      ...(dueDay !== undefined ? { dueDay } : {}),
      ...(paymentMethodId ? { paymentMethodId } : {}),
      ...(color ? { color } : {}),
      ...(icon ? { icon } : {}),
    });
  }
  return items;
}

function sanitizeCustomCategories(raw: unknown): CustomCategoryItem[] {
  if (!Array.isArray(raw)) return [];
  const items: CustomCategoryItem[] = [];
  const seen = new Set<string>(EXPENSE_CATEGORIES.map((c) => c.toLowerCase()));
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = cleanSingleLine(obj.name, 40);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const color =
      typeof obj.color === 'string' && HEX_COLOR_REGEX.test(obj.color)
        ? obj.color
        : BUDGET_COLOR_PALETTE[0].hex;
    const icon = VALID_BUDGET_ICONS.includes(obj.icon as BudgetIconKey)
      ? (obj.icon as BudgetIconKey)
      : 'tag';
    items.push({ name, color, icon });
  }
  return items;
}

function migrateLegacyBudgetsMapToItems(rawBudgets: unknown): BudgetItem[] {
  if (!rawBudgets || typeof rawBudgets !== 'object') return [];
  const map = rawBudgets as Record<string, unknown>;
  const items: BudgetItem[] = [];
  for (const [cat, val] of Object.entries(map)) {
    if (cat === 'ownerId' || cat === 'items' || cat === 'customCategories') continue;
    const cleanCat = cleanSingleLine(cat, 40);
    if (cleanCat && typeof val === 'number' && Number.isFinite(val) && val > 0) {
      items.push({
        id: `budget-${cleanCat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || items.length + 1}`,
        category: cleanCat,
        limit: Math.min(100000000, Math.max(0.01, Math.round(val * 100) / 100)),
        type: 'variable',
        color: CATEGORY_COLORS[cleanCat],
      });
    }
  }
  return items;
}

function budgetItemsToLegacyMap(items: BudgetItem[]): BudgetsMap {
  const map: BudgetsMap = {};
  for (const item of items) {
    map[item.category] = item.limit;
  }
  return map;
}

function loadLocalBudgetItems(): BudgetItem[] {
  try {
    const raw = localStorage.getItem(BUDGET_ITEMS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeBudgetItems(JSON.parse(raw));
  } catch {
    return [];
  }
}

function saveLocalBudgetItems(items: BudgetItem[]): void {
  try {
    localStorage.setItem(BUDGET_ITEMS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

function loadLocalCustomCategories(): CustomCategoryItem[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CATEGORIES_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeCustomCategories(JSON.parse(raw));
  } catch {
    return [];
  }
}

function saveLocalCustomCategories(items: CustomCategoryItem[]): void {
  try {
    localStorage.setItem(CUSTOM_CATEGORIES_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

function applyColorSchemeToDocument(scheme: ColorSchemePreference) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) meta.content = scheme;
  const isDark =
    scheme === 'dark' ||
    (scheme === 'light dark' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeMeta) themeMeta.content = isDark ? '#000000' : '#F2F2F7';
}

function applyAppIconToDocument(variant: AppIconVariant) {
  const fav = document.getElementById('app-favicon') as HTMLLinkElement | null;
  const appleIcon = document.getElementById('app-apple-touch-icon') as HTMLLinkElement | null;
  if (fav) fav.href = `/icon-${variant}.svg`;
  if (appleIcon) appleIcon.href = `/icon-${variant}-180.png`;
}

function sanitizeLast4(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const digits = raw.replace(/\D/g, '').slice(-4);
  return digits.length === 4 ? digits : undefined;
}

function sanitizeSplitMembers(raw: unknown): SplitMember[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const members: SplitMember[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = cleanSingleLine(obj.id, 40) || `m-${members.length + 1}`;
    const name = cleanSingleLine(obj.name, 32);
    if (!name) continue;
    const paidMonthKey =
      typeof obj.paidMonthKey === 'string' && /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(obj.paidMonthKey)
        ? obj.paidMonthKey
        : undefined;
    members.push({ id, name, ...(paidMonthKey ? { paidMonthKey } : {}) });
  }
  return members.length > 0 ? members : undefined;
}

function sanitizePriceHistory(raw: unknown): PriceHistoryEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const entries: PriceHistoryEntry[] = [];
  for (const item of raw.slice(-5)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.price !== 'number' ||
      !Number.isFinite(obj.price) ||
      obj.price <= 0 ||
      typeof obj.changedAt !== 'string' ||
      !CALENDAR_DATE_REGEX.test(obj.changedAt)
    ) {
      continue;
    }
    entries.push({
      price: Math.min(100000000, Math.max(0.01, Math.round(obj.price * 100) / 100)),
      currency: obj.currency === 'USD' ? 'USD' : 'MXN',
      changedAt: obj.changedAt,
    });
  }
  return entries.length > 0 ? entries : undefined;
}

function sanitizeSubscriptionObject(raw: Record<string, unknown>, id: string): Subscription {
  const name = cleanSingleLine(raw.name, 50) || 'Suscripción';
  const platformId = cleanSingleLine(raw.platformId, 40) || undefined;
  const planId = cleanSingleLine(raw.planId, 60) || undefined;
  const planName = cleanSingleLine(raw.planName, 60) || undefined;
  const currency = VALID_CURRENCIES.includes(raw.currency as CurrencyCode)
    ? (raw.currency as CurrencyCode)
    : 'MXN';
  const logoSlug =
    typeof raw.logoSlug === 'string' && /^[a-z0-9-]+$/i.test(raw.logoSlug.trim())
      ? raw.logoSlug.trim().toLowerCase().slice(0, 40)
      : undefined;
  const customLogoUrl = normalizeHttpUrl(raw.customLogoUrl);
  const isShared = raw.isShared === true;
  const splitCount =
    isShared && typeof raw.splitCount === 'number' && Number.isFinite(raw.splitCount)
      ? Math.min(10, Math.max(2, Math.round(raw.splitCount)))
      : undefined;
  const splitMembers = isShared ? sanitizeSplitMembers(raw.splitMembers) : undefined;
  const isTrial = raw.isTrial === true;
  const trialEndDate =
    isTrial && typeof raw.trialEndDate === 'string' && CALENDAR_DATE_REGEX.test(raw.trialEndDate)
      ? raw.trialEndDate
      : undefined;
  const priceHistory = sanitizePriceHistory(raw.priceHistory);
  const ignoredCatalogPrice =
    typeof raw.ignoredCatalogPrice === 'number' &&
    Number.isFinite(raw.ignoredCatalogPrice) &&
    raw.ignoredCatalogPrice > 0
      ? Math.min(100000000, Math.max(0.01, Math.round(raw.ignoredCatalogPrice * 100) / 100))
      : undefined;
  const markedForCancel = raw.markedForCancel === true ? true : undefined;
  const createdAt =
    typeof raw.createdAt === 'string' && CALENDAR_DATE_REGEX.test(raw.createdAt)
      ? raw.createdAt
      : undefined;

  return {
    id,
    serviceId: cleanSingleLine(raw.serviceId, 40) || 'custom',
    name,
    category: VALID_SUB_CATEGORIES.includes(raw.category as SubscriptionCategory)
      ? (raw.category as SubscriptionCategory)
      : 'other',
    amount: Math.min(100000000, Math.max(0.01, Math.round((Number(raw.amount) || 1) * 100) / 100)),
    cycle: VALID_SUB_CYCLES.includes(raw.cycle as SubscriptionCycle)
      ? (raw.cycle as SubscriptionCycle)
      : 'monthly',
    billingDay: Math.min(31, Math.max(1, Math.round(Number(raw.billingDay) || 1))),
    paymentMethodId: cleanSingleLine(raw.paymentMethodId, 64) || 'debit',
    color:
      typeof raw.color === 'string' && HEX_COLOR_REGEX.test(raw.color) ? raw.color : '#0A84FF',
    badgeText: cleanSingleLine(raw.badgeText, 6) || name.slice(0, 2).toUpperCase(),
    active: raw.active !== false,
    ...(createdAt ? { createdAt } : {}),
    ...(platformId ? { platformId } : {}),
    ...(planId ? { planId } : {}),
    ...(planName ? { planName } : {}),
    currency,
    ...(logoSlug ? { logoSlug } : {}),
    ...(customLogoUrl ? { customLogoUrl } : {}),
    ...(isShared ? { isShared: true, splitCount: splitCount ?? 2 } : {}),
    ...(splitMembers ? { splitMembers } : {}),
    ...(isTrial && trialEndDate ? { isTrial: true, trialEndDate } : {}),
    ...(priceHistory ? { priceHistory } : {}),
    ...(ignoredCatalogPrice !== undefined ? { ignoredCatalogPrice } : {}),
    ...(markedForCancel ? { markedForCancel: true } : {}),
  };
}

export function validateImportedData(raw: unknown): FinanceState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.transactions) || !Array.isArray(obj.cards)) return null;

  const cards: CreditCard[] = obj.cards
    .filter((c): c is CreditCard => {
      if (!c || typeof c !== 'object') return false;
      const item = c as Record<string, unknown>;
      return (
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        item.name.trim().length > 0 &&
        typeof item.bank === 'string' &&
        item.bank.trim().length > 0 &&
        typeof item.limit === 'number' &&
        Number.isFinite(item.limit) &&
        item.limit > 0 &&
        typeof item.cutoffDay === 'number' &&
        typeof item.paymentDueDay === 'number'
      );
    })
    .map((c) => {
      const last4 = sanitizeLast4(c.last4);
      const bankTemplateId =
        typeof c.bankTemplateId === 'string' && VALID_TEMPLATE_IDS.has(c.bankTemplateId)
          ? c.bankTemplateId
          : undefined;
      const network = VALID_NETWORKS.includes(c.network as CardNetwork) ? c.network : undefined;
      const finish = VALID_FINISHES.includes(c.finish as CardFinish) ? c.finish : undefined;
      const nickname =
        typeof c.nickname === 'string' && c.nickname.trim().length > 0
          ? c.nickname.trim().slice(0, 40)
          : undefined;
      const customGradient =
        typeof c.customGradient === 'string' && c.customGradient.trim().length > 0
          ? c.customGradient.trim().slice(0, 180)
          : undefined;
      const customImageUrl = normalizeHttpUrl(c.customImageUrl);

      return {
        id: c.id.slice(0, 64),
        name: c.name.trim().slice(0, 50),
        bank: c.bank.trim().slice(0, 50),
        color: VALID_COLORS.includes(c.color) ? c.color : 'obsidian',
        limit: Math.min(100000000, Math.max(1, Math.round(c.limit * 100) / 100)),
        cutoffDay: Math.min(31, Math.max(1, Math.round(c.cutoffDay))),
        paymentDueDay: Math.min(31, Math.max(1, Math.round(c.paymentDueDay))),
        ...(bankTemplateId ? { bankTemplateId } : {}),
        ...(last4 ? { last4 } : {}),
        ...(typeof c.hideLast4 === 'boolean' ? { hideLast4: c.hideLast4 } : {}),
        ...(network ? { network } : {}),
        ...(finish ? { finish } : {}),
        ...(customGradient ? { customGradient } : {}),
        ...(nickname ? { nickname } : {}),
        ...(customImageUrl ? { customImageUrl } : {}),
        ...(typeof c.showTextOverlay === 'boolean' ? { showTextOverlay: c.showTextOverlay } : {}),
      };
    });

  const transactions: Transaction[] = obj.transactions
    .filter((t): t is Transaction => {
      if (!t || typeof t !== 'object') return false;
      const item = t as Record<string, unknown>;
      return (
        typeof item.id === 'string' &&
        (item.type === 'expense' || item.type === 'income') &&
        typeof item.amount === 'number' &&
        Number.isFinite(item.amount) &&
        item.amount > 0 &&
        typeof item.description === 'string' &&
        typeof item.category === 'string' &&
        typeof item.date === 'string' &&
        CALENDAR_DATE_REGEX.test(item.date) &&
        typeof item.paymentMethodId === 'string'
      );
    })
    .map((t) => {
      const cleanCat = t.category.trim().slice(0, 40);
      const validCat =
        t.type === 'income'
          ? INCOME_CATEGORIES.includes(cleanCat as (typeof INCOME_CATEGORIES)[number])
            ? cleanCat
            : 'Extra'
          : cleanCat || 'Otros';
      const cleanMsiMonths =
        typeof t.msiMonths === 'number' && Number.isFinite(t.msiMonths)
          ? Math.round(t.msiMonths)
          : undefined;
      const hasValidMsi =
        t.type === 'expense' &&
        t.paymentMethodId !== 'debit' &&
        t.isMsi === true &&
        cleanMsiMonths !== undefined &&
        cleanMsiMonths >= MSI_MIN_MONTHS &&
        cleanMsiMonths <= MSI_MAX_MONTHS;
      const cleanPaidMonths =
        hasValidMsi && typeof t.msiPaidMonths === 'number' && Number.isFinite(t.msiPaidMonths)
          ? Math.min(cleanMsiMonths!, Math.max(0, Math.round(t.msiPaidMonths)))
          : undefined;
      const cleanStartCycleKey =
        hasValidMsi &&
        typeof t.msiStartCycleKey === 'string' &&
        CYCLE_KEY_REGEX.test(t.msiStartCycleKey.trim())
          ? t.msiStartCycleKey.trim()
          : undefined;
      const cleanSettled =
        hasValidMsi && typeof t.msiSettled === 'boolean' ? t.msiSettled : undefined;
      const cleanSubId =
        t.type === 'expense' && typeof t.subscriptionId === 'string'
          ? cleanSingleLine(t.subscriptionId, 64) || undefined
          : undefined;

      return {
        id: t.id.slice(0, 64),
        type: t.type,
        amount: Math.min(100000000, Math.round(t.amount * 100) / 100),
        description: (t.description.trim() || validCat).slice(0, 100),
        category: validCat,
        date: t.date,
        paymentMethodId: t.type === 'income' ? 'debit' : t.paymentMethodId.slice(0, 64),
        ...(cleanSubId ? { subscriptionId: cleanSubId } : {}),
        ...(hasValidMsi
          ? {
              isMsi: true,
              msiMonths: cleanMsiMonths,
              ...(cleanPaidMonths !== undefined ? { msiPaidMonths: cleanPaidMonths } : {}),
              ...(cleanStartCycleKey ? { msiStartCycleKey: cleanStartCycleKey } : {}),
              ...(cleanSettled !== undefined ? { msiSettled: cleanSettled } : {}),
            }
          : {}),
      };
    });

  const subscriptions: Subscription[] = Array.isArray(obj.subscriptions)
    ? obj.subscriptions
        .filter((s): s is Record<string, unknown> => {
          if (!s || typeof s !== 'object') return false;
          const item = s as Record<string, unknown>;
          return (
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            item.name.trim().length > 0 &&
            typeof item.amount === 'number' &&
            Number.isFinite(item.amount) &&
            item.amount > 0
          );
        })
        .map((s) => sanitizeSubscriptionObject(s, String(s.id).slice(0, 64)))
    : [];

  const budgetItems = Array.isArray(obj.budgetItems)
    ? sanitizeBudgetItems(obj.budgetItems)
    : migrateLegacyBudgetsMapToItems(obj.budgets);
  const customCategories = sanitizeCustomCategories(obj.customCategories);
  const cardStatements = sanitizeCardStatements(obj.cardStatements);

  return {
    version: 4,
    transactions,
    cards,
    budgets: budgetItemsToLegacyMap(budgetItems),
    budgetItems,
    customCategories,
    subscriptions,
    cardStatements,
  };
}

const CYCLE_KEY_REGEX = /^[0-9]{4}-(0[1-9]|1[0-2])$/;

export interface CycleMsiAdvanceTarget {
  txId: string;
  currentPaidCount: number;
  installmentNumber: number;
  startCycleKey: string;
}

export interface CardUpsertCreateItem {
  card: Omit<CreditCard, 'id'>;
  statementAmount?: number;
  statementStatus?: CardStatementStatus;
}

export interface CardUpsertUpdateItem {
  existingCard: CreditCard;
  limit: number;
  cutoffDay?: number;
  paymentDueDay?: number;
  statementAmount?: number;
  statementStatus?: CardStatementStatus;
}

export interface DeferClosedCycleToMsiParams {
  cardId: string;
  cycleKey: string;
  amountToDefer: number;
  description: string;
  category: Category;
  msiMonths: number;
  firstInstallmentTiming: DeferFirstInstallmentTiming;
  existingTransactionId?: string;
  currentCycleAmount?: number;
}

export interface DeferClosedCycleUndoPayload {
  cardId: string;
  cycleKey: string;
  createdTransactionId?: string;
  previousTransaction?: Transaction;
  previousStatement: CardStatement | null;
  didModifyStatement: boolean;
}

export interface DeferClosedCycleResult {
  ok: boolean;
  transaction?: Transaction;
  statement?: CardStatement | null;
  preview?: ClosedCycleDeferralPreview;
  undoPayload?: DeferClosedCycleUndoPayload;
}

function sanitizeCardStatementSnapshot(raw: unknown): CardStatementSnapshot | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const trackedExpenses =
    typeof obj.trackedExpenses === 'number' && Number.isFinite(obj.trackedExpenses)
      ? Math.min(100000000, Math.max(0, Math.round(obj.trackedExpenses * 100) / 100))
      : 0;
  const trackedServices =
    typeof obj.trackedServices === 'number' && Number.isFinite(obj.trackedServices)
      ? Math.min(100000000, Math.max(0, Math.round(obj.trackedServices * 100) / 100))
      : 0;
  const trackedMsi =
    typeof obj.trackedMsi === 'number' && Number.isFinite(obj.trackedMsi)
      ? Math.min(100000000, Math.max(0, Math.round(obj.trackedMsi * 100) / 100))
      : 0;

  let msiIdsAdvanced: string[] | undefined;
  if (Array.isArray(obj.msiIdsAdvanced)) {
    const cleanIds: string[] = [];
    const seen = new Set<string>();
    for (const id of obj.msiIdsAdvanced.slice(0, 50)) {
      const cleanId = cleanSingleLine(id, 64);
      if (cleanId && !seen.has(cleanId)) {
        seen.add(cleanId);
        cleanIds.push(cleanId);
      }
    }
    if (cleanIds.length > 0) msiIdsAdvanced = cleanIds;
  }

  return {
    trackedExpenses,
    trackedServices,
    trackedMsi,
    ...(msiIdsAdvanced ? { msiIdsAdvanced } : {}),
  };
}

function sanitizeCardStatements(raw: unknown): CardStatement[] {
  if (!Array.isArray(raw)) return [];
  const items: CardStatement[] = [];
  const seenKeys = new Set<string>();
  for (const entry of raw.slice(0, 500)) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const cardId = cleanSingleLine(obj.cardId, 64);
    const cycleKey =
      typeof obj.cycleKey === 'string' && CYCLE_KEY_REGEX.test(obj.cycleKey.trim())
        ? obj.cycleKey.trim()
        : '';
    const cutoffDate =
      typeof obj.cutoffDate === 'string' && CALENDAR_DATE_REGEX.test(obj.cutoffDate.trim())
        ? obj.cutoffDate.trim()
        : '';
    const dueDate =
      typeof obj.dueDate === 'string' && CALENDAR_DATE_REGEX.test(obj.dueDate.trim())
        ? obj.dueDate.trim()
        : '';
    if (!cardId || !cycleKey || !cutoffDate || !dueDate) continue;

    const dedupeKey = `${cardId}::${cycleKey}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const rawId = cleanSingleLine(obj.id, 128);
    const id = rawId || `stmt-${cardId}-${cycleKey}`;
    const statementAmount =
      typeof obj.statementAmount === 'number' && Number.isFinite(obj.statementAmount)
        ? Math.min(100000000, Math.max(0, Math.round(obj.statementAmount * 100) / 100))
        : 0;
    const paidAmount =
      typeof obj.paidAmount === 'number' && Number.isFinite(obj.paidAmount)
        ? Math.min(100000000, Math.max(0, Math.round(obj.paidAmount * 100) / 100))
        : 0;
    const mode: CardStatementMode = obj.mode === 'add' ? 'add' : 'override';
    const status: CardStatementStatus = obj.status === 'paid' ? 'paid' : 'pending';
    const paidAt =
      typeof obj.paidAt === 'string' && CALENDAR_DATE_REGEX.test(obj.paidAt.trim())
        ? obj.paidAt.trim()
        : undefined;
    const note = cleanSingleLine(obj.note, 140) || undefined;
    const snapshot = sanitizeCardStatementSnapshot(obj.snapshot);

    items.push({
      id,
      cardId,
      cycleKey,
      cutoffDate,
      dueDate,
      statementAmount,
      mode,
      paidAmount,
      status,
      ...(paidAt ? { paidAt } : {}),
      ...(note ? { note } : {}),
      ...(snapshot ? { snapshot } : {}),
    });
  }
  return items;
}

function cardStatementDocId(ownerId: string, cardId: string, cycleKey: string): string {
  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeCard = cardId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `stmt_${safeOwner}_${safeCard}_${cycleKey}`;
}

function serializeCardStatementForFirestore(ownerId: string, stmt: CardStatement) {
  const clean = sanitizeCardStatements([stmt])[0] ?? stmt;
  const docData: Record<string, unknown> = {
    ownerId,
    cardId: clean.cardId,
    cycleKey: clean.cycleKey,
    cutoffDate: clean.cutoffDate,
    dueDate: clean.dueDate,
    statementAmount: clean.statementAmount,
    mode: clean.mode,
    paidAmount: clean.paidAmount,
    status: clean.status,
  };
  if (clean.paidAt) docData.paidAt = clean.paidAt;
  if (clean.note) docData.note = clean.note;
  if (clean.snapshot) {
    docData.snapshot = {
      trackedExpenses: clean.snapshot.trackedExpenses,
      trackedServices: clean.snapshot.trackedServices,
      trackedMsi: clean.snapshot.trackedMsi,
      ...(clean.snapshot.msiIdsAdvanced && clean.snapshot.msiIdsAdvanced.length > 0
        ? { msiIdsAdvanced: clean.snapshot.msiIdsAdvanced }
        : {}),
    };
  }
  return docData;
}

function serializeTransactionForFirestore(ownerId: string, tx: Omit<Transaction, 'id'>) {
  const cleanCat = String(tx.category ?? '').trim().slice(0, 40);
  const validCat =
    tx.type === 'income'
      ? INCOME_CATEGORIES.includes(cleanCat as (typeof INCOME_CATEGORIES)[number])
        ? cleanCat
        : 'Extra'
      : cleanCat || 'Otros';

  const paymentMethodId = tx.type === 'income' ? 'debit' : tx.paymentMethodId.slice(0, 64);
  const cleanMsiMonths =
    typeof tx.msiMonths === 'number' && Number.isFinite(tx.msiMonths)
      ? Math.round(tx.msiMonths)
      : undefined;
  const validMsi =
    tx.type === 'expense' &&
    paymentMethodId !== 'debit' &&
    tx.isMsi === true &&
    cleanMsiMonths !== undefined &&
    cleanMsiMonths >= MSI_MIN_MONTHS &&
    cleanMsiMonths <= MSI_MAX_MONTHS;

  const base: Record<string, unknown> = {
    ownerId,
    type: tx.type,
    amount: Math.min(100000000, Math.max(0.01, Math.round(tx.amount * 100) / 100)),
    description: (tx.description.trim() || validCat).slice(0, 100),
    category: validCat,
    date: tx.date,
    paymentMethodId,
  };

  if (tx.type === 'expense' && tx.subscriptionId) {
    const cleanSubId = cleanSingleLine(tx.subscriptionId, 64);
    if (cleanSubId) base.subscriptionId = cleanSubId;
  }

  if (validMsi && cleanMsiMonths !== undefined) {
    base.isMsi = true;
    base.msiMonths = cleanMsiMonths;
    if (typeof tx.msiPaidMonths === 'number' && Number.isFinite(tx.msiPaidMonths)) {
      base.msiPaidMonths = Math.min(cleanMsiMonths, Math.max(0, Math.round(tx.msiPaidMonths)));
    }
    if (typeof tx.msiStartCycleKey === 'string' && CYCLE_KEY_REGEX.test(tx.msiStartCycleKey.trim())) {
      base.msiStartCycleKey = tx.msiStartCycleKey.trim();
    }
    if (typeof tx.msiSettled === 'boolean') {
      base.msiSettled = tx.msiSettled;
    }
  }

  return base;
}

function serializeCardForFirestore(ownerId: string, card: Omit<CreditCard, 'id'>) {
  const docData: Record<string, unknown> = {
    ownerId,
    name: card.name.trim().slice(0, 50),
    bank: card.bank.trim().slice(0, 50),
    color: VALID_COLORS.includes(card.color) ? card.color : 'obsidian',
    limit: Math.min(100000000, Math.max(1, Math.round(card.limit * 100) / 100)),
    cutoffDay: Math.min(31, Math.max(1, Math.round(card.cutoffDay))),
    paymentDueDay: Math.min(31, Math.max(1, Math.round(card.paymentDueDay))),
  };

  if (card.bankTemplateId && VALID_TEMPLATE_IDS.has(card.bankTemplateId)) {
    docData.bankTemplateId = card.bankTemplateId;
  }
  const cleanLast4 = sanitizeLast4(card.last4);
  if (cleanLast4) docData.last4 = cleanLast4;
  if (typeof card.hideLast4 === 'boolean') docData.hideLast4 = card.hideLast4;
  if (card.network && VALID_NETWORKS.includes(card.network)) docData.network = card.network;
  if (card.finish && VALID_FINISHES.includes(card.finish)) docData.finish = card.finish;
  if (card.customGradient && card.customGradient.trim().length > 0) {
    docData.customGradient = card.customGradient.trim().slice(0, 180);
  }
  if (card.nickname && card.nickname.trim().length > 0) {
    docData.nickname = card.nickname.trim().slice(0, 40);
  }
  const cleanImageUrl = normalizeHttpUrl(card.customImageUrl);
  if (cleanImageUrl) docData.customImageUrl = cleanImageUrl;
  if (typeof card.showTextOverlay === 'boolean') {
    docData.showTextOverlay = card.showTextOverlay;
  }

  return docData;
}

function serializeSubscriptionForFirestore(ownerId: string, sub: Omit<Subscription, 'id'>) {
  const clean = sanitizeSubscriptionObject(sub as unknown as Record<string, unknown>, 'tmp');
  const docData: Record<string, unknown> = {
    ownerId,
    serviceId: (clean.serviceId.trim() || 'custom').slice(0, 40),
    name: clean.name,
    category: clean.category,
    amount: clean.amount,
    cycle: clean.cycle,
    billingDay: clean.billingDay,
    paymentMethodId: clean.paymentMethodId,
    color: clean.color,
    badgeText: clean.badgeText,
    active: clean.active,
    currency: clean.currency ?? 'MXN',
  };

  if (clean.platformId) docData.platformId = clean.platformId;
  if (clean.planId) docData.planId = clean.planId;
  if (clean.planName) docData.planName = clean.planName;
  if (clean.logoSlug) docData.logoSlug = clean.logoSlug;
  if (clean.customLogoUrl) docData.customLogoUrl = clean.customLogoUrl;
  if (clean.isShared) {
    docData.isShared = true;
    docData.splitCount = clean.splitCount ?? 2;
    if (clean.splitMembers && clean.splitMembers.length > 0) {
      docData.splitMembers = clean.splitMembers;
    }
  }
  if (clean.isTrial && clean.trialEndDate) {
    docData.isTrial = true;
    docData.trialEndDate = clean.trialEndDate;
  }
  if (clean.priceHistory && clean.priceHistory.length > 0) {
    docData.priceHistory = clean.priceHistory;
  }
  if (clean.ignoredCatalogPrice !== undefined) {
    docData.ignoredCatalogPrice = clean.ignoredCatalogPrice;
  }
  if (clean.markedForCancel) {
    docData.markedForCancel = true;
  }

  return docData;
}

function serializeBudgetItemForFirestore(item: BudgetItem) {
  const clean = sanitizeBudgetItems([item])[0] ?? item;
  return {
    id: clean.id,
    category: clean.category,
    limit: clean.limit,
    type: clean.type,
    ...(clean.type === 'fixed' && clean.dueDay !== undefined ? { dueDay: clean.dueDay } : {}),
    ...(clean.type === 'fixed' && clean.paymentMethodId
      ? { paymentMethodId: clean.paymentMethodId }
      : {}),
    ...(clean.color ? { color: clean.color } : {}),
    ...(clean.icon ? { icon: clean.icon } : {}),
  };
}

function serializeCustomCategoryForFirestore(cat: CustomCategoryItem) {
  const clean = sanitizeCustomCategories([cat])[0] ?? {
    name: cleanSingleLine(cat.name, 40) || 'Personalizada',
    color: HEX_COLOR_REGEX.test(cat.color) ? cat.color : BUDGET_COLOR_PALETTE[0].hex,
    icon: VALID_BUDGET_ICONS.includes(cat.icon) ? cat.icon : 'tag',
  };
  return {
    name: clean.name,
    color: clean.color,
    icon: clean.icon,
  };
}

function loadLocalSubscriptions(): Subscription[] | null {
  try {
    const raw = localStorage.getItem(SUBSCRIPTIONS_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s, idx) =>
        sanitizeSubscriptionObject(
          s,
          typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `sub-local-${idx + 1}`
        )
      );
  } catch {
    return null;
  }
}

function saveLocalSubscriptions(items: Subscription[]): void {
  try {
    localStorage.setItem(SUBSCRIPTIONS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

function loadLocalBudgetCardLinks(): Record<string, string> {
  try {
    const raw = localStorage.getItem(BUDGET_CARD_LINKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const cleanK = cleanSingleLine(k, 64);
      const cleanV = cleanSingleLine(v, 64);
      if (cleanK && cleanV) out[cleanK] = cleanV;
    }
    return out;
  } catch {
    return {};
  }
}

function saveLocalBudgetCardLinks(map: Record<string, string>): void {
  try {
    localStorage.setItem(BUDGET_CARD_LINKS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function mergeBudgetCardLinks(items: BudgetItem[]): BudgetItem[] {
  const links = loadLocalBudgetCardLinks();
  return items.map((item) => {
    if (item.type !== 'fixed') return item;
    const pm = item.paymentMethodId || links[item.id];
    return pm ? { ...item, paymentMethodId: pm } : item;
  });
}

function syncBudgetCardLinksFromItems(items: BudgetItem[]): void {
  const map: Record<string, string> = {};
  for (const item of items) {
    if (item.type === 'fixed' && item.paymentMethodId) {
      map[item.id] = item.paymentMethodId;
    }
  }
  saveLocalBudgetCardLinks(map);
}

function loadLocalSubscriptionMeta(): Record<string, { createdAt?: string }> {
  try {
    const raw = localStorage.getItem(SUBSCRIPTION_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, { createdAt?: string }> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const createdAt = (v as Record<string, unknown>).createdAt;
      if (typeof createdAt === 'string' && CALENDAR_DATE_REGEX.test(createdAt)) {
        out[k] = { createdAt };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveLocalSubscriptionMeta(map: Record<string, { createdAt?: string }>): void {
  try {
    localStorage.setItem(SUBSCRIPTION_META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function mergeSubscriptionMeta(items: Subscription[]): Subscription[] {
  const meta = loadLocalSubscriptionMeta();
  return items.map((sub) => {
    const createdAt = sub.createdAt ?? meta[sub.id]?.createdAt;
    return createdAt ? { ...sub, createdAt } : sub;
  });
}

function loadLocalCardStatements(): CardStatement[] {
  try {
    const raw = localStorage.getItem(CARD_STATEMENTS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeCardStatements(JSON.parse(raw));
  } catch {
    return [];
  }
}

function saveLocalCardStatements(items: CardStatement[]): void {
  try {
    localStorage.setItem(CARD_STATEMENTS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

function createInitialLocalState(): FinanceState {
  const seed = createSeedState();
  const localBudgets = mergeBudgetCardLinks(loadLocalBudgetItems());
  const localCustomCats = loadLocalCustomCategories();
  const localSubs = loadLocalSubscriptions();
  const localStatements = loadLocalCardStatements();
  return {
    ...seed,
    subscriptions: mergeSubscriptionMeta(localSubs ?? seed.subscriptions),
    budgets: budgetItemsToLegacyMap(localBudgets),
    budgetItems: localBudgets,
    customCategories: localCustomCats,
    cardStatements: localStatements,
  };
}

export function useFinanceStore() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [showOpenInBrowser, setShowOpenInBrowser] = useState<boolean>(() => isEmbeddedIframe());
  const [state, setState] = useState<FinanceState>(() => createInitialLocalState());
  const [cloudReady, setCloudReady] = useState<boolean>(false);

  const [privacyMode, setPrivacyMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PRIVACY_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [colorScheme, setColorSchemeState] = useState<ColorSchemePreference>(loadInitialColorScheme);
  const [appIcon, setAppIconState] = useState<AppIconVariant>(loadInitialAppIcon);

  const latestTransactionsRef = useRef<Transaction[]>(state.transactions);
  latestTransactionsRef.current = state.transactions;

  const latestCardsRef = useRef<CreditCard[]>(state.cards);
  latestCardsRef.current = state.cards;

  const latestBudgetItemsRef = useRef<BudgetItem[]>(state.budgetItems);
  latestBudgetItemsRef.current = state.budgetItems;

  const latestCustomCategoriesRef = useRef<CustomCategoryItem[]>(state.customCategories);
  latestCustomCategoriesRef.current = state.customCategories;

  const latestSubscriptionsRef = useRef<Subscription[]>(state.subscriptions);
  latestSubscriptionsRef.current = state.subscriptions;

  const latestCardStatementsRef = useRef<CardStatement[]>(state.cardStatements);
  latestCardStatementsRef.current = state.cardStatements;

  const migratedStatementsUidRef = useRef<string | null>(null);

  useEffect(() => {
    let unsubTx: Unsubscribe | null = null;
    let unsubCards: Unsubscribe | null = null;
    let unsubBudgetItems: Unsubscribe | null = null;
    let unsubCustomCats: Unsubscribe | null = null;
    let unsubSubs: Unsubscribe | null = null;
    let unsubStatements: Unsubscribe | null = null;

    const cleanupListeners = () => {
      unsubTx?.();
      unsubCards?.();
      unsubBudgetItems?.();
      unsubCustomCats?.();
      unsubSubs?.();
      unsubStatements?.();
      unsubTx = null;
      unsubCards = null;
      unsubBudgetItems = null;
      unsubCustomCats = null;
      unsubSubs = null;
      unsubStatements = null;
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      cleanupListeners();
      setUser(currentUser);
      setAuthLoading(false);

      if (!currentUser) {
        migratedStatementsUidRef.current = null;
        setCloudReady(false);
        setState(createInitialLocalState());
        return;
      }

      setAuthNotice(null);
      setCloudReady(false);

      let loadedTx = false;
      let loadedCards = false;
      let loadedBudgetItems = false;
      let loadedCustomCats = false;
      let loadedSubs = false;
      let loadedStatements = false;
      const markLoaded = () => {
        if (
          loadedTx &&
          loadedCards &&
          loadedBudgetItems &&
          loadedCustomCats &&
          loadedSubs &&
          loadedStatements
        ) {
          setCloudReady(true);
        }
      };

      const txQuery = query(
        collection(db, 'transactions'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubTx = onSnapshot(
        txQuery,
        (snap) => {
          const transactions: Transaction[] = snap.docs.map((d) => {
            const data = d.data();
            const isMsi =
              data.isMsi === true &&
              typeof data.msiMonths === 'number' &&
              Number.isFinite(data.msiMonths) &&
              data.msiMonths >= MSI_MIN_MONTHS &&
              data.msiMonths <= MSI_MAX_MONTHS;
            const msiMonths = isMsi ? Math.round(data.msiMonths) : undefined;
            const msiPaidMonths =
              isMsi &&
              msiMonths !== undefined &&
              typeof data.msiPaidMonths === 'number' &&
              Number.isFinite(data.msiPaidMonths)
                ? Math.min(msiMonths, Math.max(0, Math.round(data.msiPaidMonths)))
                : undefined;
            const msiStartCycleKey =
              isMsi &&
              typeof data.msiStartCycleKey === 'string' &&
              CYCLE_KEY_REGEX.test(data.msiStartCycleKey)
                ? data.msiStartCycleKey
                : undefined;
            const msiSettled =
              isMsi && typeof data.msiSettled === 'boolean' ? data.msiSettled : undefined;
            const subscriptionId =
              data.type !== 'income' && typeof data.subscriptionId === 'string'
                ? cleanSingleLine(data.subscriptionId, 64) || undefined
                : undefined;

            return {
              id: d.id,
              type: data.type === 'income' ? 'income' : 'expense',
              amount: Number(data.amount) || 0,
              description: String(data.description ?? ''),
              category: String(data.category ?? 'Otros'),
              date: String(data.date ?? ''),
              paymentMethodId: String(data.paymentMethodId ?? 'debit'),
              ...(subscriptionId ? { subscriptionId } : {}),
              ...(isMsi && msiMonths !== undefined
                ? {
                    isMsi: true,
                    msiMonths,
                    ...(msiPaidMonths !== undefined ? { msiPaidMonths } : {}),
                    ...(msiStartCycleKey ? { msiStartCycleKey } : {}),
                    ...(msiSettled !== undefined ? { msiSettled } : {}),
                  }
                : {}),
            };
          });
          loadedTx = true;
          setState((prev) => ({ ...prev, transactions }));
          markLoaded();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
      );

      const cardsQuery = query(
        collection(db, 'cards'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubCards = onSnapshot(
        cardsQuery,
        (snap) => {
          const cards: CreditCard[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: String(data.name ?? ''),
              bank: String(data.bank ?? ''),
              color: (VALID_COLORS.includes(String(data.color))
                ? String(data.color)
                : 'obsidian') as CreditCard['color'],
              limit: Number(data.limit) || 0,
              cutoffDay: Number(data.cutoffDay) || 1,
              paymentDueDay: Number(data.paymentDueDay) || 20,
              ...(typeof data.bankTemplateId === 'string'
                ? { bankTemplateId: data.bankTemplateId }
                : {}),
              ...(typeof data.last4 === 'string' ? { last4: data.last4 } : {}),
              ...(typeof data.hideLast4 === 'boolean' ? { hideLast4: data.hideLast4 } : {}),
              ...(VALID_NETWORKS.includes(data.network) ? { network: data.network } : {}),
              ...(VALID_FINISHES.includes(data.finish) ? { finish: data.finish } : {}),
              ...(typeof data.customGradient === 'string'
                ? { customGradient: data.customGradient }
                : {}),
              ...(typeof data.nickname === 'string' ? { nickname: data.nickname } : {}),
              ...(typeof data.customImageUrl === 'string'
                ? { customImageUrl: data.customImageUrl }
                : {}),
              ...(typeof data.showTextOverlay === 'boolean'
                ? { showTextOverlay: data.showTextOverlay }
                : {}),
            };
          });
          loadedCards = true;
          setState((prev) => ({ ...prev, cards }));
          markLoaded();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'cards')
      );

      const subsQuery = query(
        collection(db, 'subscriptions'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubSubs = onSnapshot(
        subsQuery,
        (snap) => {
          const subscriptions: Subscription[] = mergeSubscriptionMeta(
            snap.docs.map((d) =>
              sanitizeSubscriptionObject(d.data() as Record<string, unknown>, d.id)
            )
          );
          saveLocalSubscriptions(subscriptions);
          loadedSubs = true;
          setState((prev) => ({ ...prev, subscriptions }));
          markLoaded();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'subscriptions')
      );

      // Real-time Firestore cardStatements sync + silent one-time migration from localStorage
      const statementsQuery = query(
        collection(db, 'cardStatements'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubStatements = onSnapshot(
        statementsQuery,
        (snap) => {
          const alreadyChecked = migratedStatementsUidRef.current === currentUser.uid;
          if (snap.empty && !alreadyChecked) {
            migratedStatementsUidRef.current = currentUser.uid;
            const localStmts = loadLocalCardStatements();
            if (localStmts.length > 0) {
              void (async () => {
                try {
                  const cloudCardsSnap = await getDocs(cardsQuery);
                  const ownedCardIds = new Set(cloudCardsSnap.docs.map((d) => d.id));
                  const eligible = localStmts
                    .filter((stmt) => ownedCardIds.has(stmt.cardId))
                    .map((stmt) => ({
                      ...stmt,
                      id: cardStatementDocId(currentUser.uid, stmt.cardId, stmt.cycleKey),
                    }));
                  if (eligible.length === 0) return;
                  latestCardStatementsRef.current = eligible;
                  saveLocalCardStatements(eligible);
                  setState((prev) => ({ ...prev, cardStatements: eligible }));
                  for (let i = 0; i < eligible.length; i += 400) {
                    const batch = writeBatch(db);
                    for (const stmt of eligible.slice(i, i + 400)) {
                      batch.set(
                        doc(db, 'cardStatements', stmt.id),
                        serializeCardStatementForFirestore(currentUser.uid, stmt)
                      );
                    }
                    await batch.commit();
                  }
                } catch (err) {
                  console.warn('No se pudieron migrar los estados de cuenta locales a la nube', err);
                }
              })();
              loadedStatements = true;
              markLoaded();
              return;
            }
          }

          migratedStatementsUidRef.current = currentUser.uid;
          const cloudStatements = sanitizeCardStatements(
            snap.docs.map((d) => ({
              ...(d.data() as Record<string, unknown>),
              id: d.id,
            }))
          );
          latestCardStatementsRef.current = cloudStatements;
          saveLocalCardStatements(cloudStatements);
          loadedStatements = true;
          setState((prev) => ({ ...prev, cardStatements: cloudStatements }));
          markLoaded();
        },
        (err) => {
          console.warn('No se pudo sincronizar cardStatements desde Firestore; usando respaldo local', err);
          loadedStatements = true;
          markLoaded();
        }
      );

      // One-time silent migration from legacy single budgets/{uid} document into O(1) subcollections
      void (async () => {
        try {
          const legacyRef = doc(db, 'budgets', currentUser.uid);
          const legacySnap = await getDoc(legacyRef);
          if (!legacySnap.exists()) return;
          const data = legacySnap.data();
          const legacyItems = Array.isArray(data.items)
            ? sanitizeBudgetItems(data.items)
            : migrateLegacyBudgetsMapToItems(data);
          const legacyCats = Array.isArray(data.customCategories)
            ? sanitizeCustomCategories(data.customCategories)
            : [];
          const batch = writeBatch(db);
          for (const item of legacyItems) {
            batch.set(
              doc(db, 'budgets', currentUser.uid, 'items', item.id),
              serializeBudgetItemForFirestore(item)
            );
          }
          for (const cat of legacyCats) {
            batch.set(
              doc(db, 'budgets', currentUser.uid, 'customCategories', customCategoryDocId(cat.name)),
              serializeCustomCategoryForFirestore(cat)
            );
          }
          batch.delete(legacyRef);
          await batch.commit();
        } catch {
          // ignore if no legacy doc or offline
        }
      })();

      const budgetItemsCol = collection(db, 'budgets', currentUser.uid, 'items');
      unsubBudgetItems = onSnapshot(
        budgetItemsCol,
        (snap) => {
          const rawItems = snap.docs.map((d) => ({
            ...(d.data() as Record<string, unknown>),
            id: d.id,
          }));
          const nextItems = mergeBudgetCardLinks(sanitizeBudgetItems(rawItems));
          saveLocalBudgetItems(nextItems);
          loadedBudgetItems = true;
          setState((prev) => ({
            ...prev,
            budgets: budgetItemsToLegacyMap(nextItems),
            budgetItems: nextItems,
          }));
          markLoaded();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `budgets/${currentUser.uid}/items`)
      );

      const customCatsCol = collection(db, 'budgets', currentUser.uid, 'customCategories');
      unsubCustomCats = onSnapshot(
        customCatsCol,
        (snap) => {
          const rawCats = snap.docs.map((d) => d.data() as Record<string, unknown>);
          const nextCustomCats = sanitizeCustomCategories(rawCats);
          saveLocalCustomCategories(nextCustomCats);
          loadedCustomCats = true;
          setState((prev) => ({
            ...prev,
            customCategories: nextCustomCats,
          }));
          markLoaded();
        },
        (err) =>
          handleFirestoreError(
            err,
            OperationType.LIST,
            `budgets/${currentUser.uid}/customCategories`
          )
      );
    });

    return () => {
      cleanupListeners();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PRIVACY_STORAGE_KEY, String(privacyMode));
    } catch {
      // ignore
    }
  }, [privacyMode]);

  useEffect(() => {
    applyColorSchemeToDocument(colorScheme);
    try {
      localStorage.setItem(SCHEME_STORAGE_KEY, colorScheme);
    } catch {
      // ignore
    }
  }, [colorScheme]);

  useEffect(() => {
    applyAppIconToDocument(appIcon);
    try {
      localStorage.setItem(ICON_STORAGE_KEY, appIcon);
    } catch {
      // ignore
    }
  }, [appIcon]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SCHEME_STORAGE_KEY) setColorSchemeState(loadInitialColorScheme());
      if (e.key === ICON_STORAGE_KEY) setAppIconState(loadInitialAppIcon());
      if (e.key === CARD_STATEMENTS_STORAGE_KEY) {
        const next = loadLocalCardStatements();
        latestCardStatementsRef.current = next;
        setState((prev) => ({ ...prev, cardStatements: next }));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const ensureAuthenticatedUser = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const result = await signInWithGoogle();
    if (result.needsExternalBrowser) setShowOpenInBrowser(true);
    if (result.errorMessage) setAuthNotice(result.errorMessage);
    else if (result.user) setAuthNotice(null);
    return result.user;
  }, []);

  const handleSignIn = useCallback(async (): Promise<boolean> => {
    const u = await ensureAuthenticatedUser();
    return Boolean(u);
  }, [ensureAuthenticatedUser]);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
  }, []);

  const setColorScheme = useCallback((scheme: ColorSchemePreference) => {
    setColorSchemeState(scheme);
  }, []);

  const setAppIcon = useCallback((variant: AppIconVariant) => {
    setAppIconState(variant);
  }, []);

  const toggleLightDark = useCallback(() => {
    setColorSchemeState((prev) => {
      const currentlyDark =
        prev === 'dark' ||
        (prev === 'light dark' &&
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      return currentlyDark ? 'light' : 'dark';
    });
  }, []);

  const togglePrivacyMode = useCallback(() => {
    setPrivacyMode((prev) => !prev);
  }, []);

  const addTransaction = useCallback(
    async (tx: Omit<Transaction, 'id'>): Promise<boolean> => {
      const u = await ensureAuthenticatedUser();
      if (!u) return false;
      const newRef = doc(collection(db, 'transactions'));
      const optimisticTx: Transaction = { ...tx, id: newRef.id };
      const prevTransactions = latestTransactionsRef.current;
      if (!prevTransactions.some((t) => t.id === newRef.id)) {
        const nextTransactions = [optimisticTx, ...prevTransactions];
        latestTransactionsRef.current = nextTransactions;
        setState((prev) =>
          prev.transactions.some((t) => t.id === newRef.id)
            ? prev
            : { ...prev, transactions: [optimisticTx, ...prev.transactions] }
        );
      }
      try {
        await setDoc(newRef, serializeTransactionForFirestore(u.uid, tx));
        return true;
      } catch (err) {
        latestTransactionsRef.current = prevTransactions;
        setState((prev) => ({
          ...prev,
          transactions: prev.transactions.filter((t) => t.id !== newRef.id),
        }));
        handleFirestoreError(err, OperationType.CREATE, `transactions/${newRef.id}`);
      }
    },
    [ensureAuthenticatedUser]
  );

  const addPreviewTransaction = useCallback((tx: Omit<Transaction, 'id'>): Transaction => {
    const id = `tx-local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const created: Transaction = { ...tx, id };
    const nextTransactions = [created, ...latestTransactionsRef.current];
    latestTransactionsRef.current = nextTransactions;
    setState((prev) => ({ ...prev, transactions: nextTransactions }));
    return created;
  }, []);

  const addTransactionsBulk = useCallback(
    async (items: Omit<Transaction, 'id'>[]): Promise<boolean> => {
      if (items.length === 0) return true;
      const u = await ensureAuthenticatedUser();
      if (!u) return false;
      try {
        for (let i = 0; i < items.length; i += 400) {
          const batch = writeBatch(db);
          for (const tx of items.slice(i, i + 400)) {
            const newRef = doc(collection(db, 'transactions'));
            batch.set(newRef, serializeTransactionForFirestore(u.uid, tx));
          }
          await batch.commit();
        }
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'transactions/bulk');
      }
    },
    [ensureAuthenticatedUser]
  );

  const updateTransaction = useCallback(
    async (updated: Transaction): Promise<boolean> => {
      const u = await ensureAuthenticatedUser();
      if (!u) return false;
      const ref = doc(db, 'transactions', updated.id);
      const { id: _ignored, ...rest } = updated;
      try {
        await setDoc(ref, serializeTransactionForFirestore(u.uid, rest));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `transactions/${updated.id}`);
      }
    },
    [ensureAuthenticatedUser]
  );

  const deleteTransaction = useCallback(
    async (id: string): Promise<boolean> => {
      const nextTransactions = latestTransactionsRef.current.filter((t) => t.id !== id);
      latestTransactionsRef.current = nextTransactions;
      setState((prev) => ({ ...prev, transactions: nextTransactions }));

      const currentUser = auth.currentUser;
      if (!currentUser) return true;
      try {
        await deleteDoc(doc(db, 'transactions', id));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `transactions/${id}`);
      }
    },
    []
  );

  const restoreTransaction = useCallback(
    async (tx: Transaction, index: number): Promise<boolean> => {
      const current = latestTransactionsRef.current;
      if (current.some((t) => t.id === tx.id)) return false;

      const at = Math.max(0, Math.min(index, current.length));
      const nextTransactions = [...current.slice(0, at), tx, ...current.slice(at)];
      latestTransactionsRef.current = nextTransactions;
      setState((prev) => ({ ...prev, transactions: nextTransactions }));

      const currentUser = auth.currentUser;
      if (!currentUser) return true;
      const { id: _ignored, ...rest } = tx;
      try {
        await setDoc(doc(db, 'transactions', tx.id), serializeTransactionForFirestore(currentUser.uid, rest));
        return true;
      } catch (err) {
        console.warn('No se pudo restaurar el movimiento en la nube', err);
        return false;
      }
    },
    []
  );

  const addCard = useCallback(
    async (card: Omit<CreditCard, 'id'>, localImageDataUrl?: string | null): Promise<boolean> => {
      const u = await ensureAuthenticatedUser();
      if (!u) return false;
      const newRef = doc(collection(db, 'cards'));
      try {
        if (localImageDataUrl) {
          saveCardImage(newRef.id, localImageDataUrl);
        }
        await setDoc(newRef, serializeCardForFirestore(u.uid, card));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `cards/${newRef.id}`);
      }
    },
    [ensureAuthenticatedUser]
  );

  const addCardsBulk = useCallback(
    async (items: Omit<CreditCard, 'id'>[]): Promise<boolean> => {
      if (items.length === 0) return true;
      const u = await ensureAuthenticatedUser();
      if (!u) return false;
      try {
        const batch = writeBatch(db);
        for (const card of items.slice(0, 400)) {
          const newRef = doc(collection(db, 'cards'));
          batch.set(newRef, serializeCardForFirestore(u.uid, card));
        }
        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'cards/bulk');
      }
    },
    [ensureAuthenticatedUser]
  );

  const updateCard = useCallback(
    async (updated: CreditCard, localImageDataUrl?: string | null): Promise<boolean> => {
      const u = await ensureAuthenticatedUser();
      if (!u) return false;
      const ref = doc(db, 'cards', updated.id);
      const { id: _ignored, ...rest } = updated;
      try {
        if (localImageDataUrl) {
          saveCardImage(updated.id, localImageDataUrl);
        } else if (localImageDataUrl === null) {
          removeCardImage(updated.id);
        }
        await setDoc(ref, serializeCardForFirestore(u.uid, rest));
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `cards/${updated.id}`);
      }
    },
    [ensureAuthenticatedUser]
  );

  const deleteCard = useCallback(
    async (id: string): Promise<boolean> => {
      const u = await ensureAuthenticatedUser();
      if (!u) return false;
      try {
        removeCardImage(id);
        const remainingStatements = latestCardStatementsRef.current.filter((s) => s.cardId !== id);
        if (remainingStatements.length !== latestCardStatementsRef.current.length) {
          latestCardStatementsRef.current = remainingStatements;
          saveLocalCardStatements(remainingStatements);
          setState((prev) => ({ ...prev, cardStatements: remainingStatements }));
        }
        const batch = writeBatch(db);
        batch.delete(doc(db, 'cards', id));
        const [orphanedTx, orphanedSubs, allUserStatements] = await Promise.all([
          getDocs(
            query(
              collection(db, 'transactions'),
              where('ownerId', '==', u.uid),
              where('paymentMethodId', '==', id)
            )
          ),
          getDocs(
            query(
              collection(db, 'subscriptions'),
              where('ownerId', '==', u.uid),
              where('paymentMethodId', '==', id)
            )
          ),
          getDocs(query(collection(db, 'cardStatements'), where('ownerId', '==', u.uid))).catch(
            () => null
          ),
        ]);

        if (allUserStatements) {
          for (const stmtDoc of allUserStatements.docs) {
            if (stmtDoc.data().cardId === id) {
              batch.delete(stmtDoc.ref);
            }
          }
        }

        for (const txDoc of orphanedTx.docs) {
          const data = txDoc.data();
          batch.set(
            txDoc.ref,
            serializeTransactionForFirestore(u.uid, {
              type: data.type === 'income' ? 'income' : 'expense',
              amount: Number(data.amount) || 1,
              description: String(data.description ?? 'Movimiento'),
              category: String(data.category ?? 'Otros'),
              date: String(data.date ?? '2026-01-01'),
              paymentMethodId: 'debit',
            })
          );
        }

        for (const subDoc of orphanedSubs.docs) {
          const existing = sanitizeSubscriptionObject(
            subDoc.data() as Record<string, unknown>,
            subDoc.id
          );
          const { id: _ignored, ...rest } = existing;
          batch.set(
            subDoc.ref,
            serializeSubscriptionForFirestore(u.uid, {
              ...rest,
              paymentMethodId: 'debit',
            })
          );
        }

        await batch.commit();
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `cards/${id}`);
      }
    },
    [ensureAuthenticatedUser]
  );

  const commitLocalSubscriptions = useCallback((nextSubs: Subscription[]) => {
    latestSubscriptionsRef.current = nextSubs;
    saveLocalSubscriptions(nextSubs);
    setState((prev) => ({ ...prev, subscriptions: nextSubs }));
  }, []);

  const addSubscription = useCallback(
    async (sub: Omit<Subscription, 'id'>): Promise<boolean> => {
      const currentUser = auth.currentUser;
      const newRef = currentUser ? doc(collection(db, 'subscriptions')) : null;
      const newId =
        newRef?.id ?? `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date();
      const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const cleanSub = sanitizeSubscriptionObject(
        { ...(sub as unknown as Record<string, unknown>), createdAt: sub.createdAt ?? todayISO },
        newId
      );
      const nextMeta = { ...loadLocalSubscriptionMeta(), [newId]: { createdAt: cleanSub.createdAt } };
      saveLocalSubscriptionMeta(nextMeta);
      commitLocalSubscriptions([...latestSubscriptionsRef.current, cleanSub]);

      if (!currentUser || !newRef) return true;
      try {
        await setDoc(newRef, serializeSubscriptionForFirestore(currentUser.uid, sub));
      } catch (err) {
        console.warn('No se pudo sincronizar la suscripción en la nube', err);
      }
      return true;
    },
    [commitLocalSubscriptions]
  );

  const updateSubscription = useCallback(
    async (updated: Subscription): Promise<boolean> => {
      const cleanSub = sanitizeSubscriptionObject(
        updated as unknown as Record<string, unknown>,
        updated.id
      );
      const nextSubs = latestSubscriptionsRef.current.map((s) =>
        s.id === updated.id ? cleanSub : s
      );
      commitLocalSubscriptions(nextSubs);

      const currentUser = auth.currentUser;
      if (!currentUser) return true;
      const ref = doc(db, 'subscriptions', updated.id);
      const { id: _ignored, ...rest } = cleanSub;
      try {
        await setDoc(ref, serializeSubscriptionForFirestore(currentUser.uid, rest));
      } catch (err) {
        console.warn('No se pudo actualizar la suscripción en la nube', err);
      }
      return true;
    },
    [commitLocalSubscriptions]
  );

  const deleteSubscription = useCallback(
    async (id: string): Promise<boolean> => {
      const nextSubs = latestSubscriptionsRef.current.filter((s) => s.id !== id);
      commitLocalSubscriptions(nextSubs);

      const currentUser = auth.currentUser;
      if (!currentUser) return true;
      try {
        await deleteDoc(doc(db, 'subscriptions', id));
      } catch (err) {
        console.warn('No se pudo eliminar la suscripción en la nube', err);
      }
      return true;
    },
    [commitLocalSubscriptions]
  );

  const restoreSubscription = useCallback(
    async (sub: Subscription, index: number): Promise<boolean> => {
      const current = latestSubscriptionsRef.current;
      if (current.some((s) => s.id === sub.id)) return false;

      const currentUser = auth.currentUser;
      const newRef = currentUser ? doc(collection(db, 'subscriptions')) : null;
      const restoredId = newRef?.id ?? sub.id;
      const cleanSub = sanitizeSubscriptionObject(
        sub as unknown as Record<string, unknown>,
        restoredId
      );

      const at = Math.max(0, Math.min(index, current.length));
      const nextSubs = [...current.slice(0, at), cleanSub, ...current.slice(at)];
      commitLocalSubscriptions(nextSubs);

      if (!currentUser || !newRef) return true;
      const { id: _ignored, ...rest } = cleanSub;
      try {
        await setDoc(newRef, serializeSubscriptionForFirestore(currentUser.uid, rest));
      } catch (err) {
        console.warn('No se pudo restaurar la suscripción en la nube', err);
      }
      return true;
    },
    [commitLocalSubscriptions]
  );

  const commitLocalBudgetsAndCategories = useCallback(
    (nextItems: BudgetItem[], nextCustomCats: CustomCategoryItem[]) => {
      latestBudgetItemsRef.current = nextItems;
      latestCustomCategoriesRef.current = nextCustomCats;
      saveLocalBudgetItems(nextItems);
      syncBudgetCardLinksFromItems(nextItems);
      saveLocalCustomCategories(nextCustomCats);
      setState((prev) => ({
        ...prev,
        budgets: budgetItemsToLegacyMap(nextItems),
        budgetItems: nextItems,
        customCategories: nextCustomCats,
      }));
    },
    []
  );

  const saveBudgetItem = useCallback(
    async (
      payload: {
        category: string;
        limit: number;
        type: BudgetType;
        dueDay?: number;
        paymentMethodId?: string;
        color: string;
        icon: BudgetIconKey;
        isCustomCategory: boolean;
      },
      existingId?: string
    ): Promise<boolean> => {
      const cleanCategory = cleanSingleLine(payload.category, 40);
      if (!cleanCategory) return false;

      const cleanType: BudgetType = payload.type === 'fixed' ? 'fixed' : 'variable';
      const cleanDueDay =
        cleanType === 'fixed' &&
        typeof payload.dueDay === 'number' &&
        Number.isInteger(payload.dueDay) &&
        payload.dueDay >= 1 &&
        payload.dueDay <= 31
          ? payload.dueDay
          : undefined;
      const cleanPaymentMethodId =
        cleanType === 'fixed' && payload.paymentMethodId
          ? cleanSingleLine(payload.paymentMethodId, 64)
          : undefined;

      const currentItems = latestBudgetItemsRef.current;
      let savedItem: BudgetItem | null = null;
      let nextItems: BudgetItem[];
      if (existingId) {
        nextItems = currentItems.map((item) => {
          if (item.id !== existingId) return item;
          savedItem = {
            id: item.id,
            category: cleanCategory,
            limit: payload.limit,
            type: cleanType,
            ...(cleanDueDay !== undefined ? { dueDay: cleanDueDay } : {}),
            ...(cleanPaymentMethodId ? { paymentMethodId: cleanPaymentMethodId } : {}),
            color: payload.color,
            icon: payload.icon,
          };
          return savedItem;
        });
      } else {
        savedItem = {
          id: `budget-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          category: cleanCategory,
          limit: payload.limit,
          type: cleanType,
          ...(cleanDueDay !== undefined ? { dueDay: cleanDueDay } : {}),
          ...(cleanPaymentMethodId ? { paymentMethodId: cleanPaymentMethodId } : {}),
          color: payload.color,
          icon: payload.icon,
        };
        nextItems = [...currentItems, savedItem];
      }

      let savedCustomCat: CustomCategoryItem | null = null;
      let nextCustomCats = latestCustomCategoriesRef.current;
      const isBuiltin = EXPENSE_CATEGORIES.some(
        (c) => c.toLowerCase() === cleanCategory.toLowerCase()
      );
      if (payload.isCustomCategory && !isBuiltin) {
        savedCustomCat = { name: cleanCategory, color: payload.color, icon: payload.icon };
        const existsIdx = nextCustomCats.findIndex(
          (c) => c.name.toLowerCase() === cleanCategory.toLowerCase()
        );
        if (existsIdx >= 0) {
          nextCustomCats = nextCustomCats.map((c, idx) =>
            idx === existsIdx ? savedCustomCat! : c
          );
        } else {
          nextCustomCats = [...nextCustomCats, savedCustomCat];
        }
      }

      commitLocalBudgetsAndCategories(nextItems, nextCustomCats);

      const currentUser = auth.currentUser;
      if (!currentUser || !savedItem) return true;

      try {
        const targetItem: BudgetItem = savedItem;
        await setDoc(
          doc(db, 'budgets', currentUser.uid, 'items', targetItem.id),
          serializeBudgetItemForFirestore(targetItem)
        );
        if (savedCustomCat) {
          await setDoc(
            doc(
              db,
              'budgets',
              currentUser.uid,
              'customCategories',
              customCategoryDocId(savedCustomCat.name)
            ),
            serializeCustomCategoryForFirestore(savedCustomCat)
          );
        }
      } catch (err) {
        console.warn('No se pudo sincronizar el presupuesto en la nube', err);
      }
      return true;
    },
    [commitLocalBudgetsAndCategories]
  );

  const deleteBudgetItem = useCallback(
    async (id: string): Promise<boolean> => {
      const current = latestBudgetItemsRef.current;
      const target = current.find((item) => (item.id ? item.id === id : item.category === id));
      const nextItems = current.filter((item) =>
        item.id ? item.id !== id : item.category !== id
      );
      commitLocalBudgetsAndCategories(nextItems, latestCustomCategoriesRef.current);

      const currentUser = auth.currentUser;
      const docId = target?.id || id;
      if (!currentUser || !docId) return true;

      try {
        await deleteDoc(doc(db, 'budgets', currentUser.uid, 'items', docId));
      } catch (err) {
        console.warn('No se pudo eliminar el presupuesto en la nube', err);
      }
      return true;
    },
    [commitLocalBudgetsAndCategories]
  );

  const restoreBudgetItem = useCallback(
    async (item: BudgetItem, index: number): Promise<boolean> => {
      const current = latestBudgetItemsRef.current;
      const alreadyThere = current.some(
        (b) => (item.id && b.id === item.id) || b.category.toLowerCase() === item.category.toLowerCase()
      );
      if (alreadyThere) return false;
      const at = Math.max(0, Math.min(index, current.length));
      const nextItems = [...current.slice(0, at), item, ...current.slice(at)];
      commitLocalBudgetsAndCategories(nextItems, latestCustomCategoriesRef.current);

      const currentUser = auth.currentUser;
      if (!currentUser) return true;

      try {
        await setDoc(
          doc(db, 'budgets', currentUser.uid, 'items', item.id),
          serializeBudgetItemForFirestore(item)
        );
      } catch (err) {
        console.warn('No se pudo restaurar el presupuesto en la nube', err);
      }
      return true;
    },
    [commitLocalBudgetsAndCategories]
  );

  const replaceAccountData = useCallback(
    async (next: FinanceState): Promise<boolean> => {
      const u = await ensureAuthenticatedUser();
      if (!u) return false;
      try {
        const [
          existingTx,
          existingCards,
          existingSubs,
          existingBudgetItems,
          existingCustomCats,
          existingStatements,
        ] = await Promise.all([
          getDocs(query(collection(db, 'transactions'), where('ownerId', '==', u.uid))),
          getDocs(query(collection(db, 'cards'), where('ownerId', '==', u.uid))),
          getDocs(query(collection(db, 'subscriptions'), where('ownerId', '==', u.uid))),
          getDocs(collection(db, 'budgets', u.uid, 'items')),
          getDocs(collection(db, 'budgets', u.uid, 'customCategories')),
          getDocs(query(collection(db, 'cardStatements'), where('ownerId', '==', u.uid))).catch(
            () => null
          ),
        ]);

        const batch = writeBatch(db);
        for (const d of existingTx.docs) batch.delete(d.ref);
        for (const d of existingCards.docs) batch.delete(d.ref);
        for (const d of existingSubs.docs) batch.delete(d.ref);
        for (const d of existingBudgetItems.docs) batch.delete(d.ref);
        for (const d of existingCustomCats.docs) batch.delete(d.ref);
        if (existingStatements) {
          for (const d of existingStatements.docs) batch.delete(d.ref);
        }
        batch.delete(doc(db, 'budgets', u.uid));

        const cardIdMap = new Map<string, string>();
        for (const card of next.cards) {
          const newCardRef = doc(collection(db, 'cards'));
          cardIdMap.set(card.id, newCardRef.id);
          const { id: _ignored, ...rest } = card;
          batch.set(newCardRef, serializeCardForFirestore(u.uid, rest));
        }

        for (const tx of next.transactions) {
          const newTxRef = doc(collection(db, 'transactions'));
          const { id: _ignored, ...rest } = tx;
          const mappedPaymentMethod =
            rest.paymentMethodId === 'debit'
              ? 'debit'
              : (cardIdMap.get(rest.paymentMethodId) ?? 'debit');
          batch.set(
            newTxRef,
            serializeTransactionForFirestore(u.uid, {
              ...rest,
              paymentMethodId: mappedPaymentMethod,
            })
          );
        }

        for (const sub of next.subscriptions ?? []) {
          const newSubRef = doc(collection(db, 'subscriptions'));
          const { id: _ignored, ...rest } = sub;
          const mappedPaymentMethod =
            rest.paymentMethodId === 'debit'
              ? 'debit'
              : (cardIdMap.get(rest.paymentMethodId) ?? 'debit');
          batch.set(
            newSubRef,
            serializeSubscriptionForFirestore(u.uid, {
              ...rest,
              paymentMethodId: mappedPaymentMethod,
            })
          );
        }

        const nextBudgetItems = sanitizeBudgetItems(next.budgetItems ?? []);
        const nextCustomCats = sanitizeCustomCategories(next.customCategories ?? []);
        const remappedStatements = sanitizeCardStatements(
          (next.cardStatements ?? [])
            .map((stmt) => {
              const mappedCardId = cardIdMap.get(stmt.cardId);
              if (!mappedCardId) return null;
              return {
                ...stmt,
                cardId: mappedCardId,
                id: cardStatementDocId(u.uid, mappedCardId, stmt.cycleKey),
              };
            })
            .filter(Boolean)
        );
        saveLocalSubscriptions(next.subscriptions ?? []);
        saveLocalBudgetItems(nextBudgetItems);
        saveLocalCustomCategories(nextCustomCats);
        latestCardStatementsRef.current = remappedStatements;
        saveLocalCardStatements(remappedStatements);
        setState((prev) => ({ ...prev, cardStatements: remappedStatements }));
        for (const item of nextBudgetItems) {
          batch.set(
            doc(db, 'budgets', u.uid, 'items', item.id),
            serializeBudgetItemForFirestore(item)
          );
        }
        for (const cat of nextCustomCats) {
          batch.set(
            doc(db, 'budgets', u.uid, 'customCategories', customCategoryDocId(cat.name)),
            serializeCustomCategoryForFirestore(cat)
          );
        }
        await batch.commit();

        if (remappedStatements.length > 0) {
          try {
            const stmtBatch = writeBatch(db);
            for (const stmt of remappedStatements.slice(0, 400)) {
              stmtBatch.set(
                doc(db, 'cardStatements', stmt.id),
                serializeCardStatementForFirestore(u.uid, stmt)
              );
            }
            await stmtBatch.commit();
          } catch (stmtErr) {
            console.warn('No se pudieron subir los estados de cuenta restaurados a la nube', stmtErr);
          }
        }
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'batch-replace');
      }
    },
    [ensureAuthenticatedUser]
  );

  const commitLocalCardStatements = useCallback((nextStatements: CardStatement[]) => {
    const clean = sanitizeCardStatements(nextStatements);
    latestCardStatementsRef.current = clean;
    saveLocalCardStatements(clean);
    setState((prev) => ({ ...prev, cardStatements: clean }));
    return clean;
  }, []);

  const syncStatementToCloud = useCallback((record: CardStatement) => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    const docId = cardStatementDocId(currentUser.uid, record.cardId, record.cycleKey);
    void setDoc(
      doc(db, 'cardStatements', docId),
      serializeCardStatementForFirestore(currentUser.uid, { ...record, id: docId })
    ).catch((err) => {
      console.warn('No se pudo sincronizar el estado de cuenta en la nube', err);
    });
  }, []);

  const applyCyclePaidMsiAdvancement = useCallback(
    (
      existingSnapshot: CardStatementSnapshot | undefined,
      incomingSnapshot: Omit<CardStatementSnapshot, 'msiIdsAdvanced'> | undefined,
      msiPlansInCycle: CycleMsiAdvanceTarget[] | undefined
    ): {
      mergedSnapshot: CardStatementSnapshot | undefined;
      advancedMsiCount: number;
      settledMsiCount: number;
    } => {
      const alreadyAdvanced = new Set(existingSnapshot?.msiIdsAdvanced ?? []);
      const targets = (msiPlansInCycle ?? []).filter((t) => !alreadyAdvanced.has(t.txId));

      let advancedMsiCount = 0;
      let settledMsiCount = 0;
      const newlyAdvancedIds: string[] = [];
      const updatedTxsToSync: Transaction[] = [];

      if (targets.length > 0) {
        const targetById = new Map(targets.map((t) => [t.txId, t]));
        const nextTransactions = latestTransactionsRef.current.map((tx) => {
          const target = targetById.get(tx.id);
          if (!target || !tx.isMsi || !tx.msiMonths || tx.msiSettled) return tx;

          const totalMonths = Math.min(
            MSI_MAX_MONTHS,
            Math.max(MSI_MIN_MONTHS, Math.round(tx.msiMonths))
          );
          const nextPaid = Math.min(
            totalMonths,
            Math.max(target.currentPaidCount + 1, target.installmentNumber)
          );
          const nextSettled = nextPaid >= totalMonths;
          const updatedTx: Transaction = {
            ...tx,
            msiMonths: totalMonths,
            msiPaidMonths: nextPaid,
            msiStartCycleKey: tx.msiStartCycleKey ?? target.startCycleKey,
            msiSettled: nextSettled,
          };
          advancedMsiCount += 1;
          if (nextSettled) settledMsiCount += 1;
          newlyAdvancedIds.push(tx.id);
          updatedTxsToSync.push(updatedTx);
          return updatedTx;
        });

        if (updatedTxsToSync.length > 0) {
          latestTransactionsRef.current = nextTransactions;
          setState((prev) => ({ ...prev, transactions: nextTransactions }));

          const currentUser = auth.currentUser;
          if (currentUser) {
            void (async () => {
              try {
                const batch = writeBatch(db);
                for (const tx of updatedTxsToSync) {
                  const { id, ...rest } = tx;
                  batch.set(
                    doc(db, 'transactions', id),
                    serializeTransactionForFirestore(currentUser.uid, rest)
                  );
                }
                await batch.commit();
              } catch (err) {
                console.warn('No se pudieron avanzar los planes MSI en la nube', err);
              }
            })();
          }
        }
      }

      const combinedIds = Array.from(new Set([...alreadyAdvanced, ...newlyAdvancedIds]));
      const baseSnap = incomingSnapshot ?? existingSnapshot;
      const mergedSnapshot: CardStatementSnapshot | undefined =
        baseSnap || combinedIds.length > 0
          ? {
              trackedExpenses: baseSnap?.trackedExpenses ?? 0,
              trackedServices: baseSnap?.trackedServices ?? 0,
              trackedMsi: baseSnap?.trackedMsi ?? 0,
              ...(combinedIds.length > 0 ? { msiIdsAdvanced: combinedIds } : {}),
            }
          : undefined;

      return { mergedSnapshot, advancedMsiCount, settledMsiCount };
    },
    []
  );

  const saveCardStatement = useCallback(
    (payload: {
      cardId: string;
      cycleKey: string;
      cutoffDate: string;
      dueDate: string;
      statementAmount: number;
      mode: CardStatementMode;
      status: CardStatementStatus;
      paidAmount?: number;
      paidAt?: string;
      note?: string;
      snapshot?: Omit<CardStatementSnapshot, 'msiIdsAdvanced'>;
      msiPlansInCycle?: CycleMsiAdvanceTarget[];
    }): CardStatement => {
      const now = new Date();
      const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const existing = latestCardStatementsRef.current.find(
        (s) => s.cardId === payload.cardId && s.cycleKey === payload.cycleKey
      );
      const cleanAmount = Math.min(
        100000000,
        Math.max(0, Math.round(payload.statementAmount * 100) / 100)
      );
      const status: CardStatementStatus = payload.status === 'paid' ? 'paid' : 'pending';
      const paidAmount =
        payload.paidAmount !== undefined
          ? Math.min(100000000, Math.max(0, Math.round(payload.paidAmount * 100) / 100))
          : status === 'paid'
            ? cleanAmount
            : (existing?.paidAmount ?? 0);
      const paidAt =
        status === 'paid' ? (payload.paidAt ?? existing?.paidAt ?? todayISO) : undefined;
      const cleanNote = cleanSingleLine(payload.note, 140) || undefined;

      const { mergedSnapshot } =
        status === 'paid'
          ? applyCyclePaidMsiAdvancement(existing?.snapshot, payload.snapshot, payload.msiPlansInCycle)
          : { mergedSnapshot: existing?.snapshot };

      const uid = auth.currentUser?.uid;
      const id = uid
        ? cardStatementDocId(uid, payload.cardId, payload.cycleKey)
        : (existing?.id ?? `stmt-${payload.cardId}-${payload.cycleKey}`);

      const record: CardStatement = {
        id,
        cardId: payload.cardId,
        cycleKey: payload.cycleKey,
        cutoffDate: payload.cutoffDate,
        dueDate: payload.dueDate,
        statementAmount: cleanAmount,
        mode: payload.mode === 'add' ? 'add' : 'override',
        paidAmount,
        status,
        ...(paidAt ? { paidAt } : {}),
        ...(cleanNote ? { note: cleanNote } : {}),
        ...(mergedSnapshot ? { snapshot: mergedSnapshot } : {}),
      };

      const others = latestCardStatementsRef.current.filter(
        (s) => !(s.cardId === payload.cardId && s.cycleKey === payload.cycleKey)
      );
      commitLocalCardStatements([record, ...others]);
      syncStatementToCloud(record);
      return record;
    },
    [commitLocalCardStatements, syncStatementToCloud, applyCyclePaidMsiAdvancement]
  );

  const resolveCycleMsiTargets = useCallback(
    (cardId: string, cycleKey: string): CycleMsiAdvanceTarget[] => {
      const card = latestCardsRef.current.find((c) => c.id === cardId);
      if (!card) return [];
      const { lastClosedCycleKey } = getCurrentAndLastClosedCycleKeys(card);
      const cardStatements = latestCardStatementsRef.current.filter((s) => s.cardId === cardId);
      const statementMap = new Map(cardStatements.map((s) => [s.cycleKey, s]));
      const targets: CycleMsiAdvanceTarget[] = [];

      for (const tx of latestTransactionsRef.current) {
        if (tx.type !== 'expense' || tx.paymentMethodId !== cardId || !tx.isMsi) continue;
        const resolved = resolveMsiPlanState(tx, card, lastClosedCycleKey, statementMap);
        if (!resolved || resolved.isSettled) continue;
        const diff = monthsBetweenCycleKeys(resolved.startCycleKey, cycleKey);
        const installmentNumber = diff + 1;
        if (
          installmentNumber >= 1 &&
          installmentNumber <= resolved.totalMonths &&
          installmentNumber > resolved.paidCount
        ) {
          targets.push({
            txId: tx.id,
            currentPaidCount: resolved.paidCount,
            installmentNumber,
            startCycleKey: resolved.startCycleKey,
          });
        }
      }
      return targets;
    },
    []
  );

  const recordCardStatementPayment = useCallback(
    (params: {
      cardId: string;
      cycleKey: string;
      cutoffDate: string;
      dueDate: string;
      effectiveCycleAmount: number;
      paymentAmount: number;
      markFullyPaid?: boolean;
      note?: string;
      snapshot?: Omit<CardStatementSnapshot, 'msiIdsAdvanced'>;
      msiPlansInCycle?: CycleMsiAdvanceTarget[];
    }): {
      statement: CardStatement;
      amountPaidNow: number;
      advancedMsiCount: number;
      settledMsiCount: number;
    } => {
      const now = new Date();
      const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const existing = latestCardStatementsRef.current.find(
        (s) => s.cardId === params.cardId && s.cycleKey === params.cycleKey
      );
      const cleanEffective = Math.max(0, Math.round(params.effectiveCycleAmount * 100) / 100);
      const cleanPayment = Math.max(0, Math.round(params.paymentAmount * 100) / 100);
      const prevPaid = existing?.paidAmount ?? 0;
      const nextPaid = params.markFullyPaid
        ? Math.max(prevPaid + cleanPayment, cleanEffective)
        : Math.round((prevPaid + cleanPayment) * 100) / 100;
      const amountPaidNow = Math.max(0, Math.round((nextPaid - prevPaid) * 100) / 100);
      const isPaid = params.markFullyPaid || nextPaid >= cleanEffective - 0.005;

      const resolvedMsiTargets =
        params.msiPlansInCycle ?? resolveCycleMsiTargets(params.cardId, params.cycleKey);

      const { mergedSnapshot, advancedMsiCount, settledMsiCount } = isPaid
        ? applyCyclePaidMsiAdvancement(existing?.snapshot, params.snapshot, resolvedMsiTargets)
        : {
            mergedSnapshot: existing?.snapshot,
            advancedMsiCount: 0,
            settledMsiCount: 0,
          };

      const uid = auth.currentUser?.uid;
      const id = uid
        ? cardStatementDocId(uid, params.cardId, params.cycleKey)
        : (existing?.id ?? `stmt-${params.cardId}-${params.cycleKey}`);

      const record: CardStatement = {
        id,
        cardId: params.cardId,
        cycleKey: params.cycleKey,
        cutoffDate: existing?.cutoffDate ?? params.cutoffDate,
        dueDate: existing?.dueDate ?? params.dueDate,
        statementAmount: existing ? existing.statementAmount : cleanEffective,
        mode: existing ? existing.mode : 'override',
        paidAmount: Math.min(100000000, Math.max(0, Math.round(nextPaid * 100) / 100)),
        status: isPaid ? 'paid' : 'pending',
        paidAt: todayISO,
        ...(cleanSingleLine(params.note ?? existing?.note, 140)
          ? { note: cleanSingleLine(params.note ?? existing?.note, 140) }
          : {}),
        ...(mergedSnapshot ? { snapshot: mergedSnapshot } : {}),
      };

      const others = latestCardStatementsRef.current.filter(
        (s) => !(s.cardId === params.cardId && s.cycleKey === params.cycleKey)
      );
      commitLocalCardStatements([record, ...others]);
      syncStatementToCloud(record);
      return { statement: record, amountPaidNow, advancedMsiCount, settledMsiCount };
    },
    [commitLocalCardStatements, syncStatementToCloud, applyCyclePaidMsiAdvancement, resolveCycleMsiTargets]
  );

  const markCardStatementStatus = useCallback(
    (params: {
      cardId: string;
      cycleKey: string;
      cutoffDate: string;
      dueDate: string;
      effectiveCycleAmount: number;
      status: CardStatementStatus;
      snapshot?: Omit<CardStatementSnapshot, 'msiIdsAdvanced'>;
      msiPlansInCycle?: CycleMsiAdvanceTarget[];
    }): { statement: CardStatement; advancedMsiCount: number; settledMsiCount: number } => {
      const now = new Date();
      const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const existing = latestCardStatementsRef.current.find(
        (s) => s.cardId === params.cardId && s.cycleKey === params.cycleKey
      );
      const cleanEffective = Math.max(0, Math.round(params.effectiveCycleAmount * 100) / 100);
      const isPaid = params.status === 'paid';

      const resolvedMsiTargets =
        params.msiPlansInCycle ?? resolveCycleMsiTargets(params.cardId, params.cycleKey);

      const { mergedSnapshot, advancedMsiCount, settledMsiCount } = isPaid
        ? applyCyclePaidMsiAdvancement(existing?.snapshot, params.snapshot, resolvedMsiTargets)
        : {
            mergedSnapshot: existing?.snapshot,
            advancedMsiCount: 0,
            settledMsiCount: 0,
          };

      const uid = auth.currentUser?.uid;
      const id = uid
        ? cardStatementDocId(uid, params.cardId, params.cycleKey)
        : (existing?.id ?? `stmt-${params.cardId}-${params.cycleKey}`);

      const record: CardStatement = {
        id,
        cardId: params.cardId,
        cycleKey: params.cycleKey,
        cutoffDate: existing?.cutoffDate ?? params.cutoffDate,
        dueDate: existing?.dueDate ?? params.dueDate,
        statementAmount: existing ? existing.statementAmount : cleanEffective,
        mode: existing ? existing.mode : 'override',
        paidAmount: isPaid ? cleanEffective : 0,
        status: isPaid ? 'paid' : 'pending',
        ...(isPaid ? { paidAt: todayISO } : {}),
        ...(existing?.note ? { note: existing.note } : {}),
        ...(mergedSnapshot ? { snapshot: mergedSnapshot } : {}),
      };

      const others = latestCardStatementsRef.current.filter(
        (s) => !(s.cardId === params.cardId && s.cycleKey === params.cycleKey)
      );
      commitLocalCardStatements([record, ...others]);
      syncStatementToCloud(record);
      return { statement: record, advancedMsiCount, settledMsiCount };
    },
    [commitLocalCardStatements, syncStatementToCloud, applyCyclePaidMsiAdvancement, resolveCycleMsiTargets]
  );

  const deferClosedCycleToMsi = useCallback(
    async (params: DeferClosedCycleToMsiParams): Promise<DeferClosedCycleResult> => {
      const card = latestCardsRef.current.find((c) => c.id === params.cardId);
      if (!card || !CYCLE_KEY_REGEX.test(params.cycleKey)) {
        return { ok: false };
      }

      const cleanAmount = Math.min(
        100000000,
        Math.round(Math.max(0, params.amountToDefer) * 100) / 100
      );
      const cleanMonths = Math.min(
        MSI_MAX_MONTHS,
        Math.max(MSI_MIN_MONTHS, Math.round(params.msiMonths))
      );
      if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
        return { ok: false };
      }

      const existingTx = params.existingTransactionId
        ? latestTransactionsRef.current.find(
            (t) =>
              t.id === params.existingTransactionId &&
              t.type === 'expense' &&
              t.paymentMethodId === params.cardId
          )
        : undefined;
      if (params.existingTransactionId && !existingTx) {
        return { ok: false };
      }

      const existingStatement =
        latestCardStatementsRef.current.find(
          (s) => s.cardId === params.cardId && s.cycleKey === params.cycleKey
        ) ?? null;

      const [cardBanking] = computeAllCardBanking(
        [card],
        latestTransactionsRef.current,
        latestCardStatementsRef.current,
        latestSubscriptionsRef.current,
        latestBudgetItemsRef.current
      );
      const cycleSummary = cardBanking?.history.find((h) => h.cycleKey === params.cycleKey) ?? null;
      const dates = cycleSummary?.dates ?? getBillingCycleDates(card, params.cycleKey);
      const currentCycleAmount =
        params.currentCycleAmount !== undefined
          ? params.currentCycleAmount
          : (cycleSummary?.cycleAmount ?? existingStatement?.statementAmount ?? 0);
      const paidAmount = existingStatement?.paidAmount ?? cycleSummary?.paidAmount ?? 0;

      const preview = computeClosedCycleMsiDeferral({
        cycleKey: params.cycleKey,
        currentCycleAmount,
        paidAmount,
        existingStatement,
        amountToDefer: cleanAmount,
        msiMonths: cleanMonths,
        firstInstallmentTiming: params.firstInstallmentTiming,
        hasExistingTransaction: Boolean(existingTx),
      });

      const now = new Date();
      const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const currentUser = auth.currentUser;
      const cleanDesc =
        cleanSingleLine(params.description, 100) ||
        existingTx?.description ||
        'Compra diferida a MSI';
      const cleanCat = (cleanSingleLine(params.category, 40) ||
        existingTx?.category ||
        'Otros') as Category;

      const txId =
        existingTx?.id ??
        (currentUser
          ? doc(collection(db, 'transactions')).id
          : `tx-msi-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`);

      const targetTx: Transaction = {
        ...(existingTx ?? {
          id: txId,
          type: 'expense' as const,
          date: dates.cutoffISO,
          paymentMethodId: params.cardId,
        }),
        id: txId,
        type: 'expense',
        amount: preview.amountToDefer,
        description: cleanDesc,
        category: cleanCat,
        date: existingTx?.date ?? dates.cutoffISO,
        paymentMethodId: params.cardId,
        isMsi: true,
        msiMonths: preview.msiMonths,
        msiPaidMonths: preview.initialPaidMonths,
        msiStartCycleKey: preview.startCycleKey,
        msiSettled: preview.initialPaidMonths >= preview.msiMonths,
      };

      const nextTransactions = existingTx
        ? latestTransactionsRef.current.map((t) => (t.id === existingTx.id ? targetTx : t))
        : [targetTx, ...latestTransactionsRef.current];

      let nextStatement: CardStatement | null = existingStatement;
      let nextStatements = latestCardStatementsRef.current;
      const didModifyStatement = preview.statementAction === 'upsert';

      if (didModifyStatement) {
        const stmtId = currentUser
          ? cardStatementDocId(currentUser.uid, params.cardId, params.cycleKey)
          : (existingStatement?.id ?? `stmt-${params.cardId}-${params.cycleKey}`);

        const existingAdvanced = existingStatement?.snapshot?.msiIdsAdvanced ?? [];
        const nextAdvanced =
          preview.initialPaidMonths > 0
            ? Array.from(new Set([...existingAdvanced, txId]))
            : existingAdvanced;

        const nextSnapshot: CardStatementSnapshot | undefined =
          existingStatement?.snapshot || nextAdvanced.length > 0
            ? {
                trackedExpenses:
                  existingStatement?.snapshot?.trackedExpenses ??
                  cycleSummary?.trackedPureExpenses ??
                  0,
                trackedServices:
                  existingStatement?.snapshot?.trackedServices ??
                  cycleSummary?.linkedServicesTotal ??
                  0,
                trackedMsi:
                  existingStatement?.snapshot?.trackedMsi ?? cycleSummary?.trackedMsiDue ?? 0,
                ...(nextAdvanced.length > 0 ? { msiIdsAdvanced: nextAdvanced } : {}),
              }
            : undefined;

        const fallbackNote = cleanSingleLine(`Diferido a ${preview.msiMonths} MSI`, 140);
        const note = existingStatement?.note || fallbackNote || undefined;

        nextStatement = {
          id: stmtId,
          cardId: params.cardId,
          cycleKey: params.cycleKey,
          cutoffDate: existingStatement?.cutoffDate ?? dates.cutoffISO,
          dueDate: existingStatement?.dueDate ?? dates.dueISO,
          statementAmount: preview.nextStatementAmount,
          mode: preview.nextStatementMode,
          paidAmount: existingStatement?.paidAmount ?? 0,
          status: preview.nextStatus,
          ...(preview.nextStatus === 'paid'
            ? { paidAt: existingStatement?.paidAt ?? todayISO }
            : {}),
          ...(note ? { note } : {}),
          ...(nextSnapshot ? { snapshot: nextSnapshot } : {}),
        };

        const others = latestCardStatementsRef.current.filter(
          (s) => !(s.cardId === params.cardId && s.cycleKey === params.cycleKey)
        );
        nextStatements = sanitizeCardStatements([nextStatement, ...others]);
        latestCardStatementsRef.current = nextStatements;
        saveLocalCardStatements(nextStatements);
      }

      // Commit both transactions and cardStatements in one React state update to avoid any debt flicker
      latestTransactionsRef.current = nextTransactions;
      setState((prev) => ({
        ...prev,
        transactions: nextTransactions,
        ...(didModifyStatement ? { cardStatements: nextStatements } : {}),
      }));

      if (currentUser) {
        try {
          const batch = writeBatch(db);
          const { id: _ignoredTxId, ...txPayload } = targetTx;
          batch.set(
            doc(db, 'transactions', targetTx.id),
            serializeTransactionForFirestore(currentUser.uid, txPayload)
          );
          if (didModifyStatement && nextStatement) {
            const docId = cardStatementDocId(currentUser.uid, params.cardId, params.cycleKey);
            batch.set(
              doc(db, 'cardStatements', docId),
              serializeCardStatementForFirestore(currentUser.uid, { ...nextStatement, id: docId })
            );
          }
          await batch.commit();
        } catch (err) {
          console.warn('No se pudo sincronizar el diferimiento a MSI en la nube', err);
        }
      }

      return {
        ok: true,
        transaction: targetTx,
        statement: nextStatement,
        preview,
        undoPayload: {
          cardId: params.cardId,
          cycleKey: params.cycleKey,
          ...(existingTx ? { previousTransaction: existingTx } : { createdTransactionId: txId }),
          previousStatement: existingStatement,
          didModifyStatement,
        },
      };
    },
    []
  );

  const undoDeferClosedCycleToMsi = useCallback(
    async (payload: DeferClosedCycleUndoPayload): Promise<boolean> => {
      let nextTransactions = latestTransactionsRef.current;
      if (payload.createdTransactionId) {
        nextTransactions = nextTransactions.filter((t) => t.id !== payload.createdTransactionId);
      } else if (payload.previousTransaction) {
        const restored = payload.previousTransaction;
        nextTransactions = nextTransactions.some((t) => t.id === restored.id)
          ? nextTransactions.map((t) => (t.id === restored.id ? restored : t))
          : [restored, ...nextTransactions];
      }

      let nextStatements = latestCardStatementsRef.current;
      if (payload.didModifyStatement) {
        const others = latestCardStatementsRef.current.filter(
          (s) => !(s.cardId === payload.cardId && s.cycleKey === payload.cycleKey)
        );
        nextStatements = payload.previousStatement
          ? sanitizeCardStatements([payload.previousStatement, ...others])
          : sanitizeCardStatements(others);
        latestCardStatementsRef.current = nextStatements;
        saveLocalCardStatements(nextStatements);
      }

      latestTransactionsRef.current = nextTransactions;
      setState((prev) => ({
        ...prev,
        transactions: nextTransactions,
        ...(payload.didModifyStatement ? { cardStatements: nextStatements } : {}),
      }));

      const currentUser = auth.currentUser;
      if (currentUser) {
        try {
          const batch = writeBatch(db);
          if (payload.createdTransactionId) {
            batch.delete(doc(db, 'transactions', payload.createdTransactionId));
          } else if (payload.previousTransaction) {
            const { id: _ignored, ...rest } = payload.previousTransaction;
            batch.set(
              doc(db, 'transactions', payload.previousTransaction.id),
              serializeTransactionForFirestore(currentUser.uid, rest)
            );
          }

          if (payload.didModifyStatement) {
            const docId = cardStatementDocId(currentUser.uid, payload.cardId, payload.cycleKey);
            if (payload.previousStatement) {
              batch.set(
                doc(db, 'cardStatements', docId),
                serializeCardStatementForFirestore(currentUser.uid, {
                  ...payload.previousStatement,
                  id: docId,
                })
              );
            } else {
              batch.delete(doc(db, 'cardStatements', docId));
            }
          }
          await batch.commit();
        } catch (err) {
          console.warn('No se pudo deshacer el diferimiento a MSI en la nube', err);
          return false;
        }
      }

      return true;
    },
    []
  );

  const deleteCardStatement = useCallback(
    (cardId: string, cycleKey: string) => {
      const existing = latestCardStatementsRef.current.find(
        (s) => s.cardId === cardId && s.cycleKey === cycleKey
      );
      const next = latestCardStatementsRef.current.filter(
        (s) => !(s.cardId === cardId && s.cycleKey === cycleKey)
      );
      commitLocalCardStatements(next);

      const currentUser = auth.currentUser;
      if (!currentUser) return;
      const targetDocId = cardStatementDocId(currentUser.uid, cardId, cycleKey);
      void deleteDoc(doc(db, 'cardStatements', targetDocId)).catch((err) => {
        console.warn('No se pudo eliminar el estado de cuenta en la nube', err);
      });
      if (existing && existing.id !== targetDocId) {
        void deleteDoc(doc(db, 'cardStatements', existing.id)).catch(() => {});
      }
    },
    [commitLocalCardStatements]
  );

  const convertTransactionToMsi = useCallback(
    async (
      txId: string,
      config: { msiMonths: number; msiPaidMonths?: number; msiStartCycleKey?: string }
    ): Promise<boolean> => {
      const existing = latestTransactionsRef.current.find((t) => t.id === txId);
      if (!existing || existing.type !== 'expense' || existing.paymentMethodId === 'debit') {
        return false;
      }

      const cleanMonths = Math.min(
        MSI_MAX_MONTHS,
        Math.max(MSI_MIN_MONTHS, Math.round(config.msiMonths))
      );
      const cleanPaid =
        typeof config.msiPaidMonths === 'number' && Number.isFinite(config.msiPaidMonths)
          ? Math.min(cleanMonths, Math.max(0, Math.round(config.msiPaidMonths)))
          : 0;
      const cleanStart =
        config.msiStartCycleKey && CYCLE_KEY_REGEX.test(config.msiStartCycleKey)
          ? config.msiStartCycleKey
          : undefined;
      const settled = cleanPaid >= cleanMonths;

      const updated: Transaction = {
        ...existing,
        isMsi: true,
        msiMonths: cleanMonths,
        msiPaidMonths: cleanPaid,
        ...(cleanStart ? { msiStartCycleKey: cleanStart } : {}),
        msiSettled: settled,
      };

      const nextTxs = latestTransactionsRef.current.map((t) => (t.id === txId ? updated : t));
      latestTransactionsRef.current = nextTxs;
      setState((prev) => ({ ...prev, transactions: nextTxs }));

      const currentUser = auth.currentUser;
      if (!currentUser) return true;
      const { id: _ignored, ...rest } = updated;
      try {
        await setDoc(
          doc(db, 'transactions', txId),
          serializeTransactionForFirestore(currentUser.uid, rest)
        );
        return true;
      } catch (err) {
        console.warn('No se pudo diferir el gasto a MSI en la nube', err);
        return false;
      }
    },
    []
  );

  const advanceMsiInstallment = useCallback(
    async (
      txId: string,
      currentPaidCount: number,
      resolvedStartCycleKey?: string
    ): Promise<{ ok: boolean; settled: boolean }> => {
      const existing = latestTransactionsRef.current.find((t) => t.id === txId);
      if (!existing || !existing.isMsi || !existing.msiMonths) {
        return { ok: false, settled: false };
      }

      const totalMonths = Math.min(
        MSI_MAX_MONTHS,
        Math.max(MSI_MIN_MONTHS, Math.round(existing.msiMonths))
      );
      const basePaid =
        typeof existing.msiPaidMonths === 'number' && Number.isFinite(existing.msiPaidMonths)
          ? Math.max(existing.msiPaidMonths, currentPaidCount)
          : currentPaidCount;
      const nextPaid = Math.min(totalMonths, basePaid + 1);
      const settled = nextPaid >= totalMonths;

      const updated: Transaction = {
        ...existing,
        msiMonths: totalMonths,
        msiPaidMonths: nextPaid,
        ...(existing.msiStartCycleKey || resolvedStartCycleKey
          ? { msiStartCycleKey: existing.msiStartCycleKey ?? resolvedStartCycleKey }
          : {}),
        msiSettled: settled,
      };

      const nextTxs = latestTransactionsRef.current.map((t) => (t.id === txId ? updated : t));
      latestTransactionsRef.current = nextTxs;
      setState((prev) => ({ ...prev, transactions: nextTxs }));

      const currentUser = auth.currentUser;
      if (!currentUser) return { ok: true, settled };
      const { id: _ignored, ...rest } = updated;
      try {
        await setDoc(
          doc(db, 'transactions', txId),
          serializeTransactionForFirestore(currentUser.uid, rest)
        );
        return { ok: true, settled };
      } catch (err) {
        console.warn('No se pudo adelantar la cuota MSI en la nube', err);
        return { ok: false, settled };
      }
    },
    []
  );

  const liquidateMsiPlan = useCallback(async (txId: string): Promise<boolean> => {
    const existing = latestTransactionsRef.current.find((t) => t.id === txId);
    if (!existing || !existing.isMsi || !existing.msiMonths) return false;

    const totalMonths = Math.min(
      MSI_MAX_MONTHS,
      Math.max(MSI_MIN_MONTHS, Math.round(existing.msiMonths))
    );
    const updated: Transaction = {
      ...existing,
      msiMonths: totalMonths,
      msiPaidMonths: totalMonths,
      msiSettled: true,
    };

    const nextTxs = latestTransactionsRef.current.map((t) => (t.id === txId ? updated : t));
    latestTransactionsRef.current = nextTxs;
    setState((prev) => ({ ...prev, transactions: nextTxs }));

    const currentUser = auth.currentUser;
    if (!currentUser) return true;
    const { id: _ignored, ...rest } = updated;
    try {
      await setDoc(
        doc(db, 'transactions', txId),
        serializeTransactionForFirestore(currentUser.uid, rest)
      );
      return true;
    } catch (err) {
      console.warn('No se pudo liquidar el plan MSI en la nube', err);
      return false;
    }
  }, []);

  const upsertCardsWithStatements = useCallback(
    async (payload: {
      toCreate: CardUpsertCreateItem[];
      toUpdate: CardUpsertUpdateItem[];
    }): Promise<{ ok: boolean; created: number; updated: number; statementsSaved: number }> => {
      if (payload.toCreate.length === 0 && payload.toUpdate.length === 0) {
        return { ok: true, created: 0, updated: 0, statementsSaved: 0 };
      }

      const u = await ensureAuthenticatedUser();
      if (!u) return { ok: false, created: 0, updated: 0, statementsSaved: 0 };

      const now = new Date();
      const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const batch = writeBatch(db);
      const statementsToSave: CardStatement[] = [];
      let created = 0;
      let updated = 0;

      // 1. Update matched existing cards (preserve visual design & never touch MSI plans)
      for (const item of payload.toUpdate) {
        const mergedCard: CreditCard = {
          ...item.existingCard,
          limit: Math.min(100000000, Math.max(1, Math.round(item.limit * 100) / 100)),
          ...(item.cutoffDay !== undefined
            ? { cutoffDay: Math.min(31, Math.max(1, Math.round(item.cutoffDay))) }
            : {}),
          ...(item.paymentDueDay !== undefined
            ? { paymentDueDay: Math.min(31, Math.max(1, Math.round(item.paymentDueDay))) }
            : {}),
        };
        const { id, ...rest } = mergedCard;
        batch.set(doc(db, 'cards', id), serializeCardForFirestore(u.uid, rest));
        updated += 1;

        if (item.statementAmount !== undefined || item.statementStatus !== undefined) {
          const { lastClosedCycleKey } = getCurrentAndLastClosedCycleKeys(mergedCard, now);
          const dates = getBillingCycleDates(mergedCard, lastClosedCycleKey);
          const existingStmt = latestCardStatementsRef.current.find(
            (s) => s.cardId === mergedCard.id && s.cycleKey === lastClosedCycleKey
          );
          const amt =
            item.statementAmount !== undefined
              ? Math.min(100000000, Math.max(0, Math.round(item.statementAmount * 100) / 100))
              : (existingStmt?.statementAmount ?? 0);
          const status: CardStatementStatus =
            item.statementStatus ?? (amt <= 0.005 ? 'paid' : 'pending');
          const stmtId = cardStatementDocId(u.uid, mergedCard.id, lastClosedCycleKey);
          const stmt: CardStatement = {
            id: stmtId,
            cardId: mergedCard.id,
            cycleKey: lastClosedCycleKey,
            cutoffDate: dates.cutoffISO,
            dueDate: dates.dueISO,
            statementAmount: amt,
            mode: 'override',
            paidAmount: status === 'paid' ? amt : (existingStmt?.paidAmount ?? 0),
            status,
            ...(status === 'paid' ? { paidAt: existingStmt?.paidAt ?? todayISO } : {}),
            note: 'Importado desde hoja de cálculo',
            ...(existingStmt?.snapshot ? { snapshot: existingStmt.snapshot } : {}),
          };
          statementsToSave.push(stmt);
        }
      }

      // 2. Create brand new cards
      for (const item of payload.toCreate) {
        const newRef = doc(collection(db, 'cards'));
        batch.set(newRef, serializeCardForFirestore(u.uid, item.card));
        created += 1;

        if (item.statementAmount !== undefined || item.statementStatus !== undefined) {
          const newCard: CreditCard = { ...item.card, id: newRef.id };
          const { lastClosedCycleKey } = getCurrentAndLastClosedCycleKeys(newCard, now);
          const dates = getBillingCycleDates(newCard, lastClosedCycleKey);
          const amt = Math.min(
            100000000,
            Math.max(0, Math.round((item.statementAmount ?? 0) * 100) / 100)
          );
          const status: CardStatementStatus =
            item.statementStatus ?? (amt <= 0.005 ? 'paid' : 'pending');
          const stmtId = cardStatementDocId(u.uid, newRef.id, lastClosedCycleKey);
          const stmt: CardStatement = {
            id: stmtId,
            cardId: newRef.id,
            cycleKey: lastClosedCycleKey,
            cutoffDate: dates.cutoffISO,
            dueDate: dates.dueISO,
            statementAmount: amt,
            mode: 'override',
            paidAmount: status === 'paid' ? amt : 0,
            status,
            ...(status === 'paid' ? { paidAt: todayISO } : {}),
            note: 'Importado desde hoja de cálculo',
          };
          statementsToSave.push(stmt);
        }
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'cards/upsert');
      }

      if (statementsToSave.length > 0) {
        const updatedKeys = new Set(statementsToSave.map((s) => `${s.cardId}::${s.cycleKey}`));
        const kept = latestCardStatementsRef.current.filter(
          (s) => !updatedKeys.has(`${s.cardId}::${s.cycleKey}`)
        );
        commitLocalCardStatements([...statementsToSave, ...kept]);

        try {
          const stmtBatch = writeBatch(db);
          for (const stmt of statementsToSave) {
            stmtBatch.set(
              doc(db, 'cardStatements', stmt.id),
              serializeCardStatementForFirestore(u.uid, stmt)
            );
          }
          await stmtBatch.commit();
        } catch (stmtErr) {
          console.warn('No se pudieron sincronizar los estados de cuenta importados en la nube', stmtErr);
        }
      }

      return { ok: true, created, updated, statementsSaved: statementsToSave.length };
    },
    [ensureAuthenticatedUser, commitLocalCardStatements]
  );

  const importState = useCallback(
    async (next: FinanceState): Promise<boolean> => replaceAccountData(next),
    [replaceAccountData]
  );

  const loadSeedData = useCallback(
    async (): Promise<boolean> => replaceAccountData(createSeedState()),
    [replaceAccountData]
  );

  const resetAllData = useCallback(
    async (): Promise<boolean> => replaceAccountData(createEmptyState()),
    [replaceAccountData]
  );

  return {
    state,
    user,
    authLoading,
    cloudReady,
    authNotice,
    showOpenInBrowser,
    privacyMode,
    colorScheme,
    appIcon,
    signIn: handleSignIn,
    signOut: handleSignOut,
    setColorScheme,
    setAppIcon,
    toggleLightDark,
    togglePrivacyMode,
    addTransaction,
    addPreviewTransaction,
    addTransactionsBulk,
    updateTransaction,
    deleteTransaction,
    restoreTransaction,
    convertTransactionToMsi,
    advanceMsiInstallment,
    liquidateMsiPlan,
    addCard,
    addCardsBulk,
    updateCard,
    deleteCard,
    upsertCardsWithStatements,
    addSubscription,
    updateSubscription,
    deleteSubscription,
    restoreSubscription,
    saveBudgetItem,
    deleteBudgetItem,
    restoreBudgetItem,
    saveCardStatement,
    recordCardStatementPayment,
    markCardStatementStatus,
    deleteCardStatement,
    deferClosedCycleToMsi,
    undoDeferClosedCycleToMsi,
    importState,
    loadSeedData,
    resetAllData,
  };
}
