import type { CharacterState, InventoryCost } from '@/types/character';
import type { DmXpAward } from '@/types/sharedState';
import { shouldLevelUp } from '@/utils/calculations';

// Pure checks behind the CANONICAL character actions that return a value.
// The leader runs them inside the action; a follower tab, which forwards the
// action instead of running it, runs them on its own state to return the
// same value to its caller.

/** Whether `consumeInventoryCost(cost)` would succeed. No cost always does. */
export function canPayInventoryCost(
  character: CharacterState,
  cost: InventoryCost | undefined
): boolean {
  if (!cost) return true;
  if (!Number.isInteger(cost.quantity) || cost.quantity < 1) return false;
  const item = character.inventoryItems.find(
    candidate => candidate.id === cost.inventoryItemId
  );
  return !!item && item.quantity >= cost.quantity;
}

export type DmXpAwardPlan =
  | { status: 'duplicate'; becamePending: false }
  | { status: 'applied'; becamePending: boolean; newXP: number };

/** What `applyDmXpAward(award)` would do: skip an award already applied, or
 * set experience to `newXP`. */
export function planDmXpAward(
  character: CharacterState,
  award: DmXpAward
): DmXpAwardPlan {
  const applied = character.appliedDmXpAwardIds ?? [];
  if (applied.includes(award.id)) {
    return { status: 'duplicate', becamePending: false };
  }
  const currentLevel = character.totalLevel || character.level || 1;
  const pendingBefore = shouldLevelUp(character.experience, currentLevel);
  const newXP =
    award.mode === 'add'
      ? Math.max(0, character.experience + award.amount)
      : Math.max(0, award.amount);
  const pendingAfter = shouldLevelUp(newXP, currentLevel);
  return {
    status: 'applied',
    becamePending: !pendingBefore && pendingAfter,
    newXP,
  };
}
