import * as XLSX from 'xlsx';
import { resolveCardTemplate } from '../data/bankTemplates';
import type { CardUpsertCreateItem, CardUpsertUpdateItem } from '../store/useFinanceStore';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type CardNetwork,
  type CardStatementStatus,
  type Category,
  type CreditCard,
  type CustomCategoryItem,
  type Transaction,
  type TransactionType,
} from '../types/finance';
import type { CardBankingSummary } from './cardBilling';
import { toISODate } from './format';

export interface ParsedSheet {
  name: string;
  /** Raw non-empty stringified 2D cell grid preserved so header row can be changed live. */
  rawMatrix: string[][];
  /** 0-based index into rawMatrix that holds the column headers. */
  headerRowIndex: number;
  headers: string[];
  rows: Record<string, string>[];
}

export interface ParsedWorkbook {
  fileName: string;
  sheets: ParsedSheet[];
}

export interface TransactionColumnMapping {
  date: string;
  description: string;
  amount: string;
  category: string;
  type: string;
  paymentMethod: string;
}

export interface CardColumnMapping {
  name: string;
  bank: string;
  limit: string;
  balance: string;
  cutoffDay: string;
  paymentDueDay: string;
  status: string;
  last4: string;
  network: string;
}

export interface CardUpsertBuildResult {
  toCreate: CardUpsertCreateItem[];
  toUpdate: CardUpsertUpdateItem[];
  warnings: string[];
  skippedInvalid: number;
}

export const PRIVATE_SHEET_MESSAGE =
  'Esta hoja es privada. En Google Sheets toca Compartir → Acceso general → Cualquier persona con el enlace (Lector) y vuelve a intentar.';

/**
 * Checks if an HTTP response body is actually an HTML login/redirect wall instead of CSV data.
 */
export function isHtmlPrivacyWall(text: string): boolean {
  const head = text.trimStart().slice(0, 1500);
  return /<!doctype\s+html|<html[\s>]/i.test(head);
}

/**
 * Extracts spreadsheetId and optional gid from any Google Sheets URL format
 * (/edit, /view, /htmlview, /copy, ?gid=, &gid=, #gid=).
 */
