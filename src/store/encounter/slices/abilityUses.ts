// Spending and restoring ability uses and inventory charges, routed
// through the linked NPC when the ability comes from it.
import { useNPCStore } from '@/store/npcStore';
import { isValidResourceAmount } from '@/utils/npcResources';
import {
  findEntryById,
  getEntryAbilityConfig,
} from '@/utils/statBlockAbilities';
import { updateEntityInEncounter } from '@/store/encounter/entities';
import { resolveLinkedNpc } from '@/store/encounter/npcLink';
import type { EncounterSlice } from '@/store/encounter/types';

const createUseAbilityAction: EncounterSlice<'useAbility'> = (set, get) => ({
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
      const npcEntry = findEntryById(npc.monsterStatBlock, abilityId);
      if (!npcEntry || !getEntryAbilityConfig(npcEntry)) {
        // Deletion is authoritative: drop the ability from the entity.
        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => ({
              ...e,
              abilities: e.abilities?.filter(a => a.id !== abilityId),
            })
          ),
        }));
        return;
      }
      // Single atomic mutation (ability + optional resource cost) in npcStore.
      useNPCStore.getState().useNpcAbility(npc.campaignCode, npc.id, abilityId);
      // Success or rejection: resync counter (and resource snapshot) from the NPC.
      const fresh = useNPCStore.getState().getNPC(npc.campaignCode, npc.id);
      const freshUsed = fresh?.abilityUsage?.[abilityId] ?? 0;
      const freshResources = fresh?.resources;
      const freshInventory = fresh?.inventory;
      set(state => ({
        encounters: updateEntityInEncounter(
          state.encounters,
          encounterId,
          entityId,
          e => ({
            ...e,
            abilities: e.abilities?.map(a =>
              a.id === abilityId ? { ...a, usedUses: freshUsed } : a
            ),
            ...(npcEntry.resourceCost && freshResources && e.resources
              ? {
                  resources: e.resources.map(r => {
                    const nr = freshResources.find(n => n.id === r.id);
                    return nr ? { ...r, usesExpended: nr.usesExpended } : r;
                  }),
                }
              : {}),
            ...(npcEntry.inventoryCost && freshInventory
              ? { inventory: freshInventory.map(item => ({ ...item })) }
              : {}),
          })
        ),
      }));
      return;
    }

    // Entity-local path (entity-sourced ability, unlinked entity, or NPC
    // deleted). Combined cost stays atomic against the entity's own
    // resource snapshot; malformed amounts are atomic rejections.
    const max = target.maxUses ?? Infinity;
    if (target.usedUses >= max) return;
    const entry = findEntryById(entity.monsterStatBlock, abilityId);
    const cost = entry?.resourceCost;
    let nextResources = entity.resources;
    if (cost) {
      if (!isValidResourceAmount(cost.amount)) return; // atomic rejection
      const resource = entity.resources?.find(r => r.id === cost.resourceId);
      if (!resource) return;
      if (resource.maxUses - resource.usesExpended < cost.amount) return;
      nextResources = entity.resources!.map(r =>
        r.id === cost.resourceId
          ? { ...r, usesExpended: r.usesExpended + cost.amount }
          : r
      );
    }
    const inventoryCost = entry?.inventoryCost;
    let nextInventory = entity.inventory;
    if (inventoryCost) {
      if (!isValidResourceAmount(inventoryCost.quantity)) return;
      const item = entity.inventory?.find(
        candidate => candidate.id === inventoryCost.inventoryItemId
      );
      if (!item || item.quantity < inventoryCost.quantity) return;
      nextInventory = entity.inventory!.map(candidate =>
        candidate.id === inventoryCost.inventoryItemId
          ? {
              ...candidate,
              quantity: candidate.quantity - inventoryCost.quantity,
            }
          : candidate
      );
    }
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          abilities: e.abilities?.map(a =>
            a.id === abilityId ? { ...a, usedUses: a.usedUses + 1 } : a
          ),
          resources: nextResources,
          inventory: nextInventory,
        })
      ),
    }));
  },
});

const createUseInventoryEntryAction: EncounterSlice<'useInventoryEntry'> = (
  set,
  get
) => ({
  useInventoryEntry: (encounterId, entityId, entryId) => {
    const encounter = get().encounters.find(e => e.id === encounterId);
    const entity = encounter?.entities.find(e => e.id === entityId);
    if (!entity) return false;
    const entry = findEntryById(entity.monsterStatBlock, entryId);
    const cost = entry?.inventoryCost;
    if (!entry || !cost || !isValidResourceAmount(cost.quantity)) return false;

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
          current => ({
            ...current,
            inventory: fresh?.inventory?.map(item => ({ ...item })),
          })
        ),
      }));
      return true;
    }

    const item = entity.inventory?.find(
      candidate => candidate.id === cost.inventoryItemId
    );
    if (!item || item.quantity < cost.quantity) return false;
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        current => ({
          ...current,
          inventory: current.inventory?.map(candidate =>
            candidate.id === cost.inventoryItemId
              ? {
                  ...candidate,
                  quantity: candidate.quantity - cost.quantity,
                }
              : candidate
          ),
        })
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
    if (linked?.npc) {
      const npc = linked.npc;
      const npcEntry = findEntryById(npc.monsterStatBlock, abilityId);
      if (!npcEntry || !getEntryAbilityConfig(npcEntry)) {
        // Deletion is authoritative: drop the ability from the entity.
        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => ({
              ...e,
              abilities: e.abilities?.filter(a => a.id !== abilityId),
            })
          ),
        }));
        return;
      }
      useNPCStore
        .getState()
        .restoreNpcAbility(npc.campaignCode, npc.id, abilityId);
      const freshUsed =
        useNPCStore.getState().getNPC(npc.campaignCode, npc.id)?.abilityUsage?.[
          abilityId
        ] ?? 0;
      set(state => ({
        encounters: updateEntityInEncounter(
          state.encounters,
          encounterId,
          entityId,
          e => ({
            ...e,
            abilities: e.abilities?.map(a =>
              a.id === abilityId ? { ...a, usedUses: freshUsed } : a
            ),
          })
        ),
      }));
      return;
    }

    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          abilities: e.abilities?.map(a =>
            a.id === abilityId
              ? { ...a, usedUses: Math.max(0, a.usedUses - 1) }
              : a
          ),
        })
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
