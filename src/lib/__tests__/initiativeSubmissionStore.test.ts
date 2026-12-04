import { beforeEach, describe, expect, it } from 'vitest';
import type { Redis } from '@upstash/redis';

import {
  getRedisHashes,
  getRedisStore,
  mockRedis,
  resetRedis,
  seedRedis,
} from '@/test/mocks/redis';
import {
  clearInitiativeSubmissions,
  readInitiativeSubmissions,
  removeInitiativeSubmission,
  storeInitiativeSubmission,
} from '@/lib/initiativeSubmissionStore';
import type { InitiativeSubmission } from '@/types/sharedState';

const CODE = 'ABC123';
const HASH_KEY = 'campaign:ABC123:shared:initiativeSubmissionsByPlayer';
const LEGACY_KEY = 'campaign:ABC123:shared:initiativeSubmissions';
const TTL = 3600;
const redis = mockRedis as unknown as Redis;

const submission = (playerId: string, value: number): InitiativeSubmission => ({
  requestId: 'r1',
  playerId,
  value,
  submittedAt: 1764720000123,
});

describe('initiativeSubmissionStore', () => {
  beforeEach(() => {
    resetRedis();
    mockRedis.expire.mockClear();
  });

  it('stores one field per player and sets the TTL', async () => {
    await storeInitiativeSubmission(redis, CODE, submission('char-1', 12), TTL);

    expect(getRedisHashes().get(HASH_KEY)?.get('char-1')).toBe(
      JSON.stringify(submission('char-1', 12))
    );
    expect(mockRedis.expire).toHaveBeenCalledWith(HASH_KEY, TTL);
  });

  it('reads every submission, replacing a resubmission', async () => {
    await storeInitiativeSubmission(redis, CODE, submission('char-1', 12), TTL);
    await storeInitiativeSubmission(redis, CODE, submission('char-2', 8), TTL);
    await storeInitiativeSubmission(redis, CODE, submission('char-1', 15), TTL);

    expect(await readInitiativeSubmissions(redis, CODE)).toEqual({
      'char-1': submission('char-1', 15),
      'char-2': submission('char-2', 8),
    });
  });

  it('accepts values the client already parsed', async () => {
    mockRedis.hgetall.mockResolvedValueOnce({
      'char-1': submission('char-1', 12),
    });

    expect(await readInitiativeSubmissions(redis, CODE)).toEqual({
      'char-1': submission('char-1', 12),
    });
  });

  it('reads an absent hash as empty', async () => {
    expect(await readInitiativeSubmissions(redis, CODE)).toEqual({});
  });

  it('removes one player', async () => {
    await storeInitiativeSubmission(redis, CODE, submission('char-1', 12), TTL);
    await storeInitiativeSubmission(redis, CODE, submission('char-2', 8), TTL);

    await removeInitiativeSubmission(redis, CODE, 'char-1');

    expect(Object.keys(await readInitiativeSubmissions(redis, CODE))).toEqual([
      'char-2',
    ]);
  });

  it('clearing deletes the hash and the legacy key', async () => {
    seedRedis(LEGACY_KEY, { 'char-9': submission('char-9', 3) });
    await storeInitiativeSubmission(redis, CODE, submission('char-1', 12), TTL);

    await clearInitiativeSubmissions(redis, CODE);

    expect(getRedisHashes().has(HASH_KEY)).toBe(false);
    expect(getRedisStore().has(LEGACY_KEY)).toBe(false);
  });
});
