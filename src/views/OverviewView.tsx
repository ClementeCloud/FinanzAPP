import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  CalendarPlus,
  Check,
  ChevronRight,
  CreditCard as CardIcon,
  Layers,
  Repeat,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { BrandLogo } from '../components/BrandLogo';
import { CategoryIcon, getCategoryColor } from '../components/CategoryIcon';
import { Money } from '../components/Money';
import { PriceIncreaseAlertBanner } from '../components/PriceIncreaseAlertBanner';
import type { PriceIncreaseAlert } from '../lib/catalogSync';
import {
  type CreditCard,
  type CustomCategoryItem,
  type Subscription,
  type TabId,
  type Transaction,
} from '../types/finance';
import {
  computeCardRadar,
  computeMonthlySummary,
  getActiveMsiForMonth,
  getSubscriptionMonthlyAmount,
  getUpcomingSubscriptionsThisWeek,
} from '../utils/creditRadar';
import { formatMonthLabel, formatShortDate, getMonthKey } from '../utils/format';
import { getCardDueUid, getSubscriptionUid } from '../utils/icsGenerator';

interface OverviewViewProps {
  transactions: Transaction[];
  cards: CreditCard[];
  subscriptions: Subscription[];
  customCategories?: CustomCategoryItem[];
  usdToMxnRate: number;
  priceAlerts: PriceIncreaseAlert[];
  privacyMode: boolean;
  exportedCalendarUids: Set<string>;
  onNavigate: (tab: TabId) => void;
  onOpenSubscriptions: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenQuickEntry: () => void;
  onOpenReminders: () => void;
  onExportCardDue: (card: CreditCard) => void;
  onExportSubscription: (sub: Subscription) => void;
  onAcceptNewPrice: (alert: PriceIncreaseAlert) => void;
  onKeepCurrentPrice: (alert: PriceIncreaseAlert) => void;
  onMarkForCancel: (alert: PriceIncreaseAlert) => void;
}

