// Damage immunity, damage resistance, condition immunity and sense actions
// of the character store.
import { generateId } from '@/store/character/migrate';
import type { CharacterSlice } from '@/store/character/types';

export const createDefensesSlice: CharacterSlice<
  | 'addDamageImmunity'
  | 'removeDamageImmunity'
  | 'addDamageResistance'
  | 'removeDamageResistance'
  | 'addConditionImmunity'
  | 'removeConditionImmunity'
  | 'addSense'
  | 'removeSense'
> = (set, get, mutate) => ({
  // Damage immunities
  addDamageImmunity: (type: string) => {
    mutate(character => {
      const current = character.damageImmunities || [];
      if (current.includes(type)) return character;
      return {
        ...character,
        damageImmunities: [...current, type],
      };
    });
  },
  removeDamageImmunity: (type: string) => {
    mutate(character => ({
      ...character,
      damageImmunities: (character.damageImmunities || []).filter(
        t => t !== type
      ),
    }));
  },

  // Damage resistances
  addDamageResistance: (type: string) => {
    mutate(character => {
      const current = character.damageResistances || [];
      if (current.includes(type)) return character;
      return {
        ...character,
        damageResistances: [...current, type],
      };
    });
  },
  removeDamageResistance: (type: string) => {
    mutate(character => ({
      ...character,
      damageResistances: (character.damageResistances || []).filter(
        t => t !== type
      ),
    }));
  },

  // Condition immunities
  addConditionImmunity: (condition: string) => {
    mutate(character => {
      const current = character.conditionImmunities || [];
      if (current.includes(condition)) return character;
      return {
        ...character,
        conditionImmunities: [...current, condition],
      };
    });
  },
  removeConditionImmunity: (condition: string) => {
    mutate(character => ({
      ...character,
      conditionImmunities: (character.conditionImmunities || []).filter(
        c => c !== condition
      ),
    }));
  },

  // Senses management
  addSense: (
    sense: Omit<
      import('@/types/character').CharacterSense,
      'id' | 'createdAt' | 'updatedAt'
    >
  ) => {
    mutate(character => {
      const newSense: import('@/types/character').CharacterSense = {
        ...sense,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      return {
        ...character,
        senses: [...(character.senses || []), newSense],
      };
    });
  },
  removeSense: (id: string) => {
    mutate(character => ({
      ...character,
      senses: (character.senses || []).filter(s => s.id !== id),
    }));
  },
});
