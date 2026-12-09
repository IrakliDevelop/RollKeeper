// Rules for changing a character's primary class and total level.
import type { ClassInfo, MulticlassInfo } from '@/types/character';
import { getXPForLevel } from '@/utils/calculations';
import { calculateHitDicePools, migrateToMulticlass } from '@/utils/multiclass';
import {
  spellSlotsPreservingUsed,
  pactMagicPreservingUsed,
  withSlotsPreservingUsed,
  type ClassRule,
} from '@/domain/character/classRecalc';

const MIN_LEVEL = 1;
const MAX_LEVEL = 20;

/**
 * Sets the primary (first) class, or adds it when the character has none.
 * The class level stays; spell slots and pact magic are recomputed with spent
 * slots kept. Hit dice pools and total level are left as they are.
 */
export const updateClass: ClassRule<{ classInfo: ClassInfo }> = (
  character,
  { classInfo }
) => {
  const migrated = migrateToMulticlass(character);
  const classes = [...(migrated.classes || [])];
  if (classes.length === 0) {
    classes.push({
      className: classInfo.name,
      level: migrated.level || 1,
      isCustom: classInfo.isCustom,
      spellcaster: classInfo.spellcaster,
      hitDie: classInfo.hitDie,
    });
  } else {
    classes[0] = {
      ...classes[0],
      className: classInfo.name,
      isCustom: classInfo.isCustom,
      spellcaster: classInfo.spellcaster,
      hitDie: classInfo.hitDie,
    };
  }

  return withSlotsPreservingUsed(character, {
    ...migrated,
    classes,
    class: classInfo, // Kept for backwards compatibility
  });
};

/**
 * The class list after setting the total level to `level`: a single class
 * takes the level directly; a multiclass character moves the difference onto
 * its highest-level class (the first one on a tie), never below level 1.
 */
function classesAtTotalLevel(
  classes: MulticlassInfo[],
  level: number
): MulticlassInfo[] {
  const updated = [...classes];
  if (updated.length === 1) {
    updated[0] = { ...updated[0], level };
    return updated;
  }
  if (updated.length === 0) return updated;

  const currentTotal = updated.reduce((sum, cls) => sum + cls.level, 0);
  const levelDifference = level - currentTotal;
  if (levelDifference === 0) return updated;

  const primaryIndex = updated.reduce(
    (maxIndex, cls, index) =>
      cls.level > updated[maxIndex].level ? index : maxIndex,
    0
  );
  updated[primaryIndex] = {
    ...updated[primaryIndex],
    level: Math.max(1, updated[primaryIndex].level + levelDifference),
  };
  return updated;
}

/**
 * Sets the total level, clamped to 1..20. `totalLevel` and `level` take the
 * clamped value even when a class could not drop far enough to reach it. Hit
 * dice pools, spell slots and pact magic are recomputed with spent ones kept;
 * XP rises to the new level's minimum if it was below it.
 */
export const updateLevel: ClassRule<{ level: number }> = (
  character,
  { level }
) => {
  const clampedLevel = Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, level));
  const migrated = migrateToMulticlass(character);
  const classes = classesAtTotalLevel(migrated.classes || [], clampedLevel);

  const updated = {
    ...migrated,
    classes,
    totalLevel: clampedLevel,
    level: clampedLevel, // Kept for backwards compatibility
    hitDicePools: calculateHitDicePools(classes, migrated.hitDicePools),
  };

  const minXPForLevel = getXPForLevel(clampedLevel);
  const currentXP = character.experience || 0;

  return {
    ...updated,
    experience: currentXP < minXPForLevel ? minXPForLevel : currentXP,
    spellSlots: spellSlotsPreservingUsed(character, updated),
    pactMagic: pactMagicPreservingUsed(character, updated),
  };
};
