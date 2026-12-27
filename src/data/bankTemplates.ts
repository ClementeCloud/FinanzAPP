import type { CardColorKey, CardFinish, CardNetwork } from '../types/finance';

export type BankGroup =
  | 'BBVA'
  | 'Nu'
  | 'Banamex'
  | 'Santander'
  | 'HSBC'
  | 'Amex'
  | 'Otras';

export type BankBrandMark =
  | 'bbva'
  | 'nu'
  | 'banamex'
  | 'santander'
  | 'hsbc'
  | 'amex'
  | 'plata'
  | 'hey'
  | 'mercadopago'
  | 'banorte'
  | 'stori'
  | 'klar'
  | 'didi'
  | 'scotiabank'
  | 'inbursa'
  | 'custom';

export interface BankCardTemplate {
  id: string;
  bankGroup: BankGroup;
  bank: string;
  cardName: string;
  wordmark: string;
  tierLabel?: string;
  brandMark: BankBrandMark;
  gradient: string;
  swatch: string;
  accentColor?: string;
  textColor: 'light' | 'dark';
  defaultNetwork: CardNetwork;
  defaultFinish: CardFinish;
  fallbackColor: CardColorKey;
  pattern?:
    | 'hsbc-geo'
    | 'amex-frame'
    | 'plata-slash'
    | 'nu-glow'
    | 'bbva-wave'
    | 'likeu-ribbon'
    | 'banamex-prism'
    | 'infinite-carbon'
    | 'stori-arc'
    | 'klar-neon'
    | 'didi-glow'
    | 'none';
  wordmarkStyle?: string;
}

export const BANK_GROUPS: ('Todos' | BankGroup)[] = [
  'Todos',
  'BBVA',
  'Nu',
  'Banamex',
  'Santander',
  'HSBC',
  'Amex',
  'Otras',
];

