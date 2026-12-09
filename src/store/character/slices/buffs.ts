// Temporary buff actions of the character store.
import type { TemporaryBuff } from '@/types/character';
import type { CharacterSlice } from '@/store/character/types';

const createBuffListSlice: CharacterSlice<
  'addBuff' | 'updateBuff' | 'deleteBuff'
> = (set, get, mutate) => ({
  // Temporary buffs management
  addBuff: buff => {
    const now = new Date().toISOString();
    const newBuff: TemporaryBuff = {
      ...buff,
      id: `buff-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: now,
      updatedAt: now,
    };
    mutate(character => ({
      ...character,
      temporaryBuffs: [...(character.temporaryBuffs || []), newBuff],
    }));
  },

  updateBuff: (id, updates) => {
    mutate(character => ({
      ...character,
      temporaryBuffs: (character.temporaryBuffs || []).map(b =>
        b.id === id
          ? { ...b, ...updates, updatedAt: new Date().toISOString() }
          : b
      ),
    }));
  },

  deleteBuff: id => {
    mutate(character => ({
      ...character,
      temporaryBuffs: (character.temporaryBuffs || []).filter(b => b.id !== id),
    }));
  },
});

const createBuffToggleSlice: CharacterSlice<'toggleBuff' | 'clearAllBuffs'> = (
  set,
  get,
  mutate
) => ({
  toggleBuff: id => {
    mutate(character => {
      const buffs = character.temporaryBuffs || [];
      const buff = buffs.find(b => b.id === id);
      if (!buff) return character;

      const nowActive = !buff.isActive;
      const updatedBuffs = buffs.map(b =>
        b.id === id
          ? {
              ...b,
              isActive: nowActive,
              updatedAt: new Date().toISOString(),
            }
          : b
      );

      // Handle side effects of toggling
      let hitPoints = { ...character.hitPoints };
      let damageResistances = [...(character.damageResistances || [])];
      let damageImmunities = [...(character.damageImmunities || [])];
      let conditionImmunities = [...(character.conditionImmunities || [])];

      for (const effect of buff.effects) {
        if (effect.targetStat === 'tempHp' && effect.mode === 'grant') {
          if (nowActive) {
            hitPoints = {
              ...hitPoints,
              temporary: Math.max(hitPoints.temporary, effect.value),
            };
          } else {
            hitPoints = {
              ...hitPoints,
              temporary: Math.max(0, hitPoints.temporary - effect.value),
            };
          }
        }

        if (
          effect.targetStat === 'damageResistance' &&
          effect.targetDamageType
        ) {
          if (nowActive) {
            if (!damageResistances.includes(effect.targetDamageType)) {
              damageResistances.push(effect.targetDamageType);
            }
          } else {
            damageResistances = damageResistances.filter(
              r => r !== effect.targetDamageType
            );
          }
        }

        if (effect.targetStat === 'damageImmunity' && effect.targetDamageType) {
          if (nowActive) {
            if (!damageImmunities.includes(effect.targetDamageType)) {
              damageImmunities.push(effect.targetDamageType);
            }
          } else {
            damageImmunities = damageImmunities.filter(
              r => r !== effect.targetDamageType
            );
          }
        }

        if (
          effect.targetStat === 'conditionImmunity' &&
          effect.targetCondition
        ) {
          if (nowActive) {
            if (!conditionImmunities.includes(effect.targetCondition)) {
              conditionImmunities.push(effect.targetCondition);
            }
          } else {
            conditionImmunities = conditionImmunities.filter(
              c => c !== effect.targetCondition
            );
          }
        }
      }

      return {
        ...character,
        temporaryBuffs: updatedBuffs,
        hitPoints,
        damageResistances,
        damageImmunities,
        conditionImmunities,
      };
    });
  },

  clearAllBuffs: () => {
    mutate(character => ({
      ...character,
      temporaryBuffs: [],
    }));
  },
});

type BuffsSlice = CharacterSlice<
  'addBuff' | 'updateBuff' | 'deleteBuff' | 'toggleBuff' | 'clearAllBuffs'
>;

export const createBuffsSlice: BuffsSlice = (set, get, mutate) => ({
  ...createBuffListSlice(set, get, mutate),
  ...createBuffToggleSlice(set, get, mutate),
});
