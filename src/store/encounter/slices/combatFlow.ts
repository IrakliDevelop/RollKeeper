// Starting and ending combat and moving through turns.
import {
  updateEncounterById,
  getSortedEntities,
  applyTurnStart,
} from '@/store/encounter/entities';
import type { EncounterSlice } from '@/store/encounter/types';

export const createCombatFlowSlice: EncounterSlice<
  'startCombat' | 'endCombat' | 'nextTurn' | 'prevTurn'
> = set => ({
  startCombat: encounterId => {
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc => {
        const sorted = getSortedEntities(enc.entities);
        return {
          ...enc,
          entities: sorted,
          isActive: true,
          round: 1,
          currentTurn: 0,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  },

  endCombat: encounterId => {
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc => ({
        ...enc,
        isActive: false,
        updatedAt: new Date().toISOString(),
      })),
    }));
  },

  nextTurn: encounterId => {
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc => {
        if (!enc.isActive || enc.entities.length === 0) return enc;
        const nextTurn = enc.currentTurn + 1;
        const isNewRound = nextTurn >= enc.entities.length;
        let entities = enc.entities;

        // Reset lair actions at start of new round
        if (isNewRound) {
          entities = entities.map(e => {
            if (e.type === 'lair' && e.lairActions) {
              return {
                ...e,
                lairActions: e.lairActions.map(la => ({
                  ...la,
                  usedThisRound: false,
                })),
              };
            }
            return e;
          });
        }

        // Apply turn-start effects (reaction reset, legendary reset, condition decrement)
        const incomingTurn = isNewRound ? 0 : nextTurn;
        entities = applyTurnStart(entities, incomingTurn);

        return {
          ...enc,
          entities,
          currentTurn: incomingTurn,
          round: isNewRound ? enc.round + 1 : enc.round,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  },

  prevTurn: encounterId => {
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc => {
        if (!enc.isActive || enc.entities.length === 0) return enc;
        const isFirstTurn = enc.currentTurn === 0;
        const incomingTurn = isFirstTurn
          ? enc.entities.length - 1
          : enc.currentTurn - 1;

        // Reset reaction for the entity whose turn is starting, mirroring
        // nextTurn so backing up the tracker keeps reaction state correct.
        let entities = enc.entities;
        const incomingEntity = entities[incomingTurn];
        if (incomingEntity?.hasUsedReaction) {
          entities = entities.map((e, i) =>
            i === incomingTurn ? { ...e, hasUsedReaction: false } : e
          );
        }

        return {
          ...enc,
          entities,
          currentTurn: incomingTurn,
          round: isFirstTurn ? Math.max(1, enc.round - 1) : enc.round,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  },
});