export const BANK_CARD_TEMPLATES: BankCardTemplate[] = [
  // ── BBVA ────────────────────────────────────────────────────────────────────
  {
    id: 'bbva-azul',
    bankGroup: 'BBVA',
    bank: 'BBVA',
    cardName: 'BBVA Azul',
    wordmark: 'BBVA',
    tierLabel: 'AZUL',
    brandMark: 'bbva',
    gradient: 'linear-gradient(135deg, #072146 0%, #004481 52%, #1973B8 100%)',
    swatch: '#004481',
    accentColor: '#5BBEFF',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'matte',
    fallbackColor: 'ocean',
    pattern: 'bbva-wave',
    wordmarkStyle: 'tracking-[0.14em] font-black',
  },
  {
    id: 'bbva-vive',
    bankGroup: 'BBVA',
    bank: 'BBVA',
    cardName: 'BBVA Vive',
    wordmark: 'BBVA',
    tierLabel: 'VIVE',
    brandMark: 'bbva',
    gradient: 'linear-gradient(135deg, #028484 0%, #0A5C88 55%, #072146 100%)',
    swatch: '#028484',
    accentColor: '#2DCCCD',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'matte',
    fallbackColor: 'emerald',
    pattern: 'bbva-wave',
    wordmarkStyle: 'tracking-[0.14em] font-black',
  },
  {
    id: 'bbva-oro',
    bankGroup: 'BBVA',
    bank: 'BBVA',
    cardName: 'BBVA Oro',
    wordmark: 'BBVA',
    tierLabel: 'ORO',
    brandMark: 'bbva',
    gradient: 'linear-gradient(135deg, #B58C38 0%, #D9B768 48%, #735418 100%)',
    swatch: '#C29A45',
    accentColor: '#F6DF9F',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'metallic',
    fallbackColor: 'gold',
    pattern: 'bbva-wave',
    wordmarkStyle: 'tracking-[0.14em] font-black',
  },
  {
    id: 'bbva-platino',
    bankGroup: 'BBVA',
    bank: 'BBVA',
    cardName: 'BBVA Platino',
    wordmark: 'BBVA',
    tierLabel: 'PLATINO',
    brandMark: 'bbva',
    gradient: 'linear-gradient(135deg, #323945 0%, #636C7B 48%, #1C2026 100%)',
    swatch: '#4C5361',
    accentColor: '#CBD5E1',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'metallic',
    fallbackColor: 'titanium',
    pattern: 'bbva-wave',
    wordmarkStyle: 'tracking-[0.14em] font-black',
  },
  {
    id: 'bbva-infinite',
    bankGroup: 'BBVA',
    bank: 'BBVA',
    cardName: 'BBVA Infinite',
    wordmark: 'BBVA',
    tierLabel: 'INFINITE',
    brandMark: 'bbva',
    gradient: 'linear-gradient(135deg, #16181D 0%, #08090C 52%, #1E293B 100%)',
    swatch: '#0D1017',
    accentColor: '#94A3B8',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'metallic',
    fallbackColor: 'obsidian',
    pattern: 'infinite-carbon',
    wordmarkStyle: 'tracking-[0.14em] font-black',
  },

  // ── Nu ──────────────────────────────────────────────────────────────────────
  {
    id: 'nu-morado',
    bankGroup: 'Nu',
    bank: 'Nu México',
    cardName: 'Nu Morada',
    wordmark: 'nu',
    tierLabel: 'CRÉDITO',
    brandMark: 'nu',
    gradient: 'linear-gradient(135deg, #820AD1 0%, #6107A0 56%, #3C0366 100%)',
    swatch: '#820AD1',
    accentColor: '#C084FC',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'matte',
    fallbackColor: 'obsidian',
    pattern: 'nu-glow',
    wordmarkStyle: 'lowercase font-black tracking-[-0.06em] text-[20px]',
  },
  {
    id: 'nu-debito',
    bankGroup: 'Nu',
    bank: 'Nu México',
    cardName: 'Nu Débito',
    wordmark: 'nu',
    tierLabel: 'CUENTA NU · DÉBITO',
    brandMark: 'nu',
    gradient: 'linear-gradient(135deg, #A23CF0 0%, #7B0DC7 55%, #55078C 100%)',
    swatch: '#9B2EE8',
    accentColor: '#E9D5FF',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'metallic',
    fallbackColor: 'obsidian',
    pattern: 'nu-glow',
    wordmarkStyle: 'lowercase font-black tracking-[-0.06em] text-[20px]',
  },

  // ── Banamex ─────────────────────────────────────────────────────────────────
  {
    id: 'banamex-simplicity',
    bankGroup: 'Banamex',
    bank: 'Banamex',
    cardName: 'Banamex Simplicity',
    wordmark: 'banamex',
    tierLabel: 'SIMPLICITY',
    brandMark: 'banamex',
    gradient: 'linear-gradient(135deg, #003A70 0%, #0E6BA8 58%, #072244 100%)',
    swatch: '#0E6BA8',
    accentColor: '#E11D48',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'matte',
    fallbackColor: 'ocean',
    pattern: 'banamex-prism',
    wordmarkStyle: 'lowercase font-bold tracking-[-0.02em]',
  },
  {
    id: 'banamex-oro',
    bankGroup: 'Banamex',
    bank: 'Banamex',
    cardName: 'Banamex Oro',
    wordmark: 'banamex',
    tierLabel: 'ORO',
    brandMark: 'banamex',
    gradient: 'linear-gradient(135deg, #9E7827 0%, #D9B75E 50%, #6D4E11 100%)',
    swatch: '#B9943E',
    accentColor: '#FEF08A',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'metallic',
    fallbackColor: 'gold',
    pattern: 'banamex-prism',
    wordmarkStyle: 'lowercase font-bold tracking-[-0.02em]',
  },
  {
    id: 'banamex-costco',
    bankGroup: 'Banamex',
    bank: 'Banamex',
    cardName: 'Costco Banamex',
    wordmark: 'COSTCO',
    tierLabel: 'BANAMEX · REEMBOLSO',
    brandMark: 'banamex',
    gradient: 'linear-gradient(135deg, #004E9A 0%, #0A2E5C 52%, #C8102E 100%)',
    swatch: '#004E9A',
    accentColor: '#E31837',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'metallic',
    fallbackColor: 'ocean',
    pattern: 'banamex-prism',
    wordmarkStyle: 'font-black italic tracking-[0.04em]',
  },
  {
    id: 'banamex-platinum',
    bankGroup: 'Banamex',
    bank: 'Banamex',
    cardName: 'Banamex Platinum',
    wordmark: 'banamex',
    tierLabel: 'PLATINUM',
    brandMark: 'banamex',
    gradient: 'linear-gradient(135deg, #3D434F 0%, #7C8494 48%, #21252C 100%)',
    swatch: '#596070',
    accentColor: '#E2E8F0',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'metallic',
    fallbackColor: 'titanium',
    pattern: 'banamex-prism',
    wordmarkStyle: 'lowercase font-bold tracking-[-0.02em]',
  },

  // ── Santander ───────────────────────────────────────────────────────────────
  {
    id: 'santander-likeu-roja',
    bankGroup: 'Santander',
    bank: 'Santander',
    cardName: 'LikeU Roja',
    wordmark: 'Santander',
    tierLabel: 'LIKEU RED',
    brandMark: 'santander',
    gradient: 'linear-gradient(135deg, #EC0000 0%, #B8001A 55%, #6B000D 100%)',
    swatch: '#EC0000',
    accentColor: '#FF6B6B',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'matte',
    fallbackColor: 'ruby',
    pattern: 'likeu-ribbon',
    wordmarkStyle: 'font-bold tracking-[-0.02em]',
  },
  {
    id: 'santander-likeu-azul',
    bankGroup: 'Santander',
    bank: 'Santander',
    cardName: 'LikeU Azul',
    wordmark: 'Santander',
    tierLabel: 'LIKEU BLUE',
    brandMark: 'santander',
    gradient: 'linear-gradient(135deg, #0077CC 0%, #004E98 56%, #022B5B 100%)',
    swatch: '#0077CC',
    accentColor: '#60A5FA',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'matte',
    fallbackColor: 'ocean',
    pattern: 'likeu-ribbon',
    wordmarkStyle: 'font-bold tracking-[-0.02em]',
  },
  {
    id: 'santander-likeu-rosa',
    bankGroup: 'Santander',
    bank: 'Santander',
    cardName: 'LikeU Rosa',
    wordmark: 'Santander',
    tierLabel: 'LIKEU PINK',
    brandMark: 'santander',
    gradient: 'linear-gradient(135deg, #F72585 0%, #C9186A 56%, #7B0D44 100%)',
    swatch: '#F72585',
    accentColor: '#F9A8D4',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'matte',
    fallbackColor: 'ruby',
    pattern: 'likeu-ribbon',
    wordmarkStyle: 'font-bold tracking-[-0.02em]',
  },
  {
    id: 'santander-likeu-verde',
    bankGroup: 'Santander',
    bank: 'Santander',
    cardName: 'LikeU Verde',
    wordmark: 'Santander',
    tierLabel: 'LIKEU GREEN',
    brandMark: 'santander',
    gradient: 'linear-gradient(135deg, #0FA968 0%, #0A7B4B 56%, #054A2C 100%)',
    swatch: '#0FA968',
    accentColor: '#6EE7B7',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'matte',
    fallbackColor: 'emerald',
    pattern: 'likeu-ribbon',
    wordmarkStyle: 'font-bold tracking-[-0.02em]',
  },
  {
    id: 'santander-free',
    bankGroup: 'Santander',
    bank: 'Santander',
    cardName: 'Santander Free',
    wordmark: 'Santander',
    tierLabel: 'FREE',
    brandMark: 'santander',
    gradient: 'linear-gradient(135deg, #2B2D33 0%, #17181C 52%, #B80000 100%)',
    swatch: '#2B2D33',
    accentColor: '#EC0000',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'metallic',
    fallbackColor: 'obsidian',
    pattern: 'likeu-ribbon',
    wordmarkStyle: 'font-bold tracking-[-0.02em]',
  },
  {
    id: 'santander-fiesta',
    bankGroup: 'Santander',
    bank: 'Santander',
    cardName: 'Fiesta Rewards',
    wordmark: 'Santander',
    tierLabel: 'FIESTA REWARDS',
    brandMark: 'santander',
    gradient: 'linear-gradient(135deg, #523920 0%, #8C6434 48%, #2A1C0E 100%)',
    swatch: '#8C6434',
    accentColor: '#F59E0B',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'metallic',
    fallbackColor: 'gold',
    pattern: 'infinite-carbon',
    wordmarkStyle: 'font-bold tracking-[-0.02em]',
  },

  // ── HSBC ────────────────────────────────────────────────────────────────────
  {
    id: 'hsbc-2now',
    bankGroup: 'HSBC',
    bank: 'HSBC',
    cardName: 'HSBC 2Now',
    wordmark: 'HSBC',
    tierLabel: '2NOW · 2% CASHBACK',
    brandMark: 'hsbc',
    gradient: 'linear-gradient(135deg, #1E1F24 0%, #2D2F36 58%, #B8000F 100%)',
    swatch: '#26282E',
    accentColor: '#DB0011',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'metallic',
    fallbackColor: 'ruby',
    pattern: 'hsbc-geo',
    wordmarkStyle: 'font-extrabold tracking-[0.06em]',
  },
  {
    id: 'hsbc-zero',
    bankGroup: 'HSBC',
    bank: 'HSBC',
    cardName: 'HSBC Zero',
    wordmark: 'HSBC',
    tierLabel: 'ZERO',
    brandMark: 'hsbc',
    gradient: 'linear-gradient(135deg, #FFFFFF 0%, #F2F3F6 62%, #E2E5EC 100%)',
    swatch: '#DB0011',
    accentColor: '#DB0011',
    textColor: 'dark',
    defaultNetwork: 'visa',
    defaultFinish: 'matte',
    fallbackColor: 'titanium',
    pattern: 'hsbc-geo',
    wordmarkStyle: 'font-extrabold tracking-[0.06em]',
  },
  {
    id: 'hsbc-air',
    bankGroup: 'HSBC',
    bank: 'HSBC',
    cardName: 'HSBC Air',
    wordmark: 'HSBC',
    tierLabel: 'AIR',
    brandMark: 'hsbc',
    gradient: 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 55%, #BFDBFE 100%)',
    swatch: '#3B82F6',
    accentColor: '#DB0011',
    textColor: 'dark',
    defaultNetwork: 'visa',
    defaultFinish: 'matte',
    fallbackColor: 'ocean',
    pattern: 'hsbc-geo',
    wordmarkStyle: 'font-extrabold tracking-[0.06em]',
  },
  {
    id: 'hsbc-premier',
    bankGroup: 'HSBC',
    bank: 'HSBC',
    cardName: 'HSBC Premier',
    wordmark: 'HSBC',
    tierLabel: 'PREMIER',
    brandMark: 'hsbc',
    gradient: 'linear-gradient(135deg, #18181B 0%, #3F1118 56%, #09090B 100%)',
    swatch: '#3F1118',
    accentColor: '#DB0011',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'metallic',
    fallbackColor: 'obsidian',
    pattern: 'hsbc-geo',
    wordmarkStyle: 'font-extrabold tracking-[0.06em]',
  },

  // ── American Express ────────────────────────────────────────────────────────
  {
    id: 'amex-verde',
    bankGroup: 'Amex',
    bank: 'American Express',
    cardName: 'Amex Verde',
    wordmark: 'AMERICAN EXPRESS',
    tierLabel: 'THE GREEN CARD',
    brandMark: 'amex',
    gradient: 'linear-gradient(135deg, #007A53 0%, #005C3E 56%, #003D29 100%)',
    swatch: '#006B48',
    accentColor: '#6EE7B7',
    textColor: 'light',
    defaultNetwork: 'amex',
    defaultFinish: 'matte',
    fallbackColor: 'emerald',
    pattern: 'amex-frame',
    wordmarkStyle: 'font-black tracking-[0.12em] text-[11px]',
  },
  {
    id: 'amex-gold',
    bankGroup: 'Amex',
    bank: 'American Express',
    cardName: 'Gold Card',
    wordmark: 'AMERICAN EXPRESS',
    tierLabel: 'GOLD CARD · METAL',
    brandMark: 'amex',
    gradient: 'linear-gradient(135deg, #DEC072 0%, #B48C38 50%, #7C5C1A 100%)',
    swatch: '#B9923D',
    accentColor: '#FEF3C7',
    textColor: 'light',
    defaultNetwork: 'amex',
    defaultFinish: 'metallic',
    fallbackColor: 'gold',
    pattern: 'amex-frame',
    wordmarkStyle: 'font-black tracking-[0.12em] text-[11px]',
  },
  {
    id: 'amex-platinum',
    bankGroup: 'Amex',
    bank: 'American Express',
    cardName: 'Platinum Card',
    wordmark: 'AMERICAN EXPRESS',
    tierLabel: 'PLATINUM · METAL',
    brandMark: 'amex',
    gradient: 'linear-gradient(135deg, #E2E5EB 0%, #AEB5C2 48%, #737B87 100%)',
    swatch: '#A7AEB9',
    accentColor: '#FFFFFF',
    textColor: 'dark',
    defaultNetwork: 'amex',
    defaultFinish: 'metallic',
    fallbackColor: 'titanium',
    pattern: 'amex-frame',
    wordmarkStyle: 'font-black tracking-[0.12em] text-[11px]',
  },

  // ── Otras (Fintechs & Bancos MX) ────────────────────────────────────────────
  {
    id: 'plata-card',
    bankGroup: 'Otras',
    bank: 'Plata',
    cardName: 'Plata Card',
    wordmark: 'plata',
    tierLabel: 'CASHBACK',
    brandMark: 'plata',
    gradient: 'linear-gradient(135deg, #FF5A00 0%, #D93E00 46%, #141416 100%)',
    swatch: '#FF5A00',
    accentColor: '#FDBA74',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'matte',
    fallbackColor: 'obsidian',
    pattern: 'plata-slash',
    wordmarkStyle: 'lowercase font-extrabold tracking-[-0.03em]',
  },
  {
    id: 'hey-banco',
    bankGroup: 'Otras',
    bank: 'Hey Banco',
    cardName: 'Hey Banco',
    wordmark: 'hey',
    tierLabel: 'CRÉDITO',
    brandMark: 'hey',
    gradient: 'linear-gradient(135deg, #1E1E22 0%, #09090B 60%, #27272D 100%)',
    swatch: '#141417',
    accentColor: '#A1A1AA',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'matte',
    fallbackColor: 'obsidian',
    pattern: 'infinite-carbon',
    wordmarkStyle: 'lowercase font-black tracking-[-0.04em] text-[18px]',
  },
  {
    id: 'mercado-pago',
    bankGroup: 'Otras',
    bank: 'Mercado Pago',
    cardName: 'Mercado Pago',
    wordmark: 'mercado pago',
    tierLabel: 'CRÉDITO',
    brandMark: 'mercadopago',
    gradient: 'linear-gradient(135deg, #11131A 0%, #0C254A 54%, #009EE3 100%)',
    swatch: '#009EE3',
    accentColor: '#38BDF8',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'matte',
    fallbackColor: 'ocean',
    pattern: 'bbva-wave',
    wordmarkStyle: 'lowercase font-bold tracking-[-0.02em]',
  },
  {
    id: 'banorte-oro',
    bankGroup: 'Otras',
    bank: 'Banorte',
    cardName: 'Banorte Oro',
    wordmark: 'BANORTE',
    tierLabel: 'ORO',
    brandMark: 'banorte',
    gradient: 'linear-gradient(135deg, #B98E34 0%, #8A0017 62%, #47000C 100%)',
    swatch: '#8A0017',
    accentColor: '#FCD34D',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'metallic',
    fallbackColor: 'gold',
    pattern: 'banamex-prism',
    wordmarkStyle: 'font-black tracking-[0.1em]',
  },
  {
    id: 'banorte-att',
    bankGroup: 'Otras',
    bank: 'Banorte',
    cardName: 'Banorte AT&T',
    wordmark: 'BANORTE · AT&T',
    tierLabel: 'ELITE',
    brandMark: 'banorte',
    gradient: 'linear-gradient(135deg, #009FDB 0%, #0057B8 54%, #7A0014 100%)',
    swatch: '#007ACC',
    accentColor: '#38BDF8',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'metallic',
    fallbackColor: 'ocean',
    pattern: 'bbva-wave',
    wordmarkStyle: 'font-black tracking-[0.06em]',
  },
  {
    id: 'stori-card',
    bankGroup: 'Otras',
    bank: 'Stori',
    cardName: 'Stori',
    wordmark: 'stori',
    tierLabel: 'BLACK / CLÁSICA',
    brandMark: 'stori',
    gradient: 'linear-gradient(135deg, #003A40 0%, #006B68 52%, #00A884 100%)',
    swatch: '#008773',
    accentColor: '#34D399',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'matte',
    fallbackColor: 'emerald',
    pattern: 'stori-arc',
    wordmarkStyle: 'lowercase font-black tracking-[-0.04em] text-[18px]',
  },
  {
    id: 'klar-card',
    bankGroup: 'Otras',
    bank: 'Klar',
    cardName: 'Klar',
    wordmark: 'KLAR',
    tierLabel: 'PLATINO / CRÉDITO',
    brandMark: 'klar',
    gradient: 'linear-gradient(135deg, #101218 0%, #1B1F2E 58%, #0E1015 100%)',
    swatch: '#161A26',
    accentColor: '#38F2B0',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'metallic',
    fallbackColor: 'obsidian',
    pattern: 'klar-neon',
    wordmarkStyle: 'font-black tracking-[0.14em]',
  },
  {
    id: 'didi-card',
    bankGroup: 'Otras',
    bank: 'DiDi Card',
    cardName: 'DiDi Card',
    wordmark: 'DiDi Card',
    tierLabel: 'CASHBACK',
    brandMark: 'didi',
    gradient: 'linear-gradient(135deg, #FF7D41 0%, #FF5500 54%, #1A1A1F 100%)',
    swatch: '#FF661A',
    accentColor: '#FED7AA',
    textColor: 'light',
    defaultNetwork: 'mastercard',
    defaultFinish: 'matte',
    fallbackColor: 'ruby',
    pattern: 'didi-glow',
    wordmarkStyle: 'font-extrabold tracking-[-0.02em]',
  },
  {
    id: 'custom',
    bankGroup: 'Otras',
    bank: 'Personalizada',
    cardName: 'Mi Tarjeta',
    wordmark: 'CRÉDITO',
    brandMark: 'custom',
    gradient: 'linear-gradient(135deg, #24262B 0%, #101114 55%, #1D212A 100%)',
    swatch: '#24262B',
    textColor: 'light',
    defaultNetwork: 'visa',
    defaultFinish: 'matte',
    fallbackColor: 'obsidian',
    wordmarkStyle: 'font-bold tracking-[0.12em]',
  },
];

