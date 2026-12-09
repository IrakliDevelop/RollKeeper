// Shared steps of the class and level rules: what has to be recomputed after a
// character's class list changes. Pure; the input characters are never mutated.
import type {
  CharacterState,
  ClassInfo,
  MulticlassInfo,
  PactMagic,
  SpellSlots,
} from '@/types/character';
import {
  calculateCharacterPactMagic,
  calculateCharacterSpellSlots,
  updateSpellSlotsPreservingUsed,
} from '@/utils/calculations';
import { calculateHitDicePools } from '@/utils/multiclass';
import type { RuleEnv } from '@/domain/character/env';

/**
 * The shape every class and level rule shares. None of them reads the clock or
 * makes ids, so the implementations leave `env` out; the type still lets the
 * store pass one, like it does for every other rule.
 */
export type ClassRule<Args> = (
  character: CharacterState,
  args: Args,
  env: RuleEnv
) => CharacterState;

/** Spell slots for `updated`, keeping the slots `previous` had spent (capped at the new max). */
export function spellSlotsPreservingUsed(
  previous: CharacterState,
  updated: CharacterState
): SpellSlots {
  return updateSpellSlotsPreservingUsed(
    calculateCharacterSpellSlots(updated),
    previous.spellSlots
  );
}

/** Pact magic for `updated`, keeping the slots `previous` had spent (capped at the new max). */
export function pactMagicPreservingUsed(
  previous: CharacterState,
  updated: CharacterState
): PactMagic | undefined {
  const pactMagic = calculateCharacterPactMagic(updated);
  if (!previous.pactMagic || !pactMagic) return pactMagic;
  return {
    ...pactMagic,
    slots: {
      ...pactMagic.slots,
      used: Math.min(previous.pactMagic.slots.used, pactMagic.slots.max),
    },
  };
}

/** `updated` with its spell slots and pact magic recomputed, spent slots kept. */
export function withSlotsPreservingUsed(
  previous: CharacterState,
  updated: CharacterState
): CharacterState {
  return {
    ...updated,
    spellSlots: spellSlotsPreservingUsed(previous, updated),
    pactMagic: pactMagicPreservingUsed(previous, updated),
  };
}

/** The highest-level class; the first one wins a tie. `classes` must not be empty. */
function primaryClassOf(classes: MulticlassInfo[]): MulticlassInfo {
  return classes.reduce((primary, current) =>
    current.level > primary.level ? current : primary
  );
}

/**
 * `migrated` with a new class list and the fields derived from it: total
 * level, hit dice pools (spent dice kept, capped) and the single-class
 * `class` / `level` fields kept for backwards compatibility. `classes` must
 * not be empty.
 */
export function withClassList(
  migrated: CharacterState,
  classes: MulticlassInfo[]
): CharacterState {
  const totalLevel = classes.reduce((sum, cls) => sum + cls.level, 0);
  const primaryClass = primaryClassOf(classes);
  const compatibilityClass: ClassInfo = {
    name: primaryClass.className,
    isCustom: primaryClass.isCustom,
    spellcaster: primaryClass.spellcaster,
    hitDie: primaryClass.hitDie,
  };

  return {
    ...migrated,
    classes,
    totalLevel,
    hitDicePools: calculateHitDicePools(classes, migrated.hitDicePools),
    class: compatibilityClass,
    level: totalLevel,
  };
}
