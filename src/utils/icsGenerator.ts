import type { CreditCard, Subscription, Transaction } from '../types/finance';
import { computeCardRadar, getNextDayOccurrence, type CardRadarMetrics } from './creditRadar';
import { formatMXN } from './format';

export type ReminderLeadDays = 0 | 1 | 3;

export interface ReminderPreferences {
  includeCardDue: boolean;
  includeCardCutoff: boolean;
  includeSubscriptions: boolean;
  leadDays: ReminderLeadDays[];
  reminderTime: string; // "HH:MM"
}

const REMINDER_PREFS_KEY = 'money_reminder_prefs_v1';
const EXPORTED_UIDS_KEY = 'money_calendar_added_uids_v1';

export const DEFAULT_REMINDER_PREFERENCES: ReminderPreferences = {
  includeCardDue: true,
  includeCardCutoff: false,
  includeSubscriptions: true,
  leadDays: [3, 1, 0],
  reminderTime: '09:00',
};

export function loadReminderPreferences(): ReminderPreferences {
  try {
    const raw = localStorage.getItem(REMINDER_PREFS_KEY);
    if (!raw) return { ...DEFAULT_REMINDER_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<ReminderPreferences>;
    const validLeads = Array.isArray(parsed.leadDays)
      ? parsed.leadDays.filter((d): d is ReminderLeadDays => d === 0 || d === 1 || d === 3)
      : DEFAULT_REMINDER_PREFERENCES.leadDays;
    const time =
      typeof parsed.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.reminderTime)
        ? parsed.reminderTime
        : DEFAULT_REMINDER_PREFERENCES.reminderTime;

    return {
      includeCardDue:
        typeof parsed.includeCardDue === 'boolean'
          ? parsed.includeCardDue
          : DEFAULT_REMINDER_PREFERENCES.includeCardDue,
      includeCardCutoff:
        typeof parsed.includeCardCutoff === 'boolean'
          ? parsed.includeCardCutoff
          : DEFAULT_REMINDER_PREFERENCES.includeCardCutoff,
      includeSubscriptions:
        typeof parsed.includeSubscriptions === 'boolean'
          ? parsed.includeSubscriptions
          : DEFAULT_REMINDER_PREFERENCES.includeSubscriptions,
      leadDays: validLeads,
      reminderTime: time,
    };
  } catch {
    return { ...DEFAULT_REMINDER_PREFERENCES };
  }
}

