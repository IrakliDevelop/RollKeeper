import type { CampaignNPC, MonsterSpellcasting } from '@/types/encounter';
import type { Spell } from '@/types/character';
import {
  getNPCSpellSlots,
  calculateNPCSpellAttack,
  calculateNPCSpellDC,
  getNPCSpellcastingAbilityScore,
  getProficiencyBonusFromCR,
} from '@/utils/npcSpellcasting';

function buildPerDayMap(spells: Spell[]): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const spell of spells) {
    if (spell.freeCastMax && spell.freeCastMax > 0) {
      const key = String(spell.freeCastMax);
      if (!map[key]) map[key] = [];
      map[key].push(spell.name);
    }
  }
  return map;
}

function buildSlotMap(
  slots: Record<number, number>,
  slotsUsed: Record<number, number>
): Record<string, { max: number; used: number }> {
  const map: Record<string, { max: number; used: number }> = {};
  for (const [level, max] of Object.entries(slots)) {
    if (max > 0) {
      map[String(level)] = { max, used: slotsUsed[Number(level)] ?? 0 };
    }
  }
  return map;
}

/** Leveled spells cast with slots (no free casts), by level. */
function buildSpellsByLevel(spells: Spell[]): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const spell of spells) {
    if (spell.level < 1 || spell.freeCastMax !== undefined) continue;
    const key = String(spell.level);
    if (!map[key]) map[key] = [];
    if (!map[key].includes(spell.name)) map[key].push(spell.name);
  }
  return map;
}

/** Spells cast without limit: free casts marked at will, and cantrips. */
function buildAtWill(spells: Spell[]): string[] {
  const names: string[] = [];
  for (const spell of spells) {
    const atWill =
      spell.freeCastMax === 0 ||
      (spell.level === 0 && spell.freeCastMax === undefined);
    if (atWill && !names.includes(spell.name)) names.push(spell.name);
  }
  return names;
}

function buildUsedSpellsMap(spells: Spell[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const spell of spells) {
    if (spell.freeCastMax && spell.freeCastMax > 0 && spell.freeCastsUsed) {
      map[spell.name] = spell.freeCastsUsed;
    }
  }
  return map;
}

export function buildNpcSpellcasting(
  npc: CampaignNPC
): MonsterSpellcasting | undefined {
  if (!npc.spellcasting) return undefined;
  const sc = npc.spellcasting;
  const abilityScores = npc.monsterStatBlock ?? npc.abilityScores;
  const abilityScore = abilityScores
    ? getNPCSpellcastingAbilityScore(
        sc.ability,
        abilityScores as Parameters<typeof getNPCSpellcastingAbilityScore>[1]
      )
    : 10;
  const profBonus = npc.monsterStatBlock
    ? getProficiencyBonusFromCR(npc.monsterStatBlock.cr)
    : (npc.proficiencyBonus ?? 2);
  const slots = getNPCSpellSlots(sc.casterLevel, sc.slotOverrides);
  const spellsByLevel = buildSpellsByLevel(sc.spells ?? []);
  return {
    ability: sc.ability,
    dc: calculateNPCSpellDC(sc, abilityScore, profBonus),
    toHit: calculateNPCSpellAttack(sc, abilityScore, profBonus),
    atWill: buildAtWill(sc.spells ?? []),
    perDay: buildPerDayMap(sc.spells ?? []),
    slots: buildSlotMap(slots, sc.slotsUsed),
    ...(Object.keys(spellsByLevel).length > 0 ? { spellsByLevel } : {}),
    usedSpells: buildUsedSpellsMap(sc.spells ?? []),
  };
}
