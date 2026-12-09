// Lair actions.
import { updateEntityInEncounter } from '@/store/encounter/entities';
import type { EncounterSlice } from '@/store/encounter/types';

export const createLairActionsSlice: EncounterSlice<'useLairAction'> = set => ({
  useLairAction: (encounterId, entityId, actionId) => {
    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          lairActions: e.lairActions?.map(la =>
            la.id === actionId ? { ...la, usedThisRound: true } : la
          ),
        })
      ),
    }));
  },
});
