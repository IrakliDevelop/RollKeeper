import { describe, expect, test } from 'vitest';

import { processMonster } from './bestiaryDataLoader';

import type { RawMonsterData } from '@/types/bestiary';

function makeRaw(overrides: Partial<RawMonsterData> = {}): RawMonsterData {
  return { name: 'Test Creature', source: 'XMM', ...overrides };
}

describe('processMonster HP', () => {
  test('uses the numeric average and formula', () => {
    const m = processMonster(makeRaw({ hp: { average: 22, formula: '5d8' } }));
    expect(m.hpAverage).toBe(22);
    expect(m.hp).toBe('22 (5d8)');
    expect(m.hpSpecial).toBeUndefined();
  });

  test('reads a plain number kept in hp.special', () => {
    const m = processMonster(makeRaw({ hp: { special: '58' } }));
    expect(m.hpAverage).toBe(58);
    expect(m.hp).toBe('58');
    expect(m.hpSpecial).toBeUndefined();
  });

  test('keeps caster-dependent HP text and leaves the average at 0', () => {
    const special = '40 + 10 for each spell level above 4th';
    const m = processMonster(makeRaw({ hp: { special } }));
    expect(m.hpAverage).toBe(0);
    expect(m.hp).toBe(special);
    expect(m.hpSpecial).toBe(special);
  });

  test('missing HP gives 0 and N/A', () => {
    const m = processMonster(makeRaw());
    expect(m.hpAverage).toBe(0);
    expect(m.hp).toBe('N/A');
    expect(m.hpSpecial).toBeUndefined();
  });
});
