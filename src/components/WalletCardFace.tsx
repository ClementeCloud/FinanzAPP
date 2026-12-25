import { useEffect, useState } from 'react';
import {
  CUSTOM_GRADIENT_PRESETS,
  resolveCardTemplate,
  type BankBrandMark,
} from '../data/bankTemplates';
import { loadCardImage } from '../lib/cardImages';
import type { CreditCard } from '../types/finance';

interface WalletCardFaceProps {
  card: Pick<
    CreditCard,
    | 'name'
    | 'bank'
    | 'color'
    | 'bankTemplateId'
    | 'last4'
    | 'hideLast4'
    | 'network'
    | 'finish'
    | 'customGradient'
    | 'nickname'
    | 'customImageUrl'
    | 'showTextOverlay'
  > & { id?: string };
  /** Optional preview data URL used inside CardFormModal before the card is persisted. */
  previewImageDataUrl?: string | null;
  isBestToday?: boolean;
  privacyMode?: boolean;
  compact?: boolean;
}

function EmvChipSvg({ darkInk }: { darkInk: boolean }) {
  return (
    <svg
      width="36"
      height="26"
      viewBox="0 0 38 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-sm"
    >
      <rect
        x="1"
        y="1"
        width="36"
        height="26"
        rx="5"
        fill={darkInk ? 'url(#chipDark)' : 'url(#chipGold)'}
        stroke={darkInk ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.4)'}
        strokeWidth="1"
      />
      <path
        d="M1 10H13M25 10H37M1 18H13M25 18H37M13 1V27M25 1V27"
        stroke={darkInk ? 'rgba(0,0,0,0.28)' : 'rgba(60,42,12,0.38)'}
        strokeWidth="1"
      />
      <defs>
        <linearGradient id="chipGold" x1="0" y1="0" x2="38" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F5E1A4" />
          <stop offset="0.5" stopColor="#D7B25E" />
          <stop offset="1" stopColor="#9E792C" />
        </linearGradient>
        <linearGradient id="chipDark" x1="0" y1="0" x2="38" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E5E7EB" />
          <stop offset="0.5" stopColor="#9CA3AF" />
          <stop offset="1" stopColor="#6B7280" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function ContactlessSvg({ color }: { color: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M8.5 14.5C9.5 13 9.5 11 8.5 9.5"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.72"
      />
      <path
        d="M12 16.5C13.8 13.8 13.8 10.2 12 7.5"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.84"
      />
      <path
        d="M15.5 18.5C18.2 14.6 18.2 9.4 15.5 5.5"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        opacity="0.95"
      />
    </svg>
  );
}

/** Crisp inline SVG emblems for official Mexican banks so they render offline with zero broken links. */
function BankEmblemSvg({ mark, ink }: { mark: BankBrandMark; ink: string }) {
  switch (mark) {
    case 'hsbc':
      return (
        <svg width="24" height="14" viewBox="0 0 48 26" fill="none" aria-hidden="true" className="shrink-0">
          <polygon points="12,1 36,1 24,13" fill="#DB0011" />
          <polygon points="12,25 36,25 24,13" fill="#DB0011" />
          <polygon points="0,13 12,1 12,25" fill="#DB0011" />
          <polygon points="48,13 36,1 36,25" fill="#DB0011" />
        </svg>
      );
    case 'santander':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
          <path
            d="M12.2 2.5c-.2 2.7 1.8 4.4 2.7 6.3.9 1.9.6 4.2-.8 5.6 2.8-.6 4.9-2.8 4.9-5.5 0-2.6-1.9-4.5-3.6-5.7-.9-.6-2.1-.9-3.2-.7Zm-1.9 2.3C8.5 6.4 7 8.4 7 11.1c0 2.9 2.2 5.2 5 5.6-1.3-1.4-1.6-3.4-.8-5.1.8-1.7 2.2-3.2 1.8-5.6-.8-.6-1.8-1-2.7-1.2ZM5 17.3c0 2.2 3.1 4.2 7 4.2s7-2 7-4.2c0-.9-.5-1.7-1.4-2.3-.9 1.5-3.1 2.5-5.6 2.5s-4.7-1-5.6-2.5C5.5 15.6 5 16.4 5 17.3Z"
            fill={ink}
          />
        </svg>
      );
    case 'banamex':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
          <circle cx="12" cy="12" r="9" stroke={ink} strokeWidth="2.2" opacity="0.9" />
          <path d="M7.5 13.5c2.2-3.5 6.8-3.5 9 0" stroke="#E11D48" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'banorte':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
          <circle cx="12" cy="12" r="9" fill="#EB0029" />
          <path d="M8 14.5c1.6-4 6.4-4 8 0" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'amex':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
          <rect x="2" y="2" width="20" height="20" rx="3" stroke={ink} strokeWidth="1.8" opacity="0.85" />
          <path d="M6 15.5L9.5 8.5L13 15.5M7.5 13H11.5M14.5 8.5L18 15.5M18 8.5L14.5 15.5" stroke={ink} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'didi':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
          <path
            d="M5 7h10.5a4.5 4.5 0 0 1 0 9H11a6 6 0 0 1-6-6V7Z"
            stroke={ink}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return null;
  }
}

function NetworkBadge({
  network,
  darkInk,
}: {
  network: 'visa' | 'mastercard' | 'amex';
  darkInk: boolean;
}) {
  if (network === 'mastercard') {
    return (
      <span className="inline-flex items-center" aria-label="Mastercard">
        <span className="h-5 w-5 rounded-full bg-[#EB001B] opacity-95" />
        <span className="h-5 w-5 rounded-full bg-[#F79E1B] -ml-2 opacity-90" />
      </span>
    );
  }
  if (network === 'amex') {
    return (
      <span
        className="text-[10px] font-black tracking-[0.08em] px-1.5 py-0.5 rounded-[4px] border"
        style={{
          color: darkInk ? '#111114' : '#FFFFFF',
          borderColor: darkInk ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.55)',
          backgroundColor: darkInk ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.12)',
        }}
      >
        AMEX
      </span>
    );
  }
  return (
    <span
      className="text-[16px] font-black italic tracking-[-0.04em] leading-none"
      style={{ color: darkInk ? '#142688' : '#FFFFFF' }}
    >
      VISA
    </span>
  );
}

