// Adding and removing combatants. updateEntity stays in encounterStore.ts:
// it queues the NPC library write-back, which needs the store itself.
import { getSortedEntities } from '@/domain/encounter/order';
import type { EncounterEntity } from '@/types/encounter';
import { generateId } from '@/store/encounter/ids';
import { updateEncounterById } from '@/store/encounter/entities';
import type { EncounterSlice } from '@/store/encounter/types';

export const createEntityManagementSlice: EncounterSlice<
  'addEntity' | 'addMapCombatants' | 'removeEntity'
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

  addMapCombatants: (encounterId, participants) => {
    set(state => ({
      encounters: updateEncounterById(
        state.encounters,
        encounterId,
        encounter => {
          if (!encounter.isActive) return encounter;
          const ids = new Set(encounter.entities.map(entity => entity.id));
          const added = [];
          for (const entity of participants) {
            if (ids.has(entity.id)) continue;
            ids.add(entity.id);
            added.push(entity);
          }
          if (!added.length) return encounter;
          const currentId = getSortedEntities(encounter.entities)[
            encounter.currentTurn
          ]?.id;
          const entities = getSortedEntities([...encounter.entities, ...added]);
          const currentTurn = Math.max(
            0,
            entities.findIndex(entity => entity.id === currentId)
          );
          return {
            ...encounter,
            entities,
            currentTurn,
            updatedAt: new Date().toISOString(),
          };
        }
      ),
    }));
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
