import { Check, Plus, Repeat, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PriceIncreaseAlert } from '../lib/catalogSync';
import type { CreditCard, StreamingCatalog, Subscription } from '../types/finance';
import { getSubscriptionTimingBadge } from '../utils/cardBilling';
import {
  getDaysUntilTrialEnd,
  getSubscriptionGrossMonthlyMxn,
  getSubscriptionMonthlyAmount,
  getSubscriptionSchedule,
} from '../utils/creditRadar';
import { getMonthKey } from '../utils/format';
import { BrandLogo } from './BrandLogo';
import { Money } from './Money';
import { PriceIncreaseAlertBanner } from './PriceIncreaseAlertBanner';
import { SubscriptionModal } from './SubscriptionModal';
import { SwipeableBudgetCard } from './SwipeableBudgetCard';

interface SubscriptionsSectionProps {
  subscriptions: Subscription[];
  cards: CreditCard[];
  catalog: StreamingCatalog | null;
  usdToMxnRate: number;
  priceAlerts: PriceIncreaseAlert[];
  privacyMode: boolean;
  focusedSubscriptionId?: string | null;
  onClearFocusedSubscription?: () => void;
  onAddSubscription: (sub: Omit<Subscription, 'id'>) => void;
  onUpdateSubscription: (sub: Subscription) => void;
  onDeleteSubscription: (id: string) => void;
  onExportSubscription: (sub: Subscription) => void;
  onExportTrialReminder: (sub: Subscription) => void;
  onAcceptNewPrice: (alert: PriceIncreaseAlert) => void;
  onKeepCurrentPrice: (alert: PriceIncreaseAlert) => void;
  onMarkForCancel: (alert: PriceIncreaseAlert) => void;
}

