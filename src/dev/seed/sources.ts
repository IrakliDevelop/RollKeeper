import {
  convertFormDataToSpell,
  convertProcessedSpellToFormData,
} from '@/utils/spellConversion';
import { SEED_EPOCH_ISO } from './constants';
import type { Spell } from '@/types/character';
import type { ProcessedMonster } from '@/types/bestiary';
import type { ProcessedSpell } from '@/types/spells';

/**
 * The game data the seed is built from: real bestiary and spell entries,
 * loaded server-side by `loadSeedSources` and passed in, so the fixture
 * builders themselves stay pure and testable.
 */
export interface SeedSources {
  monsters: ProcessedMonster[];
  spells: ProcessedSpell[];
}

/** One bestiary entry by name and raw source code ("MM", "XMM", "XPHB"). */
export function findMonster(
  sources: SeedSources,
  name: string,
  source: string
): ProcessedMonster {
  const monster = sources.monsters.find(
    m => m.name === name && m.source === source
  );
  if (!monster) throw new Error(`Seed monster missing: ${name} (${source})`);
  return monster;
}

/** 2024 spells display their source as PHB2024 (see sourceUtils). */
const PREFERRED_SPELL_SOURCES = ['PHB2024', 'PHB'];

function findSpell(sources: SeedSources, name: string): ProcessedSpell {
  for (const source of PREFERRED_SPELL_SOURCES) {
    const spell = sources.spells.find(
      s => s.name === name && s.source === source
    );
    if (spell) return spell;
  }
  throw new Error(`Seed spell missing: ${name}`);
}

export interface SeedSpellOptions {
  prepared?: boolean;
  alwaysPrepared?: boolean;
  /** 0 = at will; 1+ = free casts per long rest. */
  freeCastMax?: number;
  freeCastsUsed?: number;
  castingSource?: string;
}

/**
 * A character/NPC spell built by the same converters the spellbook's
 * "add spell" uses, with a fixed id and timestamps.
 */
export function seedSpell(
  sources: SeedSources,
  id: string,
  name: string,
  options: SeedSpellOptions = {}
): Spell {
  const formData = convertProcessedSpellToFormData(findSpell(sources, name));
  const spell = convertFormDataToSpell(
    {
      ...formData,
      isPrepared: options.prepared ?? false,
      isAlwaysPrepared: options.alwaysPrepared ?? false,
      castingSource: options.castingSource ?? '',
      freeCastMode:
        options.freeCastMax === undefined
          ? 'normal'
          : options.freeCastMax === 0
            ? 'at_will'
            : 'innate',
      freeCastMax: options.freeCastMax ?? 1,
    },
    id
  );
  return {
    ...spell,
    ...(options.freeCastsUsed !== undefined
      ? { freeCastsUsed: options.freeCastsUsed }
      : {}),
    createdAt: SEED_EPOCH_ISO,
    updatedAt: SEED_EPOCH_ISO,
  };
}