export function saveReminderPreferences(prefs: ReminderPreferences): void {
  try {
    localStorage.setItem(REMINDER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function loadExportedCalendarUids(): Set<string> {
  try {
    const raw = localStorage.getItem(EXPORTED_UIDS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function markCalendarUidsExported(uids: string[]): Set<string> {
  const existing = loadExportedCalendarUids();
  for (const uid of uids) existing.add(uid);
  try {
    localStorage.setItem(EXPORTED_UIDS_KEY, JSON.stringify([...existing]));
  } catch {
    // ignore
  }
  return existing;
}

export function getCardDueUid(cardId: string): string {
  return `card-due-${cardId}@finanzaspwa`;
}

export function getCardCutoffUid(cardId: string): string {
  return `card-cut-${cardId}@finanzaspwa`;
}

export function getSubscriptionUid(subId: string): string {
  return `sub-${subId}@finanzaspwa`;
}

export function getTrialCancelUid(subId: string): string {
  return `trial-cancel-${subId}@finanzaspwa`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Escapes special characters per RFC 5545 section 3.3.11 (TEXT).
 */
function escapeIcsText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Folds lines exceeding 75 UTF-8 octets using CRLF + single space per RFC 5545 §3.1,
 * never splitting multi-byte UTF-8 characters (like emojis).
 */
function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let maxBytes = 75;

  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > maxBytes && current.length > 0) {
      chunks.push(current);
      current = ` ${char}`;
      currentBytes = 1 + charBytes;
      maxBytes = 75;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current) chunks.push(current);
  return chunks.join('\r\n');
}

function formatUtcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}` +
    `${pad2(date.getUTCMonth() + 1)}` +
    `${pad2(date.getUTCDate())}T` +
    `${pad2(date.getUTCHours())}` +
    `${pad2(date.getUTCMinutes())}` +
    `${pad2(date.getUTCSeconds())}Z`
  );
}

function formatFloatingDateTime(date: Date, hours: number, minutes: number): string {
  return (
    `${date.getFullYear()}` +
    `${pad2(date.getMonth() + 1)}` +
    `${pad2(date.getDate())}T` +
    `${pad2(hours)}` +
    `${pad2(minutes)}00`
  );
}

function parseReminderTime(timeStr: string): { hours: number; minutes: number } {
  const [hRaw, mRaw] = timeStr.split(':').map(Number);
  const hours = Number.isFinite(hRaw) ? Math.min(23, Math.max(0, hRaw)) : 9;
  const minutes = Number.isFinite(mRaw) ? Math.min(59, Math.max(0, mRaw)) : 0;
  return { hours, minutes };
}

function buildMonthlyRrule(dayOfMonth: number): string {
  // For days 29, 30, or 31, use BYMONTHDAY=-1 so shorter months (like February) always trigger on the last valid day
  if (dayOfMonth >= 29) {
    return 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-1';
  }
  const safeDay = Math.max(1, Math.min(28, Math.round(dayOfMonth)));
  return `RRULE:FREQ=MONTHLY;BYMONTHDAY=${safeDay}`;
}

function buildValarmLines(leadDays: ReminderLeadDays[], summary: string): string[] {
  const lines: string[] = [];
  const uniqueSorted = [...new Set(leadDays)].sort((a, b) => b - a);
  for (const days of uniqueSorted) {
    const trigger = days === 0 ? '-PT0M' : `-P${days}D`;
    const prefix =
      days === 0 ? 'Recordatorio hoy' : days === 1 ? 'Mañana' : `En ${days} días`;
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      foldIcsLine(`DESCRIPTION:${escapeIcsText(`${prefix}: ${summary}`)}`),
      `TRIGGER:${trigger}`,
      'END:VALARM'
    );
  }
  return lines;
}

interface VEventSpec {
  uid: string;
  startDate: Date;
  summary: string;
  description: string;
  rrule: string;
}

function buildVEventLines(
  spec: VEventSpec,
  prefs: ReminderPreferences,
  dtStamp: string
): string[] {
  const { hours, minutes } = parseReminderTime(prefs.reminderTime);
  const startDt = formatFloatingDateTime(spec.startDate, hours, minutes);

  // 30-minute event duration
  const endDateObj = new Date(
    spec.startDate.getFullYear(),
    spec.startDate.getMonth(),
    spec.startDate.getDate(),
    hours,
    minutes + 30
  );
  const endDt = formatFloatingDateTime(
    endDateObj,
    endDateObj.getHours(),
    endDateObj.getMinutes()
  );

  return [
    'BEGIN:VEVENT',
    foldIcsLine(`UID:${spec.uid}`),
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${startDt}`,
    `DTEND:${endDt}`,
    foldIcsLine(`SUMMARY:${escapeIcsText(spec.summary)}`),
    foldIcsLine(`DESCRIPTION:${escapeIcsText(spec.description)}`),
    spec.rrule,
    'STATUS:CONFIRMED',
    'TRANSP:TRANSPARENT',
    ...buildValarmLines(prefs.leadDays, spec.summary),
    'END:VEVENT',
  ];
}

function wrapVCalendar(eventLines: string[]): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Money//CalendarioFinanciero//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Money',
    ...eventLines,
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

function createCardDueSpec(metrics: CardRadarMetrics): VEventSpec {
  const { card } = metrics;
  const descriptionParts = [
    `Banco: ${card.bank}`,
    `Saldo actual del mes: ${formatMXN(metrics.currentCycleSpend)} MXN`,
    `MSI mensuales comprometidos: ${formatMXN(metrics.monthlyMsiDue)} MXN`,
  ];
  if (metrics.monthlySubscriptionsDue > 0) {
    descriptionParts.push(
      `Suscripciones domiciliadas: ${formatMXN(metrics.monthlySubscriptionsDue)} MXN`
    );
  }
  descriptionParts.push(
    `Pago estimado total: ${formatMXN(metrics.totalDueThisMonth)} MXN`,
    `Día de corte: día ${card.cutoffDay} de cada mes`
  );

  return {
    uid: getCardDueUid(card.id),
    startDate: metrics.nextPaymentDate,
    summary: `💳 Pago límite: ${card.name}`,
    description: descriptionParts.join('\n'),
    rrule: buildMonthlyRrule(card.paymentDueDay),
  };
}

function createCardCutoffSpec(metrics: CardRadarMetrics): VEventSpec {
  const { card } = metrics;
  return {
    uid: getCardCutoffUid(card.id),
    startDate: metrics.nextCutoffDate,
    summary: `✂️ Corte: ${card.name}`,
    description: `Día de corte de ${card.name} (${card.bank}). Revisa tus movimientos del periodo y confirma cargos antes del cierre.\nFecha límite de pago: día ${card.paymentDueDay}.`,
    rrule: buildMonthlyRrule(card.cutoffDay),
  };
}

function createSubscriptionSpec(
  sub: Subscription,
  cards: CreditCard[],
  ref: Date = new Date()
): VEventSpec {
  const card = sub.paymentMethodId !== 'debit' ? cards.find((c) => c.id === sub.paymentMethodId) : undefined;
  const methodLabel = card ? `${card.name} (${card.bank})` : 'Efectivo / Débito';
  const cycleLabel = sub.cycle === 'annual' ? 'Anual' : 'Mensual';
  const currencyLabel = sub.currency === 'USD' ? 'USD' : 'MXN';
  const planExtra = sub.planName ? ` · Plan ${sub.planName}` : '';

  return {
    uid: getSubscriptionUid(sub.id),
    startDate: getNextDayOccurrence(sub.billingDay, ref),
    summary: `🔁 Cobro: ${sub.name} (${formatMXN(sub.amount)} ${currencyLabel})`,
    description: `Cobro recurrente de ${sub.name}${planExtra} por ${formatMXN(sub.amount)} ${currencyLabel}.\nCiclo: ${cycleLabel}\nMétodo de pago: ${methodLabel}`,
    rrule: sub.cycle === 'annual' ? 'RRULE:FREQ=YEARLY' : buildMonthlyRrule(sub.billingDay),
  };
}

export interface GeneratedIcsBundle {
  content: string;
  eventCount: number;
  uids: string[];
}

export function generateAllRemindersIcs(
  cards: CreditCard[],
  transactions: Transaction[],
  subscriptions: Subscription[],
  prefs: ReminderPreferences,
  usdToMxnRate?: number,
  ref: Date = new Date()
): GeneratedIcsBundle {
  const dtStamp = formatUtcStamp(ref);
  const radar = computeCardRadar(cards, transactions, subscriptions, usdToMxnRate, ref);
  const specs: VEventSpec[] = [];

  for (const metrics of radar) {
    if (prefs.includeCardDue) {
      specs.push(createCardDueSpec(metrics));
    }
    if (prefs.includeCardCutoff) {
      specs.push(createCardCutoffSpec(metrics));
    }
  }

  if (prefs.includeSubscriptions) {
    for (const sub of subscriptions) {
      if (!sub.active) continue;
      specs.push(createSubscriptionSpec(sub, cards, ref));
    }
  }

  const eventLines = specs.flatMap((spec) => buildVEventLines(spec, prefs, dtStamp));
  return {
    content: wrapVCalendar(eventLines),
    eventCount: specs.length,
    uids: specs.map((s) => s.uid),
  };
}

export function generateCardIcs(
  card: CreditCard,
  transactions: Transaction[],
  subscriptions: Subscription[],
  prefs: ReminderPreferences,
  options?: { dueOnly?: boolean; usdToMxnRate?: number },
  ref: Date = new Date()
): GeneratedIcsBundle {
  const dtStamp = formatUtcStamp(ref);
  const [metrics] = computeCardRadar([card], transactions, subscriptions, options?.usdToMxnRate, ref);
  const specs: VEventSpec[] = [createCardDueSpec(metrics)];
  if (!options?.dueOnly) {
    specs.push(createCardCutoffSpec(metrics));
  }
  const eventLines = specs.flatMap((spec) => buildVEventLines(spec, prefs, dtStamp));
  return {
    content: wrapVCalendar(eventLines),
    eventCount: specs.length,
    uids: specs.map((s) => s.uid),
  };
}

export function generateSubscriptionIcs(
  sub: Subscription,
  cards: CreditCard[],
  prefs: ReminderPreferences,
  ref: Date = new Date()
): GeneratedIcsBundle {
  const dtStamp = formatUtcStamp(ref);
  const spec = createSubscriptionSpec(sub, cards, ref);
  const eventLines = buildVEventLines(spec, prefs, dtStamp);
  return {
    content: wrapVCalendar(eventLines),
    eventCount: 1,
    uids: [spec.uid],
  };
}

/**
 * Generates a one-off RFC 5545 Apple Calendar reminder alerting 48 hours before a Free Trial ends.
 */
export function generateTrialCancelIcs(
  sub: Subscription,
  prefs: ReminderPreferences,
  ref: Date = new Date()
): GeneratedIcsBundle {
  const dtStamp = formatUtcStamp(ref);
  const [y, m, d] = (sub.trialEndDate || '').split('-').map(Number);
  const endDate =
    y && m && d ? new Date(y, m - 1, d) : new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + 2);
  const reminderDate = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - 2);
  const effectiveStart = reminderDate >= new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()) ? reminderDate : endDate;

  const { hours, minutes } = parseReminderTime(prefs.reminderTime);
  const startDt = formatFloatingDateTime(effectiveStart, hours, minutes);
  const endObj = new Date(
    effectiveStart.getFullYear(),
    effectiveStart.getMonth(),
    effectiveStart.getDate(),
    hours,
    minutes + 30
  );
  const endDt = formatFloatingDateTime(endObj, endObj.getHours(), endObj.getMinutes());
  const curr = sub.currency === 'USD' ? 'USD' : 'MXN';
  const summary = `🚨 Cancelar prueba gratis: ${sub.name}`;
  const description = `Tu prueba gratis de ${sub.name} termina el ${sub.trialEndDate}. Si no deseas que se cobre ${formatMXN(sub.amount)} ${curr}, cancela al menos 48 horas antes.`;
  const uid = getTrialCancelUid(sub.id);

  const eventLines = [
    'BEGIN:VEVENT',
    foldIcsLine(`UID:${uid}`),
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${startDt}`,
    `DTEND:${endDt}`,
    foldIcsLine(`SUMMARY:${escapeIcsText(summary)}`),
    foldIcsLine(`DESCRIPTION:${escapeIcsText(description)}`),
    'STATUS:CONFIRMED',
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    foldIcsLine(`DESCRIPTION:${escapeIcsText(`48h antes del fin de prueba: ${sub.name}`)}`),
    'TRIGGER:-PT0M',
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    foldIcsLine(`DESCRIPTION:${escapeIcsText(`Último aviso prueba gratis: ${sub.name}`)}`),
    'TRIGGER:-P1D',
    'END:VALARM',
    'END:VEVENT',
  ];

  return {
    content: wrapVCalendar(eventLines),
    eventCount: 1,
    uids: [uid],
  };
}

export function slugifyFilename(label: string): string {
  return (
    label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'evento'
  );
}

/**
 * Triggers a standards-compliant .ics download compatible with iOS Safari and desktop browsers.
 */
export function downloadIcsFile(icsContent: string, filename: string): void {
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Checks whether the browser supports sharing a .ics File via Web Share API (ideal for installed iOS PWAs).
 */
export function canShareIcsFile(): boolean {
  try {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.share !== 'function' ||
      typeof navigator.canShare !== 'function' ||
      typeof File === 'undefined'
    ) {
      return false;
    }
    const testFile = new File(['BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'], 'finanzas.ics', {
      type: 'text/calendar',
    });
    return navigator.canShare({ files: [testFile] });
  } catch {
    return false;
  }
}

export async function shareIcsFile(
  icsContent: string,
  filename: string,
  title = 'Recordatorios Financieros · Money'
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canShareIcsFile()) return 'unsupported';
  try {
    const safeName = filename.endsWith('.ics') ? filename : `${filename}.ics`;
    const file = new File([icsContent], safeName, { type: 'text/calendar' });
    await navigator.share({
      title,
      text: 'Importa tus recordatorios financieros en Apple Calendar.',
      files: [file],
    });
    return 'shared';
  } catch (err: unknown) {
    const name =
      typeof err === 'object' && err !== null && 'name' in err
        ? String((err as { name?: unknown }).name)
        : '';
    if (name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}
