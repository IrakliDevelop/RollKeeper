// Class resources (NPC-authoritative when linked) and legendary actions.
import { useNPCStore } from '@/store/npcStore';
import { isValidResourceAmount } from '@/utils/npcResources';
import { updateEntityInEncounter } from '@/store/encounter/entities';
import { resolveLinkedNpc } from '@/store/encounter/npcLink';
import type { EncounterSlice } from '@/store/encounter/types';

const createSpendResourceAction: EncounterSlice<'spendEntityResource'> = (
  set,
  get
) => ({
  spendEntityResource: (encounterId, entityId, resourceId, amount) => {
    if (!isValidResourceAmount(amount)) return false;
    const enc = get().encounters.find(e => e.id === encounterId);
    const entity = enc?.entities.find(e => e.id === entityId);
    const snapshot = entity?.resources?.find(r => r.id === resourceId);
    if (!entity || !snapshot) return false;

    const linked = resolveLinkedNpc(entity);
    if (linked?.npc) {
      const npc = linked.npc;
      const npcRes = npc.resources?.find(r => r.id === resourceId);
      if (!npcRes) {
        // Deletion is authoritative: drop from the acting entity snapshot.
        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => ({
              ...e,
              resources: e.resources?.filter(r => r.id !== resourceId),
            })
          ),
        }));
        return false;
      }
      const ok = npcRes.maxUses - npcRes.usesExpended >= amount;
      const newExpended = ok
        ? npcRes.usesExpended + amount
        : npcRes.usesExpended;
      if (ok) {
        useNPCStore.getState().updateNPC(npc.campaignCode, npc.id, {
          resources: npc.resources!.map(r =>
            r.id === resourceId ? { ...r, usesExpended: newExpended } : r
          ),
        });
      }
      // Success or rejection: resync the acting entity snapshot from the NPC.
      set(state => ({
        encounters: updateEntityInEncounter(
          state.encounters,
          encounterId,
          entityId,
          e => ({
            ...e,
            resources: e.resources?.map(r =>
              r.id === resourceId ? { ...npcRes, usesExpended: newExpended } : r
            ),
          })
        ),
      }));
      return ok;
    }

    // Unlinked, or NPC deleted entirely: entity-only with the same atomic check.
    if (snapshot.maxUses - snapshot.usesExpended < amount) return false; // no expenditure mutation
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          resources: e.resources?.map(r =>
            r.id === resourceId
              ? { ...r, usesExpended: r.usesExpended + amount }
              : r
          ),
        })
      ),
    }));
    return true;
  },
});

const createRestoreResourceAction: EncounterSlice<'restoreEntityResource'> = (
  set,
  get
) => ({
  restoreEntityResource: (encounterId, entityId, resourceId, amount) => {
    if (!isValidResourceAmount(amount)) return; // negative restore must not raise expenditure
    const enc = get().encounters.find(e => e.id === encounterId);
    const entity = enc?.entities.find(e => e.id === entityId);
    if (!entity?.resources?.some(r => r.id === resourceId)) return;

    const linked = resolveLinkedNpc(entity);
    if (linked?.npc) {
      const npc = linked.npc;
      const npcRes = npc.resources?.find(r => r.id === resourceId);
      if (!npcRes) {
        set(state => ({
          encounters: updateEntityInEncounter(
            state.encounters,
            encounterId,
            entityId,
            e => ({
              ...e,
              resources: e.resources?.filter(r => r.id !== resourceId),
            })
          ),
        }));
        return;
      }
      const newExpended = Math.max(0, npcRes.usesExpended - amount);
      useNPCStore.getState().updateNPC(npc.campaignCode, npc.id, {
        resources: npc.resources!.map(r =>
          r.id === resourceId ? { ...r, usesExpended: newExpended } : r
        ),
      });
      set(state => ({
        encounters: updateEntityInEncounter(
          state.encounters,
          encounterId,
          entityId,
          e => ({
            ...e,
            resources: e.resources?.map(r =>
              r.id === resourceId ? { ...npcRes, usesExpended: newExpended } : r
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
          resources: e.resources?.map(r =>
            r.id === resourceId
              ? { ...r, usesExpended: Math.max(0, r.usesExpended - amount) }
              : r
          ),
        })
      ),
    }));
  },
});

const createLegendaryActions: EncounterSlice<
  'useLegendaryAction' | 'resetLegendaryActions'
> = set => ({
  useLegendaryAction: (encounterId, entityId, actionId) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => {
          if (!e.legendaryActions) return e;
          const action = e.legendaryActions.actions.find(
            a => a.id === actionId
          );
          if (!action) return e;
          const newUsed = e.legendaryActions.usedActions + action.cost;
          if (newUsed > e.legendaryActions.maxActions) return e;
          return {
            ...e,
            legendaryActions: {
              ...e.legendaryActions,
              usedActions: newUsed,
            },
          };
        }
      ),
    }));
  },

  resetLegendaryActions: (encounterId, entityId) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          legendaryActions: e.legendaryActions
            ? { ...e.legendaryActions, usedActions: 0 }
            : undefined,
        })
      ),
    }));
  },
});

export const createResourcesSlice: EncounterSlice<
  | 'spendEntityResource'
  | 'restoreEntityResource'
  | 'useLegendaryAction'
  | 'resetLegendaryActions'
> = (set, get) => ({
  ...createSpendResourceAction(set, get),
  ...createRestoreResourceAction(set, get),
  ...createLegendaryActions(set, get),
});
