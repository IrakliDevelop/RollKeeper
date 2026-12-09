// Conditions on combatants.
import { generateId } from '@/store/encounter/ids';
import {
  updateEntityInEncounter,
  updateEncounterById,
} from '@/store/encounter/entities';
import type { EncounterSlice } from '@/store/encounter/types';

export const createConditionsSlice: EncounterSlice<
  'addCondition' | 'removeCondition' | 'updateCondition' | 'setConditionRounds'
> = set => ({
  addCondition: (encounterId, entityId, condition) => {
    const conditionId = generateId();
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          conditions: [...e.conditions, { ...condition, id: conditionId }],
        })
      ),
    }));
  },

  removeCondition: (encounterId, entityId, conditionId) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          conditions: e.conditions.filter(c => c.id !== conditionId),
        })
      ),
    }));
  },

  updateCondition: (encounterId, entityId, conditionId, updates) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          conditions: e.conditions.map(c =>
            c.id === conditionId ? { ...c, ...updates } : c
          ),
        })
      ),
    }));
  },

  setConditionRounds: (encounterId, entityId, conditionId, rounds) => {
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc => ({
        ...enc,
        entities: enc.entities.map(e =>
          e.id !== entityId
            ? e
            : {
                ...e,
                conditions:
                  rounds === 0
                    ? e.conditions.filter(c => c.id !== conditionId)
                    : e.conditions.map(c =>
                        c.id === conditionId ? { ...c, rounds } : c
                      ),
              }
        ),
        updatedAt: new Date().toISOString(),
      })),
    }));
  },
});
