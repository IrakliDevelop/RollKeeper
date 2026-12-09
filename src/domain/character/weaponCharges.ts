// Charge rules for a character's weapons.
import type { CharacterState } from '@/types/character';
import { calculateWeaponChargeMax } from '@/utils/calculations';
import type { RuleEnv } from '@/domain/character/env';
import {
  expendCharge,
  expendPoolAbility,
  restoreCharge,
  restorePool,
  setChargeUsed,
  setPoolUsed,
} from '@/domain/character/charges';

interface WeaponChargeArgs {
  weaponId: string;
  chargeId: string;
}

export function expendWeaponCharge(
  character: CharacterState,
  { weaponId, chargeId }: WeaponChargeArgs,
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    weapons: expendCharge(character.weapons, {
      itemId: weaponId,
      chargeId,
      characterLevel: character.level,
      maxCharges: calculateWeaponChargeMax,
      now: env.now,
    }),
  };
}

export function restoreWeaponCharge(
  character: CharacterState,
  { weaponId, chargeId }: WeaponChargeArgs,
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    weapons: restoreCharge(character.weapons, {
      itemId: weaponId,
      chargeId,
      now: env.now,
    }),
  };
}

export function setWeaponChargeUsed(
  character: CharacterState,
  { weaponId, chargeId, usedCount }: WeaponChargeArgs & { usedCount: number },
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    weapons: setChargeUsed(character.weapons, {
      itemId: weaponId,
      chargeId,
      usedCount,
      characterLevel: character.level,
      maxCharges: calculateWeaponChargeMax,
      now: env.now,
    }),
  };
}

export function expendWeaponChargePoolAbility(
  character: CharacterState,
  { weaponId, abilityId }: { weaponId: string; abilityId: string },
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    weapons: expendPoolAbility(character.weapons, {
      itemId: weaponId,
      abilityId,
      costCheck: 'usedPlusCost',
      now: env.now,
    }),
  };
}

export function restoreWeaponChargePool(
  character: CharacterState,
  { weaponId, amount }: { weaponId: string; amount: number },
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    weapons: restorePool(character.weapons, {
      itemId: weaponId,
      amount,
      now: env.now,
    }),
  };
}

export function setWeaponChargePoolUsed(
  character: CharacterState,
  { weaponId, usedCount }: { weaponId: string; usedCount: number },
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    weapons: setPoolUsed(character.weapons, {
      itemId: weaponId,
      usedCount,
      now: env.now,
    }),
  };
}
