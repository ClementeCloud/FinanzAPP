const mxnFormatter = new Intl.NumberFormat('es-MX', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMXN(value: number, options?: { showSign?: boolean }): string {
  const abs = Math.abs(value);
  const formatted = `$${mxnFormatter.format(abs)}`;
  if (value < 0) return `-${formatted}`;
  if (options?.showSign && value > 0) return `+${formatted}`;
  return formatted;
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getMonthKey(date: Date | string): string {
  if (typeof date === 'string') return date.slice(0, 7);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(year, (month || 1) - 1, 1);
  const raw = d.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function formatShortDate(iso: string): string {
  const d = parseISODate(iso);
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
}

export function formatRelativeDayHeader(iso: string, today: Date = new Date()): string {
  const target = parseISODate(iso);
  const tMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diffDays = Math.round((tMidnight.getTime() - target.getTime()) / 86400000);

  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Ayer';
  if (diffDays === -1) return 'Mañana';

  const label = target.toLocaleDateString('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return getMonthKey(d);
}

/**
 * Sanitizes a free-text monetary input for iOS Safari: converts commas to dots,
 * strips non-numeric characters, and keeps at most one decimal point.
 */
export function sanitizeDecimalInput(raw: string): string {
  const normalized = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dotIndex = normalized.indexOf('.');
  if (dotIndex === -1) return normalized;
  return (
    normalized.slice(0, dotIndex + 1) +
    normalized.slice(dotIndex + 1).replace(/\./g, '')
  );
}

/**
 * Sanitizes a free-text integer input (e.g. day of month 1-31).
 */
export function sanitizeIntegerInput(raw: string, maxLength = 2): string {
  return raw.replace(/\D/g, '').slice(0, maxLength);
}

