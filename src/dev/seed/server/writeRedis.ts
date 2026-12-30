import 'server-only';

import {
  campaignKey,
  campaignPlayerKey,
  campaignPlayersKey,
  SLIDING_TTL_SECONDS,
} from '@/lib/redis';
import type { Redis } from '@upstash/redis';
import type { SeedRedisPayload } from '../bundle';

/**
 * Relay room state for every battle map of the campaign
 * (`fieldnotes:room:<code>_<mapId>`, see src/lib/battlemapRoom.ts and the
 * relay's Redis backend). Cleared so the relay does not hand back a canvas
 * from before the reset.
 */
function relayRoomPattern(code: string): string {
  return `fieldnotes:room:${code}_*`;
}

/**
 * Replaces the seed campaign's Redis state: deletes every `campaign:<code>*`
 * key and its relay rooms, then writes the campaign record, the player set
 * and one player record per character — the same values
 * `PUT /api/campaign/[code]` and `POST /api/campaign/[code]/join` store.
 * Only touches keys of the seed campaign.
 */
export async function writeSeedToRedis(
  redis: Redis,
  payload: SeedRedisPayload,
  // The fixtures use a fixed date; stamp the load time so the DM page shows
  // the party as freshly synced instead of months stale.
  syncedAt: string = new Date().toISOString()
): Promise<{ deletedKeys: number }> {
  const { code } = payload;
  const stale = [
    ...(await redis.keys(`campaign:${code}`)),
    ...(await redis.keys(`campaign:${code}:*`)),
    ...(await redis.keys(relayRoomPattern(code))),
  ];
  if (stale.length > 0) await redis.del(...stale);

  const ttl = { ex: SLIDING_TTL_SECONDS };
  await redis.set(campaignKey(code), JSON.stringify(payload.campaign), ttl);
  await redis.sadd(
    campaignPlayersKey(code),
    '__init__',
    ...payload.players.map(p => p.playerId)
  );
  await redis.expire(campaignPlayersKey(code), SLIDING_TTL_SECONDS);
  for (const player of payload.players) {
    await redis.set(
      campaignPlayerKey(code, player.playerId),
      JSON.stringify({ ...player, lastSynced: syncedAt }),
      ttl
    );
  }
  return { deletedKeys: stale.length };
}
