const EXCHANGE_CACHE_KEY = 'money_usd_mxn_cache_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const FALLBACK_USD_MXN_RATE = 20.15;

export interface ExchangeRateInfo {
  rate: number;
  updatedAt: number;
  isFallback: boolean;
}

export function loadCachedUsdToMxnRate(): ExchangeRateInfo {
  try {
    const raw = localStorage.getItem(EXCHANGE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ExchangeRateInfo>;
      if (
        typeof parsed.rate === 'number' &&
        Number.isFinite(parsed.rate) &&
        parsed.rate > 5 &&
        parsed.rate < 100 &&
        typeof parsed.updatedAt === 'number'
      ) {
        return {
          rate: parsed.rate,
          updatedAt: parsed.updatedAt,
          isFallback: Boolean(parsed.isFallback),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    rate: FALLBACK_USD_MXN_RATE,
    updatedAt: 0,
    isFallback: true,
  };
}

export async function getUsdToMxnRate(forceRefresh = false): Promise<ExchangeRateInfo> {
  const cached = loadCachedUsdToMxnRate();
  if (!forceRefresh && cached.updatedAt > 0 && Date.now() - cached.updatedAt < CACHE_TTL_MS) {
    return cached;
  }

  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    if (!res.ok) throw new Error('Exchange API unavailable');
    const data = (await res.json()) as { rates?: { MXN?: number } };
    const mxn = data?.rates?.MXN;
    if (typeof mxn === 'number' && Number.isFinite(mxn) && mxn > 5 && mxn < 100) {
      const info: ExchangeRateInfo = {
        rate: Math.round(mxn * 100) / 100,
        updatedAt: Date.now(),
        isFallback: false,
      };
      try {
        localStorage.setItem(EXCHANGE_CACHE_KEY, JSON.stringify(info));
      } catch {
        // ignore
      }
      return info;
    }
  } catch {
    // fall back cleanly when offline
  }

  return cached;
}