// Legacy template ID aliases so existing saved cards continue to resolve seamlessly
const LEGACY_TEMPLATE_ALIASES: Record<string, string> = {
  'banamex-clasica': 'banamex-simplicity',
  'santander-rojo': 'santander-likeu-roja',
  'santander-likeu': 'santander-likeu-roja',
  'hsbc-geo': 'hsbc-zero',
  'banorte-clasica': 'banorte-oro',
  scotiabank: 'santander-likeu-roja',
  inbursa: 'bbva-infinite',
};

export const CUSTOM_GRADIENT_PRESETS: {
  id: string;
  label: string;
  gradient: string;
  swatch: string;
  textColor: 'light' | 'dark';
}[] = [
  {
    id: 'grad-obsidian',
    label: 'Negro Mate',
    gradient: 'linear-gradient(135deg, #24262B 0%, #0D0E10 60%, #1E2128 100%)',
    swatch: '#16181D',
    textColor: 'light',
  },
  {
    id: 'grad-cobalt',
    label: 'Azul Marino',
    gradient: 'linear-gradient(135deg, #0D47A1 0%, #08234D 60%, #1976D2 100%)',
    swatch: '#0D47A1',
    textColor: 'light',
  },
  {
    id: 'grad-nu',
    label: 'Morado',
    gradient: 'linear-gradient(135deg, #820AD1 0%, #520587 60%, #320252 100%)',
    swatch: '#820AD1',
    textColor: 'light',
  },
  {
    id: 'grad-crimson',
    label: 'Rojo Metálico',
    gradient: 'linear-gradient(135deg, #D90429 0%, #8C031B 60%, #4F000E 100%)',
    swatch: '#C50425',
    textColor: 'light',
  },
  {
    id: 'grad-gold',
    label: 'Oro',
    gradient: 'linear-gradient(135deg, #D4AF5A 0%, #A37B28 55%, #6B4D12 100%)',
    swatch: '#B9923D',
    textColor: 'light',
  },
  {
    id: 'grad-emerald',
    label: 'Esmeralda',
    gradient: 'linear-gradient(135deg, #0E7C5B 0%, #064431 60%, #14A076 100%)',
    swatch: '#0E7C5B',
    textColor: 'light',
  },
  {
    id: 'grad-orange',
    label: 'Naranja',
    gradient: 'linear-gradient(135deg, #FF5A00 0%, #C43B00 58%, #1C1C1E 100%)',
    swatch: '#FF5A00',
    textColor: 'light',
  },
  {
    id: 'grad-silver',
    label: 'Platino',
    gradient: 'linear-gradient(135deg, #E2E5EB 0%, #AEB5C2 55%, #7F8796 100%)',
    swatch: '#B9C0CC',
    textColor: 'dark',
  },
];

