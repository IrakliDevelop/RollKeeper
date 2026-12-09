// Plain encounter data and a fixed rule env for the encounter rule tests.
import type {
  CampaignNPC,
  Encounter,
  EncounterEntity,
  MonsterAbility,
  MonsterStatBlock,
  NpcResource,
  StatBlockEntry,
} from '@/types/encounter';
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

export function makeAbility(
  overrides: Partial<MonsterAbility> = {}
): MonsterAbility {
  return {
    id: 'a1',
    name: 'Smite',
    description: '',
    usageType: 'per-day',
    maxUses: 2,
    usedUses: 0,
    ...overrides,
  };
}

export function makeResource(
  overrides: Partial<NpcResource> = {}
): NpcResource {
  return {
    id: 'r1',
    name: 'Wild Shape',
    icon: 'paw-print',
    color: 'emerald',
    displayStyle: 'pips',
    maxUses: 4,
    usesExpended: 0,
    shortRestReset: 1,
    ...overrides,
  };
}

/** A stat block whose actions are the given entries. */
export function makeStatBlock(
  actions: StatBlockEntry[] = []
): MonsterStatBlock {
  return {
    str: 10,
    dex: 10,
    con: 10,
    int: 10,
    wis: 10,
    cha: 10,
    saves: '',
    skills: '',
    speed: '30 ft.',
    resistances: '',
    immunities: '',
    vulnerabilities: '',
    conditionImmunities: [],
    senses: '',
    passivePerception: 10,
    traits: [],
    actions,
    reactions: [],
    bonusActions: [],
    lairActions: [],
    cr: '1',
    type: 'Humanoid',
    size: 'Medium',
    languages: '',
    alignment: '',
    hpFormula: '',
  };
}

export function makeNpc(overrides: Partial<CampaignNPC> = {}): CampaignNPC {
  return {
    id: 'npc1',
    campaignCode: 'CAMP01',
    name: 'Druid Elder',
    armorClass: '13',
    maxHp: 45,
    speed: '30 ft.',
    createdAt: OLD,
    updatedAt: OLD,
    ...overrides,
  };
}
