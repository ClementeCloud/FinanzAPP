/**
 * One-time, non-destructive migration of legacy `pulso_*` localStorage keys
 * to the new `money_*` namespace so existing user preferences, caches,
 * reminders, and any stored data are preserved intact across the rename.
 */
const EXPLICIT_KEY_MAP: ReadonlyArray<readonly [string, string]> = [
  ['pulso_color_scheme', 'money_color_scheme'],
  ['pulso_app_icon', 'money_app_icon'],
  ['pulso_privacy_mode', 'money_privacy_mode'],
  ['pulso_reminder_prefs_v1', 'money_reminder_prefs_v1'],
  ['pulso_calendar_added_uids_v1', 'money_calendar_added_uids_v1'],
  ['pulso_remote_catalog_url', 'money_remote_catalog_url'],
  ['pulso_cached_catalog_v1', 'money_cached_catalog_v1'],
  ['pulso_usd_mxn_cache_v1', 'money_usd_mxn_cache_v1'],
];

export function migrateLegacyLocalStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;

  try {
    // 1. Copy all known legacy keys if the new key does not already exist
    for (const [legacyKey, nextKey] of EXPLICIT_KEY_MAP) {
      if (localStorage.getItem(nextKey) === null) {
        const legacyValue = localStorage.getItem(legacyKey);
        if (legacyValue !== null) {
          localStorage.setItem(nextKey, legacyValue);
        }
      }
    }

    // 2. Also preserve any other custom/historical `pulso_*` keys non-destructively
    const keysToCopy: Array<[string, string]> = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('pulso_')) continue;
      const nextKey = `money_${key.slice('pulso_'.length)}`;
      if (localStorage.getItem(nextKey) === null) {
        const val = localStorage.getItem(key);
        if (val !== null) {
          keysToCopy.push([nextKey, val]);
        }
      }
    }

    for (const [nextKey, val] of keysToCopy) {
      localStorage.setItem(nextKey, val);
    }
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}
