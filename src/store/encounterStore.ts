import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { createSafeStorage } from '@/lib/safeStorage';
import {
  EncounterEntity,
  DEFAULT_COMBAT_CONFIG,
  MonsterStatBlock,
} from '@/types/encounter';
import { useNPCStore } from './npcStore';
import { initCrossTabEncounterSync } from '@/lib/crossTabEncounterSync';
import { exposeStoreForE2E } from '@/lib/e2eStoreHandles';
import { ENCOUNTER_STORAGE_KEY } from '@/utils/constants';
import { applyShortRest, applyLongRest } from '@/utils/npcResources';
import {
  ensureStatBlockEntryIds,
  reconcileEntityAbilities,
  findEntryById,
} from '@/utils/statBlockAbilities';
import { queueNpcLibrarySync } from '@/store/npcLibrarySyncQueue';
import type { NpcResource } from '@/types/encounter';
import {
  updateEntityInEncounter,
  getSortedEntities,
} from '@/store/encounter/entities';
import {
  syncNPCEntityToStore,
  syncEntityStatsToLibrary,
  reconcileAbilitiesWithNpc,
  isLiveNpcEntry,
  resolveLinkedNpc,
} from '@/store/encounter/npcLink';
import {
  migrateEncounterPersistedState,
  mergeEncounterPersistedState,
} from '@/store/encounter/persistence';
import { createEncountersSlice } from '@/store/encounter/slices/encounters';
import { createEntityManagementSlice } from '@/store/encounter/slices/entityManagement';
import { createCombatFlowSlice } from '@/store/encounter/slices/combatFlow';
import { createInitiativeSlice } from '@/store/encounter/slices/initiative';
import { createHitPointsSlice } from '@/store/encounter/slices/hitPoints';
import { createConditionsSlice } from '@/store/encounter/slices/conditions';
import { createAbilityUsesSlice } from '@/store/encounter/slices/abilityUses';
import { createResourcesSlice } from '@/store/encounter/slices/resources';
import type {
  EncounterStoreState,
  EncounterDeletionTombstone,
} from '@/store/encounter/types';

