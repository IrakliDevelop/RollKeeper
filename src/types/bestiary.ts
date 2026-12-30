export interface ProcessedTrait {
  name: string;
  text: string;
}

export interface ProcessedMonster {
  id: string;
  name: string;
  size: string[];
  type: string | { type: string; tags?: string[] };
  alignment: string;
  ac: string;
  hp: string;
  speed: string;
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
  saves: string;
  skills: string;
  resistances: string;
  immunities: string;
  vulnerabilities: string;
  senses: string;
  passivePerception: number;
  languages: string;
  cr: string;
  traits?: ProcessedTrait[];
  actions?: ProcessedTrait[];
  reactions?: ProcessedTrait[];
  bonusActions?: ProcessedTrait[];
  legendaryActions?: ProcessedTrait[];
  source: string;
  page: number;
  /** Monster has token art on 5e.tools (true for all current bestiary data). */
  hasToken?: boolean;
  /** RAW source code (XMM, FTD…) for token URLs — `source` is display-formatted. */
  tokenSource?: string;

  // Numeric values for encounter use
  acValue: number;
  hpAverage: number;
  hpFormula: string;
  /**
   * HP text from the stat block when it has no fixed number, e.g. a summon's
   * "40 + 10 for each spell level above 4th". `hpAverage` is 0 then.
   */
  hpSpecial?: string;
  legendaryActionCount: number; // 0 if no legendary actions
  conditionImmunities: string[];

  // Spellcasting data (raw for encounter tracker)
  spellcastingEntries?: ProcessedSpellcasting[];
}

export interface ProcessedSpellcasting {
  name: string;
  headerText: string;
  ability?: string;
  dc?: number;
  toHit?: number;
  spells: Record<string, ProcessedSpellLevel>; // key = spell level ("0", "1", etc.)
  will?: string[]; // At-will spells, cleaned names
  daily?: Record<string, string[]>; // key = uses per day ("1e", "3"), cleaned names
}

export interface ProcessedSpellLevel {
  slots?: number;
  spells: string[]; // Cleaned spell names (no {@spell} tags)
}

export interface RawMonsterData {
  name: string;
  size?: string | string[];
  type?: string | { type: string; tags: string[] };
  alignment?: (
    | string
    | { alignment: string; chance?: number; entry?: string }
  )[];
  ac?: (number | { ac: number; from: string[] })[];
  hp?: { average?: number; formula?: string; special?: string };
  speed?: {
    [key: string]: number | boolean | { number: number; condition: string };
  };
  str?: number;
  dex?: number;
  con?: number;
  int?: number;
  wis?: number;
  cha?: number;
  save?: { [ability: string]: string };
  skill?: { [name: string]: string };
  resist?: (
    | string
    | { resist: (string | { resist: string[]; note: string })[]; note: string }
    | { special: string }
  )[];
  immune?: (
    | string
    | { immune: string[]; note: string }
    | { special: string }
  )[];
  vulnerable?: (
    | string
    | { vulnerable: string[]; note: string }
    | { special: string }
  )[];
  senses?: unknown[];
  passive?: number;
  languages?: string[];
  cr?: unknown;
  trait?: { name: string; entries: string[] }[];
  action?: { name: string; entries: string[] }[];
  legendary?: { name: string; entries: string[] }[];
  reaction?: { name: string; entries: string[] }[];
  bonus?: { name: string; entries: string[] }[];
  legendaryActions?: number;
  conditionImmune?: string[];
  spellcasting?: RawSpellcasting[];
  source: string;
  page?: number;
  hasToken?: boolean;
}

/**
 * A 5etools spell list entry. The lists are typed as strings, but some
 * monsters store hidden entries as `{ entry, hidden }` objects.
 */
export type RawSpellRef = string | { entry: string; hidden?: boolean };

export interface RawSpellcasting {
  name: string;
  type?: string;
  headerEntries?: string[];
  will?: string[];
  daily?: Record<string, string[]>;
  spells?: Record<
    string,
    {
      slots?: number;
      spells?: string[];
    }
  >;
}

// Bestiary filtering and search options
export interface BestiaryFilters {
  sizes: string[];
  types: string[];
  alignments: string[];
  crRange: {
    min?: number;
    max?: number;
  };
  sources: string[];
  searchQuery: string;
  hasLegendaryActions?: boolean;
  hasSpellcasting?: boolean;
  hasConditionImmunities?: boolean;
  hasDamageResistances?: boolean;
}

// Common creature types
export const CREATURE_TYPES = [
  'Aberration',
  'Beast',
  'Celestial',
  'Construct',
  'Dragon',
  'Elemental',
  'Fey',
  'Fiend',
  'Giant',
  'Humanoid',
  'Monstrosity',
  'Ooze',
  'Plant',
  'Undead',
];

// Common alignments
export const ALIGNMENTS = [
  'Lawful Good',
  'Neutral Good',
  'Chaotic Good',
  'Lawful Neutral',
  'True Neutral',
  'Chaotic Neutral',
  'Lawful Evil',
  'Neutral Evil',
  'Chaotic Evil',
  'Unaligned',
];

// Size categories
export const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];
