import type {
  CatalogCategory,
  CatalogPlan,
  CatalogPlatform,
  CurrencyCode,
  StreamingCatalog,
  Subscription,
  SubscriptionCategory,
} from '../types/finance';

const REMOTE_URL_KEY = 'money_remote_catalog_url';
const CACHED_CATALOG_KEY = 'money_cached_catalog_v1';
const LOCAL_CATALOG_URL = '/data/streaming-catalog-mx.json';

export function mapCatalogCategoryToSubCategory(cat: CatalogCategory): SubscriptionCategory {
  if (cat === 'Video') return 'video';
  if (cat === 'Música' || cat === 'Gaming') return 'music_gaming';
  if (cat === 'Nube/IA') return 'cloud_ai';
  return 'other';
}

export function loadRemoteCatalogUrl(): string {
  try {
    return localStorage.getItem(REMOTE_URL_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveRemoteCatalogUrl(url: string): void {
  try {
    const clean = url.trim();
    if (!clean) localStorage.removeItem(REMOTE_URL_KEY);
    else localStorage.setItem(REMOTE_URL_KEY, clean);
  } catch {
    // ignore
  }
}

export function loadCachedCatalog(): StreamingCatalog | null {
  try {
    const raw = localStorage.getItem(CACHED_CATALOG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return validateCatalog(parsed);
  } catch {
    return null;
  }
}

export function saveCachedCatalog(catalog: StreamingCatalog): void {
  try {
    localStorage.setItem(CACHED_CATALOG_KEY, JSON.stringify(catalog));
  } catch {
    // ignore
  }
}

export function validateCatalog(raw: unknown): StreamingCatalog | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.platforms)) return null;

  const platforms: CatalogPlatform[] = [];
  for (const item of obj.platforms) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (
      typeof p.id !== 'string' ||
      typeof p.name !== 'string' ||
      !Array.isArray(p.plans) ||
      p.plans.length === 0
    ) {
      continue;
    }

    const plans: CatalogPlan[] = [];
    for (const rawPlan of p.plans) {
      if (!rawPlan || typeof rawPlan !== 'object') continue;
      const pl = rawPlan as Record<string, unknown>;
      if (
        typeof pl.id !== 'string' ||
        typeof pl.name !== 'string' ||
        typeof pl.monthlyPriceMXN !== 'number' ||
        !Number.isFinite(pl.monthlyPriceMXN)
      ) {
        continue;
      }
      plans.push({
        id: pl.id,
        name: pl.name,
        monthlyPriceMXN: pl.monthlyPriceMXN,
        annualPriceMXN:
          typeof pl.annualPriceMXN === 'number' && Number.isFinite(pl.annualPriceMXN)
            ? pl.annualPriceMXN
            : null,
        currency: pl.currency === 'USD' ? 'USD' : 'MXN',
        features: typeof pl.features === 'string' ? pl.features : '',
      });
    }

    if (plans.length === 0) continue;

    const validCats: CatalogCategory[] = ['Video', 'Música', 'Nube/IA', 'Gaming', 'Otros'];
    const category = validCats.includes(p.category as CatalogCategory)
      ? (p.category as CatalogCategory)
      : 'Otros';

    platforms.push({
      id: p.id,
      name: p.name,
      category,
      brandColor:
        typeof p.brandColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(p.brandColor)
          ? p.brandColor
          : '#0A84FF',
      logoSlug: typeof p.logoSlug === 'string' ? p.logoSlug : '',
      badgeText:
        typeof p.badgeText === 'string' && p.badgeText.trim()
          ? p.badgeText.trim().slice(0, 6)
          : p.name.slice(0, 2).toUpperCase(),
      plans,
    });
  }

  if (platforms.length === 0) return null;

  return {
    version: typeof obj.version === 'string' ? obj.version : '1.0.0',
    lastUpdated: typeof obj.lastUpdated === 'string' ? obj.lastUpdated : new Date().toISOString().slice(0, 10),
    platforms,
  };
}

export async function fetchStreamingCatalog(remoteUrl?: string): Promise<StreamingCatalog> {
  const target = remoteUrl?.trim() ? remoteUrl.trim() : LOCAL_CATALOG_URL;
  const response = await fetch(target, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`No se pudo descargar el catálogo (HTTP ${response.status}).`);
  }
  const raw = await response.json();
  const valid = validateCatalog(raw);
  if (!valid) {
    throw new Error('El JSON del catálogo no cumple con el formato esperado.');
  }
  saveCachedCatalog(valid);
  return valid;
}

