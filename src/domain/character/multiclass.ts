// Rules for adding, removing and setting the levels of a multiclass
// character's classes, and read-only queries on its class list.
import type { CharacterState, MulticlassInfo } from '@/types/character';
import {
  calculateCharacterPactMagic,
  getCharacterTotalLevel,
} from '@/utils/calculations';
import { migrateToMulticlass } from '@/utils/multiclass';
import {
  spellSlotsPreservingUsed,
  withClassList,
  withSlotsPreservingUsed,
  type ClassRule,
} from '@/domain/character/classRecalc';

const MIN_LEVEL = 1;
const MAX_LEVEL = 20;

interface AddClassLevelArgs {
  className: string;
  isCustom: boolean;
  spellcaster: MulticlassInfo['spellcaster'];
  hitDie: number;
  subclass?: string;
}

/**
 * Levels up the named class, or adds it at level 1. A given subclass replaces
 * the class's current one; an empty one keeps it. Total level, hit dice pools,
 * the backwards-compatible `class` / `level`, spell slots and pact magic are
 * recomputed with spent slots and dice kept.
 */
export const addClassLevel: ClassRule<AddClassLevelArgs> = (
  character,
  { className, isCustom, spellcaster, hitDie, subclass }
) => {
  const migrated = migrateToMulticlass(character);
  const classes = [...(migrated.classes || [])];
  const index = classes.findIndex(cls => cls.className === className);

  if (index >= 0) {
    classes[index] = {
      ...classes[index],
      level: classes[index].level + 1,
      subclass: subclass || classes[index].subclass,
    };
  } else {
    classes.push({
      className,
      level: 1,
      isCustom,
      spellcaster,
      hitDie,
      subclass,
    });
  }

  return withSlotsPreservingUsed(character, withClassList(migrated, classes));
};

/**
 * Takes a level off the named class, dropping the class at level 1. Returns
 * the character unchanged when the class is missing or it is the last level
 * of the only class. Unlike the other rules, pact magic is recomputed fresh:
 * spent pact slots are not kept.
 */
export const removeClassLevel: ClassRule<{ className: string }> = (
  character,
  { className }
) => {
  const migrated = migrateToMulticlass(character);
  const classes = [...(migrated.classes || [])];
  const index = classes.findIndex(cls => cls.className === className);
  if (index === -1) return character;

  if (classes[index].level > 1) {
    classes[index] = { ...classes[index], level: classes[index].level - 1 };
  } else {
    classes.splice(index, 1);
  }
  if (classes.length === 0) return character;

  const updated = withClassList(migrated, classes);
  return {
    ...updated,
    spellSlots: spellSlotsPreservingUsed(character, updated),
    pactMagic: calculateCharacterPactMagic(updated),
  };
};

/**
 * Sets the named class's level, clamped to 1..20, and recomputes what
 * `addClassLevel` does. Returns the character unchanged when the class is
 * missing.
 */
export const updateClassLevel: ClassRule<{
  className: string;
  newLevel: number;
}> = (character, { className, newLevel }) => {
  const migrated = migrateToMulticlass(character);
  const classes = [...(migrated.classes || [])];
  const index = classes.findIndex(cls => cls.className === className);
  if (index === -1) return character;

  classes[index] = {
    ...classes[index],
    level: Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, newLevel)),
  };

  return withSlotsPreservingUsed(character, withClassList(migrated, classes));
};

/** Whether the character has more than one class. */
export function isMulticlassed(character: CharacterState): boolean {
  return (character.classes?.length || 0) > 1;
}

/** "Wizard 5", or "Fighter 3 / Wizard 2 (Level 5)" for a multiclass character. */
export function getClassDisplayString(character: CharacterState): string {
  if (!character.classes || character.classes.length === 0) {
    return `${character.class?.name || 'Unknown'} ${character.level || 1}`;
  }

  if (character.classes.length === 1) {
    const cls = character.classes[0];
    return `${cls.className} ${cls.level}`;
  }

  // Highest level first
  const sortedClasses = [...character.classes].sort(
    (a, b) => b.level - a.level
  );
  const classStrings = sortedClasses.map(
    cls => `${cls.className} ${cls.level}`
  );
  const totalLevel = getCharacterTotalLevel(character);

  return `${classStrings.join(' / ')} (Level ${totalLevel})`;
}
