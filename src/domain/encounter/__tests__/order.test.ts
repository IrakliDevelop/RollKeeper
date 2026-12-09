import { describe, expect, it } from 'vitest';

import { getSortedEntities } from '@/domain/encounter/order';
import { makeEntity } from './fixtures';

const ids = (entities: { id: string }[]) => entities.map(e => e.id);

describe('getSortedEntities', () => {
  it('sorts by initiative, highest first, with no initiative last', () => {
    const sorted = getSortedEntities([
      makeEntity({ id: 'none', initiative: null }),
      makeEntity({ id: 'low', initiative: 5 }),
      makeEntity({ id: 'high', initiative: 18 }),
    ]);
    expect(ids(sorted)).toEqual(['high', 'low', 'none']);
  });

  it('keeps the current order on ties', () => {
    const sorted = getSortedEntities([
      makeEntity({ id: 'a', initiative: 12 }),
      makeEntity({ id: 'b', initiative: 12 }),
      makeEntity({ id: 'c', initiative: 12 }),
    ]);
    expect(ids(sorted)).toEqual(['a', 'b', 'c']);
  });

  it('makes lair actions lose ties', () => {
    const sorted = getSortedEntities([
      makeEntity({ id: 'lair', type: 'lair', initiative: 20 }),
      makeEntity({ id: 'dragon', initiative: 20 }),
      makeEntity({ id: 'rogue', initiative: 21 }),
    ]);
    expect(ids(sorted)).toEqual(['rogue', 'dragon', 'lair']);
  });

  it('puts summons directly after their owner, whatever their initiative', () => {
    const sorted = getSortedEntities([
      makeEntity({ id: 'wolf', summonOwnerId: 'pc-1', initiative: 25 }),
      makeEntity({ id: 'orc', initiative: 15 }),
      makeEntity({
        id: 'druid',
        type: 'player',
        playerCharacterId: 'pc-1',
        initiative: 10,
      }),
      makeEntity({ id: 'goblin', initiative: 5 }),
    ]);
    expect(ids(sorted)).toEqual(['orc', 'druid', 'wolf', 'goblin']);
  });

  it('appends summons whose owner is not in the encounter', () => {
    const sorted = getSortedEntities([
      makeEntity({ id: 'stray', summonOwnerId: 'gone', initiative: 25 }),
      makeEntity({ id: 'orc', initiative: 15 }),
    ]);
    expect(ids(sorted)).toEqual(['orc', 'stray']);
  });

  it('returns a new array and leaves the input order alone', () => {
    const input = [
      makeEntity({ id: 'a', initiative: 1 }),
      makeEntity({ id: 'b', initiative: 2 }),
    ];
    const sorted = getSortedEntities(input);
    expect(sorted).not.toBe(input);
    expect(ids(input)).toEqual(['a', 'b']);
    expect(sorted[0]).toBe(input[1]);
  });
});
