import { getSortedEntities } from '@/domain/encounter/order';
import {
  SEED_CAMPAIGN_CODE,
  SEED_CHARACTER_IDS,
  SEED_ENCOUNTER_IDS,
  SEED_NPC_IDS,
  seedTime,
} from './constants';
import {
  monsterEntity,
  npcEntity,
  playerEntity,
  withCustomCondition,
  withOfficialCondition,
} from './entities';
import type { SeedSources } from './sources';
import type { CharacterState } from '@/types/character';
import type {
  CampaignNPC,
  Encounter,
  EncounterEntity,
  MonsterSpellcasting,
} from '@/types/encounter';

/** Entity ids in the active encounter; battle map tokens point at these. */
export const ACTIVE_ENTITY_IDS = {
  brakka: 'ent-seed-brakka',
  mage: 'ent-seed-mage',
  sereth: 'ent-seed-sereth',
  ilsabet: 'ent-seed-ilsabet',
  drow: 'ent-seed-drow',
  wren: 'ent-seed-wren',
  ogre: 'ent-seed-ogre',
  dorran: 'ent-seed-dorran',
  spirit: 'ent-seed-spirit',
  pip: 'ent-seed-pip',
  lurker: 'ent-seed-lurker',
} as const;

/** The creature whose turn it is when the seed loads (round 2). */
export const ACTIVE_TURN_ENTITY_ID = ACTIVE_ENTITY_IDS.sereth;

function lookup<T extends { id: string }>(list: T[], id: string): T {
  const found = list.find(item => item.id === id);
  if (!found) throw new Error(`Seed record missing: ${id}`);
  return found;
}

/** Spend slots and per-day casts the way the encounter tracker records them. */
function spend(
  spellcasting: MonsterSpellcasting | undefined,
  slotsUsed: Record<string, number>,
  firstPerDayUses = 0
): MonsterSpellcasting | undefined {
  if (!spellcasting) return spellcasting;
  const slots = { ...spellcasting.slots };
  for (const [level, used] of Object.entries(slotsUsed)) {
    const slot = slots[level];
    if (slot) slots[level] = { ...slot, used: Math.min(slot.max, used) };
  }
  const [firstDaily] = Object.values(spellcasting.perDay)[0] ?? [];
  return {
    ...spellcasting,
    ...(spellcasting.slots ? { slots } : {}),
    usedSpells:
      firstDaily && firstPerDayUses > 0
        ? { [firstDaily]: firstPerDayUses }
        : {},
  };
}

function activeEnemies(sources: SeedSources, npcs: CampaignNPC[]) {
  const ids = ACTIVE_ENTITY_IDS;
  const mage = monsterEntity(sources, {
    id: ids.mage,
    name: 'Mage',
    source: 'MM',
    initiative: 17,
    colorIdx: 0,
  });
  const drow = monsterEntity(sources, {
    id: ids.drow,
    name: 'Drow',
    source: 'MM',
    initiative: 13,
    colorIdx: 1,
  });
  const ogre = monsterEntity(sources, {
    id: ids.ogre,
    name: 'Ogre',
    source: 'XMM',
    initiative: 10,
    colorIdx: 2,
  });
  const spirit = monsterEntity(sources, {
    id: ids.spirit,
    name: 'Bestial Spirit',
    source: 'PHB2024',
    initiative: 8,
    colorIdx: 3,
  });
  const lurker = npcEntity(
    ids.lurker,
    lookup(npcs, SEED_NPC_IDS.monster),
    5,
    'enemy'
  );
  return [
    { ...mage, spellcasting: spend(mage.spellcasting, { 1: 2, 3: 1 }) },
    { ...drow, spellcasting: spend(drow.spellcasting, {}, 1), currentHp: 8 },
    withCustomCondition(
      withOfficialCondition(
        { ...ogre, currentHp: Math.max(1, ogre.maxHp - 27) },
        'cond-seed-ogre-paralyzed',
        'Paralyzed',
        {
          sourceEntity: 'Sereth Vael',
          sourceSpell: 'Hold Person',
          duration: '1 minute',
          rounds: 9,
        }
      ),
      'cond-seed-ogre-marked',
      'seed-cond-marked',
      'Wren Ashgrove'
    ),
    spirit,
    lurker,
  ];
}

