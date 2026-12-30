/** Display preferences a reset keeps (theme, UI density and the like). */
const KEPT_KEYS = new Set(['rollkeeper-theme', 'rollkeeper-ui-prefs']);

const DATA_PREFIXES = [
  'rollkeeper-',
  'rollkeeper:',
  'rk-',
  'location-canvas-',
  'battlemap-canvas-',
];

/** True for every key RollKeeper writes, except kept display preferences. */
export function isRollKeeperDataKey(key: string): boolean {
  if (KEPT_KEYS.has(key)) return false;
  return DATA_PREFIXES.some(prefix => key.startsWith(prefix));
}

export function listRollKeeperDataKeys(storage: Storage): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null && isRollKeeperDataKey(key)) keys.push(key);
  }
  return keys.sort();
}

/**
 * Removes this origin's RollKeeper data and writes the seed entries.
 * Other keys on the origin are left alone. The caller reloads the page
 * afterwards so every store hydrates from the new values.
 */
export function applySeedEntries(
  storage: Storage,
  entries: Record<string, string>
): { removed: number; written: number } {
  const stale = listRollKeeperDataKeys(storage);
  for (const key of stale) storage.removeItem(key);
  for (const [key, value] of Object.entries(entries)) {
    storage.setItem(key, value);
  }
  return { removed: stale.length, written: Object.keys(entries).length };
}
