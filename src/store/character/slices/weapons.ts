// Weapon actions of the character store.
import type { Weapon } from '@/types/character';
import { generateId } from '@/store/character/migrate';
import { reorderEquipmentById } from '@/store/character/equipment';
import { ruleEnv } from '@/store/character/ruleEnv';
import type { CharacterSlice } from '@/store/character/types';
import {
  expendWeaponCharge,
  expendWeaponChargePoolAbility,
  restoreWeaponCharge,
  restoreWeaponChargePool,
  setWeaponChargePoolUsed,
  setWeaponChargeUsed,
} from '@/domain/character/weaponCharges';

const createWeaponListSlice: CharacterSlice<
  | 'addWeapon'
  | 'updateWeapon'
  | 'deleteWeapon'
  | 'equipWeapon'
  | 'reorderWeapons'
> = (set, get, mutate) => ({
  addWeapon: weapon => {
    mutate(character => {
      const newWeapon: Weapon = {
        ...weapon,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      return {
        ...character,
        weapons: [...character.weapons, newWeapon],
      };
    });
  },

  updateWeapon: (id, updates) => {
    mutate(character => ({
      ...character,
      weapons: character.weapons.map(weapon =>
        weapon.id === id
          ? {
              ...weapon,
              ...updates,
              updatedAt: new Date().toISOString(),
            }
          : weapon
      ),
    }));
  },

  deleteWeapon: id => {
    mutate(character => ({
      ...character,
      weapons: character.weapons.filter(weapon => weapon.id !== id),
    }));
  },

  equipWeapon: (id, equipped) => {
    mutate(character => ({
      ...character,
      weapons: character.weapons.map(weapon =>
        weapon.id === id
          ? {
              ...weapon,
              isEquipped: equipped,
              updatedAt: new Date().toISOString(),
            }
          : weapon
      ),
    }));
  },

  reorderWeapons: (sourceId: string, destinationId: string) => {
    mutate(character => {
      const updatedWeapons = reorderEquipmentById(
        character.weapons,
        sourceId,
        destinationId
      );
      if (!updatedWeapons) return character;

      return {
        ...character,
        weapons: updatedWeapons,
      };
    });
  },
});

const createWeaponChargesSlice: CharacterSlice<
  'expendWeaponCharge' | 'restoreWeaponCharge' | 'setWeaponChargeUsed'
> = (set, get, mutate) => ({
  expendWeaponCharge: (weaponId, chargeId) => {
    mutate(character =>
      expendWeaponCharge(character, { weaponId, chargeId }, ruleEnv())
    );
  },

  restoreWeaponCharge: (weaponId, chargeId) => {
    mutate(character =>
      restoreWeaponCharge(character, { weaponId, chargeId }, ruleEnv())
    );
  },

  setWeaponChargeUsed: (weaponId, chargeId, usedCount) => {
    mutate(character =>
      setWeaponChargeUsed(
        character,
        { weaponId, chargeId, usedCount },
        ruleEnv()
      )
    );
  },
});

const createWeaponChargePoolSlice: CharacterSlice<
  | 'expendWeaponChargePoolAbility'
  | 'restoreWeaponChargePool'
  | 'setWeaponChargePoolUsed'
> = (set, get, mutate) => ({
  expendWeaponChargePoolAbility: (weaponId, abilityId) => {
    mutate(character =>
      expendWeaponChargePoolAbility(
        character,
        { weaponId, abilityId },
        ruleEnv()
      )
    );
  },

  restoreWeaponChargePool: (weaponId, amount) => {
    mutate(character =>
      restoreWeaponChargePool(character, { weaponId, amount }, ruleEnv())
    );
  },

  setWeaponChargePoolUsed: (weaponId, usedCount) => {
    mutate(character =>
      setWeaponChargePoolUsed(character, { weaponId, usedCount }, ruleEnv())
    );
  },
});

type WeaponsSlice = CharacterSlice<
  | 'addWeapon'
  | 'updateWeapon'
  | 'deleteWeapon'
  | 'equipWeapon'
  | 'reorderWeapons'
  | 'expendWeaponCharge'
  | 'restoreWeaponCharge'
  | 'setWeaponChargeUsed'
  | 'expendWeaponChargePoolAbility'
  | 'restoreWeaponChargePool'
  | 'setWeaponChargePoolUsed'
>;

export const createWeaponsSlice: WeaponsSlice = (set, get, mutate) => ({
  ...createWeaponListSlice(set, get, mutate),
  ...createWeaponChargesSlice(set, get, mutate),
  ...createWeaponChargePoolSlice(set, get, mutate),
});
