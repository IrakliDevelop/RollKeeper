// Class and level actions of the character store. The rules live in
// src/domain/character/classLevel.ts.
import { updateClass, updateLevel } from '@/domain/character/classLevel';
import { ruleEnv } from '@/store/character/ruleEnv';
import type { CharacterSlice } from '@/store/character/types';

type ClassLevelSlice = CharacterSlice<'updateClass' | 'updateLevel'>;

export const createClassLevelSlice: ClassLevelSlice = (set, get, mutate) => ({
  updateClass: classInfo => {
    mutate(character => updateClass(character, { classInfo }, ruleEnv()));
  },

  updateLevel: level => {
    mutate(character => updateLevel(character, { level }, ruleEnv()));
  },
});
