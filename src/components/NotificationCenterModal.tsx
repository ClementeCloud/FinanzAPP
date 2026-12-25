import {
  Bell,
  BellOff,
  ChevronRight,
  Clock,
  CreditCard as CardIcon,
  Receipt,
  Repeat,
  TrendingUp,
} from 'lucide-react';
import { resolveCardTemplate } from '../data/bankTemplates';
import type { PriceIncreaseAlert } from '../lib/catalogSync';
import {
  formatCycleDateShort,
  type CardBankingSummary,
  type RecentSubscriptionCharge,
} from '../utils/cardBilling';
import type { ExpiringTrialItem, UpcomingSubscriptionCharge } from '../utils/creditRadar';
import { BottomSheetDialog } from './BottomSheetDialog';
import { BrandLogo } from './BrandLogo';
import { Money } from './Money';
import { PriceIncreaseAlertBanner } from './PriceIncreaseAlertBanner';

interface NotificationCenterModalProps {
  open: boolean;
  onClose: () => void;
  priceAlerts: PriceIncreaseAlert[];
  recentCharges?: RecentSubscriptionCharge[];
  upcomingSubs: UpcomingSubscriptionCharge[];
  expiringTrials: ExpiringTrialItem[];
  upcomingCardDues: CardBankingSummary[];
  privacyMode: boolean;
  onAcceptNewPrice: (alert: PriceIncreaseAlert) => void;
  onKeepCurrentPrice: (alert: PriceIncreaseAlert) => void;
  onMarkForCancel: (alert: PriceIncreaseAlert) => void;
  onSelectSubscription: (subscriptionId: string) => void;
  onSelectCard: (cardId: string) => void;
  onOpenReminders: () => void;
}

