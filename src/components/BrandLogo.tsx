import { useEffect, useState } from 'react';

interface BrandLogoProps {
  name: string;
  brandColor: string;
  logoSlug?: string;
  customLogoUrl?: string;
  badgeText?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

function isVeryDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.22;
}

export function BrandLogo({
  name,
  brandColor,
  logoSlug,
  customLogoUrl,
  badgeText,
  size = 'md',
}: BrandLogoProps) {
  const [failed, setFailed] = useState(false);

  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(brandColor) ? brandColor : '#0A84FF';
  const darkBrand = isVeryDarkHex(safeColor);

  const src =
    customLogoUrl && /^https?:\/\//i.test(customLogoUrl.trim())
      ? customLogoUrl.trim()
      : logoSlug && /^[a-z0-9-]+$/i.test(logoSlug)
        ? `https://cdn.simpleicons.org/${logoSlug.toLowerCase()}/${
            darkBrand ? 'FFFFFF' : safeColor.replace('#', '')
          }`
        : null;

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const boxClass =
    size === 'xs'
      ? 'h-6 w-6 rounded-[7px]'
      : size === 'sm'
        ? 'h-8 w-8 rounded-[10px]'
        : size === 'lg'
          ? 'h-12 w-12 rounded-[14px]'
          : 'h-10 w-10 rounded-[12px]';
  const imgClass =
    size === 'xs'
      ? 'h-3.5 w-3.5'
      : size === 'sm'
        ? 'h-4 w-4'
        : size === 'lg'
          ? 'h-6 w-6'
          : 'h-5 w-5';
  const textClass =
    size === 'xs'
      ? 'text-[9px]'
      : size === 'sm'
        ? 'text-[10px]'
        : size === 'lg'
          ? 'text-[14px]'
          : 'text-[12px]';

  const initials = (badgeText?.trim() || name.trim().slice(0, 2).toUpperCase() || '★').slice(0, 4);

  if (!src || failed) {
    return (
      <span
        className={`${boxClass} ${textClass} inline-flex shrink-0 items-center justify-center font-black tracking-[-0.02em] text-white shadow-sm`}
        style={{
          backgroundColor: safeColor,
          border: darkBrand ? '1px solid rgba(255,255,255,0.16)' : 'none',
        }}
        aria-hidden="true"
      >
        {initials}
      </span>
    );
  }

  return (
    <span
      className={`${boxClass} inline-flex shrink-0 items-center justify-center overflow-hidden shadow-sm`}
      style={{
        backgroundColor: darkBrand ? safeColor : `${safeColor}1A`,
        border: darkBrand
          ? '1px solid rgba(255,255,255,0.18)'
          : `1px solid ${safeColor}33`,
      }}
      aria-hidden="true"
    >
      <img
        src={src}
        alt={name}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${imgClass} object-contain`}
      />
    </span>
  );
}
