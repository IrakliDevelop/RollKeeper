import {
  SEED_CAMPAIGN_CODE,
  SEED_CAMPAIGN_NAME,
  SEED_EPOCH_ISO,
  seedTime,
} from '../constants';
import { buildBrakka } from './brakka';
import { buildPip } from './pip';
import { buildSereth } from './sereth';
import { buildWren } from './wren';
import type { SeedSources } from '../sources';
import type { CharacterState } from '@/types/character';
import type { PlayerCharacter } from '@/types/player';

/** The party, in roster order: caster, martial, warlock, low-level rogue. */
export function buildSeedCharacters(sources: SeedSources): CharacterState[] {
  return [buildSereth(sources), buildBrakka(), buildWren(sources), buildPip()];
}

/**
 * Roster entries as `playerStore` keeps them after "Join campaign"
 * (`handleJoinCampaign` in src/app/player/page.tsx): linked to the seed
 * campaign with sync and auto-sync on.
 */
export function buildRosterEntry(
  character: CharacterState,
  index: number
): PlayerCharacter {
  const at = new Date(SEED_EPOCH_ISO);
  return {
    id: character.id,
    name: character.name,
    race: character.race,
    class: character.class.name,
    level: character.totalLevel ?? character.level,
    createdAt: at,
    updatedAt: at,
    lastPlayed: new Date(seedTime(index)),
    characterData: character,
    tags: ['seed'],
    isArchived: false,
    campaignCode: SEED_CAMPAIGN_CODE,
    campaignName: SEED_CAMPAIGN_NAME,
    syncEnabled: true,
    autoSync: true,
    lastSyncedAt: SEED_EPOCH_ISO,
  };
}
