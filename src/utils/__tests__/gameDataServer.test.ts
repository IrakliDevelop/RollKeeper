import { describe, it, expect, vi, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('cache headers', () => {
  it('cache in browsers for 5 minutes and on the CDN for a day, with no stale window', async () => {
    const { GAME_DATA_CACHE_CONTROL } = await import('@/utils/gameDataServer');
    expect(GAME_DATA_CACHE_CONTROL).toBe('public, max-age=300, s-maxage=86400');
  });

  it('are left off when the loader produced no data', async () => {
    const { gameDataCacheHeaders, GAME_DATA_CACHE_CONTROL } = await import(
      '@/utils/gameDataServer'
    );
    expect(gameDataCacheHeaders(0)).toBeUndefined();
    expect(gameDataCacheHeaders(12)).toEqual({
      'Cache-Control': GAME_DATA_CACHE_CONTROL,
    });
  });
});

describe('refuseEmptyPrerender', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('throws for an empty list only during next build', async () => {
    const { refuseEmptyPrerender, EmptyGameDataPrerenderError } = await import(
      '@/utils/gameDataServer'
    );

    expect(() => refuseEmptyPrerender(0, 'armor')).not.toThrow();

    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    expect(() => refuseEmptyPrerender(0, 'armor')).toThrow(
      EmptyGameDataPrerenderError
    );
    expect(() => refuseEmptyPrerender(3, 'armor')).not.toThrow();
  });
});

describe('singleFlight', () => {
  it('shares one in-flight call and runs again once it settles', async () => {
    const { singleFlight } = await import('@/utils/gameDataServer');
    let calls = 0;
    const load = singleFlight(async () => {
      calls += 1;
      return calls;
    });

    const [a, b] = await Promise.all([load(), load()]);
    expect([a, b]).toEqual([1, 1]);
    expect(await load()).toBe(2);
  });

  it('lets the next call retry after a rejection', async () => {
    const { singleFlight } = await import('@/utils/gameDataServer');
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce('ok');
    const load = singleFlight(fn);

    await expect(load()).rejects.toThrow('boom');
    await expect(load()).resolves.toBe('ok');
  });
});

describe('shared JSON readers', () => {
  it('parse items.json once and hand every caller the same value', async () => {
    const readFile = vi.spyOn(fs.promises, 'readFile');
    const { readItemsJson } = await import('@/utils/gameDataServer');

    const [a, b] = await Promise.all([readItemsJson(), readItemsJson()]);
    const c = await readItemsJson();

    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(readFile).toHaveBeenCalledTimes(1);
    expect(a).toEqual(
      JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'json', 'items.json'), 'utf-8')
      )
    );
  });

  it('parse items-base.json once per process', async () => {
    const readFile = vi.spyOn(fs.promises, 'readFile');
    const { readItemsBaseJson } = await import('@/utils/gameDataServer');

    const first = await readItemsBaseJson();
    expect(await readItemsBaseJson()).toBe(first);
    expect(readFile).toHaveBeenCalledTimes(1);
    expect(Array.isArray(first.baseitem)).toBe(true);
  });

  it('do not cache a failed read', async () => {
    const readFile = vi
      .spyOn(fs.promises, 'readFile')
      .mockRejectedValueOnce(new Error('EIO'));
    const { readItemsJson } = await import('@/utils/gameDataServer');

    await expect(readItemsJson()).rejects.toThrow('EIO');
    const data = await readItemsJson();
    expect(Array.isArray(data.item)).toBe(true);
    expect(readFile).toHaveBeenCalledTimes(2);
  });
});

describe('items.json consumers', () => {
  it('read the file once for weapons, armor and magic items together', async () => {
    const readFile = vi.spyOn(fs.promises, 'readFile');
    const [{ loadAllWeapons }, { loadAllArmors }, { loadAllMagicItems }] =
      await Promise.all([
        import('@/utils/weaponDataLoader'),
        import('@/utils/armorDataLoader'),
        import('@/utils/magicItemDataLoader'),
      ]);

    await Promise.all([loadAllWeapons(), loadAllArmors(), loadAllMagicItems()]);

    const reads = readFile.mock.calls.map(([file]) =>
      path.basename(String(file))
    );
    expect(reads.filter(file => file === 'items.json')).toHaveLength(1);
    expect(reads.filter(file => file === 'items-base.json')).toHaveLength(1);
  });
});
