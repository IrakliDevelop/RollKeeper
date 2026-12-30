import type { MonsterSpellcasting } from '@/types/encounter';

interface SpellLevelEntry {
  level: number;
  slot?: { max: number; used: number };
  spells: string[];
}

/** Levels with slots or spells, lowest first. */
export function listSpellLevels(
  slots: MonsterSpellcasting['slots'],
  spellsByLevel: MonsterSpellcasting['spellsByLevel']
): SpellLevelEntry[] {
  const byLevel = new Map<number, SpellLevelEntry>();
  for (const [key, slot] of Object.entries(slots ?? {})) {
    const level = Number(key);
    if (!Number.isInteger(level) || !slot || slot.max <= 0) continue;
    byLevel.set(level, { level, slot, spells: [] });
  }
  for (const [key, spells] of Object.entries(spellsByLevel ?? {})) {
    const level = Number(key);
    if (!Number.isInteger(level) || level < 1 || (spells ?? []).length === 0)
      continue;
    byLevel.set(level, {
      level,
      slot: byLevel.get(level)?.slot,
      spells: spells ?? [],
    });
  }
  return [...byLevel.values()].sort((a, b) => a.level - b.level);
}
