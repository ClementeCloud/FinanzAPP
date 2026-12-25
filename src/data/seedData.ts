import type {
  BudgetsMap,
  CreditCard,
  FinanceState,
  Subscription,
  Transaction,
} from '../types/finance';
import { toISODate } from '../utils/format';

function daysAgo(days: number, ref: Date = new Date()): string {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - days);
  return toISODate(d);
}

function monthsAgoDay(monthsAgo: number, day: number, ref: Date = new Date()): string {
  const d = new Date(ref.getFullYear(), ref.getMonth() - monthsAgo, Math.min(day, 28));
  return toISODate(d);
}

function shiftDayOfMonth(baseDay: number, delta: number): number {
  return (((baseDay - 1 + delta) % 28) + 28) % 28 + 1;
}

export const DEFAULT_EMPTY_BUDGETS: BudgetsMap = {};

export function createEmptyState(): FinanceState {
  return {
    version: 4,
    transactions: [],
    cards: [],
    budgets: {},
    budgetItems: [],
    customCategories: [],
    subscriptions: [],
    cardStatements: [],
  };
}

export function createSeedState(ref: Date = new Date()): FinanceState {
  const todayDay = Math.min(ref.getDate(), 28);

  const bbvaCutoff = shiftDayOfMonth(todayDay, -2); // Just cut off 2 days ago -> Best card to use today!
  const bbvaDue = shiftDayOfMonth(bbvaCutoff, 20);

  const nuDue = shiftDayOfMonth(todayDay, 4); // Due in 4 days -> Featured in "Próximo vencimiento"!
  const nuCutoff = shiftDayOfMonth(nuDue, -20);

  const amexCutoff = shiftDayOfMonth(todayDay, 12);
  const amexDue = shiftDayOfMonth(todayDay, 9);

  const cards: CreditCard[] = [
    {
      id: 'card-bbva',
      name: 'BBVA Azul',
      bank: 'BBVA',
      color: 'ocean',
      limit: 45000,
      cutoffDay: bbvaCutoff,
      paymentDueDay: bbvaDue,
      bankTemplateId: 'bbva-azul',
      last4: '4821',
      hideLast4: false,
      network: 'visa',
      finish: 'matte',
      nickname: 'Uso diario',
    },
    {
      id: 'card-nu',
      name: 'Nu Crédito',
      bank: 'Nu México',
      color: 'obsidian',
      limit: 26000,
      cutoffDay: nuCutoff,
      paymentDueDay: nuDue,
      bankTemplateId: 'nu-morado',
      last4: '9104',
      hideLast4: false,
      network: 'mastercard',
      finish: 'matte',
      nickname: 'Suscripciones',
    },
    {
      id: 'card-amex',
      name: 'Gold Elite',
      bank: 'American Express',
      color: 'gold',
      limit: 72000,
      cutoffDay: amexCutoff,
      paymentDueDay: amexDue,
      bankTemplateId: 'amex-gold',
      last4: '3007',
      hideLast4: false,
      network: 'amex',
      finish: 'metallic',
      nickname: 'Viajes y restaurantes',
    },
  ];

  const currentMonthDay = (preferredOffset: number) => {
    const day = Math.max(1, ref.getDate() - preferredOffset);
    return toISODate(new Date(ref.getFullYear(), ref.getMonth(), day));
  };

  const transactions: Transaction[] = [
    {
      id: 'tx-nomina-1',
      type: 'income',
      amount: 21500,
      description: 'Nómina Quincenal (1ª quincena)',
      category: 'Nómina',
      date: toISODate(new Date(ref.getFullYear(), ref.getMonth(), Math.min(1, ref.getDate()))),
      paymentMethodId: 'debit',
    },
    {
      id: 'tx-nomina-2',
      type: 'income',
      amount: 21500,
      description: 'Nómina Quincenal (2ª quincena)',
      category: 'Nómina',
      date: toISODate(new Date(ref.getFullYear(), ref.getMonth(), Math.min(15, ref.getDate()))),
      paymentMethodId: 'debit',
    },
    {
      id: 'tx-extra-1',
      type: 'income',
      amount: 5800,
      description: 'Asesoría de diseño UI freelance',
      category: 'Extra',
      date: currentMonthDay(6),
      paymentMethodId: 'debit',
    },
    {
      id: 'tx-msi-macbook',
      type: 'expense',
      amount: 21600,
      description: 'MacBook Air M3 · Apple Store',
      category: 'Otros',
      date: monthsAgoDay(3, 12, ref),
      paymentMethodId: 'card-bbva',
      isMsi: true,
      msiMonths: 12,
    },
    {
      id: 'tx-msi-vuelo',
      type: 'expense',
      amount: 7200,
      description: 'Vuelo Aeroméxico CDMX–Mérida',
      category: 'Entretenimiento',
      date: monthsAgoDay(1, 18, ref),
      paymentMethodId: 'card-amex',
      isMsi: true,
      msiMonths: 6,
    },
    {
      id: 'tx-msi-colchon',
      type: 'expense',
      amount: 11700,
      description: 'Colchón Luuna Original Queen',
      category: 'Otros',
      date: monthsAgoDay(4, 9, ref),
      paymentMethodId: 'card-nu',
      isMsi: true,
      msiMonths: 9,
    },
    {
      id: 'tx-exp-1',
      type: 'expense',
      amount: 2480.5,
      description: 'Chedraui Selecto despensa semanal',
      category: 'Súper',
      date: currentMonthDay(0),
      paymentMethodId: 'card-bbva',
    },
    {
      id: 'tx-exp-2',
      type: 'expense',
      amount: 465,
      description: 'Café Quentin & panadería artesanal',
      category: 'Comida',
      date: currentMonthDay(0),
      paymentMethodId: 'card-nu',
    },
    {
      id: 'tx-exp-3',
      type: 'expense',
      amount: 1890,
      description: 'Cena en Contramar con amigos',
      category: 'Comida',
      date: currentMonthDay(1),
      paymentMethodId: 'card-amex',
    },
    {
      id: 'tx-exp-4',
      type: 'expense',
      amount: 1240,
      description: 'Gasolina Shell V-Power',
      category: 'Transporte',
      date: currentMonthDay(2),
      paymentMethodId: 'card-bbva',
    },
    {
      id: 'tx-exp-5',
      type: 'expense',
      amount: 2150,
      description: 'Costco compras del mes',
      category: 'Súper',
      date: currentMonthDay(4),
      paymentMethodId: 'card-amex',
    },
    {
      id: 'tx-exp-6',
      type: 'expense',
      amount: 699,
      description: 'Mensualidad Smart Fit Black',
      category: 'Gimnasio',
      date: currentMonthDay(5),
      paymentMethodId: 'card-nu',
    },
    {
      id: 'tx-exp-7',
      type: 'expense',
      amount: 1480,
      description: 'Totalplay Fibra + Recibo CFE',
      category: 'Servicios',
      date: currentMonthDay(7),
      paymentMethodId: 'debit',
    },
    {
      id: 'tx-exp-8',
      type: 'expense',
      amount: 845,
      description: 'Farmacia San Pablo vitaminas',
      category: 'Salud',
      date: currentMonthDay(8),
      paymentMethodId: 'card-nu',
    },
    {
      id: 'tx-exp-9',
      type: 'expense',
      amount: 1520,
      description: 'Tacos Orinoco + Uber Eats semana',
      category: 'Comida',
      date: currentMonthDay(9),
      paymentMethodId: 'card-nu',
    },
    {
      id: 'tx-exp-10',
      type: 'expense',
      amount: 540,
      description: 'Recarga Tag PASE + Uber aeropuerto',
      category: 'Transporte',
      date: currentMonthDay(10),
      paymentMethodId: 'card-bbva',
    },
    {
      id: 'tx-exp-11',
      type: 'expense',
      amount: 890,
      description: 'Cinépolis VIP + boletos concierto',
      category: 'Entretenimiento',
      date: currentMonthDay(11),
      paymentMethodId: 'card-amex',
    },
    {
      id: 'tx-exp-12',
      type: 'expense',
      amount: 329,
      description: 'Apple One + iCloud+ 200GB',
      category: 'Servicios',
      date: currentMonthDay(12),
      paymentMethodId: 'card-bbva',
    },
    {
      id: 'tx-prev-1',
      type: 'income',
      amount: 43000,
      description: 'Nómina mensual anterior',
      category: 'Nómina',
      date: monthsAgoDay(1, 15, ref),
      paymentMethodId: 'debit',
    },
    {
      id: 'tx-prev-2',
      type: 'expense',
      amount: 3890,
      description: 'Súper mensual HEB',
      category: 'Súper',
      date: daysAgo(35, ref),
      paymentMethodId: 'card-bbva',
    },
  ];

  const trialEnd2Days = toISODate(
    new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + 2)
  );
  const currentMonthKey = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}`;

  const subscriptions: Subscription[] = [
    {
      id: 'sub-netflix',
      serviceId: 'netflix',
      platformId: 'netflix',
      planId: 'netflix-premium',
      planName: 'Premium',
      name: 'Netflix',
      category: 'video',
      amount: 369,
      currency: 'MXN',
      cycle: 'monthly',
      billingDay: shiftDayOfMonth(todayDay, 2),
      paymentMethodId: 'card-nu',
      color: '#E50914',
      logoSlug: 'netflix',
      badgeText: 'N',
      active: true,
      isShared: true,
      splitCount: 3,
      splitMembers: [
        { id: 'm-ana', name: 'Ana', paidMonthKey: currentMonthKey },
        { id: 'm-luis', name: 'Luis' },
      ],
    },
    {
      id: 'sub-spotify',
      serviceId: 'spotify',
      platformId: 'spotify',
      planId: 'spotify-family',
      planName: 'Familiar',
      name: 'Spotify',
      category: 'music_gaming',
      amount: 199,
      currency: 'MXN',
      cycle: 'monthly',
      billingDay: shiftDayOfMonth(todayDay, 3),
      paymentMethodId: 'card-nu',
      color: '#1DB954',
      logoSlug: 'spotify',
      badgeText: 'S',
      active: true,
      isShared: true,
      splitCount: 4,
      splitMembers: [
        { id: 'm-sofia', name: 'Sofía', paidMonthKey: currentMonthKey },
        { id: 'm-diego', name: 'Diego', paidMonthKey: currentMonthKey },
        { id: 'm-fer', name: 'Fer' },
      ],
    },
    {
      id: 'sub-chatgpt',
      serviceId: 'chatgpt-plus',
      platformId: 'chatgpt-plus',
      planId: 'chatgpt-plus-usd',
      planName: 'Plus ($20 USD)',
      name: 'ChatGPT Plus',
      category: 'cloud_ai',
      amount: 20,
      currency: 'USD',
      cycle: 'monthly',
      billingDay: shiftDayOfMonth(todayDay, 11),
      paymentMethodId: 'card-amex',
      color: '#10A37F',
      logoSlug: 'openai',
      badgeText: 'AI',
      active: true,
    },
    {
      id: 'sub-icloud',
      serviceId: 'icloud',
      platformId: 'icloud',
      planId: 'icloud-200gb',
      planName: '200 GB',
      name: 'iCloud+',
      category: 'cloud_ai',
      amount: 49,
      currency: 'MXN',
      cycle: 'monthly',
      billingDay: shiftDayOfMonth(todayDay, 14),
      paymentMethodId: 'card-bbva',
      color: '#007AFF',
      logoSlug: 'icloud',
      badgeText: 'iC+',
      active: true,
    },
    {
      id: 'sub-appletv',
      serviceId: 'apple-tv',
      platformId: 'apple-tv',
      planId: 'appletv-standard',
      planName: 'Estándar',
      name: 'Apple TV+',
      category: 'video',
      amount: 199,
      currency: 'MXN',
      cycle: 'monthly',
      billingDay: shiftDayOfMonth(todayDay, 2),
      paymentMethodId: 'card-bbva',
      color: '#1C1C1E',
      logoSlug: 'appletv',
      badgeText: 'tv+',
      active: true,
      isTrial: true,
      trialEndDate: trialEnd2Days,
    },
  ];

  return {
    version: 4,
    transactions,
    cards,
    budgets: {},
    budgetItems: [],
    customCategories: [],
    subscriptions,
    cardStatements: [],
  };
}
