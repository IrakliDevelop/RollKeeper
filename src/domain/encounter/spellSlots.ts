// Spell slots on one combatant's spellcasting block. The slots are the
// entity's own copy: a library NPC's slots are copied in when it joins the
// encounter and are not written back.
import type { EncounterEntity } from '@/types/encounter';

/** Highest spell slot level. */
export const MAX_SLOT_LEVEL = 9;
/** Most slots one level can hold; no class goes past 4 at any level. */
export const MAX_SLOTS_PER_LEVEL = 9;

type Slots = Record<string, { max: number; used: number }>;

function isSlotLevel(level: number): boolean {
  return Number.isInteger(level) && level >= 1 && level <= MAX_SLOT_LEVEL;
}

function whole(value: number): number {
  return Number.isFinite(value) ? Math.floor(value) : 0;
}

function withSlots(
  entity: EncounterEntity,
  slots: Slots | undefined
): EncounterEntity {
  if (!entity.spellcasting) return entity;
  return {
    ...entity,
    spellcasting: {
      ...entity.spellcasting,
      slots: slots && Object.keys(slots).length > 0 ? slots : undefined,
    },
  };
}

/**
 * Spends (delta > 0) or restores (delta < 0) slots at one level. The spent
 * count stays within 0…max; a level the creature has no slots at is left
 * alone.
 */
export function adjustSpellSlot(
  entity: EncounterEntity,
  level: number,
  delta: number
): EncounterEntity {
  const slots = entity.spellcasting?.slots;
  const slot = slots?.[String(level)];
  if (!slots || !slot || !isSlotLevel(level)) return entity;
  const step = whole(delta);
  if (step === 0) return entity;
  const max = Math.max(0, whole(slot.max));
  const used = Math.min(max, Math.max(0, whole(slot.used) + step));
  if (used === slot.used) return entity;
  return withSlots(entity, { ...slots, [String(level)]: { max, used } });
}

/**
 * Sets how many slots one level has (0…MAX_SLOTS_PER_LEVEL). A level with no
 * slots yet is created; setting 0 removes the level. Spent slots never
 * exceed the new total.
 */
export function setSpellSlotMax(
  entity: EncounterEntity,
  level: number,
  max: number
): EncounterEntity {
  if (!entity.spellcasting || !isSlotLevel(level)) return entity;
  const nextMax = Math.min(MAX_SLOTS_PER_LEVEL, Math.max(0, whole(max)));
  const slots: Slots = { ...(entity.spellcasting.slots ?? {}) };
  const key = String(level);
  if (nextMax === 0) {
    if (!(key in slots)) return entity;
    delete slots[key];
    return withSlots(entity, slots);
  }
  const used = Math.min(nextMax, Math.max(0, whole(slots[key]?.used ?? 0)));
  if (slots[key]?.max === nextMax && slots[key]?.used === used) return entity;
  slots[key] = { max: nextMax, used };
  return withSlots(entity, slots);
}

/** The lowest level (1–9) with no slots, or null when every level has some. */
export function nextOpenSlotLevel(slots: Slots | undefined): number | null {
  for (let level = 1; level <= MAX_SLOT_LEVEL; level++) {
    if (!slots?.[String(level)]) return level;
  }
  return null;
}
