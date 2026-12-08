import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The root layout loads every persisted store, so each one hydrates from
 * localStorage on any route, in a fixed order, before the page renders, and
 * the store side effects (cross-tab listeners, e2e handles) are installed
 * everywhere. Pins that order with default flags.
 */

const PERSISTED_KEYS = new Set([
  'rollkeeper-battlemap-data',
  'rollkeeper-calendar-data',
  'rollkeeper-combat-log',
  'rollkeeper-dm-data',
  'rollkeeper-encounter-data',
  'rollkeeper-location-data',
  'rollkeeper-dm-magic-item-library',
  'rollkeeper-npc-data',
  'rollkeeper-player-data',
]);

describe('root layout store loading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('hydrates every persisted store, in order, when the layout module loads', async () => {
    vi.resetModules();
    const reads: string[] = [];
    const getItem = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (
      this: Storage,
      key: string
    ) {
      if (PERSISTED_KEYS.has(key)) reads.push(key);
      return getItem.call(this, key);
    });

    await import('@/components/PersistenceBootstrap');

    expect(reads).toEqual([
      'rollkeeper-battlemap-data',
      'rollkeeper-calendar-data',
      'rollkeeper-combat-log',
      'rollkeeper-dm-data',
      'rollkeeper-npc-data',
      'rollkeeper-encounter-data',
      'rollkeeper-location-data',
      'rollkeeper-dm-magic-item-library',
      'rollkeeper-player-data',
    ]);
    const stores = (window as unknown as { __rkStores?: object }).__rkStores;
    expect(Object.keys(stores ?? {}).sort()).toEqual([
      'character',
      'encounter',
      'location',
      'player',
    ]);
  });
});
