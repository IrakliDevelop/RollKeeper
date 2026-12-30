import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { createSafeStorage } from '@/lib/safeStorage';
import { EncounterEntity, DEFAULT_COMBAT_CONFIG } from '@/types/encounter';
import { useNPCStore } from './npcStore';
import { initCrossTabEncounterSync } from '@/lib/crossTabEncounterSync';
import { exposeStoreForE2E } from '@/lib/e2eStoreHandles';
import { ENCOUNTER_STORAGE_KEY } from '@/utils/constants';
import {
  ensureStatBlockEntryIds,
  reconcileEntityAbilities,
  findEntryById,
} from '@/utils/statBlockAbilities';
import { queueNpcLibrarySync } from '@/store/npcLibrarySyncQueue';
import {
  updateEntityInEncounter,
  getSortedEntities,
} from '@/store/encounter/entities';
import {
  syncNPCEntityToStore,
  syncEntityStatsToLibrary,
  reconcileAbilitiesWithNpc,
} from '@/store/encounter/npcLink';
import {
  migrateEncounterPersistedState,
  mergeEncounterPersistedState,
} from '@/store/encounter/persistence';
import { createEncountersSlice } from '@/store/encounter/slices/encounters';
import { createSpellSlotsSlice } from '@/store/encounter/slices/spellSlots';
import { createEntityManagementSlice } from '@/store/encounter/slices/entityManagement';
import { createCombatFlowSlice } from '@/store/encounter/slices/combatFlow';
import { createInitiativeSlice } from '@/store/encounter/slices/initiative';
import { createHitPointsSlice } from '@/store/encounter/slices/hitPoints';
import { createConditionsSlice } from '@/store/encounter/slices/conditions';
import { createAbilityUsesSlice } from '@/store/encounter/slices/abilityUses';
import { createResourcesSlice } from '@/store/encounter/slices/resources';
import { createConcentrationSlice } from '@/store/encounter/slices/concentration';
import { createLairActionsSlice } from '@/store/encounter/slices/lairActions';
import { createRestSlice } from '@/store/encounter/slices/rest';
import { createQueriesSlice } from '@/store/encounter/slices/queries';
import type {
  EncounterStoreState,
  EncounterDeletionTombstone,
} from '@/store/encounter/types';

export type { EncounterDeletionTombstone };
export { migrateEncounterPersistedState, mergeEncounterPersistedState };

// queueLibraryWriteBack and the two actions that call it (updateEntity,
// setEntityHp) stay in this file: the write-back reads and writes the store
// itself through useEncounterStore, and slices do not import this module.

// Queue the (debounced) library write-back for a combatant edit. When it
// runs — with the first `before` and latest `after` of a typing burst — it
// writes the diff and, if the stat block changed, re-reconciles the entity's
// abilities against the fresh NPC (looked up again; skipped if removed).
function queueLibraryWriteBack(
  encounterId: string,
  before: EncounterEntity | undefined,
  after: EncounterEntity | undefined
) {
  if (!before || !after?.npcSourceId || !after.campaignCode) return;
  queueNpcLibrarySync(encounterId, before, after, (first, latest) => {
    const patch = syncEntityStatsToLibrary(first, latest);
    if (!patch?.monsterStatBlock) return;
    if (!latest.campaignCode || !latest.npcSourceId) return;
    const freshNpc = useNPCStore
      .getState()
      .getNPC(latest.campaignCode, latest.npcSourceId);
    if (!freshNpc) return;
    const exists = useEncounterStore
      .getState()
      .encounters.find(e => e.id === encounterId)
      ?.entities.some(e => e.id === latest.id);
    if (!exists) return;
    useEncounterStore.setState(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        latest.id,
        e => ({ ...e, abilities: reconcileAbilitiesWithNpc(e, freshNpc) })
      ),
    }));
  });
}

export const useEncounterStore = create<EncounterStoreState>()(
  persist(
    (set, get) => ({
      encounters: [],
      encounterTombstones: {},
      activeEncounterId: null,
      combatConfig: DEFAULT_COMBAT_CONFIG,

      ...createEncountersSlice(set, get),

      // Entity management
      ...createEntityManagementSlice(set, get),

      updateEntity: (encounterId, entityId, updates) => {
        const before = get()
          .encounters.find(e => e.id === encounterId)
          ?.entities.find(e => e.id === entityId);
        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => {
              if (!updates.monsterStatBlock) return { ...e, ...updates };
              // Stat-block edits: normalize ids, then rebuild abilities
              // preserving usedUses (NPC config wins for linked entries).
              const normalized = ensureStatBlockEntryIds(
                updates.monsterStatBlock
              );
              const linkedNpc =
                e.npcSourceId && e.campaignCode
                  ? useNPCStore.getState().getNPC(e.campaignCode, e.npcSourceId)
                  : undefined;
              const abilities = reconcileEntityAbilities(
                normalized,
                e.abilities ?? [],
                linkedNpc
                  ? id => findEntryById(linkedNpc.monsterStatBlock, id)
                  : undefined
              );
              return {
                ...e,
                ...updates,
                monsterStatBlock: normalized,
                abilities,
              };
            }
          ),
        }));
        const after = get()
          .encounters.find(e => e.id === encounterId)
          ?.entities.find(e => e.id === entityId);
        queueLibraryWriteBack(encounterId, before, after);
      },

      // Combat flow
      ...createCombatFlowSlice(set, get),

      // Initiative
      ...createInitiativeSlice(set, get),

      // HP management
      ...createHitPointsSlice(set, get),

      setEntityHp: (encounterId, entityId, current, max) => {
        const before = get()
          .encounters.find(e => e.id === encounterId)
          ?.entities.find(e => e.id === entityId);
        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => ({
              ...e,
              currentHp: Math.max(0, Math.min(max ?? e.maxHp, current)),
              ...(max !== undefined
                ? { maxHp: max, hpNeedsSetting: undefined }
                : {}),
            })
          ),
        }));
        syncNPCEntityToStore(get().encounters, encounterId, entityId);
        const after = get()
          .encounters.find(e => e.id === encounterId)
          ?.entities.find(e => e.id === entityId);
        queueLibraryWriteBack(encounterId, before, after);
      },

      // Conditions
      ...createConditionsSlice(set, get),

      // Abilities/Charges
      ...createAbilityUsesSlice(set, get),

      ...createResourcesSlice(set, get),

      // Spell slots
      ...createSpellSlotsSlice(set, get),

      // Concentration
      ...createConcentrationSlice(set, get),

      // Lair actions
      ...createLairActionsSlice(set, get),

      // Long rest
      ...createRestSlice(set, get),

      // Queries
      ...createQueriesSlice(set, get),
    }),
    {
      name: ENCOUNTER_STORAGE_KEY,
      storage: createJSONStorage(() => createSafeStorage()),
      version: 2,
      migrate: migrateEncounterPersistedState,
      merge: (persisted, current) =>
        mergeEncounterPersistedState(persisted, current),
    }
  )
);

exposeStoreForE2E('encounter', useEncounterStore);

initCrossTabEncounterSync(useEncounterStore);

export { getSortedEntities };
export default useEncounterStore;
