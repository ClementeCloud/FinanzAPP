export type TransactionType = 'expense' | 'income';

export type DefaultExpenseCategory =
  | 'Súper'
  | 'Comida'
  | 'Transporte'
  | 'Gimnasio'
  | 'Servicios'
  | 'Entretenimiento'
  | 'Salud'
  | 'Otros';

/** Expense categories support both built-in presets and user-created custom categories. */
export type ExpenseCategory = DefaultExpenseCategory | (string & {});

export type IncomeCategory = 'Nómina' | 'Extra';

export type Category = ExpenseCategory | IncomeCategory;

export type MsiTerm = number;

export const MSI_MIN_MONTHS = 2;
export const MSI_MAX_MONTHS = 48;

export type CardColorKey = 'obsidian' | 'ocean' | 'emerald' | 'ruby' | 'gold' | 'titanium';

export type CardNetwork = 'visa' | 'mastercard' | 'amex';

export type CardFinish = 'matte' | 'metallic';

export type AppIconVariant = 'dark' | 'light';

export type CurrencyCode = 'MXN' | 'USD';

export type SubscriptionCycle = 'monthly' | 'annual';

export type SubscriptionCategory = 'video' | 'music_gaming' | 'cloud_ai' | 'other';

export type CatalogCategory = 'Video' | 'Música' | 'Nube/IA' | 'Gaming' | 'Otros';

export type TabId = 'resumen' | 'movimientos' | 'tarjetas' | 'presupuestos';

export type ColorSchemePreference = 'dark' | 'light' | 'light dark';

export type BudgetIconKey =
  | 'cart'
  | 'utensils'
  | 'car'
  | 'dumbbell'
  | 'zap'
  | 'film'
  | 'heart'
  | 'tag'
  | 'home'
  | 'plane'
  | 'paw'
  | 'gift'
  | 'graduation'
  | 'sparkles';

export type BudgetType = 'fixed' | 'variable';

export interface BudgetItem {
  id: string;
  category: string;
  limit: number;
  type: BudgetType;
  dueDay?: number; // 1 - 31 (optional, used for fixed expense ordering)
  paymentMethodId?: string; // optional 'debit' or creditCard.id for fixed expenses
  color?: string;
  icon?: BudgetIconKey;
}

export interface CustomCategoryItem {
  name: string;
  color: string;
  icon: BudgetIconKey;
}

export interface CreditCard {
  id: string;
  name: string;
  bank: string;
  color: CardColorKey;
  limit: number;
  cutoffDay: number; // 1 - 31
  paymentDueDay: number; // 1 - 31
  bankTemplateId?: string;
  last4?: string;
  hideLast4?: boolean;
  network?: CardNetwork;
  finish?: CardFinish;
  customGradient?: string;
  nickname?: string;
  customImageUrl?: string;
  showTextOverlay?: boolean;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  description: string;
  category: Category;
  date: string; // YYYY-MM-DD
  paymentMethodId: string; // 'debit' or creditCard.id
  isMsi?: boolean;
  msiMonths?: MsiTerm; // 2..48
  msiPaidMonths?: number; // 0..msiMonths (includes prior paid installments & auto-advanced ones)
  msiStartCycleKey?: string; // YYYY-MM cycle of installment #1
  msiSettled?: boolean; // true when plan is fully paid / liquidated
  subscriptionId?: string; // optional link to Subscription for anti-duplication
}

export interface PriceHistoryEntry {
  price: number;
  currency: CurrencyCode;
  changedAt: string; // YYYY-MM-DD
}

export interface SplitMember {
  id: string;
  name: string;
  paidMonthKey?: string; // YYYY-MM when member paid their share
}

export interface Subscription {
  id: string;
  serviceId: string;
  name: string;
  category: SubscriptionCategory;
  amount: number; // Price in `currency` per billing cycle
  cycle: SubscriptionCycle;
  billingDay: number; // 1 - 31
  paymentMethodId: string; // 'debit' or creditCard.id
  color: string;
  badgeText: string;
  active: boolean;
  createdAt?: string; // YYYY-MM-DD when added
  // Enhanced catalog, branding, split, trial, currency & price tracking fields
  platformId?: string;
  planId?: string;
  planName?: string;
  currency?: CurrencyCode;
  logoSlug?: string;
  customLogoUrl?: string;
  isShared?: boolean;
  splitCount?: number; // Total people splitting (including user), 2..10
  splitMembers?: SplitMember[]; // Other people who pay user
  isTrial?: boolean;
  trialEndDate?: string; // YYYY-MM-DD
  priceHistory?: PriceHistoryEntry[];
  ignoredCatalogPrice?: number;
  markedForCancel?: boolean;
}