function activeParty(
  characters: CharacterState[],
  npcs: CampaignNPC[]
): EncounterEntity[] {
  const ids = ACTIVE_ENTITY_IDS;
  const pc = (id: string) => lookup(characters, id);
  return [
    playerEntity(ids.brakka, pc(SEED_CHARACTER_IDS.martial), 19),
    playerEntity(ids.sereth, pc(SEED_CHARACTER_IDS.caster), 15),
    playerEntity(ids.wren, pc(SEED_CHARACTER_IDS.warlock), 12),
    withCustomCondition(
      playerEntity(ids.pip, pc(SEED_CHARACTER_IDS.novice), 6),
      'cond-seed-pip-mired',
      'seed-cond-mired',
      'Bog Lurker'
    ),
    npcEntity(ids.ilsabet, lookup(npcs, SEED_NPC_IDS.caster), 14, 'ally'),
    withCustomCondition(
      npcEntity(ids.dorran, lookup(npcs, SEED_NPC_IDS.martial), 9, 'ally'),
      'cond-seed-dorran-favour',
      'seed-cond-favour'
    ),
  ];
}

function activeEncounter(
  sources: SeedSources,
  characters: CharacterState[],
  npcs: CampaignNPC[]
): Encounter {
  const entities = [
    ...activeParty(characters, npcs),
    ...activeEnemies(sources, npcs),
  ];
  const currentTurn = getSortedEntities(entities).findIndex(
    e => e.id === ACTIVE_TURN_ENTITY_ID
  );
  return {
    id: SEED_ENCOUNTER_IDS.active,
    name: 'Ambush at Saltreed Bridge',
    campaignCode: SEED_CAMPAIGN_CODE,
    entities,
    currentTurn,
    round: 2,
    isActive: true,
    sortOrder: 'initiative',
    pendingInitiativeRequest: null,
    createdAt: seedTime(0),
    updatedAt: seedTime(12),
  };
}

function plannedEncounter(
  sources: SeedSources,
  npcs: CampaignNPC[]
): Encounter {
  return {
    id: SEED_ENCOUNTER_IDS.planned,
    name: 'Crypt under the chapel',
    campaignCode: SEED_CAMPAIGN_CODE,
    entities: [
      monsterEntity(sources, {
        id: 'ent-seed-crypt-priest',
        name: 'Priest',
        source: 'MM',
        initiative: null,
        colorIdx: 4,
      }),
      monsterEntity(sources, {
        id: 'ent-seed-crypt-wolf-a',
        name: 'Wolf',
        source: 'XMM',
        nameOverride: 'Wolf A',
        initiative: null,
        colorIdx: 5,
      }),
      monsterEntity(sources, {
        id: 'ent-seed-crypt-wolf-b',
        name: 'Wolf',
        source: 'XMM',
        nameOverride: 'Wolf B',
        initiative: null,
        colorIdx: 5,
      }),
      npcEntity(
        'ent-seed-crypt-lurker',
        lookup(npcs, SEED_NPC_IDS.monster),
        null,
        'enemy'
      ),
    ],
    currentTurn: 0,
    round: 0,
    isActive: false,
    sortOrder: 'initiative',
    createdAt: seedTime(20),
    updatedAt: seedTime(20),
  };
}

export function buildSeedEncounters(
  sources: SeedSources,
  characters: CharacterState[],
  npcs: CampaignNPC[]
): Encounter[] {
  return [
    activeEncounter(sources, characters, npcs),
    plannedEncounter(sources, npcs),
  ];
}