export function NotificationCenterModal({
  open,
  onClose,
  priceAlerts,
  recentCharges = [],
  upcomingSubs,
  expiringTrials,
  upcomingCardDues,
  privacyMode,
  onAcceptNewPrice,
  onKeepCurrentPrice,
  onMarkForCancel,
  onSelectSubscription,
  onSelectCard,
  onOpenReminders,
}: NotificationCenterModalProps) {
  const totalCount =
    priceAlerts.length +
    recentCharges.length +
    upcomingSubs.length +
    expiringTrials.length +
    upcomingCardDues.length;

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title="Notificaciones"
      subtitle={
        totalCount > 0
          ? `${totalCount} ${totalCount === 1 ? 'aviso' : 'avisos'} · Toca cualquiera para abrirlo`
          : 'Tus tarjetas y suscripciones están al día'
      }
    >
      {totalCount === 0 ? (
        <div className="py-10 text-center space-y-2.5">
          <span
            className="h-12 w-12 rounded-full mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-tertiary)' }}
          >
            <BellOff size={22} />
          </span>
          <p className="text-[15px] font-semibold">Sin avisos pendientes</p>
          <p className="text-[12.5px] max-w-[260px] mx-auto" style={{ color: 'var(--text-secondary)' }}>
            Aquí aparecerán cargos recientes, aumentos de precio, pagos próximos de tarjetas, cobros
            de la semana y pruebas gratis por vencer.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* (a) Price Increase Alerts */}
          {priceAlerts.length > 0 && (
            <section className="space-y-2">
              <h2
                className="text-[11.5px] font-semibold uppercase tracking-[0.05em] inline-flex items-center gap-1.5 px-0.5"
                style={{ color: 'var(--danger)' }}
              >
                <TrendingUp size={13} />
                Aumentos de precio ({priceAlerts.length})
              </h2>
              <PriceIncreaseAlertBanner
                alerts={priceAlerts}
                privacyMode={privacyMode}
                onAcceptNewPrice={onAcceptNewPrice}
                onKeepCurrentPrice={onKeepCurrentPrice}
                onMarkForCancel={onMarkForCancel}
                onOpenSubscription={(subId) => onSelectSubscription(subId)}
                compact
              />
            </section>
          )}

          {/* (a2) Recent Subscription Charges in Current Cycle */}
          {recentCharges.length > 0 && (
            <section className="space-y-2">
              <h2
                className="text-[11.5px] font-semibold uppercase tracking-[0.05em] inline-flex items-center gap-1.5 px-0.5"
                style={{ color: 'var(--accent)' }}
              >
                <Receipt size={13} />
                Cargos recientes ({recentCharges.length})
              </h2>
              <ul className="surface-elevated rounded-[18px] overflow-hidden hairline-list">
                {recentCharges.map(({ subscription, card, amountMxn, chargeDate, daysAgo }) => (
                  <li key={`recent-${subscription.id}`}>
                    <button
                      type="button"
                      onClick={() => onSelectSubscription(subscription.id)}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-opacity active:opacity-70 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <BrandLogo
                          name={subscription.name}
                          brandColor={subscription.color}
                          logoSlug={subscription.logoSlug}
                          customLogoUrl={subscription.customLogoUrl}
                          badgeText={subscription.badgeText}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-semibold leading-snug break-words">
                            Cargo reciente: {subscription.name}
                          </p>
                          <p className="text-[11.5px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                            <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                              {daysAgo === 0
                                ? 'Hoy'
                                : daysAgo === 1
                                  ? 'Ayer'
                                  : formatCycleDateShort(chargeDate)}
                            </span>
                            {' · '}
                            {card ? `en ${card.name}` : 'en Débito'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Money
                          amount={amountMxn}
                          privacyMode={privacyMode}
                          className="text-[13.5px] font-bold tabular-nums"
                        />
                        <ChevronRight size={16} style={{ color: 'var(--text-tertiary)' }} />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* (b) Expiring Free Trials */}
          {expiringTrials.length > 0 && (
            <section className="space-y-2">
              <h2
                className="text-[11.5px] font-semibold uppercase tracking-[0.05em] inline-flex items-center gap-1.5 px-0.5"
                style={{ color: 'var(--danger)' }}
              >
                <Clock size={13} />
                Pruebas gratis por vencer ({expiringTrials.length})
              </h2>
              <ul className="surface-elevated rounded-[18px] overflow-hidden hairline-list">
                {expiringTrials.map(({ subscription, daysLeft }) => (
                  <li key={subscription.id}>
                    <button
                      type="button"
                      onClick={() => onSelectSubscription(subscription.id)}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-opacity active:opacity-70 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <BrandLogo
                          name={subscription.name}
                          brandColor={subscription.color}
                          logoSlug={subscription.logoSlug}
                          customLogoUrl={subscription.customLogoUrl}
                          badgeText={subscription.badgeText}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-semibold leading-snug break-words">
                            {subscription.name}
                          </p>
                          <p className="text-[11.5px] font-semibold mt-0.5" style={{ color: 'var(--danger)' }}>
                            {daysLeft < 0
                              ? 'Prueba vencida'
                              : daysLeft === 0
                                ? 'Vence hoy'
                                : daysLeft === 1
                                  ? 'Queda 1 día para cancelar'
                                  : `Quedan ${daysLeft} días para cancelar`}
                          </p>
                        </div>
                      </div>
                      <ChevronRight
                        size={16}
                        className="shrink-0"
                        style={{ color: 'var(--text-tertiary)' }}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* (c) Upcoming Card Payment Due Dates (Single Source of Truth from cardBilling) */}
          {upcomingCardDues.length > 0 && (
            <section className="space-y-2">
              <h2
                className="text-[11.5px] font-semibold uppercase tracking-[0.05em] inline-flex items-center gap-1.5 px-0.5"
                style={{ color: 'var(--accent)' }}
              >
                <CardIcon size={13} />
                Pagos próximos de tarjetas ({upcomingCardDues.length})
              </h2>
              <ul className="surface-elevated rounded-[18px] overflow-hidden hairline-list">
                {upcomingCardDues.map((item) => {
                  const tpl = resolveCardTemplate(item.card.bankTemplateId, item.card.bank);
                  const days = item.lastClosedCycle.daysUntilDue;
                  const dayLabel =
                    days < 0
                      ? `Venció hace ${Math.abs(days)}d`
                      : days === 0
                        ? 'Vence hoy'
                        : days === 1
                          ? 'Vence mañana'
                          : `En ${days} días`;
                  return (
                    <li key={item.card.id}>
                      <button
                        type="button"
                        onClick={() => onSelectCard(item.card.id)}
                        className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-opacity active:opacity-70 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0 text-white"
                            style={{ background: tpl.gradient }}
                          >
                            <CardIcon size={15} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-semibold leading-snug break-words">
                              {item.card.name}
                            </p>
                            <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                              <span
                                className="font-semibold"
                                style={{
                                  color: days <= 2 ? 'var(--danger)' : 'var(--warning)',
                                }}
                              >
                                {dayLabel}
                              </span>
                              {' · '}
                              Límite {formatCycleDateShort(item.lastClosedCycle.dates.dueDate)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <Money
                            amount={item.lastClosedCycle.remainingToPay}
                            privacyMode={privacyMode}
                            className="text-[13.5px] font-bold tabular-nums"
                          />
                          <ChevronRight size={16} style={{ color: 'var(--text-tertiary)' }} />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* (d) Upcoming Subscription Charges This Week */}
          {upcomingSubs.length > 0 && (
            <section className="space-y-2">
              <h2
                className="text-[11.5px] font-semibold uppercase tracking-[0.05em] inline-flex items-center gap-1.5 px-0.5"
                style={{ color: 'var(--warning)' }}
              >
                <Repeat size={13} />
                Próximos cobros de suscripciones ({upcomingSubs.length})
              </h2>
              <ul className="surface-elevated rounded-[18px] overflow-hidden hairline-list">
                {upcomingSubs.map(({ subscription, daysUntilCharge, grossAmountMxn }) => (
                  <li key={subscription.id}>
                    <button
                      type="button"
                      onClick={() => onSelectSubscription(subscription.id)}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-opacity active:opacity-70 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <BrandLogo
                          name={subscription.name}
                          brandColor={subscription.color}
                          logoSlug={subscription.logoSlug}
                          customLogoUrl={subscription.customLogoUrl}
                          badgeText={subscription.badgeText}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-semibold leading-snug break-words">
                            {subscription.name}
                          </p>
                          <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                            <span style={{ color: 'var(--warning)' }} className="font-semibold">
                              {daysUntilCharge === 0
                                ? 'Hoy'
                                : daysUntilCharge === 1
                                  ? 'Mañana'
                                  : `En ${daysUntilCharge} días`}
                            </span>
                            {subscription.planName ? ` · ${subscription.planName}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Money
                          amount={grossAmountMxn}
                          privacyMode={privacyMode}
                          className="text-[13.5px] font-bold tabular-nums"
                        />
                        <ChevronRight size={16} style={{ color: 'var(--text-tertiary)' }} />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* Discreet link to Reminders section (no duplicate Calendar export button) */}
      <div className="pt-4 mt-2 text-center" style={{ borderTop: '1px solid var(--border-hairline)' }}>
        <button
          type="button"
          onClick={() => {
            onClose();
            window.setTimeout(() => onOpenReminders(), 180);
          }}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold py-1.5 px-3 rounded-full cursor-pointer active:opacity-70"
          style={{ color: 'var(--accent)' }}
        >
          <Bell size={13.5} />
          Configurar recordatorios y calendario
          <ChevronRight size={14} />
        </button>
      </div>
    </BottomSheetDialog>
  );
}
