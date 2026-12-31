// Adding and removing combatants. updateEntity stays in encounterStore.ts:
// it queues the NPC library write-back, which needs the store itself.
import { preserveMapCombatants } from './combatFlow';
import { getSortedEntities } from '@/domain/encounter/order';
import type { Encounter, EncounterEntity } from '@/types/encounter';
import { generateId } from '@/store/encounter/ids';
import { updateEncounterById } from '@/store/encounter/entities';
import type { EncounterSlice } from '@/store/encounter/types';

// Removing a participant before the current turn must not skip the current
// actor. If the current participant leaves, follow the next remaining actor.
function withoutCombatant(enc: Encounter, entityId: string) {
  const entities = enc.entities.filter(e => e.id !== entityId);
  const current = enc.entities[enc.currentTurn];
  const index = entities.findIndex(e => e.id === current?.id);
  const currentTurn =
    index >= 0
      ? index
      : enc.currentTurn < entities.length
        ? enc.currentTurn
        : 0;
  return {
    ...enc,
    entities,
    currentTurn: enc.isActive ? currentTurn : enc.currentTurn,
    updatedAt: new Date().toISOString(),
  };
}

export const createEntityManagementSlice: EncounterSlice<
  'addEntity' | 'addMapCombatants' | 'removeEntity'
> = (set, get) => ({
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
          // currentTurn indexes the stored list, which the tracker may have
          // appended to without sorting.
          const currentId = encounter.entities[encounter.currentTurn]?.id;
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
    const encounter = get().getEncounter(encounterId);
    const actor = encounter?.entities.find(e => e.id === entityId);
    if (!encounter || !actor) return;
    const { sourceEncounters } = preserveMapCombatants(
      encounter,
      new Map([[actor.id, actor]]),
      false
    );
    set(state => ({
      encounters: state.encounters.map(enc => {
        if (enc.id === encounterId) return withoutCombatant(enc, entityId);
        if (
          enc.isActive ||
          !sourceEncounters.has(enc.id) ||
          !enc.entities.some(e => e.id === entityId)
        )
          return enc;
        return {
          ...enc,
          updatedAt: new Date().toISOString(),
          entities: enc.entities.map(e => (e.id === entityId ? actor : e)),
        };
      }),
    }));
  },
});