export function resolveCardTemplate(templateId?: string, bankName?: string): BankCardTemplate {
  if (templateId) {
    const resolvedId = LEGACY_TEMPLATE_ALIASES[templateId] ?? templateId;
    const exact = BANK_CARD_TEMPLATES.find((t) => t.id === resolvedId);
    if (exact) return exact;
  }
  if (bankName) {
    const q = bankName.toLowerCase();
    const byName = BANK_CARD_TEMPLATES.find(
      (t) =>
        t.id !== 'custom' &&
        (q.includes(t.cardName.toLowerCase()) ||
          q.includes(t.bank.toLowerCase()) ||
          t.bank.toLowerCase().includes(q))
    );
    if (byName) return byName;
  }
  return BANK_CARD_TEMPLATES[BANK_CARD_TEMPLATES.length - 1];
}

function normalizeSearchToken(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const KNOWN_EXTERNAL_BANKS: {
  match: RegExp;
  bank: string;
  color: CardColorKey;
  network: CardNetwork;
  finish: CardFinish;
}[] = [
  { match: /\bopen\s*bank\b/, bank: 'OpenBank', color: 'obsidian', network: 'mastercard', finish: 'matte' },
  { match: /\bscotiabank|\bscotia\b/, bank: 'Scotiabank', color: 'ruby', network: 'visa', finish: 'matte' },
  { match: /\binbursa\b/, bank: 'Inbursa', color: 'obsidian', network: 'visa', finish: 'metallic' },
  { match: /\bbanregio\b/, bank: 'Banregio', color: 'ruby', network: 'visa', finish: 'matte' },
  { match: /\brappi\b/, bank: 'RappiCard', color: 'obsidian', network: 'visa', finish: 'matte' },
  { match: /\bvexi\b/, bank: 'Vexi', color: 'obsidian', network: 'amex', finish: 'matte' },
  { match: /\buala\b/, bank: 'Ualá', color: 'ocean', network: 'mastercard', finish: 'matte' },
  { match: /\binvex\b/, bank: 'INVEX', color: 'ruby', network: 'mastercard', finish: 'metallic' },
  { match: /\bafirme\b/, bank: 'Afirme', color: 'emerald', network: 'visa', finish: 'matte' },
  { match: /\bazteca\b/, bank: 'Banco Azteca', color: 'emerald', network: 'visa', finish: 'matte' },
  { match: /\bcoppel|\bbancoppel\b/, bank: 'BanCoppel', color: 'ocean', network: 'visa', finish: 'matte' },
  { match: /\bbajio|\bbanbajio\b/, bank: 'BanBajío', color: 'ocean', network: 'visa', finish: 'matte' },
  { match: /\bmifel\b/, bank: 'Banca Mifel', color: 'ocean', network: 'visa', finish: 'metallic' },
];

export interface InferredCardAppearance {
  bankTemplateId: string;
  bank: string;
  color: CardColorKey;
  network: CardNetwork;
  finish: CardFinish;
  swatch: string;
}

/**
 * Infers bank, official template, color, network, and finish from a typed card name
 * so creating a new card requires zero manual appearance configuration.
 */
export function inferCardAppearanceFromName(rawName: string): InferredCardAppearance {
  const trimmed = rawName.trim();
  const norm = normalizeSearchToken(trimmed);
  if (!norm) {
    return {
      bankTemplateId: 'custom',
      bank: '',
      color: 'obsidian',
      network: 'visa',
      finish: 'matte',
      swatch: '#24262B',
    };
  }

  // 1. Score official Mexican bank templates (excluding 'custom')
  let bestTpl: BankCardTemplate | null = null;
  let bestScore = 0;

  for (const tpl of BANK_CARD_TEMPLATES) {
    if (tpl.id === 'custom') continue;
    const normCard = normalizeSearchToken(tpl.cardName);
    const normBank = normalizeSearchToken(tpl.bank);
    const normWord = normalizeSearchToken(tpl.wordmark);
    const normTier = tpl.tierLabel ? normalizeSearchToken(tpl.tierLabel) : '';

    let score = 0;
    if (norm === normCard) {
      score = 100;
    } else if (normCard.length >= 3 && norm.includes(normCard)) {
      score = 80 + normCard.length;
    } else {
      const bankHit =
        (normBank.length >= 2 && new RegExp(`\\b${normBank}\\b`).test(norm)) ||
        (normWord.length >= 2 && new RegExp(`\\b${normWord}\\b`).test(norm)) ||
        (tpl.bankGroup === 'Banamex' && /\bcitibanamex\b/.test(norm)) ||
        (tpl.bankGroup === 'Amex' && /\b(amex|american express)\b/.test(norm)) ||
        (tpl.bankGroup === 'Nu' && /\b(nu|nubank)\b/.test(norm));

      if (bankHit) {
        score = 40;
        const tierTokens = normTier.split(' ').filter((w) => w.length >= 3);
        for (const tok of tierTokens) {
          if (norm.includes(tok)) score += 15;
        }
        const cardTokens = normCard.split(' ').filter((w) => w.length >= 3 && w !== normBank);
        for (const tok of cardTokens) {
          if (norm.includes(tok)) score += 18;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestTpl = tpl;
    }
  }

  if (bestTpl && bestScore >= 40) {
    return {
      bankTemplateId: bestTpl.id,
      bank: bestTpl.bank,
      color: bestTpl.fallbackColor,
      network: bestTpl.defaultNetwork,
      finish: bestTpl.defaultFinish,
      swatch: bestTpl.swatch,
    };
  }

  // 2. Check common Mexican banks/fintechs without dedicated visual templates (e.g. OpenBank)
  for (const ext of KNOWN_EXTERNAL_BANKS) {
    if (ext.match.test(norm)) {
      return {
        bankTemplateId: 'custom',
        bank: ext.bank,
        color: ext.color,
        network: ext.network,
        finish: ext.finish,
        swatch: '#24262B',
      };
    }
  }

  // 3. Generic keyword inference (tier/color/network) + fallback bank = first word or full name
  let color: CardColorKey = 'obsidian';
  let finish: CardFinish = 'matte';
  if (/\b(oro|gold|dorada)\b/.test(norm)) {
    color = 'gold';
    finish = 'metallic';
  } else if (/\b(platino|platinum|plata|silver)\b/.test(norm)) {
    color = 'titanium';
    finish = 'metallic';
  } else if (/\b(azul|blue|ocean)\b/.test(norm)) {
    color = 'ocean';
  } else if (/\b(verde|green|emerald)\b/.test(norm)) {
    color = 'emerald';
  } else if (/\b(roja|rojo|red|ruby)\b/.test(norm)) {
    color = 'ruby';
  }

  let network: CardNetwork = 'visa';
  if (/\b(amex|american express)\b/.test(norm)) {
    network = 'amex';
  } else if (/\b(mastercard|master|mc)\b/.test(norm)) {
    network = 'mastercard';
  }

  const fallbackBank = trimmed.split(/\s+/)[0]?.slice(0, 40) || trimmed.slice(0, 40);
  return {
    bankTemplateId: 'custom',
    bank: fallbackBank,
    color,
    network,
    finish,
    swatch: '#24262B',
  };
}

