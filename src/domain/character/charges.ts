// Charge rules shared by weapons and magic items: per-charge counters and a
// shared charge pool whose abilities cost charges. Pure: the list in, a new
// list out. Every function returns a new array even when nothing changed, and
// stamps `updatedAt` the way the store actions always have.
import type { ChargePool } from '@/types/character';

/** One charge counter on an item (WeaponCharge or MagicItemCharge). */
interface CountedCharge {
  id: string;
  usedCharges: number;
}

/** Any item that can carry charge counters and a charge pool. */
export interface ChargedItem {
  id: string;
  charges?: CountedCharge[];
  chargePool?: ChargePool;
  updatedAt: string;
}

type ChargeOf<T extends ChargedItem> = NonNullable<T['charges']>[number];

/** Works out a charge's maximum for a character level. */
export type ChargeMaxCalculator<C> = (
  charge: C,
  characterLevel: number
) => number;

/**
 * How expending a pool ability checks the cost. Weapons compare
 * `used + cost > max`, magic items compare `cost > max - used`. Equal for
 * whole numbers; kept apart so both behave exactly as before.
 */
export type PoolCostCheck = 'usedPlusCost' | 'costAgainstRemaining';

interface ChargeTarget {
  itemId: string;
  chargeId: string;
  now: string;
}

interface ScaledChargeTarget<T extends ChargedItem> extends ChargeTarget {
  characterLevel: number;
  maxCharges: ChargeMaxCalculator<ChargeOf<T>>;
}

// Maps the matching charge of the matching item. The item is rebuilt and
// stamped whenever it has charges, even if the charge id matches nothing.
function mapCharge<T extends ChargedItem>(
  items: T[],
  target: ChargeTarget,
  update: (charge: ChargeOf<T>) => ChargeOf<T>
): T[] {
  return items.map(item => {
    if (item.id !== target.itemId || !item.charges) return item;

    const charges = (item.charges as ChargeOf<T>[]).map(charge =>
      charge.id === target.chargeId ? update(charge) : charge
    );

    return { ...item, charges, updatedAt: target.now };
  });
}

/** Uses one charge, unless the charge is already at its maximum. */
export function expendCharge<T extends ChargedItem>(
  items: T[],
  target: ScaledChargeTarget<T>
): T[] {
  return mapCharge(items, target, charge => {
    const maxCharges = target.maxCharges(charge, target.characterLevel);
    const currentUsed = charge.usedCharges || 0;
    if (currentUsed >= maxCharges) return charge;
    return { ...charge, usedCharges: currentUsed + 1 };
  });
}

/** Gives back one charge, unless none are used. */
export function restoreCharge<T extends ChargedItem>(
  items: T[],
  target: ChargeTarget
): T[] {
  return mapCharge(items, target, charge => {
    const currentUsed = charge.usedCharges || 0;
    if (currentUsed <= 0) return charge;
    return { ...charge, usedCharges: currentUsed - 1 };
  });
}

/** Sets the used count, clamped between 0 and the charge's maximum. */
export function setChargeUsed<T extends ChargedItem>(
  items: T[],
  target: ScaledChargeTarget<T> & { usedCount: number }
): T[] {
  return mapCharge(items, target, charge => {
    const maxCharges = target.maxCharges(charge, target.characterLevel);
    const usedCharges = Math.max(0, Math.min(target.usedCount, maxCharges));
    return { ...charge, usedCharges };
  });
}

interface PoolTarget {
  itemId: string;
  now: string;
}

// Rebuilds the matching item's pool and stamps it. `update` returning null
// leaves the item as it is.
function mapPool<T extends ChargedItem>(
  items: T[],
  target: PoolTarget,
  update: (pool: ChargePool) => ChargePool | null
): T[] {
  return items.map(item => {
    if (item.id !== target.itemId || !item.chargePool) return item;

    const chargePool = update(item.chargePool);
    if (!chargePool) return item;

    return { ...item, chargePool, updatedAt: target.now };
  });
}

function poolCanAfford(
  pool: ChargePool,
  cost: number,
  costCheck: PoolCostCheck
): boolean {
  if (costCheck === 'usedPlusCost') {
    return !(pool.usedCharges + cost > pool.maxCharges);
  }
  return !(cost > pool.maxCharges - pool.usedCharges);
}

/**
 * Spends a pool ability's cost. An unknown ability or one costing more than
 * is left leaves the item untouched (no new `updatedAt`).
 */
export function expendPoolAbility<T extends ChargedItem>(
  items: T[],
  target: PoolTarget & { abilityId: string; costCheck: PoolCostCheck }
): T[] {
  return mapPool(items, target, pool => {
    const ability = pool.abilities.find(a => a.id === target.abilityId);
    if (!ability) return null;
    if (!poolCanAfford(pool, ability.cost, target.costCheck)) return null;
    return { ...pool, usedCharges: pool.usedCharges + ability.cost };
  });
}

/** Gives back `amount` pool charges, never below 0 used. */
export function restorePool<T extends ChargedItem>(
  items: T[],
  target: PoolTarget & { amount: number }
): T[] {
  return mapPool(items, target, pool => ({
    ...pool,
    usedCharges: Math.max(0, pool.usedCharges - target.amount),
  }));
}

/** Sets the pool's used count, clamped between 0 and its maximum. */
export function setPoolUsed<T extends ChargedItem>(
  items: T[],
  target: PoolTarget & { usedCount: number }
): T[] {
  return mapPool(items, target, pool => ({
    ...pool,
    usedCharges: Math.max(0, Math.min(target.usedCount, pool.maxCharges)),
  }));
}