export interface CatalogPlan {
  id: string;
  name: string;
  monthlyPriceMXN: number;
  annualPriceMXN: number | null;
  currency: CurrencyCode;
  features: string;
}

export interface CatalogPlatform {
  id: string;
  name: string;
  category: CatalogCategory;
  brandColor: string;
  logoSlug: string;
  badgeText: string;
  plans: CatalogPlan[];
}

export interface StreamingCatalog {
  version: string;
  lastUpdated: string;
  platforms: CatalogPlatform[];
}

export type CardStatementMode = 'override' | 'add';

export type CardStatementStatus = 'pending' | 'paid';

export interface CardStatementSnapshot {
  trackedExpenses: number;
  trackedServices: number;
  trackedMsi: number;
  msiIdsAdvanced?: string[];
}

export interface CardStatement {
  id: string;
  cardId: string;
  cycleKey: string; // e.g. "2026-12" (YYYY-MM of the cutoff date)
  cutoffDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  statementAmount: number;
  mode: CardStatementMode;
  paidAmount: number;
  status: CardStatementStatus;
  paidAt?: string; // YYYY-MM-DD
  note?: string;
  snapshot?: CardStatementSnapshot;
}

/** Legacy category-to-limit map retained for backwards-compatible JSON imports and migration. */
export type BudgetsMap = Partial<Record<DefaultExpenseCategory, number>> & Record<string, number | undefined>;

export interface FinanceState {
  version: number;
  transactions: Transaction[];
  cards: CreditCard[];
  budgets: BudgetsMap;
  budgetItems: BudgetItem[];
  customCategories: CustomCategoryItem[];
  subscriptions: Subscription[];
  cardStatements: CardStatement[];
}

export const EXPENSE_CATEGORIES: DefaultExpenseCategory[] = [
  'Súper',
  'Comida',
  'Transporte',
  'Gimnasio',
  'Servicios',
  'Entretenimiento',
  'Salud',
  'Otros',
];

export const INCOME_CATEGORIES: IncomeCategory[] = ['Nómina', 'Extra'];

export const MSI_TERMS: number[] = [3, 6, 9, 12, 15, 18, 24];

export const CATEGORY_COLORS: Record<string, string> = {
  Súper: '#30D158',
  Comida: '#FF9F0A',
  Transporte: '#0A84FF',
  Gimnasio: '#5AC8FA',
  Servicios: '#FFD60A',
  Entretenimiento: '#FF375F',
  Salud: '#2AC3B8',
  Otros: '#8E8E93',
  'Pago de tarjeta': '#5E5CE6',
  Nómina: '#30D158',
  Extra: '#38BDF8',
};

export const BUDGET_COLOR_PALETTE: { hex: string; label: string }[] = [
  { hex: '#0A84FF', label: 'Azul' },
  { hex: '#30D158', label: 'Verde' },
  { hex: '#FF9F0A', label: 'Ámbar' },
  { hex: '#FF375F', label: 'Rosa' },
  { hex: '#AF52DE', label: 'Morado' },
  { hex: '#2AC3B8', label: 'Turquesa' },
  { hex: '#FF6B35', label: 'Naranja' },
  { hex: '#8E8E93', label: 'Gris' },
];

export const CARD_THEMES: Record<
  CardColorKey,
  { label: string; gradient: string; swatch: string; textLight: boolean }
> = {
  obsidian: {
    label: 'Obsidiana',
    gradient: 'linear-gradient(135deg, #24262B 0%, #101114 55%, #1D212A 100%)',
    swatch: '#1C1E24',
    textLight: true,
  },
  ocean: {
    label: 'Azul Cobalto',
    gradient: 'linear-gradient(135deg, #0D47A1 0%, #0A2756 58%, #0F6CBD 100%)',
    swatch: '#0D52A8',
    textLight: true,
  },
  emerald: {
    label: 'Esmeralda',
    gradient: 'linear-gradient(135deg, #0E6B4F 0%, #073B2C 60%, #128562 100%)',
    swatch: '#0F6F52',
    textLight: true,
  },
  ruby: {
    label: 'Carmesí',
    gradient: 'linear-gradient(135deg, #9B1C2E 0%, #580E1A 60%, #BD263D 100%)',
    swatch: '#A81F33',
    textLight: true,
  },
  gold: {
    label: 'Oro Cepillado',
    gradient: 'linear-gradient(135deg, #B58938 0%, #6E5118 62%, #C99D4A 100%)',
    swatch: '#B58938',
    textLight: true,
  },
  titanium: {
    label: 'Titanio',
    gradient: 'linear-gradient(135deg, #525864 0%, #2C3038 58%, #676E7D 100%)',
    swatch: '#5A606E',
    textLight: true,
  },
};
