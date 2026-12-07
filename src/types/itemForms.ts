import type { MagicItemRarity, MagicItemCategory } from './character';

export interface InventoryFormData {
  name: string;
  category: string;
  location: string;
  rarity?: MagicItemRarity;
  type?: MagicItemCategory;
  quantity: number;
  weight?: number;
  value?: number;
  description: string;
  tags: string[];
}
