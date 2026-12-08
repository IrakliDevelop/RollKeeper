// Armor actions of the character store.
import type { ArmorItem } from '@/types/character';
import { generateId } from '@/store/character/migrate';
import { reorderEquipmentById } from '@/store/character/equipment';
import type { CharacterSlice } from '@/store/character/types';

export const createArmorSlice: CharacterSlice<
  | 'addArmorItem'
  | 'updateArmorItem'
  | 'deleteArmorItem'
  | 'equipArmorItem'
  | 'reorderArmorItems'
> = (set, get, mutate) => ({
  addArmorItem: item => {
    mutate(character => {
      const newItem: ArmorItem = {
        ...item,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      return {
        ...character,
        armorItems: [...(character.armorItems || []), newItem],
      };
    });
  },

  updateArmorItem: (id, updates) => {
    mutate(character => ({
      ...character,
      armorItems: character.armorItems.map(item =>
        item.id === id
          ? { ...item, ...updates, updatedAt: new Date().toISOString() }
          : item
      ),
    }));
  },

  deleteArmorItem: id => {
    mutate(character => ({
      ...character,
      armorItems: character.armorItems.filter(item => item.id !== id),
    }));
  },

  equipArmorItem: (id, equipped) => {
    mutate(character => ({
      ...character,
      armorItems: character.armorItems.map(item =>
        item.id === id
          ? {
              ...item,
              isEquipped: equipped,
              updatedAt: new Date().toISOString(),
            }
          : item
      ),
    }));
  },

  reorderArmorItems: (sourceId: string, destinationId: string) => {
    mutate(character => {
      const updatedArmorItems = reorderEquipmentById(
        character.armorItems,
        sourceId,
        destinationId
      );
      if (!updatedArmorItems) return character;

      return {
        ...character,
        armorItems: updatedArmorItems,
      };
    });
  },
});
