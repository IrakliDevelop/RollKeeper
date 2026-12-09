// Multiclass actions of the character store.
import type { ClassInfo } from '@/types/character';
import {
  calculateCharacterSpellSlots,
  calculateCharacterPactMagic,
  getCharacterTotalLevel,
  updateSpellSlotsPreservingUsed,
} from '@/utils/calculations';
import { migrateToMulticlass, calculateHitDicePools } from '@/utils/multiclass';
import type { CharacterSlice } from '@/store/character/types';

const createAddClassLevelSlice: CharacterSlice<'addClassLevel'> = (
  set,
  get,
  mutate
) => ({
  addClassLevel: (
    className,
    isCustom = false,
    spellcaster = 'none',
    hitDie = 8,
    subclass
  ) => {
    mutate(character => {
      // Ensure character has multiclass structure
      const migratedCharacter = migrateToMulticlass(character);
      const classes = [...(migratedCharacter.classes || [])];

      // Find existing class or create new one
      const existingClassIndex = classes.findIndex(
        cls => cls.className === className
      );

      if (existingClassIndex >= 0) {
        // Level up existing class
        classes[existingClassIndex] = {
          ...classes[existingClassIndex],
          level: classes[existingClassIndex].level + 1,
          subclass: subclass || classes[existingClassIndex].subclass,
        };
      } else {
        // Add new class
        classes.push({
          className,
          level: 1,
          isCustom,
          spellcaster,
          hitDie,
          subclass,
        });
      }

      const totalLevel = classes.reduce((sum, cls) => sum + cls.level, 0);

      // Update backwards compatibility fields
      const primaryClass = classes.reduce((primary, current) =>
        current.level > primary.level ? current : primary
      );

      const compatibilityClass: ClassInfo = {
        name: primaryClass.className,
        isCustom: primaryClass.isCustom,
        spellcaster: primaryClass.spellcaster,
        hitDie: primaryClass.hitDie,
      };

      // Recalculate hit dice pools
      const hitDicePools = calculateHitDicePools(
        classes,
        migratedCharacter.hitDicePools
      );

      const updatedCharacter = {
        ...migratedCharacter,
        classes,
        totalLevel,
        hitDicePools,
        class: compatibilityClass,
        level: totalLevel,
      };

      // Recalculate spell slots and pact magic
      const newSpellSlots = calculateCharacterSpellSlots(updatedCharacter);
      const preservedSpellSlots = updateSpellSlotsPreservingUsed(
        newSpellSlots,
        character.spellSlots
      );

      const pactMagic = calculateCharacterPactMagic(updatedCharacter);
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

const createRemoveClassLevelSlice: CharacterSlice<'removeClassLevel'> = (
  set,
  get,
  mutate
) => ({
  removeClassLevel: className => {
    mutate(character => {
      const migratedCharacter = migrateToMulticlass(character);
      const classes = [...(migratedCharacter.classes || [])];

      const classIndex = classes.findIndex(cls => cls.className === className);
      if (classIndex === -1) {
        return character; // Class not found
      }

      if (classes[classIndex].level > 1) {
        // Reduce level by 1
        classes[classIndex] = {
          ...classes[classIndex],
          level: classes[classIndex].level - 1,
        };
      } else {
        // Remove class entirely
        classes.splice(classIndex, 1);
      }

      // If no classes left, this shouldn't happen but handle gracefully
      if (classes.length === 0) {
        return character;
      }

      const totalLevel = classes.reduce((sum, cls) => sum + cls.level, 0);

      // Update backwards compatibility fields
      const primaryClass = classes.reduce((primary, current) =>
        current.level > primary.level ? current : primary
      );

      const compatibilityClass: ClassInfo = {
        name: primaryClass.className,
        isCustom: primaryClass.isCustom,
        spellcaster: primaryClass.spellcaster,
        hitDie: primaryClass.hitDie,
      };

      // Recalculate hit dice pools
      const hitDicePools = calculateHitDicePools(
        classes,
        migratedCharacter.hitDicePools
      );

      const updatedCharacter = {
        ...migratedCharacter,
        classes,
        totalLevel,
        hitDicePools,
        class: compatibilityClass,
        level: totalLevel,
      };

      // Recalculate spell slots and pact magic
      const newSpellSlots = calculateCharacterSpellSlots(updatedCharacter);
      const preservedSpellSlots = updateSpellSlotsPreservingUsed(
        newSpellSlots,
        character.spellSlots
      );

      const pactMagic = calculateCharacterPactMagic(updatedCharacter);

      return {
        ...updatedCharacter,
        spellSlots: preservedSpellSlots,
        pactMagic,
      };
    });
  },
});

const createUpdateClassLevelSlice: CharacterSlice<'updateClassLevel'> = (
  set,
  get,
  mutate
) => ({
  updateClassLevel: (className, newLevel) => {
    mutate(character => {
      const migratedCharacter = migrateToMulticlass(character);
      const classes = [...(migratedCharacter.classes || [])];

      const classIndex = classes.findIndex(cls => cls.className === className);
      if (classIndex === -1) {
        return character; // Class not found
      }

      const clampedLevel = Math.max(1, Math.min(20, newLevel));
      classes[classIndex] = {
        ...classes[classIndex],
        level: clampedLevel,
      };

      const totalLevel = classes.reduce((sum, cls) => sum + cls.level, 0);

      // Update backwards compatibility fields
      const primaryClass = classes.reduce((primary, current) =>
        current.level > primary.level ? current : primary
      );

      const compatibilityClass: ClassInfo = {
        name: primaryClass.className,
        isCustom: primaryClass.isCustom,
        spellcaster: primaryClass.spellcaster,
        hitDie: primaryClass.hitDie,
      };

      // Recalculate hit dice pools
      const hitDicePools = calculateHitDicePools(
        classes,
        migratedCharacter.hitDicePools
      );

      const updatedCharacter = {
        ...migratedCharacter,
        classes,
        totalLevel,
        hitDicePools,
        class: compatibilityClass,
        level: totalLevel,
      };

      // Recalculate spell slots and pact magic
      const newSpellSlots = calculateCharacterSpellSlots(updatedCharacter);
      const preservedSpellSlots = updateSpellSlotsPreservingUsed(
        newSpellSlots,
        character.spellSlots
      );

      const pactMagic = calculateCharacterPactMagic(updatedCharacter);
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

const createClassQueriesSlice: CharacterSlice<
  'isMulticlassed' | 'getClassDisplayString'
> = (set, get) => ({
  isMulticlassed: () => {
    const { character } = get();
    return (character.classes?.length || 0) > 1;
  },

  getClassDisplayString: () => {
    const { character } = get();

    if (!character.classes || character.classes.length === 0) {
      // Fallback to single class format
      return `${character.class?.name || 'Unknown'} ${character.level || 1}`;
    }

    if (character.classes.length === 1) {
      const cls = character.classes[0];
      return `${cls.className} ${cls.level}`;
    }

    // Sort classes by level (descending) for display
    const sortedClasses = [...character.classes].sort(
      (a, b) => b.level - a.level
    );
    const classStrings = sortedClasses.map(
      cls => `${cls.className} ${cls.level}`
    );
    const totalLevel = getCharacterTotalLevel(character);

    return `${classStrings.join(' / ')} (Level ${totalLevel})`;
  },
});

type MulticlassSlice = CharacterSlice<
  | 'addClassLevel'
  | 'removeClassLevel'
  | 'updateClassLevel'
  | 'isMulticlassed'
  | 'getClassDisplayString'
>;

export const createMulticlassSlice: MulticlassSlice = (set, get, mutate) => ({
  ...createAddClassLevelSlice(set, get, mutate),
  ...createRemoveClassLevelSlice(set, get, mutate),
  ...createUpdateClassLevelSlice(set, get, mutate),
  ...createClassQueriesSlice(set, get, mutate),
});
