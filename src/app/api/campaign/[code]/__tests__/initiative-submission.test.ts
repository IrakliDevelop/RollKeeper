import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

import {
  getRedisHashes,
  getRedisStore,
  resetRedis,
  seedRedis,
  withSlowReads,
} from '@/test/mocks/redis';
import {
  createNextRequest,
  createRouteParams,
  createGetRequest,
} from '@/test/helpers';
import { DELETE, GET, POST } from '../initiative-submission/route';

const post = (body: Record<string, unknown>) =>
  POST(
    createNextRequest('/api/campaign/ABC123/initiative-submission', {
      method: 'POST',
      body,
    }) as NextRequest,
    createRouteParams({ code: 'ABC123' })
  );

const getSubs = async () => {
  const res = await GET(
    createGetRequest('/api/campaign/ABC123/initiative-submission'),
    createRouteParams({ code: 'ABC123' })
  );
  return (await res.json()).submissions as Record<string, unknown>;
};

describe('initiative-submission route', () => {
  beforeEach(() => resetRedis());

  it('rejects missing fields', async () => {
    const res = await post({ requestId: 'r', playerId: 'p' }); // no value
    expect(res.status).toBe(400);
  });

  it('stores per-player and overwrites on resubmit', async () => {
    await post({ requestId: 'r1', playerId: 'char-1', value: 12 });
    await post({ requestId: 'r1', playerId: 'char-2', value: 8 });
    await post({ requestId: 'r1', playerId: 'char-1', value: 15 });
    const subs = await getSubs();
    expect(Object.keys(subs).sort()).toEqual(['char-1', 'char-2']);
    expect((subs['char-1'] as { value: number }).value).toBe(15);
  });

  it('DELETE ?playerId removes one; bare DELETE removes all', async () => {
    await post({ requestId: 'r1', playerId: 'char-1', value: 12 });
    await post({ requestId: 'r1', playerId: 'char-2', value: 8 });
    await DELETE(
      createGetRequest(
        '/api/campaign/ABC123/initiative-submission?playerId=char-1'
      ),
      createRouteParams({ code: 'ABC123' })
    );
    expect(Object.keys(await getSubs())).toEqual(['char-2']);
    await DELETE(
      createGetRequest('/api/campaign/ABC123/initiative-submission'),
      createRouteParams({ code: 'ABC123' })
    );
    expect(await getSubs()).toEqual({});
  });
});

describe('initiative-submission route — concurrent writes', () => {
  beforeEach(() => resetRedis());

  const HASH_KEY = 'campaign:ABC123:shared:initiativeSubmissionsByPlayer';
  const LEGACY_KEY = 'campaign:ABC123:shared:initiativeSubmissions';

  const deleteOne = (playerId: string) =>
    DELETE(
      createGetRequest(
        `/api/campaign/ABC123/initiative-submission?playerId=${playerId}`
      ),
      createRouteParams({ code: 'ABC123' })
    );

  it('keeps every submission when several players submit at once', async () => {
    const playerIds = Array.from({ length: 6 }, (_, i) => `char-${i + 1}`);
    const responses = await Promise.all(
      playerIds.map((playerId, i) =>
        post({ requestId: 'r1', playerId, value: 10 + i })
      )
    );
    expect(responses.map(res => res.status)).toEqual(playerIds.map(() => 200));

    const subs = await getSubs();
    expect(Object.keys(subs).sort()).toEqual([...playerIds].sort());
    playerIds.forEach((playerId, i) => {
      expect((subs[playerId] as { value: number }).value).toBe(10 + i);
    });
  });

  it('a submission racing a per-player DELETE keeps the others and the new one', async () => {
    await post({ requestId: 'r1', playerId: 'char-1', value: 12 });
    await post({ requestId: 'r1', playerId: 'char-2', value: 8 });

    await withSlowReads(() =>
      Promise.all([
        deleteOne('char-1'),
        post({ requestId: 'r1', playerId: 'char-3', value: 17 }),
      ])
    );

    expect(Object.keys(await getSubs()).sort()).toEqual(['char-2', 'char-3']);
  });

  it('removing the last submission removes the hash', async () => {
    await post({ requestId: 'r1', playerId: 'char-1', value: 12 });
    await deleteOne('char-1');

    expect(getRedisHashes().has(HASH_KEY)).toBe(false);
    expect(await getSubs()).toEqual({});
  });

  it('clearing all submissions also deletes the legacy key', async () => {
    seedRedis(LEGACY_KEY, {
      'char-9': { requestId: 'r0', playerId: 'char-9', value: 3 },
    });
    await post({ requestId: 'r1', playerId: 'char-1', value: 12 });

    await DELETE(
      createGetRequest('/api/campaign/ABC123/initiative-submission'),
      createRouteParams({ code: 'ABC123' })
    );

    expect(getRedisHashes().has(HASH_KEY)).toBe(false);
    expect(getRedisStore().has(LEGACY_KEY)).toBe(false);
  });
});
