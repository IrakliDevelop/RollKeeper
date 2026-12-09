// Magic item actions of the character store.
import type { MagicItem } from '@/types/character';
import { generateId } from '@/store/character/migrate';
import { reorderEquipmentById } from '@/store/character/equipment';
import { ruleEnv } from '@/store/character/ruleEnv';
import type { CharacterSlice } from '@/store/character/types';
import {
  expendChargePoolAbility,
  expendMagicItemCharge,
  restoreChargePool,
  restoreMagicItemCharge,
  setChargePoolUsed,
} from '@/domain/character/magicItemCharges';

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
    mutate(character =>
      expendMagicItemCharge(character, { itemId, chargeId }, ruleEnv())
    );
  },

  restoreMagicItemCharge: (itemId, chargeId) => {
    mutate(character =>
      restoreMagicItemCharge(character, { itemId, chargeId }, ruleEnv())
    );
  },
});

const createMagicItemChargePoolSlice: CharacterSlice<
  'expendChargePoolAbility' | 'restoreChargePool' | 'setChargePoolUsed'
> = (set, get, mutate) => ({
  expendChargePoolAbility: (itemId, abilityId) => {
    mutate(character =>
      expendChargePoolAbility(character, { itemId, abilityId }, ruleEnv())
    );
  },

  restoreChargePool: (itemId, amount) => {
    mutate(character =>
      restoreChargePool(character, { itemId, amount }, ruleEnv())
    );
  },

  setChargePoolUsed: (itemId, usedCount) => {
    mutate(character =>
      setChargePoolUsed(character, { itemId, usedCount }, ruleEnv())
    );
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
