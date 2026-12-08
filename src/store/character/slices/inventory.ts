// Inventory item and currency actions of the character store.
import type { InventoryItem } from '@/types/character';
import { canPayInventoryCost } from '@/store/characterActionResults';
import { generateId } from '@/store/character/migrate';
import type { CharacterSlice } from '@/store/character/types';

const createInventoryItemsSlice: CharacterSlice<
  | 'addInventoryItem'
  | 'updateInventoryItem'
  | 'consumeInventoryCost'
  | 'useWeapon'
  | 'deleteInventoryItem'
  | 'updateItemQuantity'
  | 'adjustItemQuantity'
  | 'reorderInventoryItems'
> = (set, get, mutate) => ({
  addInventoryItem: item => {
    mutate(character => {
      const newItem: InventoryItem = {
        ...item,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      return {
        ...character,
        inventoryItems: [...(character.inventoryItems || []), newItem],
      };
    });
  },

  updateInventoryItem: (id, updates) => {
    mutate(character => ({
      ...character,
      inventoryItems: character.inventoryItems.map(item =>
        item.id === id
          ? { ...item, ...updates, updatedAt: new Date().toISOString() }
          : item
      ),
    }));
  },

  consumeInventoryCost: cost => {
    if (!cost) return true;
    if (!canPayInventoryCost(get().character, cost)) return false;
    mutate(character => ({
      ...character,
      inventoryItems: character.inventoryItems.map(candidate =>
        candidate.id === cost.inventoryItemId
          ? {
              ...candidate,
              quantity: candidate.quantity - cost.quantity,
              updatedAt: new Date().toISOString(),
            }
          : candidate
      ),
    }));
    return true;
  },

  useWeapon: weaponId => {
    const weapon = get().character.weapons.find(w => w.id === weaponId);
    if (!weapon) return false;
    return get().consumeInventoryCost(weapon.inventoryCost);
  },

  deleteInventoryItem: id => {
    mutate(character => ({
      ...character,
      inventoryItems: character.inventoryItems.filter(item => item.id !== id),
    }));
  },

  updateItemQuantity: (id, quantity) => {
    mutate(character => ({
      ...character,
      inventoryItems: character.inventoryItems.map(item =>
        item.id === id ? { ...item, quantity } : item
      ),
    }));
  },

  adjustItemQuantity: (id, delta) => {
    mutate(character => {
      if (!Number.isFinite(delta) || delta === 0) return character;
      const item = character.inventoryItems.find(
        candidate => candidate.id === id
      );
      if (!item) return character;
      const quantity = Math.max(0, item.quantity + Math.trunc(delta));
      if (quantity === item.quantity) return character;
      return {
        ...character,
        inventoryItems: character.inventoryItems.map(candidate =>
          candidate.id === id
            ? {
                ...candidate,
                quantity,
                updatedAt: new Date().toISOString(),
              }
            : candidate
        ),
      };
    });
  },

  reorderInventoryItems: (sourceIndex: number, destinationIndex: number) => {
    mutate(character => {
      const inventoryItems = [...character.inventoryItems];
      const [removed] = inventoryItems.splice(sourceIndex, 1);
      inventoryItems.splice(destinationIndex, 0, removed);

      // Update all inventory items with new timestamps
      const updatedInventoryItems = inventoryItems.map(item => ({
        ...item,
        updatedAt: new Date().toISOString(),
      }));

      return {
        ...character,
        inventoryItems: updatedInventoryItems,
      };
    });
  },
});

const createCurrencySlice: CharacterSlice<
  'updateCurrency' | 'addCurrency' | 'subtractCurrency'
> = (set, get, mutate) => ({
  // Currency management
  updateCurrency: updates => {
    mutate(character => ({
      ...character,
      currency: {
        ...character.currency,
        ...updates,
      },
    }));
  },

  addCurrency: (type, amount) => {
    mutate(character => ({
      ...character,
      currency: {
        ...character.currency,
        [type]: (character.currency[type] || 0) + amount,
      },
    }));
  },

  subtractCurrency: (type, amount) => {
    mutate(character => ({
      ...character,
      currency: {
        ...character.currency,
        [type]: Math.max(0, (character.currency[type] || 0) - amount),
      },
    }));
  },
});

type InventorySlice = CharacterSlice<
  | 'addInventoryItem'
  | 'updateInventoryItem'
  | 'consumeInventoryCost'
  | 'useWeapon'
  | 'deleteInventoryItem'
  | 'updateItemQuantity'
  | 'adjustItemQuantity'
  | 'reorderInventoryItems'
  | 'updateCurrency'
  | 'addCurrency'
  | 'subtractCurrency'
>;

export const createInventorySlice: InventorySlice = (set, get, mutate) => ({
  ...createInventoryItemsSlice(set, get, mutate),
  ...createCurrencySlice(set, get, mutate),
});
