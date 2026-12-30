import { ProcessedMonster, ProcessedSpellcasting } from '@/types/bestiary';
import {
  EncounterEntity,
  MonsterAbility,
  MonsterStatBlock,
  LegendaryActionPool,
  MonsterSpellcasting,
  TokenCellSize,
} from '@/types/encounter';
import {
  ensureStatBlockEntryIds,
  buildAbilitiesFromNormalizedBlock,
} from '@/utils/statBlockAbilities';
import { bestiaryTokenUrl } from '@/utils/bestiaryTokenUrl';

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

/**
 * Parse recharge notation from action name.
 * Examples: "Fire Breath {@recharge 5}" → rechargeOn: 5
 *           "Animate Chains (Recharges after a Short or Long Rest)" → restType: 'short'
 *           "Fire Breath (Recharge 5-6)" → rechargeOn: 5
 */
export function parseRechargeFromName(name: string): {
  cleanName: string;
  usageType: MonsterAbility['usageType'];
  rechargeOn?: number;
  maxUses?: number;
  restType?: 'short' | 'long';
} {
  // {@recharge N} pattern
  const rechargeMatch = name.match(/\{@recharge\s+(\d+)\}/);
  if (rechargeMatch) {
    return {
      cleanName: name.replace(/\s*\{@recharge\s+\d+\}\s*/g, '').trim(),
      usageType: 'recharge',
      rechargeOn: parseInt(rechargeMatch[1], 10),
    };
  }

  // "(Recharge N-N)" pattern — e.g., "(Recharge 5-6)"
  const rechargeRangeMatch = name.match(/\(Recharge\s+(\d+)-(\d+)\)/i);
  if (rechargeRangeMatch) {
    return {
      cleanName: name.replace(rechargeRangeMatch[0], '').trim(),
      usageType: 'recharge',
      rechargeOn: parseInt(rechargeRangeMatch[1], 10),
    };
  }

  // "(Recharges after a Short or Long Rest)" pattern
  const shortRestMatch = name.match(
    /\(Recharges? after a Short or Long Rest\)/i
  );
  if (shortRestMatch) {
    return {
      cleanName: name.replace(shortRestMatch[0], '').trim(),
      usageType: 'per-rest',
      restType: 'short',
    };
  }

  // "(Recharges after a Long Rest)" pattern
  const longRestMatch = name.match(/\(Recharges? after a Long Rest\)/i);
  if (longRestMatch) {
    return {
      cleanName: name.replace(longRestMatch[0], '').trim(),
      usageType: 'per-rest',
      restType: 'long',
    };
  }

  // "(X/Day)" pattern — also handles "(X/Day, or Y/Day in Lair)" variants
  const perDayMatch = name.match(/\((\d+)\/Day(?:[^)]*)?\)/i);
  if (perDayMatch) {
    return {
      cleanName: name.replace(perDayMatch[0], '').trim(),
      usageType: 'per-day',
      maxUses: parseInt(perDayMatch[1], 10),
    };
  }

  return { cleanName: name, usageType: 'unlimited' };
}

/**
 * Build a short read-mode usage label for a stat block entry (e.g. "3/Day").
 * Returns null when the entry has no configured uses, or when the entry name
 * already conveys the usage (e.g. "(1/Day)", "(Recharge 5-6)") so we don't
 * duplicate it in the display.
 */
export function formatUsesLabel(name: string, uses?: number): string | null {
  if (uses == null || uses <= 0) return null;
  // Name already carries a usage marker — the DM's uses count is redundant.
  if (parseRechargeFromName(name).usageType !== 'unlimited') return null;
  return `${uses}/Day`;
}

function buildLegendaryActionPool(
  monster: ProcessedMonster
): LegendaryActionPool | undefined {
  if (!monster.legendaryActions || monster.legendaryActions.length === 0)
    return undefined;

  return {
    maxActions: monster.legendaryActionCount || 3,
    usedActions: 0,
    actions: monster.legendaryActions.map(la => {
      // Parse cost from name like "Wing Attack (Costs 2 Actions)"
      const costMatch = la.name.match(/\(Costs?\s+(\d+)\s+Actions?\)/i);
      const cost = costMatch ? parseInt(costMatch[1], 10) : 1;
      const cleanName = la.name
        .replace(/\(Costs?\s+\d+\s+Actions?\)/i, '')
        .trim();

      return {
        id: generateId(),
        name: cleanName,
        cost,
        description: la.text,
      };
    }),
  };
}

function addSpells(list: string[], spells: string[]): void {
  for (const spell of spells) if (!list.includes(spell)) list.push(spell);
}

