// Summon and saved creature template actions of the character store.
import type { CharacterSlice } from '@/store/character/types';

const createSummonListSlice: CharacterSlice<'addSummon' | 'removeSummon'> = (
  set,
  get,
  mutate
) => ({
  addSummon: summon => {
    mutate(character => {
      const summons = character.summons || [];
      // For familiars, replace existing one
      if (summon.type === 'familiar') {
        return {
          ...character,
          summons: [...summons.filter(s => s.type !== 'familiar'), summon],
        };
      }
      return {
        ...character,
        summons: [...summons, summon],
      };
    });
  },

  removeSummon: summonId => {
    mutate(character => ({
      ...character,
      summons: (character.summons || []).filter(s => s.id !== summonId),
    }));
  },
});

const createSummonStatusSlice: CharacterSlice<
  | 'damageSummon'
  | 'healSummon'
  | 'addSummonTempHp'
  | 'addSummonCondition'
  | 'removeSummonCondition'
> = (set, get, mutate) => ({
  damageSummon: (summonId, amount) => {
    mutate(character => ({
      ...character,
      summons: (character.summons || []).map(s => {
        if (s.id !== summonId) return s;
        let remaining = amount;
        let newTemp = s.entity.tempHp;
        let newCurrent = s.entity.currentHp;
        // Temp HP absorbs first
        if (newTemp > 0) {
          if (remaining <= newTemp) {
            newTemp -= remaining;
            remaining = 0;
          } else {
            remaining -= newTemp;
            newTemp = 0;
          }
        }
        newCurrent = Math.max(0, newCurrent - remaining);
        return {
          ...s,
          entity: {
            ...s.entity,
            currentHp: newCurrent,
            tempHp: newTemp,
          },
        };
      }),
    }));
  },

  healSummon: (summonId, amount) => {
    mutate(character => ({
      ...character,
      summons: (character.summons || []).map(s =>
        s.id === summonId
          ? {
              ...s,
              entity: {
                ...s.entity,
                currentHp: Math.min(
                  s.entity.maxHp,
                  s.entity.currentHp + amount
                ),
              },
            }
          : s
      ),
    }));
  },

  addSummonTempHp: (summonId, amount) => {
    mutate(character => ({
      ...character,
      summons: (character.summons || []).map(s =>
        s.id === summonId
          ? {
              ...s,
              entity: {
                ...s.entity,
                tempHp: Math.max(s.entity.tempHp, amount),
              },
            }
          : s
      ),
    }));
  },

  addSummonCondition: (summonId, condition) => {
    mutate(character => ({
      ...character,
      summons: (character.summons || []).map(s =>
        s.id === summonId
          ? {
              ...s,
              entity: {
                ...s.entity,
                conditions: [...s.entity.conditions, condition],
              },
            }
          : s
      ),
    }));
  },

  removeSummonCondition: (summonId, conditionId) => {
    mutate(character => ({
      ...character,
      summons: (character.summons || []).map(s =>
        s.id === summonId
          ? {
              ...s,
              entity: {
                ...s.entity,
                conditions: s.entity.conditions.filter(
                  c => c.id !== conditionId
                ),
              },
            }
          : s
      ),
    }));
  },
});

// Saved creature templates
const createSavedCreaturesSlice: CharacterSlice<
  'addSavedCreature' | 'updateSavedCreature' | 'removeSavedCreature'
> = (set, get, mutate) => ({
  addSavedCreature: creature => {
    mutate(character => ({
      ...character,
      savedCreatures: [...(character.savedCreatures || []), creature],
    }));
  },

  updateSavedCreature: (creatureId, updates) => {
    mutate(character => ({
      ...character,
      savedCreatures: (character.savedCreatures || []).map(c =>
        c.id === creatureId
          ? { ...c, ...updates, updatedAt: new Date().toISOString() }
          : c
      ),
    }));
  },

  removeSavedCreature: creatureId => {
    mutate(character => ({
      ...character,
      savedCreatures: (character.savedCreatures || []).filter(
        c => c.id !== creatureId
      ),
    }));
  },
});

type SummonsSlice = CharacterSlice<
  | 'addSummon'
  | 'removeSummon'
  | 'damageSummon'
  | 'healSummon'
  | 'addSummonTempHp'
  | 'addSummonCondition'
  | 'removeSummonCondition'
  | 'addSavedCreature'
  | 'updateSavedCreature'
  | 'removeSavedCreature'
>;

export const createSummonsSlice: SummonsSlice = (set, get, mutate) => ({
  ...createSummonListSlice(set, get, mutate),
  ...createSummonStatusSlice(set, get, mutate),
  ...createSavedCreaturesSlice(set, get, mutate),
});
