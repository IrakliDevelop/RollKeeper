// Charge rules for a character's magic items. Like the store actions before
// them, these read `character.magicItems` without a `|| []` fallback.
import type { CharacterState } from '@/types/character';
import { calculateMagicItemChargeMax } from '@/utils/calculations';
import type { RuleEnv } from '@/domain/character/env';
import {
  expendCharge,
  expendPoolAbility,
  restoreCharge,
  restorePool,
  setPoolUsed,
} from '@/domain/character/charges';

interface MagicItemChargeArgs {
  itemId: string;
  chargeId: string;
}

export function expendMagicItemCharge(
  character: CharacterState,
  { itemId, chargeId }: MagicItemChargeArgs,
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    magicItems: expendCharge(character.magicItems, {
      itemId,
      chargeId,
      characterLevel: character.level,
      maxCharges: calculateMagicItemChargeMax,
      now: env.now,
    }),
  };
}

export function restoreMagicItemCharge(
  character: CharacterState,
  { itemId, chargeId }: MagicItemChargeArgs,
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    magicItems: restoreCharge(character.magicItems, {
      itemId,
      chargeId,
      now: env.now,
    }),
  };
}

export function expendChargePoolAbility(
  character: CharacterState,
  { itemId, abilityId }: { itemId: string; abilityId: string },
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    magicItems: expendPoolAbility(character.magicItems, {
      itemId,
      abilityId,
      costCheck: 'costAgainstRemaining',
      now: env.now,
    }),
  };
}

export function restoreChargePool(
  character: CharacterState,
  { itemId, amount }: { itemId: string; amount: number },
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    magicItems: restorePool(character.magicItems, {
      itemId,
      amount,
      now: env.now,
    }),
  };
}

export function setChargePoolUsed(
  character: CharacterState,
  { itemId, usedCount }: { itemId: string; usedCount: number },
  env: RuleEnv
): CharacterState {
  return {
    ...character,
    magicItems: setPoolUsed(character.magicItems, {
      itemId,
      usedCount,
      now: env.now,
    }),
  };
}
