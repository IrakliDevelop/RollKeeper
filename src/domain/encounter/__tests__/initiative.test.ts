import { describe, expect, it } from 'vitest';

import {
  rollAllInitiatives,
  rollEntityInitiative,
  setEntityInitiative,
} from '@/domain/encounter/initiative';
import { NOW, makeEncounter, makeEntity, scriptedEnv } from './fixtures';

const ids = (entities: { id: string }[]) => entities.map(e => e.id);

describe('setEntityInitiative', () => {
  it('sets the value without sorting before combat starts', () => {
    const { env } = scriptedEnv();
    const encounter = makeEncounter({
      entities: [
        makeEntity({ id: 'a', initiative: 5 }),
        makeEntity({ id: 'b', initiative: 10 }),
      ],
    });
    const next = setEntityInitiative(
      encounter,
      { entityId: 'a', value: 20 },
      env
    );
    expect(ids(next.entities)).toEqual(['a', 'b']);
    expect(next.entities[0].initiative).toBe(20);
    expect(next.entities[1]).toBe(encounter.entities[1]);
    expect(next.updatedAt).toBe(NOW);
  });

  it('does not sort an active encounter in manual order', () => {
    const { env } = scriptedEnv();
    const encounter = makeEncounter({
      isActive: true,
      sortOrder: 'manual',
      entities: [
        makeEntity({ id: 'a', initiative: 5 }),
        makeEntity({ id: 'b', initiative: 10 }),
      ],
    });
    const next = setEntityInitiative(
      encounter,
      { entityId: 'a', value: 1 },
      env
    );
    expect(ids(next.entities)).toEqual(['a', 'b']);
  });

  it('re-sorts mid-combat and keeps the turn with whoever had it', () => {
    const { env } = scriptedEnv();
    const encounter = makeEncounter({
      isActive: true,
      currentTurn: 1,
      entities: [
        makeEntity({ id: 'a', initiative: 18 }),
        makeEntity({ id: 'b', initiative: 12 }),
        makeEntity({ id: 'c', initiative: 6 }),
      ],
    });
    const next = setEntityInitiative(
      encounter,
      { entityId: 'c', value: 20 },
      env
    );
    expect(ids(next.entities)).toEqual(['c', 'a', 'b']);
    expect(next.currentTurn).toBe(2);
    expect(ids(encounter.entities)).toEqual(['a', 'b', 'c']);
  });

  it('keeps the turn index when the current turn points past the list', () => {
    const { env } = scriptedEnv();
    const encounter = makeEncounter({
      isActive: true,
      currentTurn: 5,
      entities: [makeEntity({ id: 'a', initiative: 3 })],
    });
    const next = setEntityInitiative(
      encounter,
      { entityId: 'a', value: 9 },
      env
    );
    expect(next.currentTurn).toBe(5);
  });

  it('keeps tie order, puts lair after ties and summons after the owner', () => {
    const { env } = scriptedEnv();
    const encounter = makeEncounter({
      isActive: true,
      entities: [
        makeEntity({ id: 'lair', type: 'lair', initiative: 20 }),
        makeEntity({ id: 'wolf', summonOwnerId: 'pc-1', initiative: 20 }),
        makeEntity({ id: 'ogre', initiative: 20 }),
        makeEntity({
          id: 'ranger',
          type: 'player',
          playerCharacterId: 'pc-1',
          initiative: 8,
        }),
      ],
    });
    const next = setEntityInitiative(
      encounter,
      { entityId: 'ranger', value: 20 },
      env
    );
    expect(ids(next.entities)).toEqual(['ogre', 'ranger', 'wolf', 'lair']);
    expect(next.currentTurn).toBe(3);
  });
});

describe('rollEntityInitiative', () => {
  it('adds the modifier to one d20', () => {
    const { env, calls } = scriptedEnv([14]);
    const total = rollEntityInitiative(
      makeEntity({ initiativeModifier: 3 }),
      env
    );
    expect(total).toBe(17);
    expect(calls).toEqual([14]);
  });

  it('still rolls once for a missing entity, with no modifier', () => {
    const { env, calls } = scriptedEnv([9]);
    expect(rollEntityInitiative(undefined, env)).toBe(9);
    expect(calls).toEqual([9]);
  });
});

describe('rollAllInitiatives', () => {
  it('rolls once per monster or NPC, in entity order', () => {
    const { env, calls } = scriptedEnv([4, 17]);
    const encounter = makeEncounter({
      entities: [
        makeEntity({ id: 'orc', initiativeModifier: 1 }),
        makeEntity({
          id: 'pc',
          type: 'player',
          playerCharacterId: 'pc-1',
          initiative: 11,
        }),
        makeEntity({ id: 'wolf', summonOwnerId: 'pc-1', initiative: 11 }),
        makeEntity({ id: 'lair', type: 'lair' }),
        makeEntity({ id: 'mage', type: 'npc', initiativeModifier: -2 }),
      ],
    });
    const next = rollAllInitiatives(encounter, env);
    expect(calls).toEqual([4, 17]);
    expect(next.entities.map(e => e.initiative)).toEqual([5, 11, 11, 20, 15]);
    expect(ids(next.entities)).toEqual(ids(encounter.entities));
    expect(next.updatedAt).toBe(NOW);
  });

  it('keeps players and summons by reference and copies the lair', () => {
    const { env } = scriptedEnv();
    const encounter = makeEncounter({
      entities: [
        makeEntity({ id: 'pc', type: 'player' }),
        makeEntity({ id: 'wolf', summonOwnerId: 'pc-1' }),
        makeEntity({ id: 'lair', type: 'lair', initiative: 20 }),
      ],
    });
    const next = rollAllInitiatives(encounter, env);
    expect(next.entities[0]).toBe(encounter.entities[0]);
    expect(next.entities[1]).toBe(encounter.entities[1]);
    expect(next.entities[2]).not.toBe(encounter.entities[2]);
  });

  it('does not re-sort or mutate its input', () => {
    const { env } = scriptedEnv([20, 1]);
    const encounter = makeEncounter({
      isActive: true,
      entities: [makeEntity({ id: 'a' }), makeEntity({ id: 'b' })],
    });
    const copy = structuredClone(encounter);
    const next = rollAllInitiatives(encounter, env);
    expect(ids(next.entities)).toEqual(['a', 'b']);
    expect(encounter).toEqual(copy);
  });
});
