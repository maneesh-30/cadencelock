/**
 * Saves the rhythm profile, the settings and the last attempts.
 * The passphrase itself is never stored, only a salted hash of it.
 */
const KEY = 'cadencelock';
const HISTORY_LENGTH = 5;
export const DEFAULT_SETTINGS = { tolerance: 100, isNormalised: false };

const isObject = (value) => typeof value === 'object' && value !== null;

/** Reads saved data, ignoring anything missing or damaged. */
export function parseVault(json) {
  let data = {};
  try { data = JSON.parse(json); } catch { /* start fresh */ }
  if (!isObject(data)) data = {};
  const { profile, settings, history } = data;
  const isProfile = isObject(profile) && typeof profile.salt === 'string' && typeof profile.hash === 'string'
    && Array.isArray(profile.intervals) && profile.intervals.length > 0 && profile.intervals.every(Number.isFinite);
  const tolerance = Number(settings?.tolerance);
  return {
    // Profiles saved before isDistinct existed are held to the stricter rule.
    profile: isProfile ? { ...profile, isDistinct: profile.isDistinct !== false } : null,
    settings: {
      tolerance: tolerance >= 20 && tolerance <= 250 ? tolerance : DEFAULT_SETTINGS.tolerance,
      isNormalised: settings?.isNormalised === true,
    },
    history: Array.isArray(history)
      ? history.filter((item) => isObject(item) && Number.isFinite(item.percent) && Number.isFinite(item.time)).slice(0, HISTORY_LENGTH)
      : [],
  };
}

export function addToHistory(history, attempt) {
  return [attempt, ...history].slice(0, HISTORY_LENGTH);
}

export function load() {
  try { return parseVault(localStorage.getItem(KEY)); } catch { return parseVault(null); }
}

/** Returns false if the browser will not store anything. */
export function save(vault) {
  try {
    localStorage.setItem(KEY, JSON.stringify(vault));
    return true;
  } catch { return false; }
}

const toHex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export const createSalt = () => toHex(crypto.getRandomValues(new Uint8Array(16)));

export async function hashPhrase(phrase, salt) {
  const bytes = new TextEncoder().encode(salt + phrase);
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}