export function WalletCardFace({
  card,
  previewImageDataUrl,
  isBestToday = false,
  privacyMode = false,
  compact = false,
}: WalletCardFaceProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const localStoredImage = previewImageDataUrl !== undefined ? previewImageDataUrl : loadCardImage(card.id);
  const resolvedImageSrc = localStoredImage || card.customImageUrl || null;

  useEffect(() => {
    setImageFailed(false);
  }, [resolvedImageSrc]);

  const hasOfficialImage = Boolean(resolvedImageSrc) && !imageFailed;
  const showTextOverlay = hasOfficialImage ? card.showTextOverlay !== false : true;

  const template = resolveCardTemplate(card.bankTemplateId, card.bank);
  const customPreset = card.customGradient
    ? CUSTOM_GRADIENT_PRESETS.find((g) => g.gradient === card.customGradient)
    : undefined;

  const background = card.customGradient || template.gradient;
  const darkInk = hasOfficialImage
    ? false
    : customPreset
      ? customPreset.textColor === 'dark'
      : template.textColor === 'dark';
  const ink = darkInk ? '#111114' : '#FFFFFF';
  const mutedInk = darkInk ? 'rgba(17,17,20,0.68)' : 'rgba(255,255,255,0.82)';
  const finish = card.finish ?? template.defaultFinish;
  const network = card.network ?? template.defaultNetwork;
  const showDigits = Boolean(card.last4) && !card.hideLast4 && !privacyMode;
  const digitsDisplay = showDigits ? `•••• ${card.last4}` : '•••• ••••';

  return (
    <div
      className={`relative overflow-hidden rounded-[22px] select-none transition-all duration-300 ${
        compact
          ? 'px-4 pt-3.5 pb-4 min-h-[104px]'
          : 'aspect-[1.586/1] w-full p-5 flex flex-col justify-between'
      }`}
      style={{
        background,
        color: ink,
        boxShadow:
          '0 14px 34px rgba(0,0,0,0.34), inset 0 1px 0 rgba(255,255,255,0.24), inset 0 -1px 0 rgba(0,0,0,0.24)',
      }}
    >
      {/* Official Card Image Layer */}
      {hasOfficialImage && resolvedImageSrc && (
        <>
          <img
            src={resolvedImageSrc}
            alt={card.name}
            onError={() => setImageFailed(true)}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
          {showTextOverlay && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.12) 48%, rgba(0,0,0,0.58) 100%)',
              }}
            />
          )}
        </>
      )}

      {/* Bank-Specific Realistic Patterns & Textures (only when not using official photo) */}
      {!hasOfficialImage && !card.customGradient && (
        <>
          {template.pattern === 'hsbc-geo' && (
            <svg
              className="pointer-events-none absolute -right-4 -top-4 h-40 w-40 opacity-90"
              viewBox="0 0 120 120"
              fill="none"
              aria-hidden="true"
            >
              <polygon points="60,15 105,60 60,105" fill="#DB0011" opacity="0.92" />
              <polygon points="15,60 60,15 60,105" fill="#DB0011" opacity="0.22" />
            </svg>
          )}
          {template.pattern === 'nu-glow' && (
            <div
              className="pointer-events-none absolute -right-12 -bottom-14 h-48 w-48 rounded-full"
              style={{
                background: 'radial-gradient(circle, rgba(216,180,254,0.36) 0%, transparent 70%)',
              }}
            />
          )}
          {template.pattern === 'bbva-wave' && (
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
              viewBox="0 0 360 220"
              preserveAspectRatio="none"
              fill="none"
              aria-hidden="true"
            >
              <path d="M-20 170 C90 110, 210 215, 380 95 L380 240 L-20 240 Z" fill="#FFFFFF" />
              <path d="M-20 195 C110 140, 230 225, 380 135 L380 240 L-20 240 Z" fill={template.accentColor || '#FFFFFF'} opacity="0.55" />
            </svg>
          )}
          {template.pattern === 'likeu-ribbon' && (
            <svg
              className="pointer-events-none absolute right-0 top-0 h-full w-3/4 opacity-25"
              viewBox="0 0 260 200"
              preserveAspectRatio="none"
              fill="none"
              aria-hidden="true"
            >
              <path d="M60 -10 C130 60, 120 140, 250 210" stroke="#FFFFFF" strokeWidth="38" strokeLinecap="round" opacity="0.35" />
              <path d="M120 -10 C190 60, 175 135, 275 185" stroke={template.accentColor || '#FFFFFF'} strokeWidth="18" strokeLinecap="round" opacity="0.45" />
            </svg>
          )}
          {template.pattern === 'banamex-prism' && (
            <svg
              className="pointer-events-none absolute -right-6 -bottom-6 h-44 w-44 opacity-25"
              viewBox="0 0 160 160"
              fill="none"
              aria-hidden="true"
            >
              <polygon points="80,10 155,145 5,145" fill="#FFFFFF" opacity="0.4" />
              <polygon points="105,35 155,145 55,145" fill={template.accentColor || '#FFFFFF'} opacity="0.55" />
            </svg>
          )}
          {template.pattern === 'infinite-carbon' && (
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(45deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 1px, transparent 1px, transparent 7px)',
              }}
            />
          )}
          {template.pattern === 'plata-slash' && (
            <div
              className="pointer-events-none absolute inset-y-0 right-0 w-1/2 opacity-28"
              style={{
                background:
                  'linear-gradient(120deg, transparent 30%, rgba(255,255,255,0.28) 31%, transparent 65%)',
              }}
            />
          )}
          {template.pattern === 'stori-arc' && (
            <div
              className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full opacity-30"
              style={{ border: `20px solid ${template.accentColor || '#34D399'}` }}
            />
          )}
          {template.pattern === 'klar-neon' && (
            <div
              className="pointer-events-none absolute -right-8 bottom-4 h-24 w-48 -rotate-12 rounded-full opacity-25 blur-xl"
              style={{ backgroundColor: template.accentColor || '#38F2B0' }}
            />
          )}
          {template.pattern === 'didi-glow' && (
            <div
              className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full"
              style={{
                background: 'radial-gradient(circle, rgba(255,237,213,0.34) 0%, transparent 68%)',
              }}
            />
          )}
          {template.pattern === 'amex-frame' && (
            <div
              className="pointer-events-none absolute inset-2.5 rounded-[15px]"
              style={{
                border: darkInk
                  ? '1px solid rgba(0,0,0,0.14)'
                  : '1px solid rgba(255,255,255,0.2)',
              }}
            />
          )}
        </>
      )}

      {/* Metallic Brushed Sheen or Matte Micro-Depth */}
      {!hasOfficialImage &&
        (finish === 'metallic' ? (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(118deg, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.04) 38%, rgba(255,255,255,0.18) 54%, rgba(0,0,0,0.08) 100%)',
            }}
          />
        ) : (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 18% 12%, rgba(255,255,255,0.11) 0%, transparent 55%)',
            }}
          />
        ))}

      {/* Minimal Mode for Official Image when "Mostrar texto sobre la imagen" is OFF */}
      {hasOfficialImage && !showTextOverlay ? (
        <div className="relative z-10 flex flex-col justify-between h-full min-h-[72px]">
          <div className="flex items-start justify-between gap-2">
            {isBestToday ? (
              <span
                className="text-[10px] font-bold px-2.5 py-0.5 rounded-full backdrop-blur-md text-white"
                style={{ backgroundColor: 'rgba(0,0,0,0.58)' }}
              >
                ★ Mejor hoy
              </span>
            ) : (
              <span />
            )}
            {compact && (
              <span
                className="text-[12px] font-bold tabular-nums tracking-[0.06em] px-2.5 py-0.5 rounded-full backdrop-blur-md text-white"
                style={{ backgroundColor: 'rgba(0,0,0,0.58)' }}
              >
                {digitsDisplay}
              </span>
            )}
          </div>
          {!compact && (
            <div className="flex items-end justify-end">
              <span
                className="text-[12.5px] font-bold tabular-nums tracking-[0.06em] px-2.5 py-1 rounded-full backdrop-blur-md text-white"
                style={{ backgroundColor: 'rgba(0,0,0,0.58)' }}
              >
                {digitsDisplay}
              </span>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Top Strip (Always visible in Apple Wallet Stack) */}
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <BankEmblemSvg mark={template.brandMark} ink={ink} />
                <span
                  className={`text-[14px] leading-none truncate ${template.wordmarkStyle ?? 'font-bold'}`}
                >
                  {template.id === 'custom' ? card.bank || 'BANCO' : template.wordmark}
                </span>
                {isBestToday && (
                  <span
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full backdrop-blur-sm whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: darkInk ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.22)',
                      color: ink,
                    }}
                  >
                    ★ Mejor hoy
                  </span>
                )}
              </div>
              <p className="text-[14px] font-semibold tracking-[-0.01em] mt-1 truncate">
                {card.name}
                {card.nickname ? (
                  <span className="font-normal text-[12px]" style={{ color: mutedInk }}>
                    {' '}
                    · {card.nickname}
                  </span>
                ) : null}
              </p>
            </div>

            <span
              className="text-[13px] font-semibold tabular-nums tracking-[0.06em] shrink-0 pt-0.5"
              style={{ color: mutedInk }}
            >
              {digitsDisplay}
            </span>
          </div>

          {/* Expanded Middle + Bottom Card Details */}
          {!compact && (
            <>
              <div className="relative z-10 flex items-center justify-between gap-2.5 my-2">
                <div className="flex items-center gap-2.5">
                  <EmvChipSvg darkInk={darkInk} />
                  <ContactlessSvg color={ink} />
                </div>
                {template.tierLabel && !hasOfficialImage && (
                  <span
                    className="text-[9.5px] font-bold tracking-[0.12em] uppercase px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: darkInk ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.14)',
                      color: mutedInk,
                    }}
                  >
                    {template.tierLabel}
                  </span>
                )}
              </div>

              <div className="relative z-10 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <span
                    className="text-[10px] uppercase tracking-[0.08em] block"
                    style={{ color: mutedInk }}
                  >
                    {hasOfficialImage
                      ? 'Imagen oficial'
                      : finish === 'metallic'
                        ? 'Acabado Metálico'
                        : 'Acabado Mate'}
                  </span>
                  <span
                    className="text-[12.5px] font-medium truncate block mt-0.5"
                    style={{ color: ink }}
                  >
                    {card.bank}
                  </span>
                </div>
                <NetworkBadge network={network} darkInk={darkInk} />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
