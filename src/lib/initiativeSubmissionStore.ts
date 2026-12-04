import type { Redis } from '@upstash/redis';

import { campaignSharedKey } from '@/lib/redis';
import type { InitiativeSubmission } from '@/types/sharedState';

/**
 * A campaign's initiative submissions, stored as a Redis hash (field =
 * playerId, value = submission JSON) so each player's write is one atomic
 * `HSET` and concurrent submissions can't overwrite each other.
 */
const SUBMISSIONS_FEATURE = 'initiativeSubmissionsByPlayer';
/**
 * The old single JSON-object value. It holds one initiative round at most,
 * so it is not read; clearing all submissions deletes it too.
 */
const LEGACY_SUBMISSIONS_FEATURE = 'initiativeSubmissions';

export type InitiativeSubmissionRecord = Record<string, InitiativeSubmission>;

const submissionsKey = (code: string) =>
  campaignSharedKey(code, SUBMISSIONS_FEATURE);

export async function storeInitiativeSubmission(
  redis: Redis,
  code: string,
  submission: InitiativeSubmission,
  ttlSeconds: number
): Promise<void> {
  const key = submissionsKey(code);
  await redis.hset(key, {
    [submission.playerId]: JSON.stringify(submission),
  });
  await redis.expire(key, ttlSeconds);
}

export async function readInitiativeSubmissions(
  redis: Redis,
  code: string
): Promise<InitiativeSubmissionRecord> {
  const raw = await redis.hgetall<Record<string, unknown>>(
    submissionsKey(code)
  );
  if (!raw) return {};
  // The default client parses JSON values itself; a raw client returns text.
  return Object.fromEntries(
    Object.entries(raw).map(([playerId, value]) => [
      playerId,
      (typeof value === 'string'
        ? JSON.parse(value)
        : value) as InitiativeSubmission,
    ])
  );
}

export async function removeInitiativeSubmission(
  redis: Redis,
  code: string,
  playerId: string
): Promise<void> {
  await redis.hdel(submissionsKey(code), playerId);
}

export async function clearInitiativeSubmissions(
  redis: Redis,
  code: string
): Promise<void> {
  await redis.del(
    submissionsKey(code),
    campaignSharedKey(code, LEGACY_SUBMISSIONS_FEATURE)
  );
}
