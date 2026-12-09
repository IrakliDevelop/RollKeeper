// Shared setup for the encounter rule characterisation tests: one encounter
// holding one hand-built entity, and an optional linked NPC.
import { useEncounterStore } from '@/store/encounterStore';
import { useNPCStore } from '@/store/npcStore';
import type {
  CampaignNPC,
  EncounterEntity,
  MonsterStatBlock,
  StatBlockEntry,
} from '@/types/encounter';

export const CAMPAIGN = 'CAMP01';
export const ENC = 'enc-1';
export const ENT = 'ent-1';

export function statBlock(
  actions: StatBlockEntry[] = [],
  overrides: Partial<MonsterStatBlock> = {}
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
    ...overrides,
  };
}

export function entity(
  overrides: Partial<EncounterEntity> = {}
): EncounterEntity {
  return {
    id: ENT,
    type: 'monster',
    name: 'Goblin',
    initiative: null,
    initiativeModifier: 0,
    currentHp: 7,
    maxHp: 7,
    tempHp: 0,
    armorClass: 12,
    conditions: [],
    ...overrides,
  };
}

/** Replaces the store with one encounter holding the given entities. */
export function seed(...entities: EncounterEntity[]) {
  useEncounterStore.setState({
    encounters: [
      {
        id: ENC,
        name: 'Fight',
        campaignCode: CAMPAIGN,
        entities,
        currentTurn: 0,
        round: 1,
        isActive: true,
        sortOrder: 'initiative',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    encounterTombstones: {},
    activeEncounterId: ENC,
  });
}

export function encounters() {
  return useEncounterStore.getState().encounters;
}

export function current(id = ENT): EncounterEntity {
  return encounters()[0].entities.find(e => e.id === id)!;
}

export function store() {
  return useEncounterStore.getState();
}

export function resetNpcs() {
  useNPCStore.setState({
    npcsByCampaign: {},
    appliedShopSaleIds: {},
    shopSalesLogByNpc: {},
  });
}

/** Creates a library NPC and returns its id. */
export function createNpc(
  data: Partial<Omit<CampaignNPC, 'id' | 'campaignCode'>> = {}
): string {
  return useNPCStore.getState().createNPC(CAMPAIGN, {
    name: 'Druid Elder',
    armorClass: '13',
    maxHp: 45,
    speed: '30 ft.',
    ...data,
  });
}

export function npc(id: string): CampaignNPC {
  return useNPCStore.getState().getNPC(CAMPAIGN, id)!;
}

export function linked(npcId: string): Partial<EncounterEntity> {
  return { type: 'npc', npcSourceId: npcId, campaignCode: CAMPAIGN };
}
