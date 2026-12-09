// Hit point, death save and HP animation actions of the character store.
import {
  getDeathSavesAfterDamage,
  applyDamage,
  applyHealing,
  addTemporaryHP,
  makeDeathSave,
  resetDeathSaves,
  calculateMaxHP,
  getClassHitDie,
} from '@/utils/hpCalculations';
import type { CharacterSlice } from '@/store/character/types';

const createHitPointValuesSlice: CharacterSlice<
  | 'setCurrentHitPoints'
  | 'updateHitPoints'
  | 'applyDamageToCharacter'
  | 'applyHealingToCharacter'
  | 'addTemporaryHPToCharacter'
  | 'makeDeathSavingThrow'
  | 'resetDeathSavingThrows'
> = (set, get, mutate) => ({
  setCurrentHitPoints: value => {
    if (!Number.isFinite(value)) return;
    mutate(character => {
      const hp = character.hitPoints;
      const current = Math.max(0, Math.min(hp.max, value));
      if (current === hp.current) return character;
      const deathSaves =
        current < hp.current
          ? getDeathSavesAfterDamage(
              hp.deathSaves,
              hp.current,
              hp.current - current,
              hp.max
            )
          : hp.current === 0
            ? undefined
            : hp.deathSaves;
      return {
        ...character,
        hitPoints: { ...hp, current, deathSaves },
      };
    });
  },

  updateHitPoints: updates => {
    mutate(character => ({
      ...character,
      hitPoints: {
        ...character.hitPoints,
        ...updates,
      },
    }));
  },

  applyDamageToCharacter: damage => {
    const state = get();
    const newHitPoints = applyDamage(state.character.hitPoints, damage);

    set({
      character: {
        ...state.character,
        hitPoints: newHitPoints,
      },
      hasUnsavedChanges: true,
      saveStatus: 'saving',
    });
  },

  applyHealingToCharacter: healing => {
    mutate(character => ({
      ...character,
      hitPoints: applyHealing(character.hitPoints, healing),
    }));
  },

  addTemporaryHPToCharacter: tempHP => {
    mutate(character => ({
      ...character,
      hitPoints: addTemporaryHP(character.hitPoints, tempHP),
    }));
  },

  makeDeathSavingThrow: (isSuccess, isCritical = false) => {
    const state = get();
    const newHitPoints = makeDeathSave(
      state.character.hitPoints,
      isSuccess,
      isCritical
    );

    set({
      character: {
        ...state.character,
        hitPoints: newHitPoints,
      },
      hasUnsavedChanges: true,
      saveStatus: 'saving',
    });
  },

  resetDeathSavingThrows: () => {
    mutate(character => ({
      ...character,
      hitPoints: resetDeathSaves(character.hitPoints),
    }));
  },
});

const createHitPointAnimationAndMaxSlice: CharacterSlice<
  | 'clearDeathAnimation'
  | 'clearLevelUpAnimation'
  | 'triggerDeathAnimation'
  | 'triggerLevelUpAnimation'
  | 'toggleHPCalculationMode'
  | 'recalculateMaxHP'
> = (set, get, mutate) => ({
  clearDeathAnimation: () => {
    set({ showDeathAnimation: false });
  },

  clearLevelUpAnimation: () => {
    set({ showLevelUpAnimation: false });
  },

  triggerDeathAnimation: () => {
    set({ showDeathAnimation: true });
    setTimeout(() => {
      set({ showDeathAnimation: false });
    }, 8500);
  },

  triggerLevelUpAnimation: level => {
    set({ showLevelUpAnimation: true, levelUpAnimationLevel: level });
    setTimeout(() => {
      set({ showLevelUpAnimation: false });
    }, 6000);
  },

  toggleHPCalculationMode: () => {
    mutate(character => {
      const newMode =
        character.hitPoints.calculationMode === 'auto' ? 'manual' : 'auto';
      let newMaxHP = character.hitPoints.max;

      // If switching to auto mode, recalculate max HP
      if (newMode === 'auto') {
        const hitDie = getClassHitDie(
          character.class.name,
          character.class.hitDie
        );
        newMaxHP = calculateMaxHP(
          { ...character.class, hitDie },
          character.level,
          character.abilities.constitution
        );
      }

      return {
        ...character,
        hitPoints: {
          ...character.hitPoints,
          calculationMode: newMode,
          max: newMaxHP,
          manualMaxOverride:
            newMode === 'manual' ? character.hitPoints.max : undefined,
        },
      };
    });
  },

  recalculateMaxHP: () => {
    mutate(character => {
      if (character.hitPoints.calculationMode === 'manual') {
        return character; // Don't recalculate in manual mode
      }

      const hitDie = getClassHitDie(
        character.class.name,
        character.class.hitDie
      );
      const newMaxHP = calculateMaxHP(
        { ...character.class, hitDie },
        character.level,
        character.abilities.constitution
      );

      // No-op guard: recalculation runs unconditionally on every
      // sheet mount, so when the recalculated max matches the current
      // max, return the untouched character. Otherwise
      // `withCanonicalMutation` sees a fresh (but content-identical)
      // character object on every mount and mints a revision bump with
      // zero real change, which degrades every revision-comparison site
      // (roster merge, cross-tab apply, server 409 gate).
      if (newMaxHP === character.hitPoints.max) {
        return character;
      }

      return {
        ...character,
        hitPoints: {
          ...character.hitPoints,
          max: newMaxHP,
        },
      };
    });
  },
});

type HitPointsSlice = CharacterSlice<
  | 'setCurrentHitPoints'
  | 'updateHitPoints'
  | 'applyDamageToCharacter'
  | 'applyHealingToCharacter'
  | 'addTemporaryHPToCharacter'
  | 'makeDeathSavingThrow'
  | 'resetDeathSavingThrows'
  | 'clearDeathAnimation'
  | 'clearLevelUpAnimation'
  | 'triggerDeathAnimation'
  | 'triggerLevelUpAnimation'
  | 'toggleHPCalculationMode'
  | 'recalculateMaxHP'
>;

export const createHitPointsSlice: HitPointsSlice = (set, get, mutate) => ({
  ...createHitPointValuesSlice(set, get, mutate),
  ...createHitPointAnimationAndMaxSlice(set, get, mutate),
});
