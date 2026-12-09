// Short and long rest actions of the character store. The rules live in
// src/domain/character/rest.ts.
import { takeLongRest, takeShortRest } from '@/domain/character/rest';
import { ruleEnv } from '@/store/character/ruleEnv';
import type { CharacterSlice } from '@/store/character/types';

type RestSlice = CharacterSlice<'takeShortRest' | 'takeLongRest'>;

export const createRestSlice: RestSlice = (set, get, mutate) => ({
  // Rest management (centralized)
  takeShortRest: () => {
    mutate(character => takeShortRest(character, undefined, ruleEnv()));
  },

  takeLongRest: () => {
    mutate(character => takeLongRest(character, undefined, ruleEnv()));
  },
});
