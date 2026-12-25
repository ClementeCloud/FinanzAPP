import { AlertTriangle, Ban, Check, ShieldCheck } from 'lucide-react';
import type { PriceIncreaseAlert } from '../lib/catalogSync';
import { Money } from './Money';

interface PriceIncreaseAlertBannerProps {
  alerts: PriceIncreaseAlert[];
  privacyMode: boolean;
  onAcceptNewPrice: (alert: PriceIncreaseAlert) => void;
  onKeepCurrentPrice: (alert: PriceIncreaseAlert) => void;
  onMarkForCancel: (alert: PriceIncreaseAlert) => void;
  onOpenSubscription?: (subscriptionId: string) => void;
  compact?: boolean;
}

export function PriceIncreaseAlertBanner({
  alerts,
  privacyMode,
  onAcceptNewPrice,
  onKeepCurrentPrice,
  onMarkForCancel,
  onOpenSubscription,
  compact = false,
}: PriceIncreaseAlertBannerProps) {
  if (alerts.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {alerts.map((alert) => {
        const currSuffix = alert.currency === 'USD' ? ' USD' : '';
        const headerContent = (
          <>
            <span
              className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
            >
              <AlertTriangle size={16} strokeWidth={2.3} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-bold leading-snug">
                ⚠️ {alert.platformName} - {alert.planName} subió de{' '}
                <Money amount={alert.oldPrice} privacyMode={privacyMode} />
                {currSuffix} a <Money amount={alert.newPrice} privacyMode={privacyMode} />
                {currSuffix}
              </p>
              <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                (
                <span style={{ color: 'var(--danger)' }} className="font-semibold">
                  +<Money amount={alert.diffMonthlyMxn} privacyMode={privacyMode} />
                  /mes · +<Money amount={alert.diffAnnualMxn} privacyMode={privacyMode} />
                  /año
                </span>
                )
              </p>
            </div>
          </>
        );

        return (
          <div
            key={alert.subscription.id}
            role="alert"
            className="rounded-[18px] p-3.5 space-y-3"
            style={{
              backgroundColor: 'var(--danger-soft)',
              border: '1px solid rgba(255, 69, 58, 0.34)',
            }}
          >
            {onOpenSubscription ? (
              <button
                type="button"
                onClick={() => onOpenSubscription(alert.subscription.id)}
                className="w-full flex items-start gap-2.5 text-left cursor-pointer active:opacity-75"
              >
                {headerContent}
              </button>
            ) : (
              <div className="flex items-start gap-2.5">{headerContent}</div>
            )}

            <div className={`flex flex-wrap gap-1.5 ${compact ? '' : 'pt-0.5'}`}>
              <button
                type="button"
                onClick={() => onAcceptNewPrice(alert)}
                className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-white cursor-pointer active:scale-95"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Check size={12} strokeWidth={2.6} />
                Actualizar al nuevo precio
              </button>

              <button
                type="button"
                onClick={() => onKeepCurrentPrice(alert)}
                className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-semibold cursor-pointer active:scale-95"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <ShieldCheck size={12} />
                Mantener mi precio actual
              </button>

              <button
                type="button"
                onClick={() => onMarkForCancel(alert)}
                className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-semibold cursor-pointer active:scale-95"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--danger)',
                  border: '1px solid rgba(255, 69, 58, 0.35)',
                }}
              >
                <Ban size={12} />
                Marcar para cancelar
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
