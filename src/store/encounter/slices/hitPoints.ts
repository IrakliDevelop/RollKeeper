// Damage, healing and temporary hit points. setEntityHp stays in
// encounterStore.ts: it queues the NPC library write-back, which needs the
// store itself.
import { getDeathSavesAfterDamage } from '@/utils/hpCalculations';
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
        e => {
          let remaining = amount;
          let tempHp = e.tempHp;
          let currentHp = e.currentHp;

          // Temp HP absorbs damage first
          if (tempHp > 0) {
            if (remaining <= tempHp) {
              tempHp -= remaining;
              remaining = 0;
            } else {
              remaining -= tempHp;
              tempHp = 0;
            }
          }

          const prevHp = currentHp;
          currentHp = Math.max(0, currentHp - remaining);

          // Death saves only apply to persistent NPC/custom-monster creatures.
          const deathSaves =
            e.type === 'npc' || e.npcSourceId
              ? getDeathSavesAfterDamage(
                  e.deathSaves,
                  prevHp,
                  remaining,
                  e.maxHp
                )
              : e.deathSaves;

          return { ...e, currentHp, tempHp, deathSaves };
        }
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
        e => {
          const newHp = Math.min(e.maxHp, e.currentHp + amount);
          // Clear death saves when a persistent creature is healed from 0.
          const deathSaves =
            e.currentHp <= 0 && newHp > 0 && (e.type === 'npc' || e.npcSourceId)
              ? undefined
              : e.deathSaves;
          return { ...e, currentHp: newHp, deathSaves };
        }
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
        e => ({
          ...e,
          // Temp HP doesn't stack — take the higher value
          tempHp: Math.max(e.tempHp, amount),
        })
      ),
    }));
  },
});
