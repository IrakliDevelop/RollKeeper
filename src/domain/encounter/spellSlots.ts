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

/** One cast the DM marks: a slotted spell at its level, or a per-day spell. */
export type SpellCast =
  | { kind: 'slot'; spellName: string; level: number }
  | { kind: 'perDay'; spellName: string };

/**
 * The slot level a spell of `level` is cast with: the lowest level at or
 * above it with a slot left, or null when none is left. Cantrips count as
 * level 1 here; callers don't cast them with slots.
 */
export function castingSlotLevel(
  slots: Slots | undefined,
  level: number
): number | null {
  for (let l = Math.max(1, whole(level)); l <= MAX_SLOT_LEVEL; l++) {
    const slot = slots?.[String(l)];
    if (slot && whole(slot.max) - whole(slot.used) > 0) return l;
  }
  return null;
}

/** Uses per day from a `perDay` key ("3" or the 5etools "3e"); 0 if unreadable. */
export function perDayUses(key: string): number {
  const uses = parseInt(key, 10);
  return Number.isFinite(uses) && uses > 0 ? uses : 0;
}

/** How many times a day the spell can be cast, or null when it isn't per-day. */
export function perDayLimit(
  perDay: Record<string, string[]> | undefined,
  spellName: string
): number | null {
  for (const [key, spells] of Object.entries(perDay ?? {})) {
    if ((spells ?? []).includes(spellName)) return perDayUses(key);
  }
  return null;
}

/**
 * Marks a spell cast. A slotted spell spends one slot at the lowest level at
 * or above its own with one left (upcasting when its level is spent); a
 * per-day spell spends one of its daily uses. With nothing left the entity
 * comes back unchanged.
 */
export function castSpell(
  entity: EncounterEntity,
  cast: SpellCast
): EncounterEntity {
  const sc = entity.spellcasting;
  if (!sc) return entity;
  if (cast.kind === 'slot') {
    if (!isSlotLevel(whole(cast.level))) return entity;
    const slotLevel = castingSlotLevel(sc.slots, cast.level);
    if (slotLevel == null) return entity;
    return adjustSpellSlot(entity, slotLevel, 1);
  }
  const limit = perDayLimit(sc.perDay, cast.spellName);
  if (!limit) return entity;
  const used = Math.max(0, whole(sc.usedSpells?.[cast.spellName] ?? 0));
  if (used >= limit) return entity;
  return {
    ...entity,
    spellcasting: {
      ...sc,
      usedSpells: { ...(sc.usedSpells ?? {}), [cast.spellName]: used + 1 },
    },
  };
}

/**
 * Undoes one per-day cast of a spell. With no use spent the entity comes
 * back unchanged; the last use removes the spell's entry.
 */
export function restoreSpellUse(
  entity: EncounterEntity,
  spellName: string
): EncounterEntity {
  const sc = entity.spellcasting;
  const used = whole(sc?.usedSpells?.[spellName] ?? 0);
  if (!sc || used <= 0) return entity;
  const usedSpells = { ...(sc.usedSpells ?? {}) };
  if (used === 1) delete usedSpells[spellName];
  else usedSpells[spellName] = used - 1;
  return { ...entity, spellcasting: { ...sc, usedSpells } };
}
