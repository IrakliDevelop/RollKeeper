// Adding and removing combatants. updateEntity stays in encounterStore.ts:
// it queues the NPC library write-back, which needs the store itself.
import type { EncounterEntity } from '@/types/encounter';
import { generateId } from '@/store/encounter/ids';
import { updateEncounterById } from '@/store/encounter/entities';
import type { EncounterSlice } from '@/store/encounter/types';

export const createEntityManagementSlice: EncounterSlice<
  'addEntity' | 'removeEntity'
> = set => ({
  addEntity: (encounterId, entityData) => {
    const entityId = generateId();
    const entity: EncounterEntity = { ...entityData, id: entityId };
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc => ({
        ...enc,
        entities: [...enc.entities, entity],
        updatedAt: new Date().toISOString(),
      })),
    }));
    return entityId;
  },

  removeEntity: (encounterId, entityId) => {
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc => ({
        ...enc,
        entities: enc.entities.filter(e => e.id !== entityId),
        updatedAt: new Date().toISOString(),
      })),
    }));
  },
});