interface SpellLists {
  atWill: string[];
  perDay: Record<string, string[]>;
  slots: Record<string, { max: number; used: number }>;
  spellsByLevel: Record<string, string[]>;
}

/** `daily` keys are uses per day, with an "e" for "each" ("1e" → "1"). */
function addDailySpells(
  lists: SpellLists,
  daily: Record<string, string[]> | undefined
): void {
  for (const [uses, spells] of Object.entries(daily ?? {})) {
    const count = parseInt(uses, 10);
    if (!Number.isFinite(count) || count <= 0) continue;
    const key = String(count);
    lists.perDay[key] = lists.perDay[key] ?? [];
    addSpells(lists.perDay[key], spells ?? []);
  }
}

/** Cantrips are at will; leveled spells are kept by level beside their slots. */
function addLeveledSpells(
  lists: SpellLists,
  spells: ProcessedSpellcasting['spells'] | undefined
): void {
  for (const [level, data] of Object.entries(spells ?? {})) {
    const names = data.spells ?? [];
    if (level === '0') {
      addSpells(lists.atWill, names);
      continue;
    }
    const slots = data.slots ?? 0;
    if (slots > 0 && !lists.slots[level]) {
      lists.slots[level] = { max: slots, used: 0 };
    }
    if (names.length === 0) continue;
    lists.spellsByLevel[level] = lists.spellsByLevel[level] ?? [];
    addSpells(lists.spellsByLevel[level], names);
  }
}

/**
 * The encounter copy of a bestiary creature's spellcasting. Every entry
 * (Spellcasting, Innate Spellcasting, …) is merged; the first entry gives
 * the ability, save DC and attack bonus.
 */
function buildMonsterSpellcasting(
  monster: ProcessedMonster
): MonsterSpellcasting | undefined {
  const entries = monster.spellcastingEntries ?? [];
  if (entries.length === 0) return undefined;

  const primary = entries[0];
  const lists: SpellLists = {
    atWill: [],
    perDay: {},
    slots: {},
    spellsByLevel: {},
  };
  for (const entry of entries) {
    addSpells(lists.atWill, entry.will ?? []);
    addDailySpells(lists, entry.daily);
    addLeveledSpells(lists, entry.spells);
  }

  const { atWill, perDay, slots, spellsByLevel } = lists;
  return {
    ability: primary.ability ?? 'Intelligence',
    dc: primary.dc ?? 10,
    toHit: primary.toHit ?? 0,
    atWill,
    perDay,
    slots: Object.keys(slots).length > 0 ? slots : undefined,
    ...(Object.keys(spellsByLevel).length > 0 ? { spellsByLevel } : {}),
    usedSpells: {},
  };
}

/**
 * Calculate ability modifier from score
 */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** Parse a CR string ("1/8", "1/4", "1/2", "3", "24") to a number. */
function crToNumber(cr: string): number {
  if (!cr) return 0;
  if (cr.includes('/')) {
    const [numerator, denominator] = cr.split('/');
    return parseInt(numerator, 10) / parseInt(denominator, 10);
  }
  return parseFloat(cr) || 0;
}

/** Standard 5e proficiency-bonus-by-CR formula (CR 0–4 → +2). */
export function proficiencyBonusForCr(cr: string): number {
  const crNum = crToNumber(cr);
  return 2 + Math.floor(Math.max(crNum - 1, 0) / 4);
}

/** 5eTools size code → token cells: T/S/M 1, L 2, H 3, G 4 (unknown → 1). */
export function sizeCodeToTokenCells(code: string | undefined): TokenCellSize {
  switch (code) {
    case 'L':
      return 2;
    case 'H':
      return 3;
    case 'G':
      return 4;
    default:
      return 1;
  }
}

/**
 * Build a full stat block from a ProcessedMonster for display in the encounter tracker.
 */
