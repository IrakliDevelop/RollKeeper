// Weapon actions of the character store.
import type { Weapon } from '@/types/character';
import { calculateWeaponChargeMax } from '@/utils/calculations';
import { generateId } from '@/store/character/migrate';
import { reorderEquipmentById } from '@/store/character/equipment';
import type { CharacterSlice } from '@/store/character/types';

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
    mutate(character => {
      const updatedWeapons = character.weapons.map(weapon => {
        if (weapon.id !== weaponId || !weapon.charges) return weapon;

        const updatedCharges = weapon.charges.map(charge => {
          if (charge.id !== chargeId) return charge;

          const maxCharges = calculateWeaponChargeMax(charge, character.level);
          const currentUsed = charge.usedCharges || 0;

          // Don't exceed max charges
          if (currentUsed >= maxCharges) return charge;

          return {
            ...charge,
            usedCharges: currentUsed + 1,
          };
        });

        return {
          ...weapon,
          charges: updatedCharges,
          updatedAt: new Date().toISOString(),
        };
      });

      return {
        ...character,
        weapons: updatedWeapons,
      };
    });
  },

  restoreWeaponCharge: (weaponId, chargeId) => {
    mutate(character => {
      const updatedWeapons = character.weapons.map(weapon => {
        if (weapon.id !== weaponId || !weapon.charges) return weapon;

        const updatedCharges = weapon.charges.map(charge => {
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
          ...weapon,
          charges: updatedCharges,
          updatedAt: new Date().toISOString(),
        };
      });

      return {
        ...character,
        weapons: updatedWeapons,
      };
    });
  },

  setWeaponChargeUsed: (weaponId, chargeId, usedCount) => {
    mutate(character => {
      const updatedWeapons = character.weapons.map(weapon => {
        if (weapon.id !== weaponId || !weapon.charges) return weapon;

        const updatedCharges = weapon.charges.map(charge => {
          if (charge.id !== chargeId) return charge;

          const maxCharges = calculateWeaponChargeMax(charge, character.level);

          // Clamp between 0 and max
          const clampedUsed = Math.max(0, Math.min(usedCount, maxCharges));

          return {
            ...charge,
            usedCharges: clampedUsed,
          };
        });

        return {
          ...weapon,
          charges: updatedCharges,
          updatedAt: new Date().toISOString(),
        };
      });

      return {
        ...character,
        weapons: updatedWeapons,
      };
    });
  },
});

const createWeaponChargePoolSlice: CharacterSlice<
  | 'expendWeaponChargePoolAbility'
  | 'restoreWeaponChargePool'
  | 'setWeaponChargePoolUsed'
> = (set, get, mutate) => ({
  expendWeaponChargePoolAbility: (weaponId, abilityId) => {
    mutate(character => {
      const updatedWeapons = character.weapons.map(weapon => {
        if (weapon.id !== weaponId || !weapon.chargePool) return weapon;

        const ability = weapon.chargePool.abilities.find(
          a => a.id === abilityId
        );
        if (!ability) return weapon;

        const newUsed = weapon.chargePool.usedCharges + ability.cost;
        if (newUsed > weapon.chargePool.maxCharges) return weapon;

        return {
          ...weapon,
          chargePool: {
            ...weapon.chargePool,
            usedCharges: newUsed,
          },
          updatedAt: new Date().toISOString(),
        };
      });

      return { ...character, weapons: updatedWeapons };
    });
  },

  restoreWeaponChargePool: (weaponId, amount) => {
    mutate(character => {
      const updatedWeapons = character.weapons.map(weapon => {
        if (weapon.id !== weaponId || !weapon.chargePool) return weapon;

        const newUsed = Math.max(0, weapon.chargePool.usedCharges - amount);

        return {
          ...weapon,
          chargePool: {
            ...weapon.chargePool,
            usedCharges: newUsed,
          },
          updatedAt: new Date().toISOString(),
        };
      });

      return { ...character, weapons: updatedWeapons };
    });
  },

  setWeaponChargePoolUsed: (weaponId, usedCount) => {
    mutate(character => {
      const updatedWeapons = character.weapons.map(weapon => {
        if (weapon.id !== weaponId || !weapon.chargePool) return weapon;

        const clamped = Math.max(
          0,
          Math.min(usedCount, weapon.chargePool.maxCharges)
        );

        return {
          ...weapon,
          chargePool: {
            ...weapon.chargePool,
            usedCharges: clamped,
          },
          updatedAt: new Date().toISOString(),
        };
      });

      return { ...character, weapons: updatedWeapons };
    });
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
