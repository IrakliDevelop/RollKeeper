// Conditions on combatants. The rules live in @/domain/encounter/conditions.
import {
  addCondition,
  removeCondition,
  setConditionRounds,
  updateCondition,
} from '@/domain/encounter/conditions';
import { generateId } from '@/store/encounter/ids';
import {
  updateEntityInEncounter,
  updateEncounterById,
} from '@/store/encounter/entities';
import { createEncounterRuleEnv } from '@/store/encounter/ruleEnv';
import type { EncounterSlice } from '@/store/encounter/types';

export const createConditionsSlice: EncounterSlice<
  'addCondition' | 'removeCondition' | 'updateCondition' | 'setConditionRounds'
> = set => ({
  addCondition: (encounterId, entityId, condition) => {
    // Minted once per call, before the update, even when nothing matches.
    const conditionId = generateId();
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => addCondition(e, condition, conditionId)
      ),
    }));
  },

  removeCondition: (encounterId, entityId, conditionId) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => removeCondition(e, conditionId)
      ),
    }));
  },

  updateCondition: (encounterId, entityId, conditionId, updates) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => updateCondition(e, conditionId, updates)
      ),
    }));
  },

  setConditionRounds: (encounterId, entityId, conditionId, rounds) => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        setConditionRounds(enc, { entityId, conditionId, rounds }, env)
      ),
    }));
  },
});