export function SubscriptionsSection({
  subscriptions,
  cards,
  catalog,
  usdToMxnRate,
  priceAlerts,
  privacyMode,
  focusedSubscriptionId,
  onClearFocusedSubscription,
  onAddSubscription,
  onUpdateSubscription,
  onDeleteSubscription,
  onExportSubscription,
  onExportTrialReminder,
  onAcceptNewPrice,
  onKeepCurrentPrice,
  onMarkForCancel,
}: SubscriptionsSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [openRowId, setOpenRowId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusedSubscriptionId) return;
    const target = subscriptions.find((s) => s.id === focusedSubscriptionId);
    if (target) {
      setEditingSub(target);
      setModalOpen(true);
    }
    onClearFocusedSubscription?.();
  }, [focusedSubscriptionId, subscriptions, onClearFocusedSubscription]);

  const currentMonthKey = getMonthKey(new Date());
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const schedule = getSubscriptionSchedule(subscriptions, usdToMxnRate);

  const activeSubs = subscriptions.filter((s) => s.active);
  const totalNetMonthly = activeSubs.reduce(
    (sum, s) => sum + getSubscriptionMonthlyAmount(s, usdToMxnRate),
    0
  );
  const totalGrossMonthly = activeSubs.reduce(
    (sum, s) => sum + getSubscriptionGrossMonthlyMxn(s, usdToMxnRate),
    0
  );
  const hasUsdSubs = activeSubs.some((s) => s.currency === 'USD');
  const hasSharedSavings = totalGrossMonthly - totalNetMonthly > 0.5;

  const handleToggleSplitMemberPaid = (sub: Subscription, memberId: string) => {
    const nextMembers = (sub.splitMembers ?? []).map((m) => {
      if (m.id !== memberId) return m;
      const isPaidNow = m.paidMonthKey === currentMonthKey;
      return isPaidNow ? { id: m.id, name: m.name } : { ...m, paidMonthKey: currentMonthKey };
    });
    onUpdateSubscription({ ...sub, splitMembers: nextMembers });
  };

  const openNewSubscription = () => {
    setEditingSub(null);
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Top Action Header */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">
            Suscripciones y Streaming
          </h2>
          <p className="text-[12px] truncate tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            Neto mensual:{' '}
            <Money
              amount={totalNetMonthly}
              privacyMode={privacyMode}
              className="font-semibold text-[var(--text-primary)]"
            />
            {hasSharedSavings && (
              <span>
                {' '}
                · bruto <Money amount={totalGrossMonthly} privacyMode={privacyMode} />
              </span>
            )}
            {hasUsdSubs && <span> · USD ~${usdToMxnRate.toFixed(2)}</span>}
          </p>
        </div>

        <button
          type="button"
          onClick={openNewSubscription}
          className="btn-primary text-[13px] px-3.5 shrink-0"
        >
          <Plus size={16} strokeWidth={2.5} />
          Agregar
        </button>
      </div>

      {schedule.length > 0 && (
        <p
          className="text-[11.5px] px-1 -mt-1.5 text-center"
          style={{ color: 'var(--text-tertiary)' }}
        >
          Toca para editar · Desliza a la izquierda para eliminar
        </p>
      )}

      {/* Price Increase Alerts Banner */}
      <PriceIncreaseAlertBanner
        alerts={priceAlerts}
        privacyMode={privacyMode}
        onAcceptNewPrice={onAcceptNewPrice}
        onKeepCurrentPrice={onKeepCurrentPrice}
        onMarkForCancel={onMarkForCancel}
      />

      {/* Minimalist Native-iOS Subscriptions List */}
      {schedule.length === 0 ? (
        <section className="surface-card rounded-[24px] px-6 py-8 text-center space-y-4">
          <span
            className="h-14 w-14 rounded-[18px] mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Repeat size={26} strokeWidth={2} />
          </span>
          <div className="space-y-1.5">
            <h3 className="text-[17px] font-bold tracking-[-0.02em]">
              Sin suscripciones registradas
            </h3>
            <p
              className="text-[13px] leading-relaxed max-w-[280px] mx-auto"
              style={{ color: 'var(--text-secondary)' }}
            >
              Agrega Netflix, Disney+, Spotify, iCloud+ o ChatGPT Plus con precios reales de México.
            </p>
          </div>
          <button type="button" onClick={openNewSubscription} className="btn-primary w-full">
            <Plus size={18} strokeWidth={2.5} />
            Agregar suscripción
          </button>
        </section>
      ) : (
        <div className="surface-card rounded-[22px] overflow-hidden hairline-list">
          {schedule.map(({ subscription, monthlyEquivalent, grossAmountMxn }) => {
            const card =
              subscription.paymentMethodId !== 'debit'
                ? cardMap.get(subscription.paymentMethodId)
                : undefined;
            const trialDaysLeft = getDaysUntilTrialEnd(subscription);
            const timingBadge = getSubscriptionTimingBadge(subscription, card);
            const isUsd = subscription.currency === 'USD';
            const isShared = Boolean(
              subscription.isShared && subscription.splitCount && subscription.splitCount > 1
            );

            const subtitleParts = [
              subscription.planName,
              `Día ${subscription.billingDay}`,
              card ? card.name : 'Débito',
            ].filter(Boolean);

            const cycleLabel = subscription.cycle === 'annual' ? 'Anual' : 'Mensual';

            return (
              <SwipeableBudgetCard
                key={subscription.id}
                variant="row"
                entityLabel="suscripción"
                ariaLabel={subscription.name}
                open={openRowId === subscription.id}
                onOpen={() => setOpenRowId(subscription.id)}
                onClose={() => setOpenRowId((cur) => (cur === subscription.id ? null : cur))}
                onTap={() => {
                  setOpenRowId(null);
                  setEditingSub(subscription);
                  setModalOpen(true);
                }}
                onDelete={() => {
                  setOpenRowId(null);
                  onDeleteSubscription(subscription.id);
                }}
              >
                <div className="px-4 py-3.5 space-y-2">
                  {/* Clean 2-Column Row: Brand + Full Name + 1-Line Subtitle | Amount + Cycle */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <BrandLogo
                        name={subscription.name}
                        brandColor={subscription.color}
                        logoSlug={subscription.logoSlug}
                        customLogoUrl={subscription.customLogoUrl}
                        badgeText={subscription.badgeText}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-[14.5px] font-semibold leading-snug break-words">
                            {subscription.name}
                          </p>
                          {timingBadge && (
                            <span
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap shrink-0"
                              style={{
                                backgroundColor:
                                  timingBadge.tone === 'recent'
                                    ? 'var(--accent-soft)'
                                    : 'var(--warning-soft)',
                                color:
                                  timingBadge.tone === 'recent'
                                    ? 'var(--accent)'
                                    : 'var(--warning)',
                              }}
                            >
                              {timingBadge.label}
                            </span>
                          )}
                        </div>
                        <p
                          className="text-[12px] truncate mt-0.5"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {subtitleParts.join(' · ')}
                        </p>
                        {(trialDaysLeft !== null || subscription.markedForCancel) && (
                          <p
                            className="text-[11px] font-semibold mt-0.5 truncate"
                            style={{ color: 'var(--danger)' }}
                          >
                            {subscription.markedForCancel
                              ? 'Marcada para cancelar'
                              : trialDaysLeft !== null && trialDaysLeft < 0
                                ? 'Prueba gratis vencida'
                                : trialDaysLeft === 0
                                  ? 'Prueba gratis · vence hoy'
                                  : trialDaysLeft === 1
                                    ? 'Prueba gratis · queda 1 día'
                                    : `Prueba gratis · quedan ${trialDaysLeft} días`}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0 pl-1">
                      <p className="text-[14.5px] font-bold tabular-nums">
                        <Money amount={subscription.amount} privacyMode={privacyMode} />
                        {isUsd && (
                          <span
                            className="text-[10.5px] font-semibold ml-0.5"
                            style={{ color: 'var(--accent)' }}
                          >
                            USD
                          </span>
                        )}
                      </p>
                      <p
                        className="text-[11.5px] mt-0.5 tabular-nums"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {cycleLabel}
                        {isUsd && (
                          <span style={{ color: 'var(--text-tertiary)' }}>
                            {' '}
                            · ≈ <Money amount={grossAmountMxn} privacyMode={privacyMode} />
                          </span>
                        )}
                        {!isUsd && isShared && (
                          <span style={{ color: 'var(--positive)' }} className="font-semibold">
                            {' '}
                            · Tú <Money amount={monthlyEquivalent} privacyMode={privacyMode} />
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Lightweight Inline Shared Split Checklist (no nested box border) */}
                  {isShared && subscription.splitMembers && subscription.splitMembers.length > 0 && (
                    <div className="pl-[52px] flex items-center gap-1.5 flex-wrap">
                      <span
                        className="inline-flex items-center gap-1 text-[10.5px] font-medium mr-0.5"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <Users size={11} />÷{subscription.splitCount}
                      </span>
                      {subscription.splitMembers.map((member) => {
                        const paid = member.paidMonthKey === currentMonthKey;
                        return (
                          <button
                            key={member.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleSplitMemberPaid(subscription, member.id);
                            }}
                            aria-pressed={paid}
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition-all active:scale-95 cursor-pointer"
                            style={{
                              backgroundColor: paid
                                ? 'var(--positive-soft)'
                                : 'var(--bg-grouped)',
                              color: paid ? 'var(--positive)' : 'var(--text-secondary)',
                            }}
                          >
                            {paid && <Check size={9} strokeWidth={3} />}
                            {member.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </SwipeableBudgetCard>
            );
          })}
        </div>
      )}

      <SubscriptionModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        cards={cards}
        catalog={catalog}
        usdToMxnRate={usdToMxnRate}
        editingSubscription={editingSub}
        onSave={(data, existingId) => {
          if (existingId) onUpdateSubscription({ ...data, id: existingId });
          else onAddSubscription(data);
        }}
        onDelete={onDeleteSubscription}
        onExportSubscription={onExportSubscription}
        onExportTrialReminder={onExportTrialReminder}
      />
    </div>
  );
}
