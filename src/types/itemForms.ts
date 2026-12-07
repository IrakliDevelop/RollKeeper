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

// Form data version of MagicItemCharge (without requiring id for new entries)
export interface MagicItemChargeFormData {
  id?: string;
  name: string;
  description?: string;
  maxCharges: number;
  usedCharges: number;
  restType: 'short' | 'long' | 'dawn';
  scaleWithProficiency?: boolean;
  proficiencyMultiplier?: number;
}

// Form data version of WeaponCharge (without requiring id for new entries)
export interface WeaponChargeFormData {
  id?: string;
  name: string;
  description?: string;
  maxCharges: number;
  usedCharges: number;
  restType: 'short' | 'long' | 'dawn';
  scaleWithProficiency?: boolean;
  proficiencyMultiplier?: number;
}