export function parseGoogleSheetsExportUrl(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    const url = new URL(trimmed);
    if (!/(^|\.)docs\.google\.com$/i.test(url.hostname)) return null;

    const match = url.pathname.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
    if (!match) return null;
    const sheetId = match[1];

    const gidFromQuery = url.searchParams.get('gid');
    const gidFromHash = url.hash.match(/gid=([0-9]+)/)?.[1] ?? null;
    const gidFromRaw = trimmed.match(/[?&#]gid=([0-9]+)/)?.[1] ?? null;
    const gid = gidFromQuery || gidFromHash || gidFromRaw;

    return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
  } catch {
    return null;
  }
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const KNOWN_HEADER_KEYWORDS = [
  'fecha',
  'date',
  'dia',
  'concepto',
  'descripcion',
  'comercio',
  'detalle',
  'description',
  'merchant',
  'monto',
  'importe',
  'cantidad',
  'total',
  'amount',
  'cargo',
  'precio',
  'categoria',
  'rubro',
  'category',
  'tipo',
  'type',
  'movimiento',
  'tarjeta',
  'metodo',
  'cuenta',
  'pago',
  'banco',
  'limite',
  'corte',
  'vencimiento',
  'digitos',
  'nombre',
  'saldo',
  'estado',
  'estatus',
  'disponible',
];

function stringifyCell(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const y = cell.getFullYear();
    const m = String(cell.getMonth() + 1).padStart(2, '0');
    const d = String(cell.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(cell).trim();
}

/**
 * Automatically locates the real table header row, skipping blank rows or loose
 * title rows (e.g. "Control de Gastos 2026" or dashboard KPI headers) above the table.
 */
export function detectHeaderRowIndex(rawMatrix: string[][]): number {
  const maxInspect = Math.min(rawMatrix.length, 20);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < maxInspect; i++) {
    const row = rawMatrix[i];
    const nonEmpty = row.filter((c) => c.length > 0);
    if (nonEmpty.length === 0) continue;

    let textCells = 0;
    let keywordHits = 0;
    for (const cell of nonEmpty) {
      const cleanedNum = cell.replace(/[$€£,\s.+-]/g, '');
      const isPureNumber = cleanedNum.length > 0 && /^\d+$/.test(cleanedNum);
      if (!isPureNumber) textCells++;

      const norm = normalizeHeader(cell);
      if (KNOWN_HEADER_KEYWORDS.some((kw) => norm === kw || norm.includes(kw))) {
        keywordHits++;
      }
    }

    const multiColBonus = nonEmpty.length >= 2 ? 3 : -4;
    const score = keywordHits * 10 + textCells * 2 + multiColBonus - i * 0.15;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

/**
 * Rebuilds headers and row objects for a sheet using a chosen 0-based header row index.
 */
export function rebuildSheetWithHeaderRow(
  name: string,
  rawMatrix: string[][],
  headerRowIndex: number
): ParsedSheet {
  const safeHeaderIdx = Math.max(0, Math.min(headerRowIndex, Math.max(0, rawMatrix.length - 1)));
  const headerRow = rawMatrix[safeHeaderIdx] ?? [];

  let maxCols = headerRow.length;
  for (let i = safeHeaderIdx + 1; i < rawMatrix.length; i++) {
    if (rawMatrix[i].length > maxCols) maxCols = rawMatrix[i].length;
  }

  const rawHeaders: string[] = [];
  for (let c = 0; c < maxCols; c++) {
    const label = (headerRow[c] ?? '').trim();
    rawHeaders.push(label || `Columna ${c + 1}`);
  }

  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h) => {
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h} (${count + 1})`;
  });

  const rows: Record<string, string>[] = [];
  for (let i = safeHeaderIdx + 1; i < rawMatrix.length; i++) {
    const rowArr = rawMatrix[i];
    const obj: Record<string, string> = {};
    let hasAnyValue = false;
    for (let c = 0; c < headers.length; c++) {
      const val = (rowArr[c] ?? '').trim();
      obj[headers[c]] = val;
      if (val) hasAnyValue = true;
    }
    if (hasAnyValue) rows.push(obj);
  }

  return {
    name,
    rawMatrix,
    headerRowIndex: safeHeaderIdx,
    headers,
    rows,
  };
}

function extractWorkbookSheets(wb: XLSX.WorkBook, fileName: string): ParsedWorkbook {
  const sheets: ParsedSheet[] = [];

  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;

    const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
      raw: false,
    });

    const rawMatrix: string[][] = raw
      .map((r) => (Array.isArray(r) ? r.map(stringifyCell) : []))
      .filter((r) => r.some((cell) => cell.length > 0));

    if (rawMatrix.length < 2) continue;

    const headerRowIndex = detectHeaderRowIndex(rawMatrix);
    const parsed = rebuildSheetWithHeaderRow(name, rawMatrix, headerRowIndex);
    if (parsed.rows.length > 0) {
      sheets.push(parsed);
    }
  }

  return { fileName, sheets };
}

/**
 * Parses ANY uploaded file (.xlsx, .xls, .csv, .tsv) exclusively from ArrayBuffer
 * via SheetJS with cellDates + raw:false to preserve UTF-8 accents, quotes, and Excel dates.
 */
export function parseWorkbookBuffer(buffer: ArrayBuffer, fileName: string): ParsedWorkbook {
  const wb = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    raw: false,
    codepage: 65001,
  });
  return extractWorkbookSheets(wb, fileName);
}

/**
 * Parses CSV text exclusively via SheetJS (never .split(',')) so quoted cells,
 * embedded newlines, and comma-formatted amounts like "$1,500.00" stay aligned.
 */
export function parseCsvText(csvText: string, fileName: string): ParsedWorkbook {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const wb = XLSX.read(cleaned, {
    type: 'string',
    cellDates: true,
    raw: false,
  });
  return extractWorkbookSheets(wb, fileName);
}

function pickHeader(headers: string[], keywords: string[], exclude: string[] = []): string {
  const isExcluded = (h: string) => {
    const norm = normalizeHeader(h);
    return exclude.some((ex) => norm.includes(ex));
  };
  for (const kw of keywords) {
    const exact = headers.find((h) => !isExcluded(h) && normalizeHeader(h) === kw);
    if (exact) return exact;
  }
  for (const kw of keywords) {
    const partial = headers.find((h) => !isExcluded(h) && normalizeHeader(h).includes(kw));
    if (partial) return partial;
  }
  return '';
}

export function autoDetectTransactionMapping(headers: string[]): TransactionColumnMapping {
  return {
    date: pickHeader(headers, ['fecha', 'date', 'dia', 'day']),
    description: pickHeader(headers, [
      'concepto',
      'descripcion',
      'comercio',
      'detalle',
      'description',
      'merchant',
      'nombre',
    ]),
    amount: pickHeader(
      headers,
      ['monto', 'importe', 'cantidad', 'total', 'amount', 'cargo', 'precio'],
      ['disponible']
    ),
    category: pickHeader(headers, ['categoria', 'rubro', 'category', 'grupo']),
    type: pickHeader(headers, ['tipo', 'type', 'movimiento']),
    paymentMethod: pickHeader(headers, ['tarjeta', 'metodo', 'cuenta', 'pago', 'card', 'payment']),
  };
}

export function autoDetectCardMapping(headers: string[]): CardColumnMapping {
  // Explicitly ignore derived columns like "Disponible" and utilization percentages
  const ignoreDerived = ['disponible', 'available', 'porcentaje', 'uso'];
  return {
    name: pickHeader(headers, ['tarjeta', 'nombre', 'producto', 'name', 'card'], ignoreDerived),
    bank: pickHeader(headers, ['banco', 'institucion', 'emisor', 'bank'], ignoreDerived),
    limit: pickHeader(
      headers,
      ['limite', 'linea de credito', 'linea', 'credito', 'limit'],
      [...ignoreDerived, 'pago', 'fecha']
    ),
    balance: pickHeader(
      headers,
      ['saldo actual', 'saldo al corte', 'saldo', 'deuda', 'por pagar', 'adeudo', 'balance'],
      ignoreDerived
    ),
    cutoffDay: pickHeader(
      headers,
      ['dia corte', 'dia de corte', 'fecha de corte', 'corte', 'cutoff'],
      ignoreDerived
    ),
    paymentDueDay: pickHeader(
      headers,
      ['dia pago', 'dia de pago', 'limite de pago', 'fecha limite', 'fecha de pago', 'vencimiento', 'due', 'pago'],
      [...ignoreDerived, 'saldo', 'estado']
    ),
    status: pickHeader(headers, ['estado', 'estatus', 'status', 'situacion'], ignoreDerived),
    last4: pickHeader(headers, ['digitos', 'ultimos 4', 'terminacion', 'last4'], ignoreDerived),
    network: pickHeader(headers, ['red', 'marca', 'network'], ignoreDerived),
  };
}

/**
 * Generates and downloads the official single-sheet simple Excel template
 * (`Money_Tarjetas_Simple.xlsx`) preloaded with the user's current cards (or 2 examples)
 * and a dynamic Excel formula in column H (`Disponible`).
 */
export function downloadSimpleCardsTemplate(
  existingCards: CreditCard[],
  bankingSummaries: CardBankingSummary[] = []
): void {
  const bankingById = new Map(bankingSummaries.map((b) => [b.card.id, b]));

  const headers = [
    'Banco',
    'Tarjeta',
    'Limite',
    'Saldo_Actual',
    'Dia_Corte',
    'Dia_Pago',
    'Estado',
    'Disponible',
  ];

  const dataRows: (string | number)[][] =
    existingCards.length > 0
      ? existingCards.map((card) => {
          const summary = bankingById.get(card.id);
          const closed = summary?.lastClosedCycle;
          const balance = closed
            ? closed.status === 'pending'
              ? closed.remainingToPay
              : closed.cycleAmount
            : 0;
          const status =
            !closed || closed.status === 'paid' || closed.status === 'empty'
              ? 'Pagado'
              : 'Pendiente';
          return [
            card.bank,
            card.name,
            card.limit,
            Math.round(balance * 100) / 100,
            card.cutoffDay,
            card.paymentDueDay,
            status,
            '',
          ];
        })
      : [
          ['BBVA', 'BBVA Azul', 35000, 4200, 15, 5, 'Pendiente', ''],
          ['Nu', 'Nu Morada', 20000, 0, 12, 22, 'Pagado', ''],
        ];

  // Add 5 blank helper rows with the formula ready for additional cards
  const totalRows = dataRows.length + 5;
  const aoa: (string | number)[][] = [headers, ...dataRows];
  for (let i = 0; i < 5; i++) {
    aoa.push(['', '', '', '', '', '', '', '']);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  for (let r = 2; r <= totalRows + 1; r++) {
    const formula = `IF(B${r}="","",MAX(0,N(C${r})-IF(G${r}="Pagado",0,N(D${r}))))`;
    ws[`H${r}`] = { t: 'n', f: formula, z: '$#,##0.00' };
    if (ws[`C${r}`] && typeof ws[`C${r}`].v === 'number') ws[`C${r}`].z = '$#,##0.00';
    if (ws[`D${r}`] && typeof ws[`D${r}`].v === 'number') ws[`D${r}`].z = '$#,##0.00';
  }

  ws['!cols'] = [
    { wch: 16 }, // Banco
    { wch: 22 }, // Tarjeta
    { wch: 14 }, // Limite
    { wch: 15 }, // Saldo_Actual
    { wch: 11 }, // Dia_Corte
    { wch: 11 }, // Dia_Pago
    { wch: 13 }, // Estado
    { wch: 15 }, // Disponible
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Tarjetas');
  XLSX.writeFile(wb, 'Money_Tarjetas_Simple.xlsx');
}

/**
 * Cleans currency symbols ($, MXN, USD), spaces, and thousands commas before parsing.
 * Supports "$1,500.00", "MXN 2,450.5", "(350.00)", and European "1.500,00".
 */
export function parseFlexibleAmountAllowZero(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isNegativeAccounting = /^\(.*\)$/.test(trimmed);
  let cleaned = trimmed
    .replace(/[()]/g, '')
    .replace(/MXN|USD|EUR|MN|\$|€|£|\u00A0|\s/gi, '');

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  }

  cleaned = cleaned.replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const val = Number.parseFloat(cleaned);
  if (!Number.isFinite(val)) return null;
  return isNegativeAccounting ? -Math.abs(val) : val;
}

export function parseFlexibleAmount(raw: string): number | null {
  const val = parseFlexibleAmountAllowZero(raw);
  if (val === null || val === 0) return null;
  return val;
}

export function parseFlexibleDate(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const ymd = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    const y = Number.parseInt(ymd[1], 10);
    const m = Number.parseInt(ymd[2], 10);
    const d = Number.parseInt(ymd[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    let first = Number.parseInt(dmy[1], 10);
    let second = Number.parseInt(dmy[2], 10);
    let y = Number.parseInt(dmy[3], 10);
    if (y < 100) y += 2000;
    if (second > 12 && first <= 12) {
      const tmp = first;
      first = second;
      second = tmp;
    }
    if (second >= 1 && second <= 12 && first >= 1 && first <= 31) {
      return `${y}-${String(second).padStart(2, '0')}-${String(first).padStart(2, '0')}`;
    }
  }

  if (/^\d{5}(\.\d+)?$/.test(trimmed)) {
    const serial = Number.parseFloat(trimmed);
    const utcMs = Math.round((serial - 25569) * 86400 * 1000);
    const date = new Date(utcMs);
    if (!Number.isNaN(date.getTime())) {
      return toISODate(new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    }
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) return toISODate(parsed);
  return toISODate(new Date());
}

/**
 * Extracts a calendar day-of-month (1..31) from integers ("8"), text ("Día 8", "8 dic"),
 * or ISO/DMY dates ("2026-12-08", "08/12/2026"). Returns undefined if blank/unparseable.
 */
function parseFlexibleDayOfMonth(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed || /^[-–—n/a]+$/i.test(trimmed)) return undefined;

  if (/^\d{1,2}$/.test(trimmed)) {
    const n = Number.parseInt(trimmed, 10);
    return n >= 1 && n <= 31 ? n : undefined;
  }

  const iso = trimmed.match(/^\d{4}-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const d = Number.parseInt(iso[2], 10);
    return d >= 1 && d <= 31 ? d : undefined;
  }

  const dmy = trimmed.match(/^(\d{1,2})[/-]\d{1,2}[/-]\d{2,4}$/);
  if (dmy) {
    const d = Number.parseInt(dmy[1], 10);
    return d >= 1 && d <= 31 ? d : undefined;
  }

  const firstNum = trimmed.match(/\b(\d{1,2})\b/);
  if (firstNum) {
    const n = Number.parseInt(firstNum[1], 10);
    return n >= 1 && n <= 31 ? n : undefined;
  }

  return undefined;
}

function parseStatementStatusCell(raw: string): CardStatementStatus | undefined {
  const norm = normalizeHeader(raw);
  if (!norm) return undefined;
  if (
    norm.includes('pagad') ||
    norm.includes('liquid') ||
    norm.includes('corriente') ||
    norm.includes('saldad') ||
    norm === 'paid' ||
    norm === 'ok'
  ) {
    return 'paid';
  }
  if (
    norm.includes('pendient') ||
    norm.includes('por pagar') ||
    norm.includes('vencid') ||
    norm.includes('adeud') ||
    norm === 'pending'
  ) {
    return 'pending';
  }
  return undefined;
}

const CARD_ALIAS_CANONICAL: { match: RegExp; canonicalName: string; canonicalBank?: string }[] = [
  { match: /^(nu bank|nubank|nu mexico|nu morada|tarjeta nu)$/i, canonicalName: 'Nu Morada', canonicalBank: 'Nu' },
  {
    match: /^(azul rayados visa|bbva azul rayados|rayados visa|bbva rayados|azul rayados)$/i,
    canonicalName: 'BBVA Rayados',
    canonicalBank: 'BBVA',
  },
  {
    match: /^(tarjeta de credito open|openbank|open bank|open credit|tarjeta open)$/i,
    canonicalName: 'OpenBank',
    canonicalBank: 'OpenBank',
  },
  {
    match: /^(mercadopago|mercado pago|tarjeta mercado pago|mp)$/i,
    canonicalName: 'Mercado Pago',
    canonicalBank: 'Mercado Pago',
  },
];

function canonicalizeCardIdentity(rawName: string, rawBank: string): {
  displayName: string;
  displayBank: string;
  canonicalKey: string;
} {
  const normName = normalizeHeader(rawName);
  const normFull = normalizeHeader(`${rawBank} ${rawName}`);
  for (const entry of CARD_ALIAS_CANONICAL) {
    if (entry.match.test(normName) || entry.match.test(normFull)) {
      return {
        displayName: entry.canonicalName,
        displayBank: rawBank.trim() || entry.canonicalBank || entry.canonicalName,
        canonicalKey: normalizeHeader(entry.canonicalName),
      };
    }
  }
  return {
    displayName: rawName.trim().slice(0, 50),
    displayBank: (rawBank.trim() || rawName.trim()).slice(0, 50),
    canonicalKey: normName,
  };
}

function isSummaryOrTotalRow(name: string, bank: string): boolean {
  const combined = normalizeHeader(`${bank} ${name}`);
  return (
    combined.startsWith('total') ||
    combined.includes('total general') ||
    combined.includes('subtotal') ||
    combined === 'suma' ||
    combined === 'resumen'
  );
}

function findMatchingExistingCard(
  existingCards: CreditCard[],
  canonicalKey: string,
  normBank: string,
  last4?: string
): CreditCard | null {
  if (last4) {
    const byLast4 = existingCards.find((c) => c.last4 && c.last4 === last4);
    if (byLast4) return byLast4;
  }

  // Exact alias/canonical match first
  for (const card of existingCards) {
    const existingCanon = canonicalizeCardIdentity(card.name, card.bank).canonicalKey;
    const existingNameNorm = normalizeHeader(card.name);
    const existingNickNorm = card.nickname ? normalizeHeader(card.nickname) : '';
    if (
      existingCanon === canonicalKey ||
      existingNameNorm === canonicalKey ||
      (existingNickNorm && existingNickNorm === canonicalKey)
    ) {
      return card;
    }
  }

  // Soft containment match when bank is compatible
  for (const card of existingCards) {
    const existingNameNorm = normalizeHeader(card.name);
    const existingBankNorm = normalizeHeader(card.bank);
    const sameBank =
      !normBank ||
      existingBankNorm === normBank ||
      existingBankNorm.includes(normBank) ||
      normBank.includes(existingBankNorm);
    if (
      sameBank &&
      canonicalKey.length >= 4 &&
      existingNameNorm.length >= 4 &&
      (existingNameNorm.includes(canonicalKey) || canonicalKey.includes(existingNameNorm))
    ) {
      return card;
    }
  }

  return null;
}

function matchCategory(
  raw: string,
  type: TransactionType,
  customCategories: CustomCategoryItem[] = []
): Category {
  const norm = normalizeHeader(raw);
  if (type === 'income') {
    if (norm.includes('nomina') || norm.includes('sueldo') || norm.includes('salario')) return 'Nómina';
    return 'Extra';
  }
  const exactCustom = customCategories.find((c) => normalizeHeader(c.name) === norm);
  if (exactCustom) return exactCustom.name;

  const exact = EXPENSE_CATEGORIES.find((c) => normalizeHeader(c) === norm);
  if (exact) return exact;
  if (norm.includes('super') || norm.includes('despensa') || norm.includes('mercado')) return 'Súper';
  if (norm.includes('comida') || norm.includes('restaur') || norm.includes('cafe') || norm.includes('alimento'))
    return 'Comida';
  if (norm.includes('transp') || norm.includes('uber') || norm.includes('gasolina') || norm.includes('auto'))
    return 'Transporte';
  if (norm.includes('gym') || norm.includes('gimnasio') || norm.includes('deporte')) return 'Gimnasio';
  if (norm.includes('serv') || norm.includes('luz') || norm.includes('internet') || norm.includes('agua'))
    return 'Servicios';
  if (norm.includes('entret') || norm.includes('cine') || norm.includes('stream') || norm.includes('viaje'))
    return 'Entretenimiento';
  if (norm.includes('salud') || norm.includes('farmac') || norm.includes('medic') || norm.includes('doctor'))
    return 'Salud';
  return 'Otros';
}

export function buildTransactionsFromSheet(
  rows: Record<string, string>[],
  mapping: TransactionColumnMapping,
  existingTransactions: Transaction[],
  cards: CreditCard[],
  customCategories: CustomCategoryItem[] = []
): { toImport: Omit<Transaction, 'id'>[]; duplicateCount: number; skippedInvalid: number } {
  const existingKeys = new Set(
    existingTransactions.map(
      (t) => `${t.date}|${normalizeHeader(t.description)}|${Math.round(t.amount * 100)}`
    )
  );
  const toImport: Omit<Transaction, 'id'>[] = [];
  let duplicateCount = 0;
  let skippedInvalid = 0;

  for (const row of rows) {
    const rawAmount = mapping.amount ? row[mapping.amount] ?? '' : '';
    const parsedNum = parseFlexibleAmount(rawAmount);
    if (parsedNum === null) {
      skippedInvalid++;
      continue;
    }

    const rawDesc = mapping.description ? row[mapping.description] ?? '' : '';
    const rawDate = mapping.date ? row[mapping.date] ?? '' : '';
    const rawType = mapping.type ? normalizeHeader(row[mapping.type] ?? '') : '';
    const rawCat = mapping.category ? row[mapping.category] ?? '' : '';
    const rawMethod = mapping.paymentMethod ? normalizeHeader(row[mapping.paymentMethod] ?? '') : '';

    let type: TransactionType = 'expense';
    if (rawType.includes('ingres') || rawType.includes('income') || rawType.includes('abono')) {
      type = 'income';
    } else if (rawType.includes('gast') || rawType.includes('egres') || rawType.includes('cargo')) {
      type = 'expense';
    } else if (
      INCOME_CATEGORIES.some((c) => normalizeHeader(c) === normalizeHeader(rawCat))
    ) {
      type = 'income';
    }

    const amount = Math.min(100000000, Math.round(Math.abs(parsedNum) * 100) / 100);
    const date = parseFlexibleDate(rawDate);
    const category = matchCategory(rawCat, type, customCategories);
    const description = (rawDesc.trim() || category).slice(0, 100);

    let paymentMethodId = 'debit';
    if (type === 'expense' && rawMethod) {
      const matchedCard = cards.find(
        (c) =>
          normalizeHeader(c.name) === rawMethod ||
          normalizeHeader(c.name).includes(rawMethod) ||
          rawMethod.includes(normalizeHeader(c.name)) ||
          (c.last4 && rawMethod.includes(c.last4))
      );
      if (matchedCard) paymentMethodId = matchedCard.id;
    }

    const dedupeKey = `${date}|${normalizeHeader(description)}|${Math.round(amount * 100)}`;
    if (existingKeys.has(dedupeKey)) {
      duplicateCount++;
      continue;
    }
    existingKeys.add(dedupeKey);

    toImport.push({
      type,
      amount,
      description,
      category,
      date,
      paymentMethodId,
    });
  }

  return { toImport, duplicateCount, skippedInvalid };
}

/**
 * Smart Upsert parser for credit cards:
 * - Supports both `Money_Tarjetas_Simple.xlsx` and dashboard-style card sheets.
 * - Skips TOTAL GENERAL / summary rows and ignores derived "Disponible" columns.
 * - Normalizes bank/card aliases (NU BANK -> Nu Morada, Azul Rayados Visa -> BBVA Rayados,
 *   Tarjeta de Crédito Open -> OpenBank, MercadoPago -> Mercado Pago).
 * - Classifies each row into `toUpdate` (preserving visual design & active MSI) or `toCreate`.
 * - Reads optional `Saldo_Actual` and `Estado` to upsert the corresponding `CardStatement`.
 */
export function buildCardsUpsertFromSheet(
  rows: Record<string, string>[],
  mapping: CardColumnMapping,
  existingCards: CreditCard[]
): CardUpsertBuildResult {
  const toCreate: CardUpsertCreateItem[] = [];
  const toUpdate: CardUpsertUpdateItem[] = [];
  const warnings: string[] = [];
  let skippedInvalid = 0;

  const seenUpdateIds = new Set<string>();
  const seenCreateKeys = new Set<string>();

  for (const row of rows) {
    const rawName = (mapping.name ? row[mapping.name] ?? '' : '').trim();
    const rawBank = (mapping.bank ? row[mapping.bank] ?? '' : '').trim();

    if (!rawName && !rawBank) {
      skippedInvalid++;
      continue;
    }

    if (isSummaryOrTotalRow(rawName, rawBank)) {
      skippedInvalid++;
      continue;
    }

    const limitNum = parseFlexibleAmount(mapping.limit ? row[mapping.limit] ?? '' : '');
    if (limitNum === null || limitNum <= 0) {
      skippedInvalid++;
      continue;
    }

    const { displayName, displayBank, canonicalKey } = canonicalizeCardIdentity(
      rawName || rawBank,
      rawBank || rawName
    );
    const normBank = normalizeHeader(displayBank);
    const cleanLimit = Math.min(100000000, Math.round(Math.abs(limitNum) * 100) / 100);

    const parsedCutoff = parseFlexibleDayOfMonth(mapping.cutoffDay ? row[mapping.cutoffDay] ?? '' : '');
    const parsedDue = parseFlexibleDayOfMonth(
      mapping.paymentDueDay ? row[mapping.paymentDueDay] ?? '' : ''
    );
    const parsedBalance = mapping.balance
      ? parseFlexibleAmountAllowZero(row[mapping.balance] ?? '')
      : null;
    const statementAmount =
      parsedBalance !== null ? Math.min(100000000, Math.max(0, Math.round(Math.abs(parsedBalance) * 100) / 100)) : undefined;
    const statementStatus = mapping.status
      ? parseStatementStatusCell(row[mapping.status] ?? '')
      : undefined;

    const last4Digits = (mapping.last4 ? row[mapping.last4] ?? '' : '').replace(/\D/g, '').slice(-4);
    const last4 = last4Digits.length === 4 ? last4Digits : undefined;

    const matched = findMatchingExistingCard(existingCards, canonicalKey, normBank, last4);

    if (matched) {
      if (seenUpdateIds.has(matched.id)) continue;
      seenUpdateIds.add(matched.id);

      if (parsedDue === undefined) {
        warnings.push(
          `${matched.name}: no trae Día de pago en la hoja; se conservará su día ${matched.paymentDueDay} actual.`
        );
      }

      toUpdate.push({
        existingCard: matched,
        limit: cleanLimit,
        ...(parsedCutoff !== undefined ? { cutoffDay: parsedCutoff } : {}),
        ...(parsedDue !== undefined ? { paymentDueDay: parsedDue } : {}),
        ...(statementAmount !== undefined ? { statementAmount } : {}),
        ...(statementStatus !== undefined ? { statementStatus } : {}),
      });
    } else {
      const createKey = `${canonicalKey}|${normBank}|${last4 ?? ''}`;
      if (seenCreateKeys.has(createKey)) continue;
      seenCreateKeys.add(createKey);

      const cutoffDay = parsedCutoff ?? 15;
      const paymentDueDay = parsedDue ?? 5;
      if (parsedDue === undefined) {
        warnings.push(
          `${displayName}: falta Día de pago en la hoja; se asignará día ${paymentDueDay} (editable después).`
        );
      }

      const netRaw = normalizeHeader(mapping.network ? row[mapping.network] ?? '' : '');
      const tpl = resolveCardTemplate(undefined, `${displayBank} ${displayName}`);
      let network: CardNetwork = tpl.defaultNetwork;
      if (netRaw.includes('visa')) network = 'visa';
      else if (netRaw.includes('master') || netRaw === 'mc') network = 'mastercard';
      else if (netRaw.includes('amex') || netRaw.includes('american')) network = 'amex';

      toCreate.push({
        card: {
          name: displayName,
          bank: displayBank,
          color: tpl.fallbackColor,
          limit: cleanLimit,
          cutoffDay,
          paymentDueDay,
          bankTemplateId: tpl.id,
          last4,
          hideLast4: false,
          network,
          finish: tpl.defaultFinish,
        },
        ...(statementAmount !== undefined ? { statementAmount } : {}),
        ...(statementStatus !== undefined ? { statementStatus } : {}),
      });
    }
  }

  return { toCreate, toUpdate, warnings, skippedInvalid };
}
