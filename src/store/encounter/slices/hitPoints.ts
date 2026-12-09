// Damage, healing and temporary hit points. The rules live in
// @/domain/encounter/hitPoints. setEntityHp stays in encounterStore.ts: it
// queues the NPC library write-back, which needs the store itself.
import {
  addTempHp,
  applyDamage,
  applyHealing,
} from '@/domain/encounter/hitPoints';
import { updateEntityInEncounter } from '@/store/encounter/entities';
import { syncNPCEntityToStore } from '@/store/encounter/npcLink';
import type { EncounterSlice } from '@/store/encounter/types';

export const createHitPointsSlice: EncounterSlice<
  'damageEntity' | 'healEntity' | 'addTempHp'
> = (set, get) => ({
  damageEntity: (encounterId, entityId, amount) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => applyDamage(e, amount)
      ),
    }));
    syncNPCEntityToStore(get().encounters, encounterId, entityId);
  },

  healEntity: (encounterId, entityId, amount) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => applyHealing(e, amount)
      ),
    }));
    syncNPCEntityToStore(get().encounters, encounterId, entityId);
  },

  addTempHp: (encounterId, entityId, amount) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => addTempHp(e, amount)
      ),
    }));
  },
});