export function OverviewView({
  transactions,
  cards,
  subscriptions,
  customCategories = [],
  usdToMxnRate,
  priceAlerts,
  privacyMode,
  exportedCalendarUids,
  onNavigate,
  onOpenSubscriptions,
  onEditTransaction,
  onOpenQuickEntry,
  onOpenReminders,
  onExportCardDue,
  onExportSubscription,
  onAcceptNewPrice,
  onKeepCurrentPrice,
  onMarkForCancel,
}: OverviewViewProps) {
  const currentMonthKey = getMonthKey(new Date());
  const summary = computeMonthlySummary(transactions, cards, currentMonthKey);
  const radar = computeCardRadar(cards, transactions, subscriptions, usdToMxnRate);
  const activeMsi = getActiveMsiForMonth(transactions, cards, currentMonthKey);
  const activeSubs = subscriptions.filter((s) => s.active);
  const monthlySubsTotal = activeSubs.reduce(
    (sum, s) => sum + getSubscriptionMonthlyAmount(s, usdToMxnRate),
    0
  );
  const upcomingWeekSubs = getUpcomingSubscriptionsThisWeek(subscriptions, usdToMxnRate);
  const cardMap = new Map(cards.map((c) => [c.id, c]));

  const totalCreditDue = radar.reduce((sum, item) => sum + item.totalDueThisMonth, 0);

  const nextDueCard =
    radar.length > 0
      ? [...radar].sort((a, b) => a.daysUntilPayment - b.daysUntilPayment)[0]
      : null;

  type UpcomingAlertItem =
    | {
        kind: 'card-due';
        uid: string;
        daysUntil: number;
        date: Date;
        title: string;
        amount: number;
        card: CreditCard;
      }
    | {
        kind: 'subscription';
        uid: string;
        daysUntil: number;
        date: Date;
        title: string;
        amount: number;
        subscription: Subscription;
      };

  const upcoming7Days: UpcomingAlertItem[] = [
    ...radar
      .filter((r) => r.daysUntilPayment <= 7)
      .map((r) => ({
        kind: 'card-due' as const,
        uid: getCardDueUid(r.card.id),
        daysUntil: r.daysUntilPayment,
        date: r.nextPaymentDate,
        title: `Pago ${r.card.name}`,
        amount: r.totalDueThisMonth,
        card: r.card,
      })),
    ...upcomingWeekSubs.map((s) => ({
      kind: 'subscription' as const,
      uid: getSubscriptionUid(s.subscription.id),
      daysUntil: s.daysUntilCharge,
      date: s.nextChargeDate,
      title: s.subscription.name,
      amount: s.grossAmountMxn,
      subscription: s.subscription,
    })),
  ].sort((a, b) => a.daysUntil - b.daysUntil);

  const donutData = Object.entries(summary.expensesByCategory)
    .map(([category, amount]) => ({
      name: category,
      value: Math.round(amount * 100) / 100,
      color: getCategoryColor(category, customCategories),
    }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value);

  const recentTransactions = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const dueUrgency = nextDueCard
    ? nextDueCard.daysUntilPayment <= 3
      ? { bg: 'var(--danger-soft)', color: 'var(--danger)' }
      : nextDueCard.daysUntilPayment <= 7
        ? { bg: 'var(--warning-soft)', color: 'var(--warning)' }
        : { bg: 'var(--accent-soft)', color: 'var(--accent)' }
    : null;

  return (
    <div className="space-y-4 tab-enter">
      {/* Detected Streaming Price Increase Alert Banner */}
      <PriceIncreaseAlertBanner
        alerts={priceAlerts}
        privacyMode={privacyMode}
        onAcceptNewPrice={onAcceptNewPrice}
        onKeepCurrentPrice={onKeepCurrentPrice}
        onMarkForCancel={onMarkForCancel}
      />

      {/* Main Hero Balance Card */}
      <section className="surface-card rounded-[24px] p-5">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span
            className="text-[11.5px] font-semibold uppercase tracking-[0.05em] truncate"
            style={{ color: 'var(--text-secondary)' }}
          >
            Balance · {formatMonthLabel(currentMonthKey)}
          </span>
          <span
            className="text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums shrink-0"
            style={{
              backgroundColor:
                summary.availableBalance >= 0 ? 'var(--positive-soft)' : 'var(--danger-soft)',
              color: summary.availableBalance >= 0 ? 'var(--positive)' : 'var(--danger)',
            }}
          >
            MXN
          </span>
        </div>

        <div className="mt-1 mb-5">
          <p
            className="text-[36px] font-bold tracking-[-0.035em] leading-none"
            style={{
              color: summary.availableBalance < 0 ? 'var(--danger)' : 'var(--text-primary)',
            }}
          >
            <Money amount={summary.availableBalance} privacyMode={privacyMode} />
          </p>
          <p className="text-[12px] mt-2 flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
            <ArrowDownLeft size={13} style={{ color: 'var(--positive)' }} />
            <span>Ingresos del mes:</span>
            <Money
              amount={summary.totalIncome}
              privacyMode={privacyMode}
              className="font-semibold text-[var(--text-primary)]"
            />
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div
            className="rounded-[16px] p-3.5"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div
              className="flex items-center gap-1 text-[11px] font-medium whitespace-nowrap"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ArrowUpRight size={13} style={{ color: 'var(--danger)' }} className="shrink-0" />
              <span className="truncate">Gastado este mes</span>
            </div>
            <p className="text-[17.5px] font-bold tracking-[-0.02em] mt-1.5">
              <Money amount={summary.totalExpenses} privacyMode={privacyMode} />
            </p>
            {activeMsi.length > 0 && (
              <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-tertiary)' }}>
                Incluye {activeMsi.length} MSI activos
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('tarjetas')}
            className="rounded-[16px] p-3.5 text-left transition-transform active:scale-[0.98] cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div
              className="flex items-center gap-1 text-[11px] font-medium whitespace-nowrap"
              style={{ color: 'var(--text-secondary)' }}
            >
              <CardIcon size={13} style={{ color: 'var(--accent)' }} className="shrink-0" />
              <span className="truncate">Por pagar tarjetas</span>
            </div>
            <p className="text-[17.5px] font-bold tracking-[-0.02em] mt-1.5">
              <Money amount={totalCreditDue} privacyMode={privacyMode} />
            </p>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--accent)' }}>
              {cards.length} {cards.length === 1 ? 'tarjeta' : 'tarjetas'} →
            </p>
          </button>
        </div>
      </section>

      {/* Próximas alertas (7 días) Banner */}
      {upcoming7Days.length > 0 && (
        <section className="surface-card rounded-[22px] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-7 w-7 rounded-[9px] flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
              >
                <BellRing size={14} strokeWidth={2.2} />
              </span>
              <h2 className="text-[13.5px] font-bold tracking-[-0.01em] truncate">
                Próximas alertas (7 días)
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenReminders}
              className="text-[12px] font-semibold shrink-0 cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              Configurar
            </button>
          </div>

          <ul className="space-y-2">
            {upcoming7Days.map((item) => {
              const added = exportedCalendarUids.has(item.uid);
              const dayLabel =
                item.daysUntil === 0
                  ? 'Hoy'
                  : item.daysUntil === 1
                    ? 'Mañana'
                    : `En ${item.daysUntil} días`;

              return (
                <li
                  key={item.uid}
                  className="rounded-[14px] px-3 py-2.5 flex items-center justify-between gap-2.5"
                  style={{
                    backgroundColor: 'var(--bg-card-subtle)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {item.kind === 'card-due' ? (
                      <span
                        className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <CardIcon size={15} />
                      </span>
                    ) : (
                      <BrandLogo
                        name={item.subscription.name}
                        brandColor={item.subscription.color}
                        logoSlug={item.subscription.logoSlug}
                        customLogoUrl={item.subscription.customLogoUrl}
                        badgeText={item.subscription.badgeText}
                        size="sm"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold truncate">{item.title}</p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                        <span
                          className="font-semibold"
                          style={{
                            color: item.daysUntil <= 2 ? 'var(--danger)' : 'var(--warning)',
                          }}
                        >
                          {dayLabel}
                        </span>
                        {' · '}
                        <Money
                          amount={item.amount}
                          privacyMode={privacyMode}
                          className="font-semibold text-[var(--text-primary)]"
                        />
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      item.kind === 'card-due'
                        ? onExportCardDue(item.card)
                        : onExportSubscription(item.subscription)
                    }
                    aria-label={`Agregar ${item.title} al calendario`}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold shrink-0 transition-transform active:scale-95 cursor-pointer"
                    style={{
                      backgroundColor: added ? 'var(--positive-soft)' : 'var(--accent-soft)',
                      color: added ? 'var(--positive)' : 'var(--accent)',
                    }}
                  >
                    {added ? <Check size={12} strokeWidth={2.5} /> : <CalendarPlus size={12} />}
                    {added ? 'Agregado' : 'Calendario'}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Upcoming Due Alert */}
      {nextDueCard && dueUrgency && (
        <button
          type="button"
          onClick={() => onNavigate('tarjetas')}
          className="w-full surface-card rounded-[20px] p-4 flex items-center gap-3 text-left transition-transform active:scale-[0.99] cursor-pointer"
        >
          <span
            className="h-10 w-10 rounded-[13px] flex items-center justify-center shrink-0"
            style={{ backgroundColor: dueUrgency.bg, color: dueUrgency.color }}
          >
            <AlertCircle size={20} strokeWidth={2.1} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-[0.04em] truncate"
                style={{ color: dueUrgency.color }}
              >
                Próximo vencimiento
              </span>
              <span
                className="text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap shrink-0"
                style={{ backgroundColor: dueUrgency.bg, color: dueUrgency.color }}
              >
                {nextDueCard.daysUntilPayment === 0
                  ? 'Hoy'
                  : nextDueCard.daysUntilPayment === 1
                    ? 'Mañana'
                    : `En ${nextDueCard.daysUntilPayment} días`}
              </span>
            </div>
            <p className="text-[14px] font-semibold truncate mt-0.5">
              {nextDueCard.card.name}{' '}
              <span className="font-normal" style={{ color: 'var(--text-secondary)' }}>
                · límite{' '}
                {nextDueCard.nextPaymentDate.toLocaleDateString('es-MX', {
                  day: 'numeric',
                  month: 'short',
                })}
              </span>
            </p>
            <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Pago estimado:{' '}
              <Money
                amount={nextDueCard.totalDueThisMonth}
                privacyMode={privacyMode}
                className="font-semibold text-[var(--text-primary)]"
              />
            </p>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-tertiary)' }} className="shrink-0" />
        </button>
      )}

      {/* Fixed Subscriptions Monthly Summary Card */}
      <button
        type="button"
        onClick={onOpenSubscriptions}
        className="w-full surface-card rounded-[20px] p-4 flex items-center gap-3 text-left transition-transform active:scale-[0.99] cursor-pointer"
      >
        <span
          className="h-10 w-10 rounded-[13px] flex items-center justify-center shrink-0"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
        >
          <Repeat size={19} strokeWidth={2.1} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.04em] whitespace-nowrap"
              style={{ color: 'var(--text-secondary)' }}
            >
              Suscripciones fijas
            </span>
            {upcomingWeekSubs.length > 0 && (
              <span
                className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
              >
                {upcomingWeekSubs.length} esta semana
              </span>
            )}
          </div>
          <p className="text-[15.5px] font-bold tracking-[-0.015em] mt-0.5">
            <Money amount={monthlySubsTotal} privacyMode={privacyMode} />
            <span className="text-[12px] font-normal" style={{ color: 'var(--text-secondary)' }}>
              {' '}
              / mes · {activeSubs.length} {activeSubs.length === 1 ? 'servicio' : 'servicios'}
            </span>
          </p>
        </div>
        <ChevronRight size={18} style={{ color: 'var(--text-tertiary)' }} className="shrink-0" />
      </button>

      {/* Donut Chart Section */}
      <section className="surface-card rounded-[24px] p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Gastos por categoría</h2>
            <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              Distribución del mes actual
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('presupuestos')}
            className="text-[12px] font-semibold cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            Presupuestos
          </button>
        </div>

        {donutData.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
              Aún no hay gastos registrados este mes.
            </p>
            <button
              type="button"
              onClick={onOpenQuickEntry}
              className="mt-3 text-[13px] font-semibold px-4 py-2 rounded-full cursor-pointer"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Registrar primer gasto
            </button>
          </div>
        ) : (
          <>
            <div className="relative h-[206px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={88}
                    paddingAngle={3}
                    cornerRadius={6}
                    stroke="none"
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) =>
                      privacyMode
                        ? '••••••'
                        : `$${Number(val).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    }
                    contentStyle={{
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
                    }}
                    itemStyle={{ color: 'var(--text-primary)' }}
                  />
                </PieChart>
              </ResponsiveContainer>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-12">
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Total mes
                </span>
                <span className="text-[17px] font-bold tracking-[-0.02em] mt-0.5">
                  <Money amount={summary.totalExpenses} privacyMode={privacyMode} />
                </span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {donutData.slice(0, 6).map((item) => {
                const pct =
                  summary.totalExpenses > 0
                    ? Math.round((item.value / summary.totalExpenses) * 100)
                    : 0;
                return (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2 rounded-[12px] px-2.5 py-2"
                    style={{ backgroundColor: 'var(--bg-card-subtle)' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-[12px] font-medium truncate">{item.name}</span>
                    </div>
                    <span
                      className="text-[11px] font-semibold tabular-nums shrink-0"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {pct}%
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Recent 5 Transactions */}
      <section className="surface-card rounded-[24px] overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Últimos movimientos</h2>
          <button
            type="button"
            onClick={() => onNavigate('movimientos')}
            className="text-[13px] font-semibold inline-flex items-center gap-0.5 cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            Ver todos
            <ChevronRight size={15} />
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="px-5 pb-6 pt-2 text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            No hay movimientos registrados todavía.
          </div>
        ) : (
          <ul>
            {recentTransactions.map((tx) => {
              const card = tx.paymentMethodId !== 'debit' ? cardMap.get(tx.paymentMethodId) : undefined;
              const isIncome = tx.type === 'income';
              return (
                <li
                  key={tx.id}
                  style={{ borderTop: '1px solid var(--border-hairline)' }}
                >
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    className="w-full px-5 py-3.5 flex items-center gap-3 text-left transition-colors active:opacity-75 cursor-pointer"
                  >
                    <CategoryIcon
                      category={tx.category}
                      size="md"
                      customCategories={customCategories}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold truncate">{tx.description}</p>
                      <div
                        className="flex items-center gap-1.5 text-[12px] mt-0.5 truncate"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span>{formatShortDate(tx.date)}</span>
                        <span>·</span>
                        <span className="truncate">{card ? card.name : 'Efectivo / Débito'}</span>
                        {tx.isMsi && tx.msiMonths && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                          >
                            <Layers size={10} />
                            {tx.msiMonths} MSI
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className="text-[14px] font-semibold"
                        style={{ color: isIncome ? 'var(--positive)' : 'var(--text-primary)' }}
                      >
                        <Money
                          amount={isIncome ? tx.amount : -tx.amount}
                          privacyMode={privacyMode}
                          showSign
                        />
                      </p>
                      {tx.isMsi && tx.msiMonths && (
                        <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                          <Money amount={tx.amount / tx.msiMonths} privacyMode={privacyMode} />/mes
                        </p>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
