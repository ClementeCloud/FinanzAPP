import {
  Bell,
  CalendarPlus,
  Clock,
  CreditCard as CardIcon,
  Repeat,
  Scissors,
  Share,
} from 'lucide-react';
import { useMemo } from 'react';
import type { CreditCard, Subscription, Transaction } from '../types/finance';
import {
  canShareIcsFile,
  generateAllRemindersIcs,
  type ReminderLeadDays,
  type ReminderPreferences,
} from '../utils/icsGenerator';
import { BottomSheetDialog } from './BottomSheetDialog';

interface RemindersModalProps {
  open: boolean;
  onClose: () => void;
  prefs: ReminderPreferences;
  onChangePrefs: (next: ReminderPreferences) => void;
  cards: CreditCard[];
  transactions: Transaction[];
  subscriptions: Subscription[];
  onExportAll: () => void;
  onShareAll: () => Promise<void>;
}

const LEAD_OPTIONS: { days: ReminderLeadDays; label: string; sub: string }[] = [
  { days: 3, label: '3 días antes', sub: '-P3D' },
  { days: 1, label: '1 día antes', sub: '-P1D' },
  { days: 0, label: 'El mismo día', sub: 'A la hora' },
];

export function RemindersModal({
  open,
  onClose,
  prefs,
  onChangePrefs,
  cards,
  transactions,
  subscriptions,
  onExportAll,
  onShareAll,
}: RemindersModalProps) {
  const canShare = useMemo(() => canShareIcsFile(), []);

  const previewStats = useMemo(() => {
    const bundle = generateAllRemindersIcs(cards, transactions, subscriptions, prefs);
    const dueCount = prefs.includeCardDue ? cards.length : 0;
    const cutCount = prefs.includeCardCutoff ? cards.length : 0;
    const subCount = prefs.includeSubscriptions
      ? subscriptions.filter((s) => s.active).length
      : 0;
    return { total: bundle.eventCount, dueCount, cutCount, subCount };
  }, [cards, transactions, subscriptions, prefs]);

  const toggleLeadDay = (day: ReminderLeadDays) => {
    const exists = prefs.leadDays.includes(day);
    const nextLeads = exists
      ? prefs.leadDays.filter((d) => d !== day)
      : [...prefs.leadDays, day].sort((a, b) => b - a);
    onChangePrefs({ ...prefs, leadDays: nextLeads });
  };

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title="Configurar Recordatorios"
      subtitle="Exporta eventos recurrentes a Apple Calendar (.ics)"
    >
      <div className="space-y-5">
        {/* What to include (Switches) */}
        <section className="space-y-2">
          <h2
            className="text-[12px] font-semibold uppercase tracking-[0.05em]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Qué incluir en el calendario
          </h2>

          <div
            className="rounded-[18px] overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <label
              htmlFor="rem-card-due"
              className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <CardIcon size={17} />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">Fechas límite de pago</p>
                  <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                    {cards.length} {cards.length === 1 ? 'tarjeta' : 'tarjetas'} · saldo, MSI y corte
                  </p>
                </div>
              </div>
              <input
                id="rem-card-due"
                type="checkbox"
                checked={prefs.includeCardDue}
                onChange={(e) => onChangePrefs({ ...prefs, includeCardDue: e.target.checked })}
                {...({ switch: '' } as Record<string, string>)}
              />
            </label>

            <label
              htmlFor="rem-card-cut"
              className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer"
              style={{ borderTop: '1px solid var(--border-hairline)' }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                >
                  <Scissors size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">Fechas de corte de tarjetas</p>
                  <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                    Recordatorio mensual para revisar cargos
                  </p>
                </div>
              </div>
              <input
                id="rem-card-cut"
                type="checkbox"
                checked={prefs.includeCardCutoff}
                onChange={(e) => onChangePrefs({ ...prefs, includeCardCutoff: e.target.checked })}
                {...({ switch: '' } as Record<string, string>)}
              />
            </label>

            <label
              htmlFor="rem-subs"
              className="flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer"
              style={{ borderTop: '1px solid var(--border-hairline)' }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--positive-soft)', color: 'var(--positive)' }}
                >
                  <Repeat size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">Suscripciones y streaming</p>
                  <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                    {subscriptions.filter((s) => s.active).length} servicios recurrentes activos
                  </p>
                </div>
              </div>
              <input
                id="rem-subs"
                type="checkbox"
                checked={prefs.includeSubscriptions}
                onChange={(e) =>
                  onChangePrefs({ ...prefs, includeSubscriptions: e.target.checked })
                }
                {...({ switch: '' } as Record<string, string>)}
              />
            </label>
          </div>
        </section>

        {/* Alert Lead Time & Reminder Hour */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2
              className="text-[12px] font-semibold uppercase tracking-[0.05em] inline-flex items-center gap-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Bell size={13} />
              Anticipación de alerta (iPhone)
            </h2>
            <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              {prefs.leadDays.length}{' '}
              {prefs.leadDays.length === 1 ? 'alerta activa' : 'alertas activas'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {LEAD_OPTIONS.map((opt) => {
              const selected = prefs.leadDays.includes(opt.days);
              return (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => toggleLeadDay(opt.days)}
                  aria-pressed={selected}
                  className="rounded-[14px] py-2.5 px-2 text-center transition-all active:scale-95 cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                    border: selected
                      ? '1.5px solid var(--accent)'
                      : '1px solid var(--border-hairline)',
                    color: selected ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <span className="text-[12px] font-semibold block leading-tight">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Reminder Time */}
          <div
            className="rounded-[14px] px-4 py-3 flex items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <label
              htmlFor="rem-time"
              className="inline-flex items-center gap-2 text-[13.5px] font-medium"
            >
              <Clock size={15} style={{ color: 'var(--accent)' }} />
              Hora del recordatorio
            </label>
            <input
              id="rem-time"
              type="time"
              value={prefs.reminderTime}
              onChange={(e) =>
                onChangePrefs({ ...prefs, reminderTime: e.target.value || '09:00' })
              }
              className="rounded-[10px] px-2.5 py-1.5 text-[14px] font-semibold tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>
        </section>

        {/* Live Summary Strip */}
        <div
          className="rounded-[14px] px-3.5 py-2.5 flex items-center justify-between text-[12.5px]"
          style={{
            backgroundColor:
              previewStats.total > 0 ? 'var(--positive-soft)' : 'var(--warning-soft)',
          }}
        >
          <span
            className="font-semibold"
            style={{
              color: previewStats.total > 0 ? 'var(--positive)' : 'var(--warning)',
            }}
          >
            {previewStats.total}{' '}
            {previewStats.total === 1 ? 'evento recurrente listo' : 'eventos recurrentes listos'}
          </span>
          <span className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            Sin duplicados al actualizar
          </span>
        </div>

        {/* Export & iOS Share Actions */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={previewStats.total === 0}
            onClick={onExportAll}
            className="btn-primary w-full"
          >
            <CalendarPlus size={18} />
            Agregar todo al Calendario (.ics)
          </button>

          {canShare && (
            <button
              type="button"
              disabled={previewStats.total === 0}
              onClick={onShareAll}
              className="btn-secondary w-full"
            >
              <Share size={16} style={{ color: 'var(--accent)' }} />
              Compartir / Abrir en iOS
            </button>
          )}
        </div>

        {/* iPhone Calendar Import Hint */}
        <p
          className="text-[11.5px] leading-relaxed text-center px-2"
          style={{ color: 'var(--text-secondary)' }}
        >
          <strong style={{ color: 'var(--text-primary)' }}>
            Toca &quot;Agregar todos&quot; cuando se abra Calendario en tu iPhone.
          </strong>{' '}
          Si cambias un precio o día de pago después, vuelve a exportar para actualizar sin
          duplicar.
        </p>
      </div>
    </BottomSheetDialog>
  );
}
