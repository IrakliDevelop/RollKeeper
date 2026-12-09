// Damage, healing and temporary hit points on one combatant.
import type { EncounterEntity } from '@/types/encounter';
import { getDeathSavesAfterDamage } from '@/utils/hpCalculations';

// Death saves only apply to persistent NPC/custom-monster creatures.
function tracksDeathSaves(entity: EncounterEntity): boolean {
  return entity.type === 'npc' || Boolean(entity.npcSourceId);
}

// Temp HP absorbs damage first. Returns the temp HP left and the damage that
// still reaches hit points.
function absorbWithTempHp(tempHp: number, amount: number) {
  // Written as !(> 0), not <= 0: missing or NaN temp HP must not absorb.
  if (!(tempHp > 0)) return { tempHp, remaining: amount };
  if (amount <= tempHp) return { tempHp: tempHp - amount, remaining: 0 };
  return { tempHp: 0, remaining: amount - tempHp };
}

export function applyDamage(
  entity: EncounterEntity,
  amount: number
): EncounterEntity {
  const { tempHp, remaining } = absorbWithTempHp(entity.tempHp, amount);
  const prevHp = entity.currentHp;
  const currentHp = Math.max(0, prevHp - remaining);
  const deathSaves = tracksDeathSaves(entity)
    ? getDeathSavesAfterDamage(
        entity.deathSaves,
        prevHp,
        remaining,
        entity.maxHp
      )
    : entity.deathSaves;
  return { ...entity, currentHp, tempHp, deathSaves };
}

export function applyHealing(
  entity: EncounterEntity,
  amount: number
): EncounterEntity {
  const newHp = Math.min(entity.maxHp, entity.currentHp + amount);
  // Clear death saves when a persistent creature is healed from 0.
  const deathSaves =
    entity.currentHp <= 0 && newHp > 0 && tracksDeathSaves(entity)
      ? undefined
      : entity.deathSaves;
  return { ...entity, currentHp: newHp, deathSaves };
}

// Temp HP doesn't stack: the higher value wins.
export function addTempHp(
  entity: EncounterEntity,
  amount: number
): EncounterEntity {
  return { ...entity, tempHp: Math.max(entity.tempHp, amount) };
}
