// Plain encounter data and a fixed rule env for the encounter rule tests.
import type { Encounter, EncounterEntity } from '@/types/encounter';
import type { EncounterRuleEnv } from '@/domain/encounter/env';

export const OLD = '2026-01-01T00:00:00.000Z';
export const NOW = '2026-12-09T12:00:00.000Z';

export function makeEntity(
  overrides: Partial<EncounterEntity> = {}
): EncounterEntity {
  return {
    id: 'e1',
    type: 'monster',
    name: 'Goblin',
    initiative: null,
    initiativeModifier: 0,
    currentHp: 10,
    maxHp: 10,
    tempHp: 0,
    armorClass: 12,
    conditions: [],
    ...overrides,
  };
}

export function makeEncounter(overrides: Partial<Encounter> = {}): Encounter {
  return {
    id: 'enc1',
    name: 'Ambush',
    entities: [],
    currentTurn: 0,
    round: 1,
    isActive: false,
    sortOrder: 'initiative',
    createdAt: OLD,
    updatedAt: OLD,
    ...overrides,
  };
}

/** An env whose d20 returns the scripted rolls in order and records calls. */
export function scriptedEnv(rolls: number[] = []) {
  const queue = [...rolls];
  const calls: number[] = [];
  const env: EncounterRuleEnv = {
    now: NOW,
    rollD20: () => {
      const roll = queue.shift();
      if (roll === undefined) throw new Error('No scripted d20 left');
      calls.push(roll);
      return roll;
    },
  };
  return { env, calls };
}
