import type { CopyableMonster, CopyModification } from './bestiaryCopy.types';
import type { RawSpellcasting } from '@/types/bestiary';

type SpellModification = Extract<
  CopyModification,
  { mode: 'addSpells' | 'replaceSpells' | 'removeSpells' }
>;

export function applySpellModification(
  monster: CopyableMonster,
  mod: SpellModification
): void {
  const casting = monster.spellcasting?.[0];
  if (!casting) throw new Error(`Missing spellcasting on ${monster.name}`);

  switch (mod.mode) {
    case 'addSpells':
      addSpells(casting, mod);
      return;
    case 'replaceSpells':
      replaceCastingSpells(casting, mod);
      return;
    case 'removeSpells': {
      const daily = casting.daily;
      if (!daily) return;
      for (const [uses, removals] of Object.entries(mod.daily ?? {})) {
        const existing = daily[uses];
        if (existing)
          daily[uses] = existing.filter(spell => !removals.includes(spell));
      }
    }
  }
}

function addSpells(
  casting: RawSpellcasting,
  mod: Extract<SpellModification, { mode: 'addSpells' }>
) {
  for (const [level, next] of Object.entries(mod.spells ?? {})) {
    casting.spells ??= {};
    const existing = casting.spells[level];
    casting.spells[level] = {
      ...existing,
      ...next,
      spells: [...(existing?.spells ?? []), ...(next.spells ?? [])].sort(
        compareSpells
      ),
    };
  }
  if (mod.will) casting.will = [...(casting.will ?? []), ...mod.will];
  for (const [uses, spells] of Object.entries(mod.daily ?? {})) {
    casting.daily ??= {};
    casting.daily[uses] = [...(casting.daily[uses] ?? []), ...spells];
  }
}

function replaceCastingSpells(
  casting: RawSpellcasting,
  mod: Extract<SpellModification, { mode: 'replaceSpells' }>
) {
  for (const [level, replacements] of Object.entries(mod.spells ?? {})) {
    const existing = casting.spells?.[level]?.spells;
    if (existing) replaceSpells(existing, replacements);
  }
  for (const [uses, replacements] of Object.entries(mod.daily ?? {})) {
    const existing = casting.daily?.[uses];
    if (existing) replaceSpells(existing, replacements);
  }
}

function replaceSpells(
  existing: string[],
  replacements: { replace: string; with: string | string[] }[]
) {
  for (const replacement of replacements) {
    const index = existing.indexOf(replacement.replace);
    if (index >= 0) existing.splice(index, 1, ...[replacement.with].flat());
  }
  existing.sort(compareSpells);
}

function compareSpells(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  return left < right ? -1 : Number(left > right);
}
