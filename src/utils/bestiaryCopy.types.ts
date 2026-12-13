import type { RawMonsterData, RawSpellcasting } from '@/types/bestiary';

export type JsonFields = Record<string, unknown>;

export interface CopyReference {
  name: string;
  source: string;
}

type SpellReplacements = Record<
  string,
  Array<{ replace: string; with: string | string[] }>
>;

export type CopyModification =
  | 'remove'
  | {
      mode: 'replaceTxt';
      replace: string;
      with: string;
      flags?: string;
      props?: (string | null)[];
      tagInsensitive?: boolean;
    }
  | {
      mode: 'appendArr' | 'prependArr' | 'appendIfNotExistsArr';
      items: unknown;
    }
  | { mode: 'insertArr'; index: number; items: unknown }
  | { mode: 'replaceArr'; replace: string; items: unknown }
  | { mode: 'removeArr'; names?: string | string[]; items?: string | string[] }
  | { mode: 'setProp'; prop: string; value: unknown }
  | { mode: 'addSkills'; skills: Record<string, number> }
  | { mode: 'addSenses'; senses: Sense | Sense[] }
  | { mode: 'maxSize'; max: string }
  | { mode: 'scalarMultXp'; scalar: number; floor?: boolean }
  | {
      mode: 'scalarMultProp' | 'scalarAddProp';
      prop: string;
      scalar: number;
      floor?: boolean;
    }
  | {
      mode: 'prefixSuffixStringProp';
      prop: string;
      prefix?: string;
      suffix?: string;
    }
  | { mode: 'scalarAddHit' | 'scalarAddDc'; scalar: number }
  | {
      mode: 'addSpells';
      spells?: RawSpellcasting['spells'];
      will?: string[];
      daily?: Record<string, string[]>;
    }
  | {
      mode: 'replaceSpells';
      spells?: SpellReplacements;
      daily?: SpellReplacements;
    }
  | { mode: 'removeSpells'; daily?: Record<string, string[]> };

interface Sense {
  type: string;
  range: number;
}

export type CopyModifications = Record<
  string,
  CopyModification | CopyModification[]
>;

export interface CopyTemplate extends CopyReference {
  apply: {
    _root?: JsonFields;
    _mod?: CopyModifications;
  };
}

export type CopyableMonster = RawMonsterData &
  JsonFields & {
    _copy?: CopyReference & {
      _mod?: CopyModifications;
      _templates?: CopyReference[];
      _preserve?: Record<string, boolean>;
    };
    shortName?: boolean | string;
    isNamedCreature?: boolean;
  };
