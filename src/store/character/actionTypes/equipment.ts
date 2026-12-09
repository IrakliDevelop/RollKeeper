// Weapon, magic item, armor, inventory, currency, spellbook and summon action
// types of the character store.
import type {
  Weapon,
  MagicItem,
  ArmorItem,
  InventoryItem,
} from '@/types/character';
import type { DEFAULT_CHARACTER_STATE } from '@/utils/constants';

export interface CharacterEquipmentActions {
  // Weapon management
  addWeapon: (weapon: Omit<Weapon, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateWeapon: (id: string, updates: Partial<Weapon>) => void;
  deleteWeapon: (id: string) => void;
  equipWeapon: (id: string, equipped: boolean) => void;
  reorderWeapons: (sourceId: string, destinationId: string) => void;
  expendWeaponCharge: (weaponId: string, chargeId: string) => void;
  restoreWeaponCharge: (weaponId: string, chargeId: string) => void;
  setWeaponChargeUsed: (
    weaponId: string,
    chargeId: string,
    usedCount: number
  ) => void;
  expendWeaponChargePoolAbility: (weaponId: string, abilityId: string) => void;
  restoreWeaponChargePool: (weaponId: string, amount: number) => void;
  setWeaponChargePoolUsed: (weaponId: string, usedCount: number) => void;

  // Magic item management
  addMagicItem: (
    item: Omit<MagicItem, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateMagicItem: (id: string, updates: Partial<MagicItem>) => void;
  deleteMagicItem: (id: string) => void;
  attuneMagicItem: (id: string, attuned: boolean) => void;
  reorderMagicItems: (sourceId: string, destinationId: string) => void;
  expendMagicItemCharge: (itemId: string, chargeId: string) => void;
  restoreMagicItemCharge: (itemId: string, chargeId: string) => void;
  expendChargePoolAbility: (itemId: string, abilityId: string) => void;
  restoreChargePool: (itemId: string, amount: number) => void;
  setChargePoolUsed: (itemId: string, usedCount: number) => void;

  // Armor management
  addArmorItem: (
    item: Omit<ArmorItem, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateArmorItem: (id: string, updates: Partial<ArmorItem>) => void;
  deleteArmorItem: (id: string) => void;
  equipArmorItem: (id: string, equipped: boolean) => void;
  reorderArmorItems: (sourceId: string, destinationId: string) => void;

  // Inventory management
  addInventoryItem: (
    item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateInventoryItem: (id: string, updates: Partial<InventoryItem>) => void;
  deleteInventoryItem: (id: string) => void;
  updateItemQuantity: (id: string, quantity: number) => void;
  adjustItemQuantity: (id: string, delta: number) => void;
  consumeInventoryCost: (
    cost?: import('@/types/character').InventoryCost
  ) => boolean;
  useWeapon: (weaponId: string) => boolean;
  reorderInventoryItems: (
    sourceIndex: number,
    destinationIndex: number
  ) => void;

  // Currency management
  updateCurrency: (
    updates: Partial<typeof DEFAULT_CHARACTER_STATE.currency>
  ) => void;
  addCurrency: (
    type: keyof typeof DEFAULT_CHARACTER_STATE.currency,
    amount: number
  ) => void;
  subtractCurrency: (
    type: keyof typeof DEFAULT_CHARACTER_STATE.currency,
    amount: number
  ) => void;

  // Spellbook management
  addSpellToSpellbook: (spellId: string) => void;
  removeSpellFromSpellbook: (spellId: string) => void;
  toggleSpellFavorite: (spellId: string) => void;
  prepareSpell: (spellId: string) => void;
  unprepareSpell: (spellId: string) => void;
  reorderSpells: (sourceIndex: number, destinationIndex: number) => void;

  // Summon management
  addSummon: (summon: import('@/types/summon').Summon) => void;
  removeSummon: (summonId: string) => void;
  damageSummon: (summonId: string, amount: number) => void;
  healSummon: (summonId: string, amount: number) => void;
  addSummonTempHp: (summonId: string, amount: number) => void;
  addSummonCondition: (
    summonId: string,
    condition: import('@/types/encounter').EncounterCondition
  ) => void;
  removeSummonCondition: (summonId: string, conditionId: string) => void;

  // Saved creature templates
  addSavedCreature: (creature: import('@/types/summon').SavedCreature) => void;
  updateSavedCreature: (
    creatureId: string,
    updates: Partial<import('@/types/summon').SavedCreature>
  ) => void;
  removeSavedCreature: (creatureId: string) => void;
}
