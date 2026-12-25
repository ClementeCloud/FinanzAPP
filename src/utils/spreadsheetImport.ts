import * as XLSX from 'xlsx';
import { resolveCardTemplate } from '../data/bankTemplates';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type CardNetwork,
  type Category,
  type CreditCard,
  type CustomCategoryItem,
  type Transaction,
  type TransactionType,
} from '../types/finance';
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
  cutoffDay: string;
  paymentDueDay: string;
  last4: string;
  network: string;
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

    // Supports /spreadsheets/d/<ID>/... or /spreadsheets/u/0/d/<ID>/...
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
];

function stringifyCell(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    // SheetJS cellDates produces JS Dates; extract calendar YYYY-MM-DD safely
    const y = cell.getFullYear();
    const m = String(cell.getMonth() + 1).padStart(2, '0');
    const d = String(cell.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(cell).trim();
}

/**
 * Automatically locates the real table header row, skipping blank rows or loose
 * title rows (e.g. "Control de Gastos 2026") above the table.
 */
export function detectHeaderRowIndex(rawMatrix: string[][]): number {
  const maxInspect = Math.min(rawMatrix.length, 15);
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

    // Strongly favor rows with >= 2 non-empty cells and financial header keywords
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

  // Determine widest column count across header + data rows so no trailing cells are dropped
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

function pickHeader(headers: string[], keywords: string[]): string {
  for (const kw of keywords) {
    const exact = headers.find((h) => normalizeHeader(h) === kw);
    if (exact) return exact;
  }
  for (const kw of keywords) {
    const partial = headers.find((h) => normalizeHeader(h).includes(kw));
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
    amount: pickHeader(headers, ['monto', 'importe', 'cantidad', 'total', 'amount', 'cargo', 'precio']),
    category: pickHeader(headers, ['categoria', 'rubro', 'category', 'grupo']),
    type: pickHeader(headers, ['tipo', 'type', 'movimiento']),
    paymentMethod: pickHeader(headers, ['tarjeta', 'metodo', 'cuenta', 'pago', 'card', 'payment']),
  };
}

export function autoDetectCardMapping(headers: string[]): CardColumnMapping {
  return {
    name: pickHeader(headers, ['nombre', 'tarjeta', 'name', 'card', 'producto']),
    bank: pickHeader(headers, ['banco', 'institucion', 'emisor', 'bank']),
    limit: pickHeader(headers, ['limite', 'linea', 'credito', 'limit']),
    cutoffDay: pickHeader(headers, ['corte', 'dia de corte', 'cutoff']),
    paymentDueDay: pickHeader(headers, ['pago', 'limite de pago', 'vencimiento', 'due']),
    last4: pickHeader(headers, ['digitos', 'ultimos 4', 'terminacion', 'last4']),
    network: pickHeader(headers, ['red', 'marca', 'network']),
  };
}

/**
 * Cleans currency symbols ($, MXN, USD), spaces, and thousands commas before parsing.
 * Supports "$1,500.00", "MXN 2,450.5", "(350.00)", and European "1.500,00".
 */
export function parseFlexibleAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isNegativeAccounting = /^\(.*\)$/.test(trimmed);
  let cleaned = trimmed
    .replace(/[()]/g, '')
    .replace(/MXN|USD|EUR|MN|\$|€|£|\u00A0|\s/gi, '');

  // If both '.' and ',' exist, determine which is the decimal separator by last position
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // European format: 1.500,50
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // MX / US format: 1,500.50
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    // Only commas: thousands separator if followed by 3 digits (e.g. 1,500 or 1,500,000)
    if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  }

  cleaned = cleaned.replace(/[^0-9.-]/g, '');
  const val = Number.parseFloat(cleaned);
  if (!Number.isFinite(val) || val === 0) return null;
  return isNegativeAccounting ? -Math.abs(val) : val;
}

export function parseFlexibleDate(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // YYYY/MM/DD
  const ymd = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    const y = Number.parseInt(ymd[1], 10);
    const m = Number.parseInt(ymd[2], 10);
    const d = Number.parseInt(ymd[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY (Mexican standard; swaps if second part > 12)
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    let first = Number.parseInt(dmy[1], 10);
    let second = Number.parseInt(dmy[2], 10);
    let y = Number.parseInt(dmy[3], 10);
    if (y < 100) y += 2000;
    if (second > 12 && first <= 12) {
      // US MM/DD/YYYY detected
      const tmp = first;
      first = second;
      second = tmp;
    }
    if (second >= 1 && second <= 12 && first >= 1 && first <= 31) {
      return `${y}-${String(second).padStart(2, '0')}-${String(first).padStart(2, '0')}`;
    }
  }

  // Excel serial number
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

export function buildCardsFromSheet(
  rows: Record<string, string>[],
  mapping: CardColumnMapping,
  existingCards: CreditCard[]
): { toImport: Omit<CreditCard, 'id'>[]; duplicateCount: number; skippedInvalid: number } {
  const existingKeys = new Set(
    existingCards.map(
      (c) => `${normalizeHeader(c.name)}|${normalizeHeader(c.bank)}|${c.last4 ?? ''}`
    )
  );
  const toImport: Omit<CreditCard, 'id'>[] = [];
  let duplicateCount = 0;
  let skippedInvalid = 0;

  for (const row of rows) {
    const name = (mapping.name ? row[mapping.name] ?? '' : '').trim().slice(0, 50);
    const bank = (mapping.bank ? row[mapping.bank] ?? '' : '').trim().slice(0, 50);
    const limitNum = parseFlexibleAmount(mapping.limit ? row[mapping.limit] ?? '' : '');

    if (!name || !bank || limitNum === null || limitNum <= 0) {
      skippedInvalid++;
      continue;
    }

    const cutRaw = Number.parseInt(mapping.cutoffDay ? row[mapping.cutoffDay] ?? '' : '', 10);
    const dueRaw = Number.parseInt(
      mapping.paymentDueDay ? row[mapping.paymentDueDay] ?? '' : '',
      10
    );
    const cutoffDay = Number.isFinite(cutRaw) ? Math.min(31, Math.max(1, cutRaw)) : 15;
    const paymentDueDay = Number.isFinite(dueRaw) ? Math.min(31, Math.max(1, dueRaw)) : 5;

    const last4Digits = (mapping.last4 ? row[mapping.last4] ?? '' : '').replace(/\D/g, '').slice(-4);
    const last4 = last4Digits.length === 4 ? last4Digits : undefined;

    const netRaw = normalizeHeader(mapping.network ? row[mapping.network] ?? '' : '');
    const tpl = resolveCardTemplate(undefined, `${bank} ${name}`);
    let network: CardNetwork = tpl.defaultNetwork;
    if (netRaw.includes('visa')) network = 'visa';
    else if (netRaw.includes('master') || netRaw === 'mc') network = 'mastercard';
    else if (netRaw.includes('amex') || netRaw.includes('american')) network = 'amex';

    const dedupeKey = `${normalizeHeader(name)}|${normalizeHeader(bank)}|${last4 ?? ''}`;
    if (existingKeys.has(dedupeKey)) {
      duplicateCount++;
      continue;
    }
    existingKeys.add(dedupeKey);

    toImport.push({
      name,
      bank,
      color: tpl.fallbackColor,
      limit: Math.min(100000000, Math.round(Math.abs(limitNum) * 100) / 100),
      cutoffDay,
      paymentDueDay,
      bankTemplateId: tpl.id,
      last4,
      hideLast4: false,
      network,
      finish: tpl.defaultFinish,
    });
  }

  return { toImport, duplicateCount, skippedInvalid };
}
