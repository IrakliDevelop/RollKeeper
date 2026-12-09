// Class resources (NPC-authoritative when linked) and legendary actions. The
// rules live in @/domain/encounter/resources; the linked-NPC write stays
// here because the NPC store is the authority for resources.
import { useNPCStore } from '@/store/npcStore';
import {
  dropResource,
  lacksResourceUses,
  mirrorNpcResource,
  resetLegendaryActions,
  restoreEntityResource,
  restoreToNpcResource,
  spendEntityResource,
  spendFromNpcResource,
  spendLegendaryAction,
  withResourceExpended,
} from '@/domain/encounter/resources';
import { isValidResourceAmount } from '@/utils/npcResources';
import { updateEntityInEncounter } from '@/store/encounter/entities';
import { resolveLinkedNpc } from '@/store/encounter/npcLink';
import type { EncounterEntity } from '@/types/encounter';
import type { EncounterSlice } from '@/store/encounter/types';

type StoreSet = Parameters<EncounterSlice<never>>[0];

function updateEntity(
  set: StoreSet,
  encounterId: string,
  entityId: string,
  updater: (entity: EncounterEntity) => EncounterEntity
) {
  set(state => ({
    encounters: updateEntityInEncounter(
      state.encounters,
      encounterId,
      entityId,
      updater
    ),
  }));
}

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
        updateEntity(set, encounterId, entityId, e =>
          dropResource(e, resourceId)
        );
        return false;
      }
      const { ok, usesExpended } = spendFromNpcResource(npcRes, amount);
      if (ok) {
        useNPCStore.getState().updateNPC(npc.campaignCode, npc.id, {
          resources: withResourceExpended(
            npc.resources!,
            resourceId,
            usesExpended
          ),
        });
      }
      // Success or rejection: resync the acting entity snapshot from the NPC.
      updateEntity(set, encounterId, entityId, e =>
        mirrorNpcResource(e, npcRes, usesExpended)
      );
      return ok;
    }

    // Unlinked, or NPC deleted entirely: entity-only with the same atomic check.
    if (lacksResourceUses(snapshot, amount)) return false; // no expenditure mutation
    updateEntity(set, encounterId, entityId, e =>
      spendEntityResource(e, resourceId, amount)
    );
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
        updateEntity(set, encounterId, entityId, e =>
          dropResource(e, resourceId)
        );
        return;
      }
      const usesExpended = restoreToNpcResource(npcRes, amount);
      useNPCStore.getState().updateNPC(npc.campaignCode, npc.id, {
        resources: withResourceExpended(
          npc.resources!,
          resourceId,
          usesExpended
        ),
      });
      updateEntity(set, encounterId, entityId, e =>
        mirrorNpcResource(e, npcRes, usesExpended)
      );
      return;
    }

    updateEntity(set, encounterId, entityId, e =>
      restoreEntityResource(e, resourceId, amount)
    );
  },
});

const createLegendaryActions: EncounterSlice<
  'useLegendaryAction' | 'resetLegendaryActions'
> = set => ({
  useLegendaryAction: (encounterId, entityId, actionId) => {
    updateEntity(set, encounterId, entityId, e =>
      spendLegendaryAction(e, actionId)
    );
  },

  resetLegendaryActions: (encounterId, entityId) => {
    updateEntity(set, encounterId, entityId, resetLegendaryActions);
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
