import 'server-only';

import { promises as fs } from 'fs';
import path from 'path';

/**
 * Cache policy for the game data API routes that read the query string and
 * so stay dynamic. The data in /json changes only with a deploy:
 * - browsers keep a response fresh for 5 minutes, then may serve it stale for
 *   up to an hour while revalidating, so a deploy reaches them within the hour;
 * - the CDN keeps it for a day (Vercel's cache is per deployment, so a deploy
 *   starts from an empty cache).
 */
export const GAME_DATA_CACHE_CONTROL =
  'public, max-age=300, s-maxage=86400, stale-while-revalidate=3600';

/**
 * Shares one in-flight call between concurrent callers, so cold-start requests
 * that arrive together parse and process the data once. The promise is dropped
 * when it settles; `fn` keeps its own result cache and error handling.
 */
export function singleFlight<T>(fn: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null;
  return () => {
    inFlight ??= fn().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}

/**
 * Reads and parses a file under /json once per server process. Several
 * loaders read the same file (items.json, items-base.json); they share the
 * parsed value and must treat it as read-only. A failed read is not cached.
 */
function memoizeJsonFile<T>(fileName: string): () => Promise<T> {
  let parsed: Promise<T> | null = null;
  return () => {
    parsed ??= fs
      .readFile(path.join(process.cwd(), 'json', fileName), 'utf-8')
      .then(raw => JSON.parse(raw) as T)
      .catch((error: unknown) => {
        parsed = null;
        throw error;
      });
    return parsed;
  };
}

/** json/items.json, parsed once per process. */
export const readItemsJson = memoizeJsonFile<{ item?: unknown }>('items.json');

/** json/items-base.json, parsed once per process. */
export const readItemsBaseJson = memoizeJsonFile<{ baseitem?: unknown }>(
  'items-base.json'
);
