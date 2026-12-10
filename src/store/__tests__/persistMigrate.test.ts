import { describe, expect, it } from 'vitest';
import type { PersistOptions } from 'zustand/middleware';

import { keepPersistedState } from '@/store/persistMigrate';

interface Stored {
  campaigns: { code: string }[];
  extra: { a: number };
}

// Used exactly as the stores use it: as zustand's `migrate` option.
const migrate: NonNullable<PersistOptions<Stored>['migrate']> =
  keepPersistedState;

describe('keepPersistedState', () => {
  it.each([-1, 0, 1, 2, 99])(
    'returns the stored object itself for stored version %i',
    version => {
      const stored: Stored = {
        campaigns: [{ code: 'MANUAL' }],
        extra: { a: 1 },
      };
      const snapshot = structuredClone(stored);

      expect(migrate(stored, version)).toBe(stored);
      expect(stored).toEqual(snapshot);
    }
  );

  it.each([undefined, null])('passes %s through unchanged', stored => {
    expect(migrate(stored, 0)).toBe(stored);
  });
});
