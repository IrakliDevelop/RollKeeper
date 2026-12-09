// Setting and rolling initiative.
import { rollD20 } from '@/store/encounter/ids';
import {
  updateEncounterById,
  getSortedEntities,
} from '@/store/encounter/entities';
import type { EncounterSlice } from '@/store/encounter/types';

export const createInitiativeSlice: EncounterSlice<
  | 'setInitiative'
  | 'setPendingInitiativeRequest'
  | 'rollInitiative'
  | 'rollAllInitiatives'
> = (set, get) => ({
  setInitiative: (encounterId, entityId, value) => {
    set(state => ({
      encounters: state.encounters.map(enc => {
        if (enc.id !== encounterId) return enc;

        // Update the entity's initiative
        const updated = enc.entities.map(e =>
          e.id === entityId ? { ...e, initiative: value } : e
        );

        // Re-sort if combat is active and not manually ordered
        if (enc.isActive && enc.sortOrder !== 'manual') {
          // Remember whose turn it is so we can preserve it
          const currentEntityId = enc.entities[enc.currentTurn]?.id;
          const sorted = getSortedEntities(updated);
          const newTurnIndex = currentEntityId
            ? sorted.findIndex(e => e.id === currentEntityId)
            : enc.currentTurn;

          return {
            ...enc,
            entities: sorted,
            currentTurn: newTurnIndex >= 0 ? newTurnIndex : enc.currentTurn,
            updatedAt: new Date().toISOString(),
          };
        }

        return {
          ...enc,
          entities: updated,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  },

  setPendingInitiativeRequest: (encounterId, req) => {
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc => ({
        ...enc,
        pendingInitiativeRequest: req,
        updatedAt: new Date().toISOString(),
      })),
    }));
  },

  rollInitiative: (encounterId, entityId) => {
    const roll = rollD20();
    const enc = get().encounters.find(e => e.id === encounterId);
    const entity = enc?.entities.find(e => e.id === entityId);
    const total = roll + (entity?.initiativeModifier ?? 0);
    get().setInitiative(encounterId, entityId, total);
    return total;
  },

  rollAllInitiatives: encounterId => {
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc => ({
        ...enc,
        entities: enc.entities.map(e => {
          // Don't roll for lair actions (always 20), players (DM enters manually),
          // or summons (they follow their owner's initiative via sync)
          if (e.type === 'lair') return { ...e, initiative: 20 };
          if (e.type === 'player') return e;
          if (e.summonOwnerId) return e;
          const roll = rollD20();
          return { ...e, initiative: roll + e.initiativeModifier };
        }),
        updatedAt: new Date().toISOString(),
      })),
    }));
  },
});
