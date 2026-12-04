import type { Redis } from '@upstash/redis';

import { campaignMessageHashKey, campaignMessagesKey } from '@/lib/redis';
import type { DmMessage } from '@/types/sharedState';

/**
 * A player's pending DM messages, stored as a Redis hash (field = message id,
 * value = message JSON). Sending is one `HSET` per player and acknowledging
 * is one `HDEL`, so concurrent sends and acks can't overwrite each other.
 */

const parseMessage = (value: unknown): DmMessage =>
  (typeof value === 'string' ? JSON.parse(value) : value) as DmMessage;

/** Send order: `sentAt` (ISO timestamp), then id for ties. */
function compareSendOrder(a: DmMessage, b: DmMessage): number {
  const aSent = String(a.sentAt ?? '');
  const bSent = String(b.sentAt ?? '');
  if (aSent !== bSent) return aSent < bSent ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

export async function enqueueDmMessage(
  redis: Redis,
  code: string,
  playerIds: string[],
  message: DmMessage,
  ttlSeconds: number
): Promise<void> {
  const value = JSON.stringify(message);
  const pipeline = redis.pipeline();
  for (const playerId of playerIds) {
    const key = campaignMessageHashKey(code, playerId);
    pipeline.hset(key, { [message.id]: value });
    pipeline.expire(key, ttlSeconds);
  }
  await pipeline.exec();
}

export async function readDmMessages(
  redis: Redis,
  code: string,
  playerId: string
): Promise<DmMessage[]> {
  const [legacy, hash] = await Promise.all([
    readLegacyDmMessages(redis, code, playerId),
    redis.hgetall<Record<string, unknown>>(
      campaignMessageHashKey(code, playerId)
    ),
  ]);
  const current = Object.values(hash ?? {})
    .map(parseMessage)
    .sort(compareSendOrder);
  return [...legacy, ...current];
}

export async function acknowledgeDmMessage(
  redis: Redis,
  code: string,
  playerId: string,
  messageId: string,
  ttlSeconds: number
): Promise<void> {
  await Promise.all([
    redis.hdel(campaignMessageHashKey(code, playerId), messageId),
    acknowledgeLegacyDmMessage(redis, code, playerId, messageId, ttlSeconds),
  ]);
}

export async function deleteDmMessages(
  redis: Redis,
  code: string,
  playerId: string
): Promise<void> {
  await redis.del(
    campaignMessageHashKey(code, playerId),
    campaignMessagesKey(code, playerId)
  );
}

// Legacy JSON-array queue (`campaignMessagesKey`). Nothing writes to it any
// more; it is only read and acked so messages unread at deploy time still
// arrive. Delete these two functions (and their callers above) once the old
// keys have expired: their TTL is SLIDING_TTL_SECONDS, 60 days.

async function readLegacyDmMessages(
  redis: Redis,
  code: string,
  playerId: string
): Promise<DmMessage[]> {
  const raw = await redis.get<string | DmMessage[]>(
    campaignMessagesKey(code, playerId)
  );
  if (!raw) return [];
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

async function acknowledgeLegacyDmMessage(
  redis: Redis,
  code: string,
  playerId: string,
  messageId: string,
  ttlSeconds: number
): Promise<void> {
  const key = campaignMessagesKey(code, playerId);
  const messages = await readLegacyDmMessages(redis, code, playerId);
  if (messages.length === 0) return;
  const filtered = messages.filter(m => m.id !== messageId);
  if (filtered.length === 0) {
    await redis.del(key);
  } else if (filtered.length !== messages.length) {
    await redis.set(key, JSON.stringify(filtered), { ex: ttlSeconds });
  }
}
