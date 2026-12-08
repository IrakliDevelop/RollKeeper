// Class and level actions of the character store.
import {
  calculateCharacterSpellSlots,
  calculateCharacterPactMagic,
  updateSpellSlotsPreservingUsed,
  getXPForLevel,
} from '@/utils/calculations';
import { migrateToMulticlass, calculateHitDicePools } from '@/utils/multiclass';
import type { CharacterSlice } from '@/store/character/types';

const createUpdateClassSlice: CharacterSlice<'updateClass'> = (
  set,
  get,
  mutate
) => ({
  updateClass: classInfo => {
    mutate(character => {
      // Ensure character has multiclass structure
      const migratedCharacter = migrateToMulticlass(character);

      // Update the primary class (first class or create new one)
      const updatedClasses = [...(migratedCharacter.classes || [])];
      if (updatedClasses.length === 0) {
        updatedClasses.push({
          className: classInfo.name,
          level: migratedCharacter.level || 1,
          isCustom: classInfo.isCustom,
          spellcaster: classInfo.spellcaster,
          hitDie: classInfo.hitDie,
        });
      } else {
        // Update the first (primary) class
        updatedClasses[0] = {
          ...updatedClasses[0],
          className: classInfo.name,
          isCustom: classInfo.isCustom,
          spellcaster: classInfo.spellcaster,
          hitDie: classInfo.hitDie,
        };
      }

      const updatedCharacter = {
        ...migratedCharacter,
        classes: updatedClasses,
        class: classInfo, // Keep for backwards compatibility
      };

      // Recalculate spell slots and pact magic using multiclass-aware functions
      const newSpellSlots = calculateCharacterSpellSlots(updatedCharacter);
      const preservedSpellSlots = updateSpellSlotsPreservingUsed(
        newSpellSlots,
        character.spellSlots
      );

      const pactMagic = calculateCharacterPactMagic(updatedCharacter);
      // Preserve existing pact magic used slots if possible
      if (character.pactMagic && pactMagic) {
        pactMagic.slots.used = Math.min(
          character.pactMagic.slots.used,
          pactMagic.slots.max
        );
      }

      return {
        ...updatedCharacter,
        spellSlots: preservedSpellSlots,
        pactMagic,
      };
    });
  },
});

const createUpdateLevelSlice: CharacterSlice<'updateLevel'> = (
  set,
  get,
  mutate
) => ({
  updateLevel: level => {
    const clampedLevel = Math.max(1, Math.min(20, level));

    mutate(character => {
      // Ensure character has multiclass structure
      const migratedCharacter = migrateToMulticlass(character);

      // For single class characters, update the primary class level
      // For multiclass characters, this updates the total level by adjusting the primary class
      const updatedClasses = [...(migratedCharacter.classes || [])];
      if (updatedClasses.length === 1) {
        // Single class: update the class level directly
        updatedClasses[0] = {
          ...updatedClasses[0],
          level: clampedLevel,
        };
      } else if (updatedClasses.length > 1) {
        // Multiclass: adjust the primary (highest level) class to reach the target total level
        const currentTotal = updatedClasses.reduce(
          (sum, cls) => sum + cls.level,
          0
        );
        const levelDifference = clampedLevel - currentTotal;

        if (levelDifference !== 0) {
          // Find the primary class (highest level)
          const primaryIndex = updatedClasses.reduce(
            (maxIndex, cls, index) =>
              cls.level > updatedClasses[maxIndex].level ? index : maxIndex,
            0
          );

          const newPrimaryLevel = Math.max(
            1,
            updatedClasses[primaryIndex].level + levelDifference
          );
          updatedClasses[primaryIndex] = {
            ...updatedClasses[primaryIndex],
            level: newPrimaryLevel,
          };
        }
      }

      // Recalculate hit dice pools
      const hitDicePools = calculateHitDicePools(
        updatedClasses,
        migratedCharacter.hitDicePools
      );

      const updatedCharacter = {
        ...migratedCharacter,
        classes: updatedClasses,
        totalLevel: clampedLevel,
        level: clampedLevel, // Keep for backwards compatibility
        hitDicePools,
      };

      // Recalculate spell slots and pact magic using multiclass-aware functions
      const newSpellSlots = calculateCharacterSpellSlots(updatedCharacter);
      const preservedSpellSlots = updateSpellSlotsPreservingUsed(
        newSpellSlots,
        character.spellSlots
      );

      const pactMagic = calculateCharacterPactMagic(updatedCharacter);
      // Preserve existing pact magic used slots if possible
      if (character.pactMagic && pactMagic) {
        pactMagic.slots.used = Math.min(
          character.pactMagic.slots.used,
          pactMagic.slots.max
        );
      }

      // Update XP to minimum for the new level (only if current XP is less than required)
      const minXPForLevel = getXPForLevel(clampedLevel);
      const currentXP = character.experience || 0;
      const newXP = currentXP < minXPForLevel ? minXPForLevel : currentXP;

      return {
        ...updatedCharacter,
        experience: newXP,
        spellSlots: preservedSpellSlots,
        pactMagic,
      };
    });
  },
});

type ClassLevelSlice = CharacterSlice<'updateClass' | 'updateLevel'>;

export const createClassLevelSlice: ClassLevelSlice = (set, get, mutate) => ({
  ...createUpdateClassSlice(set, get, mutate),
  ...createUpdateLevelSlice(set, get, mutate),
});
