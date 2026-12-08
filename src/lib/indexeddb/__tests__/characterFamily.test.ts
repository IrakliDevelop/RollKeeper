import { describe, expect, it } from 'vitest';

import { isCharacterFamilyKey } from '@/lib/indexeddb/characterFamily';

describe('atomic character family', () => {
  it.each([
    ['rollkeeper-character', true],
    ['rollkeeper-character:a', true],
    ['rollkeeper-player-data', true],
    ['rollkeeper-characteristic', false],
    ['rollkeeper-dm-data', false],
    ['location-canvas-a', false],
  ])('classifies %s', (key, expected) => {
    expect(isCharacterFamilyKey(key)).toBe(expected);
  });
});
