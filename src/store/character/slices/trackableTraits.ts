// Trackable trait actions of the character store.
import { calculateTraitMaxUses } from '@/utils/calculations';
import type { CharacterSlice } from '@/store/character/types';

export const createTrackableTraitsSlice: CharacterSlice<
  'updateTrackableTrait' | 'useTrackableTrait'
> = (set, get, mutate) => ({
  updateTrackableTrait: (id, updates) => {
    mutate(character => {
      const updatedTraits = (character.trackableTraits || []).map(trait =>
        trait.id === id
          ? {
              ...trait,
              ...updates,
              updatedAt: new Date().toISOString(),
            }
          : trait
      );

      // Also update corresponding extended feature
      const updatedExtendedFeatures = (character.extendedFeatures || []).map(
        feature =>
          feature.id === id
            ? {
                ...feature,
                ...updates,
                sourceDetail: updates.source || feature.sourceDetail,
                isPassive:
                  (updates.maxUses !== undefined
                    ? updates.maxUses
                    : feature.maxUses) === 0,
                updatedAt: new Date().toISOString(),
              }
            : feature
      );

      return {
        ...character,
        trackableTraits: updatedTraits,
        extendedFeatures: updatedExtendedFeatures,
      };
    });
  },

  useTrackableTrait: id => {
    mutate(character => {
      const updatedTraits = (character.trackableTraits || []).map(trait =>
        trait.id === id
          ? {
              ...trait,
              usedUses: Math.min(
                trait.usedUses + 1,
                calculateTraitMaxUses(trait, character.level)
              ),
              updatedAt: new Date().toISOString(),
            }
          : trait
      );

      // Also update corresponding extended feature
      const updatedExtendedFeatures = (character.extendedFeatures || []).map(
        feature =>
          feature.id === id
            ? {
                ...feature,
                usedUses: Math.min(
                  feature.usedUses + 1,
                  calculateTraitMaxUses(feature, character.level)
                ),
                updatedAt: new Date().toISOString(),
              }
            : feature
      );

      return {
        ...character,
        trackableTraits: updatedTraits,
        extendedFeatures: updatedExtendedFeatures,
      };
    });
  },
});
