// Concentration, condition and disease actions of the character store.
import type { ActiveCondition, ActiveDisease } from '@/types/character';
import { isConditionIconName } from '@/utils/conditionIconRegistry';
import type { CharacterSlice } from '@/store/character/types';

const createConcentrationAndConditionsSlice: CharacterSlice<
  | 'startConcentration'
  | 'stopConcentration'
  | 'addCondition'
  | 'updateCondition'
  | 'removeCondition'
> = (set, get, mutate) => ({
  // Concentration management
  startConcentration: (spellName, spellId, castAt) => {
    mutate(character => ({
      ...character,
      concentration: {
        isConcentrating: true,
        spellName,
        spellId,
        castAt,
        startedAt: new Date().toISOString(),
      },
    }));
  },

  stopConcentration: () => {
    mutate(character => ({
      ...character,
      concentration: {
        isConcentrating: false,
        spellName: undefined,
        spellId: undefined,
        castAt: undefined,
        startedAt: undefined,
      },
      // Auto-dismiss concentration summons
      summons: (character.summons || []).filter(s => !s.requiresConcentration),
    }));
  },

  // Conditions and diseases management
  addCondition: (
    conditionName,
    source,
    description,
    count = 1,
    notes,
    icon,
    kind
  ) => {
    mutate(character => {
      const newCondition: ActiveCondition = {
        id: `${conditionName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`,
        name: conditionName,
        source,
        description,
        stackable: conditionName.toLowerCase() === 'exhaustion',
        count,
        appliedAt: new Date().toISOString(),
        notes,
        ...(isConditionIconName(icon) ? { icon } : {}),
        ...(kind ? { kind } : {}),
      };

      return {
        ...character,
        conditionsAndDiseases: {
          ...character.conditionsAndDiseases,
          activeConditions: [
            ...character.conditionsAndDiseases.activeConditions,
            newCondition,
          ],
        },
      };
    });
  },

  updateCondition: (conditionId, updates) => {
    mutate(character => {
      const updatedConditions =
        character.conditionsAndDiseases.activeConditions.map(condition =>
          condition.id === conditionId
            ? { ...condition, ...updates }
            : condition
        );

      return {
        ...character,
        conditionsAndDiseases: {
          ...character.conditionsAndDiseases,
          activeConditions: updatedConditions,
        },
      };
    });
  },

  removeCondition: conditionId => {
    mutate(character => {
      const filteredConditions =
        character.conditionsAndDiseases.activeConditions.filter(
          condition => condition.id !== conditionId
        );

      return {
        ...character,
        conditionsAndDiseases: {
          ...character.conditionsAndDiseases,
          activeConditions: filteredConditions,
        },
      };
    });
  },
});

const createDiseasesAndCleanupSlice: CharacterSlice<
  | 'addDisease'
  | 'updateDisease'
  | 'removeDisease'
  | 'setExhaustionVariant'
  | 'clearNonBuffConditions'
  | 'clearAllDiseases'
> = (set, get, mutate) => ({
  addDisease: (diseaseName, source, description, onsetTime, notes) => {
    mutate(character => {
      const newDisease: ActiveDisease = {
        id: `${diseaseName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`,
        name: diseaseName,
        source,
        description,
        onsetTime,
        appliedAt: new Date().toISOString(),
        notes,
      };

      return {
        ...character,
        conditionsAndDiseases: {
          ...character.conditionsAndDiseases,
          activeDiseases: [
            ...character.conditionsAndDiseases.activeDiseases,
            newDisease,
          ],
        },
      };
    });
  },

  updateDisease: (diseaseId, updates) => {
    mutate(character => {
      const updatedDiseases =
        character.conditionsAndDiseases.activeDiseases.map(disease =>
          disease.id === diseaseId ? { ...disease, ...updates } : disease
        );

      return {
        ...character,
        conditionsAndDiseases: {
          ...character.conditionsAndDiseases,
          activeDiseases: updatedDiseases,
        },
      };
    });
  },

  removeDisease: diseaseId => {
    mutate(character => {
      const filteredDiseases =
        character.conditionsAndDiseases.activeDiseases.filter(
          disease => disease.id !== diseaseId
        );

      return {
        ...character,
        conditionsAndDiseases: {
          ...character.conditionsAndDiseases,
          activeDiseases: filteredDiseases,
        },
      };
    });
  },

  setExhaustionVariant: variant => {
    mutate(character => ({
      ...character,
      conditionsAndDiseases: {
        ...character.conditionsAndDiseases,
        exhaustionVariant: variant,
      },
    }));
  },

  clearNonBuffConditions: () => {
    set(state => {
      const activeConditions =
        state.character.conditionsAndDiseases.activeConditions;
      if (!activeConditions.some(condition => condition.kind !== 'buff'))
        return {};
      return {
        character: {
          ...state.character,
          conditionsAndDiseases: {
            ...state.character.conditionsAndDiseases,
            activeConditions: activeConditions.filter(
              condition => condition.kind === 'buff'
            ),
          },
        },
        hasUnsavedChanges: true,
        saveStatus: 'saving',
      };
    });
  },

  clearAllDiseases: () => {
    set(state => {
      if (state.character.conditionsAndDiseases.activeDiseases.length === 0)
        return {};
      return {
        character: {
          ...state.character,
          conditionsAndDiseases: {
            ...state.character.conditionsAndDiseases,
            activeDiseases: [],
          },
        },
        hasUnsavedChanges: true,
        saveStatus: 'saving',
      };
    });
  },
});

type ConditionsSlice = CharacterSlice<
  | 'startConcentration'
  | 'stopConcentration'
  | 'addCondition'
  | 'updateCondition'
  | 'removeCondition'
  | 'addDisease'
  | 'updateDisease'
  | 'removeDisease'
  | 'setExhaustionVariant'
  | 'clearNonBuffConditions'
  | 'clearAllDiseases'
>;

export const createConditionsSlice: ConditionsSlice = (set, get, mutate) => ({
  ...createConcentrationAndConditionsSlice(set, get, mutate),
  ...createDiseasesAndCleanupSlice(set, get, mutate),
});
