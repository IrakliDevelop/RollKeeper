// Setting and rolling initiative. The rules live in
// @/domain/encounter/initiative.
import {
  rollAllInitiatives,
  rollEntityInitiative,
  setEntityInitiative,
} from '@/domain/encounter/initiative';
import { updateEncounterById } from '@/store/encounter/entities';
import { createEncounterRuleEnv } from '@/store/encounter/ruleEnv';
import type { EncounterSlice } from '@/store/encounter/types';

export const createInitiativeSlice: EncounterSlice<
  | 'setInitiative'
  | 'setPendingInitiativeRequest'
  | 'rollInitiative'
  | 'rollAllInitiatives'
> = (set, get) => ({
  setInitiative: (encounterId, entityId, value) => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        setEntityInitiative(enc, { entityId, value }, env)
      ),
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
    const env = createEncounterRuleEnv();
    const enc = get().encounters.find(e => e.id === encounterId);
    const entity = enc?.entities.find(e => e.id === entityId);
    const total = rollEntityInitiative(entity, env);
    get().setInitiative(encounterId, entityId, total);
    return total;
  },

  rollAllInitiatives: encounterId => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        rollAllInitiatives(enc, env)
      ),
    }));
  },
});
