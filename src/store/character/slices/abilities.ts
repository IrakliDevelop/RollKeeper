// Generic update, ability score, skill and saving throw actions of the
// character store.
import { calculateModifier } from '@/utils/calculations';
import type { CharacterSlice } from '@/store/character/types';

export const createAbilitiesSlice: CharacterSlice<
  | 'updateCharacter'
  | 'updateAbilityScore'
  | 'updateSkillProficiency'
  | 'updateSkillExpertise'
  | 'toggleSkillBonusAbility'
  | 'updateSavingThrowProficiency'
  | 'toggleJackOfAllTrades'
> = (set, get, mutate) => ({
  updateCharacter: updates => {
    mutate(character => ({ ...character, ...updates }));
  },

  updateAbilityScore: (ability, value) => {
    mutate(character => {
      const newAbilities = {
        ...character.abilities,
        [ability]: Math.max(1, Math.min(30, value)),
      };

      // Auto-update initiative if it's not overridden and dexterity changed
      let initiative = character.initiative;
      if (ability === 'dexterity' && !initiative.isOverridden) {
        initiative = {
          ...initiative,
          value: calculateModifier(newAbilities.dexterity),
        };
      }

      return {
        ...character,
        abilities: newAbilities,
        initiative,
      };
    });
  },

  updateSkillProficiency: (skill, proficient) => {
    mutate(character => ({
      ...character,
      skills: {
        ...character.skills,
        [skill]: {
          ...character.skills[skill],
          proficient,
        },
      },
    }));
  },

  updateSkillExpertise: (skill, expertise) => {
    mutate(character => ({
      ...character,
      skills: {
        ...character.skills,
        [skill]: {
          ...character.skills[skill],
          expertise,
        },
      },
    }));
  },

  toggleSkillBonusAbility: (skill, ability) => {
    mutate(character => {
      const current = character.skills[skill].bonusAbilities || [];
      const exists = current.includes(ability);
      const bonusAbilities = exists
        ? current.filter(a => a !== ability)
        : [...current, ability];
      return {
        ...character,
        skills: {
          ...character.skills,
          [skill]: {
            ...character.skills[skill],
            bonusAbilities:
              bonusAbilities.length > 0 ? bonusAbilities : undefined,
          },
        },
      };
    });
  },

  updateSavingThrowProficiency: (ability, proficient) => {
    mutate(character => ({
      ...character,
      savingThrows: {
        ...character.savingThrows,
        [ability]: {
          ...character.savingThrows[ability],
          proficient,
        },
      },
    }));
  },

  // Class Features actions
  toggleJackOfAllTrades: () => {
    mutate(character => ({
      ...character,
      jackOfAllTrades: !character.jackOfAllTrades,
    }));
  },
});
