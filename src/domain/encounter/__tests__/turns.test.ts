import { describe, expect, it } from 'vitest';

import {
  advanceTurn,
  applyTurnStart,
  endCombat,
  rewindTurn,
  startCombat,
} from '@/domain/encounter/turns';
import type { EncounterEntity } from '@/types/encounter';
import { NOW, makeEncounter, makeEntity, scriptedEnv } from './fixtures';

const { env } = scriptedEnv();

const lair = (used: boolean): EncounterEntity =>
  makeEntity({
    id: 'lair',
    type: 'lair',
    initiative: 20,
    lairActions: [
      { id: 'la1', name: 'Tremor', description: '', usedThisRound: used },
    ],
  });

const threeActive = (currentTurn: number, round = 1) =>
  makeEncounter({
    isActive: true,
    currentTurn,
    round,
    entities: [
      makeEntity({ id: 'a', initiative: 15 }),
      makeEntity({ id: 'b', initiative: 10 }),
      makeEntity({ id: 'c', initiative: 5 }),
    ],
  });

describe('startCombat', () => {
  it('sorts the entities and starts round 1 at the top', () => {
    const encounter = makeEncounter({
      currentTurn: 2,
      round: 4,
      entities: [
        makeEntity({ id: 'slow', initiative: 3 }),
        makeEntity({ id: 'fast', initiative: 17 }),
      ],
    });
    const next = startCombat(encounter, env);
    expect(next.entities.map(e => e.id)).toEqual(['fast', 'slow']);
    expect(next).toMatchObject({
      isActive: true,
      round: 1,
      currentTurn: 0,
      updatedAt: NOW,
    });
    expect(encounter.entities[0].id).toBe('slow');
  });
});

describe('endCombat', () => {
  it('stops combat and keeps round, turn and entities', () => {
    const encounter = threeActive(1, 3);
    const next = endCombat(encounter, env);
    expect(next).toMatchObject({ isActive: false, round: 3, currentTurn: 1 });
    expect(next.entities).toBe(encounter.entities);
    expect(next.updatedAt).toBe(NOW);
  });
});

describe('advanceTurn', () => {
  it('returns an inactive or empty encounter unchanged', () => {
    const inactive = makeEncounter({ entities: [makeEntity()] });
    const empty = makeEncounter({ isActive: true });
    expect(advanceTurn(inactive, env)).toBe(inactive);
    expect(advanceTurn(empty, env)).toBe(empty);
  });

  it('moves to the next entity in the same round', () => {
    const encounter = threeActive(0, 2);
    const next = advanceTurn(encounter, env);
    expect(next).toMatchObject({ currentTurn: 1, round: 2, updatedAt: NOW });
    expect(next.entities[0]).toBe(encounter.entities[0]);
    expect(next.entities[2]).toBe(encounter.entities[2]);
  });

  it('wraps to the top and starts a new round after the last entity', () => {
    const next = advanceTurn(threeActive(2, 2), env);
    expect(next).toMatchObject({ currentTurn: 0, round: 3 });
  });

  it('resets lair actions only when a new round starts', () => {
    const encounter = makeEncounter({
      isActive: true,
      currentTurn: 0,
      entities: [makeEntity({ id: 'a' }), lair(true)],
    });
    const midRound = advanceTurn(encounter, env);
    expect(midRound.entities[1].lairActions?.[0].usedThisRound).toBe(true);
    const newRound = advanceTurn(midRound, env);
    expect(newRound.entities[1].lairActions?.[0].usedThisRound).toBe(false);
    expect(encounter.entities[1].lairActions?.[0].usedThisRound).toBe(true);
  });

  it('applies turn-start effects to the incoming entity only', () => {
    const encounter = makeEncounter({
      isActive: true,
      currentTurn: 0,
      entities: [
        makeEntity({ id: 'a', hasUsedReaction: true }),
        makeEntity({
          id: 'b',
          hasUsedReaction: true,
          legendaryActions: { maxActions: 3, usedActions: 2, actions: [] },
          conditions: [
            { id: 'c1', name: 'Stunned', rounds: 1 },
            { id: 'c2', name: 'Blinded', rounds: 3 },
            { id: 'c3', name: 'Prone' },
          ],
        }),
      ],
    });
    const next = advanceTurn(encounter, env);
    expect(next.entities[0]).toBe(encounter.entities[0]);
    expect(next.entities[1]).toMatchObject({
      hasUsedReaction: false,
      legendaryActions: { usedActions: 0 },
    });
    expect(next.entities[1].conditions).toEqual([
      { id: 'c2', name: 'Blinded', rounds: 2 },
      { id: 'c3', name: 'Prone' },
    ]);
  });

  it('does not mutate its input', () => {
    const encounter = threeActive(2, 1);
    const copy = structuredClone(encounter);
    advanceTurn(encounter, env);
    expect(encounter).toEqual(copy);
  });
});

describe('rewindTurn', () => {
  it('returns an inactive or empty encounter unchanged', () => {
    const inactive = makeEncounter({ entities: [makeEntity()] });
    const empty = makeEncounter({ isActive: true });
    expect(rewindTurn(inactive, env)).toBe(inactive);
    expect(rewindTurn(empty, env)).toBe(empty);
  });

  it('steps back one entity in the same round', () => {
    const next = rewindTurn(threeActive(2, 3), env);
    expect(next).toMatchObject({ currentTurn: 1, round: 3, updatedAt: NOW });
  });

  it('wraps to the last entity of the previous round at index 0', () => {
    const next = rewindTurn(threeActive(0, 3), env);
    expect(next).toMatchObject({ currentTurn: 2, round: 2 });
  });

  it('stays in round 1 when stepping back from the first turn', () => {
    const next = rewindTurn(threeActive(0, 1), env);
    expect(next).toMatchObject({ currentTurn: 2, round: 1 });
  });

  it('gives the incoming entity its reaction back and nothing else', () => {
    const encounter = makeEncounter({
      isActive: true,
      currentTurn: 1,
      entities: [
        makeEntity({
          id: 'a',
          hasUsedReaction: true,
          conditions: [{ id: 'c1', name: 'Stunned', rounds: 2 }],
        }),
        makeEntity({ id: 'b' }),
      ],
    });
    const next = rewindTurn(encounter, env);
    expect(next.entities[0]).toMatchObject({ hasUsedReaction: false });
    expect(next.entities[0].conditions).toEqual([
      { id: 'c1', name: 'Stunned', rounds: 2 },
    ]);
    expect(next.entities[1]).toBe(encounter.entities[1]);
  });

  it('keeps the entities array when no reaction needs resetting', () => {
    const encounter = threeActive(1);
    expect(rewindTurn(encounter, env).entities).toBe(encounter.entities);
  });
});

describe('applyTurnStart', () => {
  it('keeps the reference of an entity with nothing to reset', () => {
    const entities = [makeEntity({ id: 'a' })];
    expect(applyTurnStart(entities, 0)[0]).toBe(entities[0]);
  });
});
