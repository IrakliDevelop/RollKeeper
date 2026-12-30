import type { MonsterStatBlock, StatBlockEntry } from '@/types/encounter';

type EntryInput = Omit<StatBlockEntry, 'id'>;

export interface StatBlockInput
  extends Partial<
    Omit<
      MonsterStatBlock,
      'traits' | 'actions' | 'reactions' | 'bonusActions' | 'lairActions'
    >
  > {
  traits?: EntryInput[];
  actions?: EntryInput[];
  reactions?: EntryInput[];
  bonusActions?: EntryInput[];
  lairActions?: EntryInput[];
}

const SECTIONS = [
  'traits',
  'actions',
  'reactions',
  'bonusActions',
  'lairActions',
] as const;

/**
 * A complete hand-authored stat block. Every entry gets a fixed id
 * (`<prefix>-<section>-<n>`) so the seed never relies on
 * `ensureStatBlockEntryIds`' random ids.
 */
export function seedStatBlock(
  prefix: string,
  input: StatBlockInput
): MonsterStatBlock {
  const block: MonsterStatBlock = {
    str: 10,
    dex: 10,
    con: 10,
    int: 10,
    wis: 10,
    cha: 10,
    saves: '',
    skills: '',
    speed: '30 ft.',
    resistances: '',
    immunities: '',
    vulnerabilities: '',
    conditionImmunities: [],
    senses: '',
    passivePerception: 10,
    cr: '1',
    type: 'humanoid',
    size: 'M',
    languages: 'Common',
    alignment: 'Neutral',
    hpFormula: '',
    ...input,
    traits: [],
    actions: [],
    reactions: [],
    bonusActions: [],
    lairActions: [],
  };
  for (const section of SECTIONS) {
    block[section] = (input[section] ?? []).map((entry, i) => ({
      id: `${prefix}-${section}-${i}`,
      ...entry,
    }));
  }
  return block;
}

/**
 * Re-keys a bestiary stat block's entries with fixed ids. The converter
 * (`buildMonsterStatBlock`) leaves ids empty and `ensureStatBlockEntryIds`
 * would fill them randomly; fixing them first keeps the seed deterministic
 * and the encounter abilities aligned with the entries.
 */
export function withFixedEntryIds(
  prefix: string,
  block: MonsterStatBlock
): MonsterStatBlock {
  const out: MonsterStatBlock = { ...block };
  for (const section of SECTIONS) {
    out[section] = (block[section] ?? []).map((entry, i) => ({
      ...entry,
      id: `${prefix}-${section}-${i}`,
    }));
  }
  return out;
}
