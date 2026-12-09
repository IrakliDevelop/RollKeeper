import { describe, expect, it } from 'vitest';

import {
  addCondition,
  removeCondition,
  setConditionRounds,
  updateCondition,
} from '@/domain/encounter/conditions';
import { NOW, OLD, makeEncounter, makeEntity, scriptedEnv } from './fixtures';

const a = { id: 'c1', name: 'Prone' };
const b = { id: 'c2', name: 'Blinded', rounds: 2 };

describe('entity conditions', () => {
  it('addCondition appends under the given id, overriding any id field', () => {
    const next = addCondition(
      makeEntity({ conditions: [a] }),
      { name: 'Stunned' },
      'new'
    );
    expect(next.conditions).toEqual([a, { id: 'new', name: 'Stunned' }]);
  });

  it('removeCondition drops by id; unknown id copies the list', () => {
    const entity = makeEntity({ conditions: [a, b] });
    expect(removeCondition(entity, 'c1').conditions).toEqual([b]);
    const same = removeCondition(entity, 'zz');
    expect(same.conditions).toEqual([a, b]);
    expect(same.conditions).not.toBe(entity.conditions);
  });

  it('updateCondition merges into the matching condition only', () => {
    const entity = makeEntity({ conditions: [a, b] });
    const next = updateCondition(entity, 'c2', { rounds: 5 });
    expect(next.conditions).toEqual([a, { ...b, rounds: 5 }]);
    expect(next.conditions[0]).toBe(a);
  });
});

describe('setConditionRounds', () => {
  const { env } = scriptedEnv();
  const encounter = makeEncounter({
    updatedAt: OLD,
    entities: [
      makeEntity({ conditions: [a, b] }),
      makeEntity({ id: 'e2', conditions: [b] }),
    ],
  });

  it.each([
    ['0 removes it', 0, [a]],
    ['null clears the countdown', null, [a, { ...b, rounds: null }]],
    ['a negative count is stored', -1, [a, { ...b, rounds: -1 }]],
    ['NaN is stored', NaN, [a, { ...b, rounds: NaN }]],
  ])('%s', (_l, rounds, expected) => {
    const next = setConditionRounds(
      encounter,
      { entityId: 'e1', conditionId: 'c2', rounds },
      env
    );
    expect(next.entities[0].conditions).toEqual(expected);
    expect(next.entities[1]).toBe(encounter.entities[1]);
    expect(next.updatedAt).toBe(NOW);
  });

  it('bumps updatedAt even for an unknown entity', () => {
    const next = setConditionRounds(
      encounter,
      { entityId: 'zz', conditionId: 'c2', rounds: 1 },
      env
    );
    expect(next.entities).toEqual(encounter.entities);
    expect(next.updatedAt).toBe(NOW);
  });
});
