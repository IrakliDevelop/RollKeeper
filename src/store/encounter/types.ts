// The encounter store's state and action types, moved out of
// encounterStore.ts so the store's slices can share them.
import type { StateCreator } from 'zustand';
import type {
  Encounter,
  EncounterEntity,
  EncounterCondition,
  CombatConfig,
} from '@/types/encounter';
import type { SpellCast } from '@/domain/encounter/spellSlots';

export interface EncounterStoreState {
  encounters: Encounter[];
  encounterTombstones: Record<string, EncounterDeletionTombstone>;
  activeEncounterId: string | null;

  // Global combat settings (shared across encounters)
  combatConfig: CombatConfig;
  setCombatConfig: (updates: Partial<CombatConfig>) => void;

  // Encounter CRUD
  createEncounter: (name: string, campaignCode?: string) => string;
  deleteEncounter: (id: string) => void;
  updateEncounter: (id: string, updates: Partial<Encounter>) => void;
  getEncounter: (id: string) => Encounter | undefined;

  // Entity management
  addEntity: (
    encounterId: string,
    entity: Omit<EncounterEntity, 'id'>
  ) => string;
  addMapCombatants: (encounterId: string, entities: EncounterEntity[]) => void;
  removeEntity: (encounterId: string, entityId: string) => void;
  updateEntity: (
    encounterId: string,
    entityId: string,
    updates: Partial<EncounterEntity>
  ) => void;

  // Combat flow
  startCombat: (encounterId: string) => void;
  startMapCombat: (
    campaignCode: string,
    battleMapId: string,
    entities: EncounterEntity[]
  ) => boolean;
  endCombat: (encounterId: string) => void;
  nextTurn: (encounterId: string) => void;
  prevTurn: (encounterId: string) => void;

  // Initiative
  setInitiative: (encounterId: string, entityId: string, value: number) => void;
  rollInitiative: (encounterId: string, entityId: string) => number;
  rollAllInitiatives: (encounterId: string) => void;
  setPendingInitiativeRequest: (
    encounterId: string,
    req: { requestId: string; requestedAt: number } | null
  ) => void;

  // HP management
  damageEntity: (encounterId: string, entityId: string, amount: number) => void;
  healEntity: (encounterId: string, entityId: string, amount: number) => void;
  setEntityHp: (
    encounterId: string,
    entityId: string,
    current: number,
    max?: number
  ) => void;
  addTempHp: (encounterId: string, entityId: string, amount: number) => void;

  // Conditions
  addCondition: (
    encounterId: string,
    entityId: string,
    condition: Omit<EncounterCondition, 'id'>
  ) => void;
  removeCondition: (
    encounterId: string,
    entityId: string,
    conditionId: string
  ) => void;
  updateCondition: (
    encounterId: string,
    entityId: string,
    conditionId: string,
    updates: Partial<EncounterCondition>
  ) => void;
  setConditionRounds: (
    encounterId: string,
    entityId: string,
    conditionId: string,
    rounds: number | null
  ) => void;

  // Abilities/Charges
  useAbility: (
    encounterId: string,
    entityId: string,
    abilityId: string
  ) => void;
  useInventoryEntry: (
    encounterId: string,
    entityId: string,
    entryId: string
  ) => boolean;
  restoreAbility: (
    encounterId: string,
    entityId: string,
    abilityId: string
  ) => void;

  // Class resources
  /** Atomic all-or-nothing resource spend (NPC-authoritative when linked). */
  spendEntityResource: (
    encounterId: string,
    entityId: string,
    resourceId: string,
    amount: number
  ) => boolean;
  restoreEntityResource: (
    encounterId: string,
    entityId: string,
    resourceId: string,
    amount: number
  ) => void;
  useLegendaryAction: (
    encounterId: string,
    entityId: string,
    actionId: string
  ) => void;
  resetLegendaryActions: (encounterId: string, entityId: string) => void;

  // Spell slots (entity-local)
  /** Spends (delta > 0) or restores (delta < 0) slots at one level, within 0…max. */
  adjustEntitySpellSlot: (
    encounterId: string,
    entityId: string,
    level: number,
    delta: number
  ) => void;
  /** Sets one level's slot total (0 removes the level); spent slots clamp to it. */
  setEntitySpellSlotMax: (
    encounterId: string,
    entityId: string,
    level: number,
    max: number
  ) => void;
  /**
   * Marks a spell cast: spends a slot at the lowest level at or above the
   * spell's with one left, or one of a per-day spell's uses. Nothing left
   * means no write.
   */
  castEntitySpell: (
    encounterId: string,
    entityId: string,
    cast: SpellCast
  ) => void;
  /** Undoes one per-day cast of a spell; no write when none is spent. */
  restoreEntitySpellUse: (
    encounterId: string,
    entityId: string,
    spellName: string
  ) => void;

  // Concentration
  setConcentration: (
    encounterId: string,
    entityId: string,
    spellName: string | null
  ) => void;

  // Lair actions
  useLairAction: (
    encounterId: string,
    entityId: string,
    actionId: string
  ) => void;

  // Long rest
  longRestEntity: (encounterId: string, entityId: string) => void;

  // Short rest
  /** Restores resources per shortRestReset + resets restType==='short' abilities. */
  shortRestEntity: (encounterId: string, entityId: string) => void;

  // Queries
  getEncountersByCampaign: (campaignCode: string) => Encounter[];
}

export interface EncounterDeletionTombstone {
  id: string;
  deletedAt: string;
  beforeImage: Encounter;
}

type EncounterStoreCreator = StateCreator<
  EncounterStoreState,
  [['zustand/persist', unknown]]
>;

type EncounterStoreSet = Parameters<EncounterStoreCreator>[0];
type EncounterStoreGet = Parameters<EncounterStoreCreator>[1];

// One slice of the store's actions. Slices get the store's `set` and `get`
// and return the actions named in K.
export type EncounterSlice<K extends keyof EncounterStoreState> = (
  set: EncounterStoreSet,
  get: EncounterStoreGet
) => Pick<EncounterStoreState, K>;
