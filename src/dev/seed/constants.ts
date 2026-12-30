/**
 * Fixed identities and timestamps for the local seed dataset
 * (`npm run dev:seeded`, `/dev/seed`). Everything here is fictional and
 * deterministic: no `Date.now`, no `Math.random`, so two builds of the seed
 * are byte-identical and changes can be compared against a stable baseline.
 */

/** Bump when the seed's contents change shape, so reports can quote it. */
export const SEED_VERSION = 1;

export const SEED_CAMPAIGN_CODE = 'SEEDCAMP';
export const SEED_CAMPAIGN_NAME = 'The Saltreed Marches';
/** The DM identity in the seeded dmStore AND the Redis campaign record. */
export const SEED_DM_ID = 'dm-seed-local';

/** Every seeded record is stamped with this time (or a fixed offset of it). */
export const SEED_EPOCH_ISO = '2026-01-01T00:00:00.000Z';
export const SEED_EPOCH_MS = Date.parse(SEED_EPOCH_ISO);

/** A fixed ISO time `minutes` after the seed epoch. */
export function seedTime(minutes: number): string {
  return new Date(SEED_EPOCH_MS + minutes * 60_000).toISOString();
}

export const SEED_CHARACTER_IDS = {
  caster: 'seed-pc-sereth',
  martial: 'seed-pc-brakka',
  warlock: 'seed-pc-wren',
  novice: 'seed-pc-pip',
} as const;

export const SEED_NPC_IDS = {
  caster: 'npc-seed-ilsabet',
  martial: 'npc-seed-dorran',
  shopkeeper: 'npc-seed-mabel',
  monster: 'npc-seed-bog-lurker',
} as const;

export const SEED_ENCOUNTER_IDS = {
  active: 'enc-seed-bridge',
  planned: 'enc-seed-crypt',
} as const;

export const SEED_BATTLE_MAP_ID = 'bm-seed-bridge';
export const SEED_LOCATION_ID = 'loc-seed-marches';
export const SEED_COMBAT_LOG_ARCHIVE_ID = 'combat-log-seed-bridge';

/** The persisted store keys and versions the seed writes (see src/store). */
export const SEED_STORE_KEYS = {
  player: 'rollkeeper-player-data',
  dm: 'rollkeeper-dm-data',
  encounter: 'rollkeeper-encounter-data',
  npc: 'rollkeeper-npc-data',
  calendar: 'rollkeeper-calendar-data',
  location: 'rollkeeper-location-data',
  battleMap: 'rollkeeper-battlemap-data',
  combatLog: 'rollkeeper-combat-log',
  magicItems: 'rollkeeper-dm-magic-item-library',
} as const;

export const SEED_STORE_VERSIONS: Record<keyof typeof SEED_STORE_KEYS, number> =
  {
    player: 1,
    dm: 1,
    encounter: 2,
    npc: 4,
    calendar: 3,
    location: 0,
    battleMap: 0,
    combatLog: 2,
    magicItems: 1,
  };

/** The pages a tester opens after loading the seed. */
export const SEED_LINKS = {
  campaign: `/dm/campaign/${SEED_CAMPAIGN_CODE}`,
  encounters: `/dm/campaign/${SEED_CAMPAIGN_CODE}/encounters`,
  battleMap: `/dm/campaign/${SEED_CAMPAIGN_CODE}/battlemaps/${SEED_BATTLE_MAP_ID}`,
  roster: '/player',
  character: `/player/characters/${SEED_CHARACTER_IDS.caster}`,
} as const;
