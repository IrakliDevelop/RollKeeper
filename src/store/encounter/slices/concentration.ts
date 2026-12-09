// Concentration on a spell.
import { updateEntityInEncounter } from '@/store/encounter/entities';
import type { EncounterSlice } from '@/store/encounter/types';

export const createConcentrationSlice: EncounterSlice<
  'setConcentration'
> = set => ({
  setConcentration: (encounterId, entityId, spellName) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          concentrationSpell: spellName ?? undefined,
        })
      ),
    }));
  },
});
