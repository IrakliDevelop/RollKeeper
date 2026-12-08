// Extended feature actions of the character store.
import type { ExtendedFeature, TrackableTrait } from '@/types/character';
import { calculateTraitMaxUses } from '@/utils/calculations';
import { resolveSheetFavorites } from '@/utils/sheetFavorites';
import { generateId } from '@/store/character/migrate';
import type { CharacterSlice } from '@/store/character/types';

const createExtendedFeatureListSlice: CharacterSlice<
  'addExtendedFeature' | 'updateExtendedFeature' | 'deleteExtendedFeature'
> = (set, get, mutate) => ({
  addExtendedFeature: feature => {
    mutate(character => {
      const newFeature: ExtendedFeature = {
        ...feature,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // Also add as trackable trait
      const newTrackableTrait: TrackableTrait = {
        id: newFeature.id,
        name: newFeature.name,
        description: newFeature.description,
        maxUses: newFeature.maxUses,
        usedUses: newFeature.usedUses,
        restType: newFeature.restType,
        source: newFeature.sourceDetail || newFeature.source,
        scaleWithProficiency: newFeature.scaleWithProficiency,
        proficiencyMultiplier: newFeature.proficiencyMultiplier,
        createdAt: newFeature.createdAt,
        updatedAt: newFeature.updatedAt,
      };

      return {
        ...character,
        extendedFeatures: [...(character.extendedFeatures || []), newFeature],
        trackableTraits: [
          ...(character.trackableTraits || []),
          newTrackableTrait,
        ],
      };
    });
  },

  updateExtendedFeature: (id, updates) => {
    mutate(character => {
      const updatedFeatures = (character.extendedFeatures || []).map(feature =>
        feature.id === id
          ? {
              ...feature,
              ...updates,
              updatedAt: new Date().toISOString(),
            }
          : feature
      );

      // Also update corresponding trackable trait
      const updatedTraits = (character.trackableTraits || []).map(trait =>
        trait.id === id
          ? {
              ...trait,
              ...updates,
              source: updates.sourceDetail || updates.source || trait.source,
              updatedAt: new Date().toISOString(),
            }
          : trait
      );

      return {
        ...character,
        extendedFeatures: updatedFeatures,
        trackableTraits: updatedTraits,
      };
    });
  },

  deleteExtendedFeature: id => {
    mutate(character => ({
      ...character,
      extendedFeatures: (character.extendedFeatures || []).filter(
        feature => feature.id !== id
      ),
      trackableTraits: (character.trackableTraits || []).filter(
        trait => trait.id !== id
      ),
      favoriteFeatureIds: (character.favoriteFeatureIds || []).filter(
        fid => fid !== id
      ),
    }));
  },
});

const createExtendedFeatureUsesSlice: CharacterSlice<
  'useExtendedFeature' | 'resetExtendedFeatures' | 'reorderExtendedFeatures'
> = (set, get, mutate) => ({
  useExtendedFeature: id => {
    mutate(character => {
      const updatedFeatures = (character.extendedFeatures || []).map(feature =>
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

      // Also update corresponding trackable trait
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

      return {
        ...character,
        extendedFeatures: updatedFeatures,
        trackableTraits: updatedTraits,
      };
    });
  },

  resetExtendedFeatures: restType => {
    mutate(character => {
      const updatedFeatures = (character.extendedFeatures || []).map(feature =>
        feature.restType === restType || restType === 'long'
          ? {
              ...feature,
              usedUses: 0,
              updatedAt: new Date().toISOString(),
            }
          : feature
      );

      // Also update corresponding trackable traits
      const updatedTraits = (character.trackableTraits || []).map(trait =>
        trait.restType === restType || restType === 'long'
          ? {
              ...trait,
              usedUses: 0,
              updatedAt: new Date().toISOString(),
            }
          : trait
      );

      return {
        ...character,
        extendedFeatures: updatedFeatures,
        trackableTraits: updatedTraits,
      };
    });
  },

  reorderExtendedFeatures: (sourceId, targetId) => {
    mutate(character => {
      const current = character.extendedFeatures || [];
      const sourceIndex = current.findIndex(f => f.id === sourceId);
      const targetIndex = current.findIndex(f => f.id === targetId);
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex)
        return character;

      const reordered = [...current];
      const [movedFeature] = reordered.splice(sourceIndex, 1);
      reordered.splice(targetIndex, 0, movedFeature);
      const updatedAt = new Date().toISOString();
      const features = reordered.map((feature, index) =>
        feature.displayOrder === index
          ? feature
          : { ...feature, displayOrder: index, updatedAt }
      );

      return { ...character, extendedFeatures: features };
    });
  },
});

const createFeatureFavoritesSlice: CharacterSlice<
  | 'toggleFavoriteFeature'
  | 'setSheetFavorite'
  | 'migrateTraitsToExtendedFeatures'
> = (set, get, mutate) => ({
  toggleFavoriteFeature: id => {
    mutate(character => {
      const favorites = character.favoriteFeatureIds || [];
      const isFavorite = favorites.includes(id);
      return {
        ...character,
        favoriteFeatureIds: isFavorite
          ? favorites.filter(fid => fid !== id)
          : [...favorites, id],
      };
    });
  },

  setSheetFavorite: (kind, id, pinned) => {
    mutate(character => {
      const current = resolveSheetFavorites(character);
      const has = current.some(f => f.kind === kind && f.id === id);
      if (pinned === has) return character;
      const toggle = (ids: string[]) =>
        pinned ? [...ids, id] : ids.filter(existing => existing !== id);
      const next = pinned
        ? [...current, { kind, id }]
        : current.filter(f => !(f.kind === kind && f.id === id));
      const favoriteFeatureIds = character.favoriteFeatureIds ?? [];
      const favoriteSpells = character.spellbook?.favoriteSpells ?? [];
      return {
        ...character,
        sheetFavorites: next,
        ...(kind === 'feature'
          ? { favoriteFeatureIds: toggle(favoriteFeatureIds) }
          : {}),
        ...(kind === 'spell'
          ? {
              spellbook: {
                ...character.spellbook,
                favoriteSpells: toggle(favoriteSpells),
              },
            }
          : {}),
      };
    });
  },

  migrateTraitsToExtendedFeatures: () => {
    mutate(character => {
      const existingTraits = character.trackableTraits || [];
      const existingExtended = character.extendedFeatures || [];

      // Only migrate if there are traits and no extended features yet
      if (existingTraits.length === 0 || existingExtended.length > 0) {
        return character;
      }

      const migratedFeatures: ExtendedFeature[] = existingTraits.map(
        (trait, index) => ({
          ...trait,
          sourceType: 'other' as const,
          sourceDetail: trait.source || undefined,
          displayOrder: index,
          isPassive: trait.maxUses === 0,
        })
      );

      return {
        ...character,
        extendedFeatures: migratedFeatures,
      };
    });
  },
});

type ExtendedFeaturesSlice = CharacterSlice<
  | 'addExtendedFeature'
  | 'updateExtendedFeature'
  | 'deleteExtendedFeature'
  | 'useExtendedFeature'
  | 'resetExtendedFeatures'
  | 'reorderExtendedFeatures'
  | 'toggleFavoriteFeature'
  | 'setSheetFavorite'
  | 'migrateTraitsToExtendedFeatures'
>;

export const createExtendedFeaturesSlice: ExtendedFeaturesSlice = (
  set,
  get,
  mutate
) => ({
  ...createExtendedFeatureListSlice(set, get, mutate),
  ...createExtendedFeatureUsesSlice(set, get, mutate),
  ...createFeatureFavoritesSlice(set, get, mutate),
});
