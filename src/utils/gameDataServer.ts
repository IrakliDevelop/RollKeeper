import 'server-only';

import { promises as fs } from 'fs';
import path from 'path';

import { PHASE_PRODUCTION_BUILD } from 'next/constants';

/**
 * Cache policy for the game data API routes that read the query string and
 * so stay dynamic. The data in /json changes only with a deploy:
 * - browsers keep a response for 5 minutes and then refetch, so a new deploy's
 *   client code meets an old deploy's body for 5 minutes at most (no
 *   stale-while-revalidate, which would stretch that window);
 * - the CDN keeps it for a day (Vercel's cache is per deployment, so a deploy
 *   starts from an empty cache).
 */
export const GAME_DATA_CACHE_CONTROL = 'public, max-age=300, s-maxage=86400';

/**
 * Headers for a dynamic game data response. `loadedCount` is the size of the
 * full data set the loader returned, not of the filtered page. A loader that
 * fails returns an empty list; that response gets no Cache-Control (what these
 * routes always sent), so a CDN never keeps an empty compendium.
 */
export function gameDataCacheHeaders(
  loadedCount: number
): HeadersInit | undefined {
  return loadedCount > 0
    ? { 'Cache-Control': GAME_DATA_CACHE_CONTROL }
    : undefined;
}

/** Thrown during `next build` instead of prerendering an empty data set. */
export class EmptyGameDataPrerenderError extends Error {
  constructor(what: string) {
    super(
      `Refusing to prerender an empty ${what} list: the loader found no data.`
    );
    this.name = 'EmptyGameDataPrerenderError';
  }
}

/**
 * For force-static routes: a loader that fails returns an empty list, and a
 * 200 with that body would be prerendered for the life of the deploy. During
 * `next build` this fails the build instead; at request time (`next dev`) the
 * route answers exactly as before. Routes rethrow it from their catch.
 */
export function refuseEmptyPrerender(loadedCount: number, what: string): void {
  if (loadedCount === 0 && process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) {
    throw new EmptyGameDataPrerenderError(what);
  }
}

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
