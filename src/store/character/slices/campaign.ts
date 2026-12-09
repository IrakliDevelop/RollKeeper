// Campaign tracking, party sharing and character background actions of the
// character store.
import type { CharacterSlice } from '@/store/character/types';

export const createCampaignSlice: CharacterSlice<
  | 'updateDaysSpent'
  | 'incrementDaysSpent'
  | 'toggleShareHpWithParty'
  | 'setSharePartyView'
  | 'updateCharacterBackground'
> = (set, get, mutate) => ({
  // Campaign tracking
  updateDaysSpent: (days: number) => {
    if (!Number.isFinite(days)) return;
    mutate(character => ({
      ...character,
      daysSpent: Math.max(0, days),
    }));
  },

  incrementDaysSpent: (amount = 1) => {
    // Callers may hand this straight to an onClick, so the argument can
    // be an event object; never let that turn daysSpent into NaN.
    const step = Number.isFinite(amount) ? amount : 1;
    mutate(character => ({
      ...character,
      daysSpent: Math.max(0, (character.daysSpent || 0) + step),
    }));
  },

  toggleShareHpWithParty: () => {
    mutate(character => ({
      ...character,
      shareHpWithParty: !(character.shareHpWithParty ?? true),
    }));
  },

  setSharePartyView: enabled =>
    mutate(character => {
      if ((character.sharePartyView ?? true) === enabled) {
        return character;
      }
      return { ...character, sharePartyView: enabled };
    }),

  updateCharacterBackground: updates => {
    mutate(character => ({
      ...character,
      characterBackground: {
        ...character.characterBackground,
        ...updates,
      },
    }));
  },
});