export function buildMonsterStatBlock(
  monster: ProcessedMonster,
  overrides?: MonsterOverrides
): MonsterStatBlock {
  const typeStr =
    typeof monster.type === 'string' ? monster.type : monster.type.type;
  return {
    str: overrides?.abilityScoreOverrides?.str ?? monster.str,
    dex: overrides?.abilityScoreOverrides?.dex ?? monster.dex,
    con: overrides?.abilityScoreOverrides?.con ?? monster.con,
    int: overrides?.abilityScoreOverrides?.int ?? monster.int,
    wis: overrides?.abilityScoreOverrides?.wis ?? monster.wis,
    cha: overrides?.abilityScoreOverrides?.cha ?? monster.cha,
    saves: monster.saves,
    skills: monster.skills,
    speed: monster.speed,
    resistances: monster.resistances,
    immunities: monster.immunities,
    vulnerabilities: monster.vulnerabilities,
    conditionImmunities: monster.conditionImmunities,
    senses: monster.senses,
    passivePerception: monster.passivePerception,
    traits: (monster.traits ?? []).map(t => ({ name: t.name, text: t.text })),
    actions: (monster.actions ?? []).map(a => ({ name: a.name, text: a.text })),
    reactions: (monster.reactions ?? []).map(r => ({
      name: r.name,
      text: r.text,
    })),
    bonusActions: (monster.bonusActions ?? []).map(a => ({
      name: a.name,
      text: a.text,
    })),
    lairActions: [],
    cr: monster.cr,
    type: typeStr,
    size: monster.size.join(', '),
    languages: monster.languages,
    alignment: monster.alignment,
    hpFormula: monster.hpFormula,
    ...(monster.hpSpecial ? { hpSpecial: monster.hpSpecial } : {}),
  };
}

/**
 * Every 5e creature has at least 1 HP. A creature whose base HP is missing or
 * below 1 (a caster-dependent summon, a story NPC with no stat line) starts at
 * 1 HP and is flagged so the DM sets its real max HP.
 */
export function floorCreatureHp(hp: number): {
  hp: number;
  hpNeedsSetting?: true;
} {
  return hp >= 1 ? { hp } : { hp: 1, hpNeedsSetting: true };
}

export interface MonsterOverrides {
  nameOverride?: string;
  color?: string;
  hpOverride?: number;
  acOverride?: number;
  abilityScoreOverrides?: Partial<
    Record<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', number>
  >;
  /** Fully edited stat block (pre-add editor). Adopted verbatim; abilities are rebuilt from it. */
  statBlockOverride?: MonsterStatBlock;
  initiativeModifierOverride?: number;
  proficiencyBonusOverride?: number;
}

/**
 * Convert a ProcessedMonster into an EncounterEntity ready for use in combat.
 * Each call creates a new instance with a unique ID.
 */
export function monsterToEncounterEntity(
  monster: ProcessedMonster,
  options?: MonsterOverrides
): Omit<EncounterEntity, 'id'> {
  const { hp, hpNeedsSetting } = floorCreatureHp(
    options?.hpOverride ?? monster.hpAverage
  );
  const ac = options?.acOverride ?? monster.acValue;
  const statBlock = ensureStatBlockEntryIds(
    options?.statBlockOverride ?? buildMonsterStatBlock(monster, options)
  );
  const dex =
    options?.statBlockOverride?.dex ??
    options?.abilityScoreOverrides?.dex ??
    monster.dex;

  return {
    type: 'monster',
    name: options?.nameOverride ?? monster.name,
    initiative: null,
    initiativeModifier:
      options?.initiativeModifierOverride ?? abilityModifier(dex),
    proficiencyBonus:
      options?.proficiencyBonusOverride ??
      proficiencyBonusForCr(options?.statBlockOverride?.cr ?? monster.cr),
    currentHp: hp,
    maxHp: hp,
    ...(hpNeedsSetting ? { hpNeedsSetting } : {}),
    tempHp: 0,
    armorClass: ac,
    conditions: [],
    monsterSourceId: monster.id,
    monsterStatBlock: statBlock,
    abilities: buildAbilitiesFromNormalizedBlock(statBlock),
    legendaryActions: buildLegendaryActionPool(monster),
    spellcasting: buildMonsterSpellcasting(monster),
    color: options?.color,
    isHidden: false,
    tokenSize: sizeCodeToTokenCells(monster.size[0]),
    avatarUrl:
      monster.hasToken && monster.tokenSource
        ? bestiaryTokenUrl(monster.tokenSource, monster.name)
        : undefined,
  };
}

/**
 * Create a lair action entity for a monster.
 */
export function createLairEntity(
  monsterName: string,
  lairActions: Array<{ name: string; description: string }>,
  regionalEffects?: string[]
): Omit<EncounterEntity, 'id'> {
  return {
    type: 'lair',
    name: `${monsterName}'s Lair`,
    initiative: 20,
    initiativeModifier: 0,
    currentHp: 0,
    maxHp: 0,
    tempHp: 0,
    armorClass: 0,
    conditions: [],
    lairActions: lairActions.map(la => ({
      id: generateId(),
      name: la.name,
      description: la.description,
      usedThisRound: false,
    })),
    regionalEffects,
    isHidden: false,
  };
}
