// Multiclass actions of the character store. The rules live in
// src/domain/character/multiclass.ts.
import {
  addClassLevel,
  removeClassLevel,
  updateClassLevel,
  isMulticlassed,
  getClassDisplayString,
} from '@/domain/character/multiclass';
import { ruleEnv } from '@/store/character/ruleEnv';
import type { CharacterSlice } from '@/store/character/types';

type MulticlassSlice = CharacterSlice<
  | 'addClassLevel'
  | 'removeClassLevel'
  | 'updateClassLevel'
  | 'isMulticlassed'
  | 'getClassDisplayString'
>;

export const createMulticlassSlice: MulticlassSlice = (set, get, mutate) => ({
  addClassLevel: (
    className,
    isCustom = false,
    spellcaster = 'none',
    hitDie = 8,
    subclass
  ) => {
    mutate(character =>
      addClassLevel(
        character,
        { className, isCustom, spellcaster, hitDie, subclass },
        ruleEnv()
      )
    );
  },

  removeClassLevel: className => {
    mutate(character => removeClassLevel(character, { className }, ruleEnv()));
  },

  updateClassLevel: (className, newLevel) => {
    mutate(character =>
      updateClassLevel(character, { className, newLevel }, ruleEnv())
    );
  },

  isMulticlassed: () => isMulticlassed(get().character),

  getClassDisplayString: () => getClassDisplayString(get().character),
});