export interface PriceIncreaseAlert {
  subscription: Subscription;
  platformName: string;
  planName: string;
  currency: CurrencyCode;
  oldPrice: number;
  newPrice: number;
  diffMonthlyMxn: number;
  diffAnnualMxn: number;
}

export function detectPriceIncreases(
  subscriptions: Subscription[],
  catalog: StreamingCatalog | null,
  usdToMxnRate: number
): PriceIncreaseAlert[] {
  if (!catalog) return [];
  const alerts: PriceIncreaseAlert[] = [];

  for (const sub of subscriptions) {
    if (!sub.active || sub.markedForCancel) continue;
    const platformId = sub.platformId || sub.serviceId;
    if (!platformId || !sub.planId) continue;

    const platform = catalog.platforms.find((p) => p.id === platformId);
    const plan = platform?.plans.find((pl) => pl.id === sub.planId);
    if (!platform || !plan) continue;

    const catalogPrice =
      sub.cycle === 'annual' && plan.annualPriceMXN !== null
        ? plan.annualPriceMXN
        : plan.monthlyPriceMXN;

    if (catalogPrice <= sub.amount + 0.005) continue;
    if (sub.ignoredCatalogPrice !== undefined && Math.abs(sub.ignoredCatalogPrice - catalogPrice) < 0.01) {
      continue;
    }

    const currency: CurrencyCode = sub.currency ?? plan.currency;
    const multiplier = currency === 'USD' ? usdToMxnRate : 1;
    const rawDiff = catalogPrice - sub.amount;
    const diffMonthlyMxn =
      (sub.cycle === 'annual' ? rawDiff / 12 : rawDiff) * multiplier;
    const diffAnnualMxn = diffMonthlyMxn * 12;

    alerts.push({
      subscription: sub,
      platformName: platform.name,
      planName: plan.name,
      currency,
      oldPrice: sub.amount,
      newPrice: catalogPrice,
      diffMonthlyMxn,
      diffAnnualMxn,
    });
  }

  return alerts;
}

/**
 * Simulates a realistic price increase in the active cached catalog so the user can test
 * the price-hike alert banner, notification center, and quick actions immediately.
 */
export function simulateCatalogPriceIncrease(
  catalog: StreamingCatalog,
  subscriptions: Subscription[]
): { updatedCatalog: StreamingCatalog; affectedLabel: string } | null {
  const candidate = subscriptions.find(
    (s) => s.active && !s.markedForCancel && (s.platformId || s.serviceId) && s.planId
  );

  const targetPlatformId = candidate?.platformId || candidate?.serviceId || 'netflix';
  const targetPlanId = candidate?.planId || 'netflix-standard';

  let affectedLabel = '';
  const updatedPlatforms = catalog.platforms.map((platform) => {
    if (platform.id !== targetPlatformId) return platform;
    return {
      ...platform,
      plans: platform.plans.map((plan) => {
        if (plan.id !== targetPlanId) return plan;
        const bump = plan.currency === 'USD' ? 3 : 30;
        const nextMonthly =
          candidate && candidate.cycle === 'monthly'
            ? Math.max(plan.monthlyPriceMXN, candidate.amount) + bump
            : plan.monthlyPriceMXN + bump;
        const nextAnnual =
          plan.annualPriceMXN !== null
            ? (candidate && candidate.cycle === 'annual'
                ? Math.max(plan.annualPriceMXN, candidate.amount)
                : plan.annualPriceMXN) +
              bump * 10
            : null;
        affectedLabel = `${platform.name} - ${plan.name}`;
        return {
          ...plan,
          monthlyPriceMXN: nextMonthly,
          annualPriceMXN: nextAnnual,
        };
      }),
    };
  });

  if (!affectedLabel) return null;

  const updatedCatalog: StreamingCatalog = {
    ...catalog,
    version: `${catalog.version}-sim`,
    lastUpdated: new Date().toISOString().slice(0, 10),
    platforms: updatedPlatforms,
  };
  saveCachedCatalog(updatedCatalog);
  return { updatedCatalog, affectedLabel };
}
