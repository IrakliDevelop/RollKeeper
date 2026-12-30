import 'server-only';

import { loadAllBestiary } from '@/utils/bestiaryDataLoader';
import { loadAllSpells } from '@/utils/spellDataLoader';
import type { SeedSources } from '../sources';

/** Reads the real bestiary and spell data the seed is built from. */
export async function loadSeedSources(): Promise<SeedSources> {
  const [monsters, spells] = await Promise.all([
    loadAllBestiary(),
    loadAllSpells(),
  ]);
  return { monsters, spells };
}
