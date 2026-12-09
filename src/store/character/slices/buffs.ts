// Temporary buff actions of the character store. The rules live in
// src/domain/character/buffs.ts.
import {
  addBuff,
  clearAllBuffs,
  deleteBuff,
  toggleBuff,
  updateBuff,
} from '@/domain/character/buffs';
import { ruleEnv } from '@/store/character/ruleEnv';
import type { CharacterSlice } from '@/store/character/types';

// Buff ids keep their own format, not generateId's.
const newBuffId = () =>
  `buff-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

type BuffsSlice = CharacterSlice<
  'addBuff' | 'updateBuff' | 'deleteBuff' | 'toggleBuff' | 'clearAllBuffs'
>;

export const createBuffsSlice: BuffsSlice = (set, get, mutate) => ({
  // Temporary buffs management
  addBuff: buff => {
    const env = { ...ruleEnv(), newId: newBuffId };
    mutate(character => addBuff(character, { buff }, env));
  },

  updateBuff: (id, updates) => {
    mutate(character => updateBuff(character, { id, updates }, ruleEnv()));
  },

  deleteBuff: id => {
    mutate(character => deleteBuff(character, { id }));
  },

  toggleBuff: id => {
    mutate(character => toggleBuff(character, { id }, ruleEnv()));
  },

  clearAllBuffs: () => {
    mutate(character => clearAllBuffs(character));
  },
});
