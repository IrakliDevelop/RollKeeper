// Spending and restoring ability uses and inventory charges. The rules live
// in @/domain/encounter/abilities; the linked-NPC calls stay here because
// the NPC store is the authority for 'npc'-sourced abilities.
import { useNPCStore } from '@/store/npcStore';
import {
  applyAbilityUse,
  dropAbility,
  inventoryEntryCost,
  mirrorNpcAbilityRestore,
  mirrorNpcAbilityUse,
  mirrorNpcInventory,
  planAbilityUse,
  restoreAbilityUse,
  spendInventoryCost,
  stackForCost,
  trackableNpcEntry,
} from '@/domain/encounter/abilities';
import { updateEntityInEncounter } from '@/store/encounter/entities';
import { resolveLinkedNpc } from '@/store/encounter/npcLink';
import type { EncounterEntity } from '@/types/encounter';
import type { EncounterSlice } from '@/store/encounter/types';

type Updater = (entity: EncounterEntity) => EncounterEntity;

const createUseAbilityAction: EncounterSlice<'useAbility'> = (set, get) => {
  const update = (encounterId: string, entityId: string, fn: Updater) =>
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        fn
      ),
    }));

  return {
    useAbility: (encounterId, entityId, abilityId) => {
      const enc = get().encounters.find(e => e.id === encounterId);
      const entity = enc?.entities.find(e => e.id === entityId);
      const target = entity?.abilities?.find(a => a.id === abilityId);
      if (!entity || !target) return;

      // Routing by provenance: only 'npc'-sourced abilities take the
      // authoritative path; 'entity'-sourced (combat-added, monsters,
      // legacy without source) always mutate entity-locally.
      const linked = target.source === 'npc' ? resolveLinkedNpc(entity) : null;
      if (linked?.npc) {
        const npc = linked.npc;
        const npcEntry = trackableNpcEntry(npc, abilityId);
        if (!npcEntry) {
          update(encounterId, entityId, e => dropAbility(e, abilityId));
          return;
        }
        // Single atomic mutation (ability + optional resource cost) in npcStore.
        useNPCStore
          .getState()
          .useNpcAbility(npc.campaignCode, npc.id, abilityId);
        // Success or rejection: resync counter (and resource snapshot) from the NPC.
        const fresh = useNPCStore.getState().getNPC(npc.campaignCode, npc.id);
        update(encounterId, entityId, e =>
          mirrorNpcAbilityUse(e, abilityId, npcEntry, fresh)
        );
        return;
      }

      // Entity-local path (entity-sourced ability, unlinked entity, or NPC
      // deleted).
      const plan = planAbilityUse(entity, abilityId);
      if (!plan) return;
      update(encounterId, entityId, e => applyAbilityUse(e, abilityId, plan));
    },
  };
};

const createUseInventoryEntryAction: EncounterSlice<'useInventoryEntry'> = (
  set,
  get
) => ({
  useInventoryEntry: (encounterId, entityId, entryId) => {
    const encounter = get().encounters.find(e => e.id === encounterId);
    const entity = encounter?.entities.find(e => e.id === entityId);
    if (!entity) return false;
    const cost = inventoryEntryCost(entity, entryId);
    if (!cost) return false;

    const linked = resolveLinkedNpc(entity);
    if (linked?.npc) {
      const success = useNPCStore
        .getState()
        .useNpcAbility(linked.npc.campaignCode, linked.npc.id, entryId);
      if (!success) return false;
      const fresh = useNPCStore
        .getState()
        .getNPC(linked.npc.campaignCode, linked.npc.id);
      set(state => ({
        encounters: updateEntityInEncounter(
          state.encounters,
          encounterId,
          entityId,
          current => mirrorNpcInventory(current, fresh)
        ),
      }));
      return true;
    }

    if (!stackForCost(entity, cost)) return false;
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        current => spendInventoryCost(current, cost)
      ),
    }));
    return true;
  },
});

const createRestoreAbilityAction: EncounterSlice<'restoreAbility'> = (
  set,
  get
) => ({
  restoreAbility: (encounterId, entityId, abilityId) => {
    const enc = get().encounters.find(e => e.id === encounterId);
    const entity = enc?.entities.find(e => e.id === entityId);
    const target = entity?.abilities?.find(a => a.id === abilityId);
    if (!entity || !target) return;

    const linked = target.source === 'npc' ? resolveLinkedNpc(entity) : null;
    const npc = linked?.npc;
    let updater: Updater = e => restoreAbilityUse(e, abilityId);
    if (npc) {
      if (!trackableNpcEntry(npc, abilityId)) {
        // Deletion is authoritative: drop the ability from the entity.
        updater = e => dropAbility(e, abilityId);
      } else {
        useNPCStore
          .getState()
          .restoreNpcAbility(npc.campaignCode, npc.id, abilityId);
        const fresh = useNPCStore.getState().getNPC(npc.campaignCode, npc.id);
        updater = e => mirrorNpcAbilityRestore(e, abilityId, fresh);
      }
    }
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        updater
      ),
    }));
  },
});

export const createAbilityUsesSlice: EncounterSlice<
  'useAbility' | 'useInventoryEntry' | 'restoreAbility'
> = (set, get) => ({
  ...createUseAbilityAction(set, get),
  ...createUseInventoryEntryAction(set, get),
  ...createRestoreAbilityAction(set, get),
});
