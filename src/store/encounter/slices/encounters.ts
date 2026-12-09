// Combat settings and encounter create, delete, update and lookup.
import type { Encounter } from '@/types/encounter';
import { generateEncounterId } from '@/store/encounter/ids';
import { updateEncounterById } from '@/store/encounter/entities';
import type { EncounterSlice } from '@/store/encounter/types';

export const createEncountersSlice: EncounterSlice<
  | 'setCombatConfig'
  | 'createEncounter'
  | 'deleteEncounter'
  | 'updateEncounter'
  | 'getEncounter'
> = (set, get) => ({
  setCombatConfig: updates => {
    set(state => ({
      combatConfig: { ...state.combatConfig, ...updates },
    }));
  },

  createEncounter: (name, campaignCode) => {
    const id = generateEncounterId();
    const encounter: Encounter = {
      id,
      name,
      campaignCode,
      entities: [],
      currentTurn: 0,
      round: 0,
      isActive: false,
      sortOrder: 'initiative',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    set(state => ({
      encounters: [...state.encounters, encounter],
      activeEncounterId: id,
    }));
    return id;
  },

  deleteEncounter: id => {
    set(state => {
      const encounter = state.encounters.find(e => e.id === id);
      return {
        encounters: state.encounters.filter(e => e.id !== id),
        encounterTombstones: encounter
          ? {
              ...state.encounterTombstones,
              [id]: {
                id,
                deletedAt: new Date().toISOString(),
                beforeImage: structuredClone(encounter),
              },
            }
          : state.encounterTombstones,
        activeEncounterId:
          state.activeEncounterId === id ? null : state.activeEncounterId,
      };
    });
  },

  updateEncounter: (id, updates) => {
    set(state => ({
      encounters: updateEncounterById(state.encounters, id, enc => ({
        ...enc,
        ...updates,
        updatedAt: new Date().toISOString(),
      })),
    }));
  },

  getEncounter: id => {
    return get().encounters.find(e => e.id === id);
  },
});
