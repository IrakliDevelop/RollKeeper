import { DEFAULT_COMBAT_CONFIG } from '@/types/encounter';
import {
  SEED_BATTLE_MAP_ID,
  SEED_CAMPAIGN_CODE,
  SEED_CAMPAIGN_NAME,
  SEED_CHARACTER_IDS,
  SEED_COMBAT_LOG_ARCHIVE_ID,
  SEED_DM_ID,
  SEED_ENCOUNTER_IDS,
  SEED_EPOCH_ISO,
  SEED_LINKS,
  SEED_LOCATION_ID,
  SEED_STORE_KEYS,
  SEED_STORE_VERSIONS,
  SEED_VERSION,
} from './constants';
import {
  buildSeedCalendar,
  buildSeedCampaign,
  buildSeedCombatLog,
  buildSeedMagicItems,
} from './campaign';
import { buildRosterEntry, buildSeedCharacters } from './characters';
import { buildSeedEncounters } from './encounters';
import { buildSeedBattleMap, buildSeedLocation } from './maps';
import { buildSeedNpcs } from './npcs';
import type { SeedSources } from './sources';
import type { CampaignData, CampaignPlayerData } from '@/types/campaign';
import type { CharacterState } from '@/types/character';

/** What the Redis side of the seed holds (same shapes the campaign APIs write). */
export interface SeedRedisPayload {
  code: string;
  campaign: CampaignData;
  players: CampaignPlayerData[];
}

export interface SeedBundle {
  seedVersion: number;
  campaignCode: string;
  dmId: string;
  /** localStorage key → raw value, exactly as each store persists it. */
  entries: Record<string, string>;
  redis: SeedRedisPayload;
  links: typeof SEED_LINKS;
  summary: SeedSummary;
}

export interface SeedSummary {
  characters: string[];
  npcs: string[];
  encounters: string[];
  battleMaps: string[];
  locations: string[];
}

function persisted(
  store: keyof typeof SEED_STORE_KEYS,
  state: unknown
): [string, string] {
  return [
    SEED_STORE_KEYS[store],
    JSON.stringify({ state, version: SEED_STORE_VERSIONS[store] }),
  ];
}

function playerRecord(character: CharacterState): CampaignPlayerData {
  return {
    playerId: character.id,
    playerName: character.playerName || character.name,
    characterId: character.id,
    characterName: character.name,
    characterData: character,
    lastSynced: SEED_EPOCH_ISO,
  };
}

/**
 * Builds the whole seed from the given game data. Pure and deterministic:
 * the same sources always give byte-identical entries.
 */
export function buildSeedBundle(sources: SeedSources): SeedBundle {
  const characters = buildSeedCharacters(sources);
  const npcs = buildSeedNpcs(sources);
  const encounters = buildSeedEncounters(sources, characters, npcs);
  const battleMap = buildSeedBattleMap(encounters);
  const location = buildSeedLocation();
  const code = SEED_CAMPAIGN_CODE;

  const entries = Object.fromEntries([
    persisted('player', {
      characters: characters.map(buildRosterEntry),
      characterTombstones: {},
      activeCharacterId: SEED_CHARACTER_IDS.caster,
      settings: {
        enableDeathAnimation: false,
        enableLevelUpAnimation: false,
        enableCombatStartBanner: true,
      },
      lastSelectedCharacterId: SEED_CHARACTER_IDS.caster,
    }),
    persisted('dm', { dmId: SEED_DM_ID, campaigns: [buildSeedCampaign()] }),
    persisted('npc', {
      npcsByCampaign: { [code]: npcs },
      appliedShopSaleIds: {},
      shopSalesLogByNpc: {},
    }),
    persisted('encounter', {
      encounters,
      activeEncounterId: SEED_ENCOUNTER_IDS.active,
      encounterTombstones: {},
      combatConfig: {
        ...DEFAULT_COMBAT_CONFIG,
        enemyHpDisplay: 'label',
        enemyConditionsDisplay: 'on',
      },
    }),
    persisted('battleMap', {
      battleMaps: { [code]: { [SEED_BATTLE_MAP_ID]: battleMap } },
    }),
    persisted('location', {
      locations: { [code]: { [SEED_LOCATION_ID]: location } },
    }),
    persisted('calendar', { calendars: [buildSeedCalendar()] }),
    persisted('combatLog', {
      encounters: { [SEED_COMBAT_LOG_ARCHIVE_ID]: buildSeedCombatLog() },
      combatLogTombstones: {},
      activeArchiveId: SEED_COMBAT_LOG_ARCHIVE_ID,
    }),
    persisted('magicItems', {
      itemsByCampaign: { [code]: buildSeedMagicItems() },
    }),
  ]);

  return {
    seedVersion: SEED_VERSION,
    campaignCode: code,
    dmId: SEED_DM_ID,
    entries,
    redis: {
      code,
      campaign: {
        dmId: SEED_DM_ID,
        campaignName: SEED_CAMPAIGN_NAME,
        createdAt: SEED_EPOCH_ISO,
      },
      players: characters.map(playerRecord),
    },
    links: SEED_LINKS,
    summary: {
      characters: characters.map(c => c.name),
      npcs: npcs.map(n => n.name),
      encounters: encounters.map(e => e.name),
      battleMaps: [battleMap.name],
      locations: [location.name],
    },
  };
}
