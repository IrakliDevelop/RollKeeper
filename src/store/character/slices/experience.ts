// XP actions of the character store.
import { planDmXpAward } from '@/store/characterActionResults';
import type { CharacterSlice } from '@/store/character/types';

export const createExperienceSlice: CharacterSlice<
  'addExperience' | 'setExperience' | 'applyDmXpAward'
> = (set, get, mutate) => ({
  addExperience: xpToAdd => {
    mutate(character => ({
      ...character,
      experience: Math.max(0, character.experience + xpToAdd),
    }));
  },

  setExperience: newXP => {
    mutate(character => ({
      ...character,
      experience: Math.max(0, newXP),
    }));
  },

  applyDmXpAward: award => {
    const { character } = get();
    const plan = planDmXpAward(character, award);
    if (plan.status === 'duplicate') {
      return { status: 'duplicate' as const, becamePending: false };
    }
    const applied = character.appliedDmXpAwardIds ?? [];
    mutate(current => ({
      ...current,
      experience: plan.newXP,
      appliedDmXpAwardIds: [...applied, award.id].slice(-150),
    }));
    return {
      status: 'applied' as const,
      becamePending: plan.becamePending,
    };
  },
});
