// Magic item actions of the character store.
import type { MagicItem } from '@/types/character';
import { calculateMagicItemChargeMax } from '@/utils/calculations';
import { generateId } from '@/store/character/migrate';
import { reorderEquipmentById } from '@/store/character/equipment';
import type { CharacterSlice } from '@/store/character/types';

const createMagicItemListSlice: CharacterSlice<
  | 'addMagicItem'
  | 'updateMagicItem'
  | 'deleteMagicItem'
  | 'attuneMagicItem'
  | 'reorderMagicItems'
> = (set, get, mutate) => ({
  addMagicItem: item => {
    mutate(character => {
      const newItem: MagicItem = {
        ...item,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      return {
        ...character,
        magicItems: [...(character.magicItems || []), newItem],
      };
    });
  },

  updateMagicItem: (id, updates) => {
    mutate(character => ({
      ...character,
      magicItems: (character.magicItems || []).map(item =>
        item.id === id
          ? { ...item, ...updates, updatedAt: new Date().toISOString() }
          : item
      ),
    }));
  },

  deleteMagicItem: id => {
    mutate(character => ({
      ...character,
      magicItems: (character.magicItems || []).filter(item => item.id !== id),
    }));
  },

  attuneMagicItem: (id, attuned) => {
    mutate(character => ({
      ...character,
      magicItems: (character.magicItems || []).map(item =>
        item.id === id
          ? {
              ...item,
              isAttuned: attuned,
              updatedAt: new Date().toISOString(),
            }
          : item
      ),
    }));
  },

  reorderMagicItems: (sourceId: string, destinationId: string) => {
    mutate(character => {
      const updatedMagicItems = reorderEquipmentById(
        character.magicItems || [],
        sourceId,
        destinationId
      );
      if (!updatedMagicItems) return character;

      return {
        ...character,
        magicItems: updatedMagicItems,
      };
    });
  },
});

const createMagicItemChargesSlice: CharacterSlice<
  'expendMagicItemCharge' | 'restoreMagicItemCharge'
> = (set, get, mutate) => ({
  expendMagicItemCharge: (itemId, chargeId) => {
    mutate(character => {
      const updatedMagicItems = character.magicItems.map(item => {
        if (item.id !== itemId || !item.charges) return item;

        const updatedCharges = item.charges.map(charge => {
          if (charge.id !== chargeId) return charge;

          const maxCharges = calculateMagicItemChargeMax(
            charge,
            character.level
          );
          const currentUsed = charge.usedCharges || 0;

          // Don't exceed max charges
          if (currentUsed >= maxCharges) return charge;

          return {
            ...charge,
            usedCharges: currentUsed + 1,
          };
        });

        return {
          ...item,
          charges: updatedCharges,
          updatedAt: new Date().toISOString(),
        };
      });

      return {
        ...character,
        magicItems: updatedMagicItems,
      };
    });
  },

  restoreMagicItemCharge: (itemId, chargeId) => {
    mutate(character => {
      const updatedMagicItems = character.magicItems.map(item => {
        if (item.id !== itemId || !item.charges) return item;

        const updatedCharges = item.charges.map(charge => {
          if (charge.id !== chargeId) return charge;

          const currentUsed = charge.usedCharges || 0;

          // Don't go below 0
          if (currentUsed <= 0) return charge;

          return {
            ...charge,
            usedCharges: currentUsed - 1,
          };
        });

        return {
          ...item,
          charges: updatedCharges,
          updatedAt: new Date().toISOString(),
        };
      });

      return {
        ...character,
        magicItems: updatedMagicItems,
      };
    });
  },
});

const createMagicItemChargePoolSlice: CharacterSlice<
  'expendChargePoolAbility' | 'restoreChargePool' | 'setChargePoolUsed'
> = (set, get, mutate) => ({
  expendChargePoolAbility: (itemId, abilityId) => {
    mutate(character => {
      const updatedMagicItems = character.magicItems.map(item => {
        if (item.id !== itemId || !item.chargePool) return item;

        const ability = item.chargePool.abilities.find(a => a.id === abilityId);
        if (!ability) return item;

        const remaining =
          item.chargePool.maxCharges - item.chargePool.usedCharges;
        if (ability.cost > remaining) return item;

        return {
          ...item,
          chargePool: {
            ...item.chargePool,
            usedCharges: item.chargePool.usedCharges + ability.cost,
          },
          updatedAt: new Date().toISOString(),
        };
      });

      return {
        ...character,
        magicItems: updatedMagicItems,
      };
    });
  },

  restoreChargePool: (itemId, amount) => {
    mutate(character => {
      const updatedMagicItems = character.magicItems.map(item => {
        if (item.id !== itemId || !item.chargePool) return item;

        const newUsed = Math.max(0, item.chargePool.usedCharges - amount);

        return {
          ...item,
          chargePool: {
            ...item.chargePool,
            usedCharges: newUsed,
          },
          updatedAt: new Date().toISOString(),
        };
      });

      return {
        ...character,
        magicItems: updatedMagicItems,
      };
    });
  },

  setChargePoolUsed: (itemId, usedCount) => {
    mutate(character => {
      const updatedMagicItems = character.magicItems.map(item => {
        if (item.id !== itemId || !item.chargePool) return item;

        const clamped = Math.max(
          0,
          Math.min(usedCount, item.chargePool.maxCharges)
        );

        return {
          ...item,
          chargePool: {
            ...item.chargePool,
            usedCharges: clamped,
          },
          updatedAt: new Date().toISOString(),
        };
      });

      return {
        ...character,
        magicItems: updatedMagicItems,
      };
    });
  },
});

type MagicItemsSlice = CharacterSlice<
  | 'addMagicItem'
  | 'updateMagicItem'
  | 'deleteMagicItem'
  | 'attuneMagicItem'
  | 'reorderMagicItems'
  | 'expendMagicItemCharge'
  | 'restoreMagicItemCharge'
  | 'expendChargePoolAbility'
  | 'restoreChargePool'
  | 'setChargePoolUsed'
>;

export const createMagicItemsSlice: MagicItemsSlice = (set, get, mutate) => ({
  ...createMagicItemListSlice(set, get, mutate),
  ...createMagicItemChargesSlice(set, get, mutate),
  ...createMagicItemChargePoolSlice(set, get, mutate),
});
