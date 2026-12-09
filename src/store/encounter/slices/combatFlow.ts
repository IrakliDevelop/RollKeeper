// Starting and ending combat and moving through turns. The rules live in
// @/domain/encounter/turns.
import {
  advanceTurn,
  endCombat,
  rewindTurn,
  startCombat,
} from '@/domain/encounter/turns';
import { updateEncounterById } from '@/store/encounter/entities';
import { createEncounterRuleEnv } from '@/store/encounter/ruleEnv';
import type { EncounterSlice } from '@/store/encounter/types';

export const createCombatFlowSlice: EncounterSlice<
  'startCombat' | 'endCombat' | 'nextTurn' | 'prevTurn'
> = set => ({
  startCombat: encounterId => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        startCombat(enc, env)
      ),
    }));
  },

  endCombat: encounterId => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        endCombat(enc, env)
      ),
    }));
  },

  nextTurn: encounterId => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        advanceTurn(enc, env)
      ),
    }));
  },

  prevTurn: encounterId => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        rewindTurn(enc, env)
      ),
    }));
  },
});