export type { EncounterDeletionTombstone };
export { migrateEncounterPersistedState, mergeEncounterPersistedState };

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
              ...(max !== undefined ? { maxHp: max } : {}),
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

      // Concentration

      setConcentration: (encounterId, entityId, spellName) => {
        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => ({
              ...e,
              concentrationSpell: spellName ?? undefined,
            })
          ),
        }));
      },

      // Lair actions

      useLairAction: (encounterId, entityId, actionId) => {
        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => ({
              ...e,
              lairActions: e.lairActions?.map(la =>
                la.id === actionId ? { ...la, usedThisRound: true } : la
              ),
            })
          ),
        }));
      },

      // Long rest

      shortRestEntity: (encounterId, entityId) => {
        const enc = get().encounters.find(e => e.id === encounterId);
        const entity = enc?.entities.find(e => e.id === entityId);
        if (!entity) return;

        // Single-calculation rule: when linked, npcStore.shortRestNPC is the
        // one place the resource math runs; the entity copies the results.
        let npcResources: NpcResource[] | null = null;
        let npcUsage: Record<string, number> | null = null;
        let npcBlock: MonsterStatBlock | undefined;
        const linked = resolveLinkedNpc(entity);
        if (linked?.npc) {
          const npc = linked.npc;
          useNPCStore.getState().shortRestNPC(npc.campaignCode, npc.id);
          const fresh = useNPCStore.getState().getNPC(npc.campaignCode, npc.id);
          npcResources = fresh?.resources ?? [];
          npcUsage = fresh?.abilityUsage ?? {};
          npcBlock = fresh?.monsterStatBlock;
        }

        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => ({
              ...e,
              ...(e.resources
                ? {
                    resources:
                      npcResources !== null
                        ? // Copy authoritative results; deletion is authoritative,
                          // so ids missing on the NPC are dropped, not rested.
                          e.resources
                            .filter(r =>
                              npcResources!.some(nr => nr.id === r.id)
                            )
                            .map(r => {
                              const nr = npcResources!.find(
                                n => n.id === r.id
                              )!;
                              return { ...r, usesExpended: nr.usesExpended };
                            })
                        : applyShortRest(e.resources),
                  }
                : {}),
              ...(e.abilities
                ? {
                    abilities:
                      npcUsage !== null
                        ? e.abilities
                            // Provenance decides: an 'npc'-sourced ability whose
                            // entry vanished from the NPC was deleted → dropped.
                            // 'entity'-sourced (combat-added) abilities survive.
                            .filter(
                              a =>
                                a.source !== 'npc' ||
                                isLiveNpcEntry(npcBlock, a.id)
                            )
                            .map(a => {
                              if (
                                a.source === 'npc' &&
                                isLiveNpcEntry(npcBlock, a.id)
                              ) {
                                return { ...a, usedUses: npcUsage![a.id] ?? 0 };
                              }
                              return a.restType === 'short'
                                ? { ...a, usedUses: 0 }
                                : a;
                            })
                        : e.abilities.map(a =>
                            a.restType === 'short' ? { ...a, usedUses: 0 } : a
                          ),
                  }
                : {}),
            })
          ),
        }));
      },

      longRestEntity: (encounterId, entityId) => {
        const encBefore = get().encounters.find(e => e.id === encounterId);
        const entityBefore = encBefore?.entities.find(e => e.id === entityId);
        if (!entityBefore) return;

        // Mirror first — longRestNPC is where NPC-side math (incl. resources) runs.
        let npcResources: NpcResource[] | null = null;
        let npcBlockForLongRest: MonsterStatBlock | undefined;
        const linked = resolveLinkedNpc(entityBefore);
        if (linked?.npc) {
          const npc = linked.npc;
          useNPCStore.getState().longRestNPC(npc.campaignCode, npc.id);
          const fresh = useNPCStore.getState().getNPC(npc.campaignCode, npc.id);
          npcResources = fresh?.resources ?? [];
          npcBlockForLongRest = fresh?.monsterStatBlock;
        }

        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => ({
              ...e,
              currentHp: e.maxHp,
              tempHp: 0,
              deathSaves: undefined,
              hasUsedReaction: false,
              concentrationSpell: undefined,
              ...(e.spellcasting
                ? {
                    spellcasting: {
                      ...e.spellcasting,
                      slots: e.spellcasting.slots
                        ? Object.fromEntries(
                            Object.entries(e.spellcasting.slots).map(
                              ([level, slot]) => [level, { ...slot, used: 0 }]
                            )
                          )
                        : undefined,
                      usedSpells: {},
                    },
                  }
                : {}),
              ...(e.hitDice
                ? { hitDice: { ...e.hitDice, current: e.hitDice.max } }
                : {}),
              ...(e.abilities
                ? {
                    abilities: (npcBlockForLongRest !== undefined
                      ? e.abilities.filter(
                          a =>
                            a.source !== 'npc' ||
                            isLiveNpcEntry(npcBlockForLongRest, a.id)
                        )
                      : e.abilities
                    ).map(a => ({ ...a, usedUses: 0 })),
                  }
                : {}),
              ...(e.legendaryActions
                ? {
                    legendaryActions: {
                      ...e.legendaryActions,
                      usedActions: 0,
                    },
                  }
                : {}),
              ...(e.resources
                ? {
                    resources:
                      npcResources !== null
                        ? e.resources
                            .filter(r =>
                              npcResources!.some(nr => nr.id === r.id)
                            )
                            .map(r => {
                              const nr = npcResources!.find(
                                n => n.id === r.id
                              )!;
                              return { ...r, usesExpended: nr.usesExpended };
                            })
                        : applyLongRest(e.resources),
                  }
                : {}),
            })
          ),
        }));
      },

      // Queries

      getEncountersByCampaign: campaignCode => {
        return get().encounters.filter(e => e.campaignCode === campaignCode);
      },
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
