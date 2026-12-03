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
  acknowledgeDmMessage,
  deleteDmMessages,
  enqueueDmMessage,
  readDmMessages,
} from '@/lib/dmMessageQueue';
import type { DmMessage } from '@/types/sharedState';

const CODE = 'ABC123';
const HASH_KEY = 'campaign:ABC123:dm-messages:player-1';
const LEGACY_KEY = 'campaign:ABC123:messages:player-1';
const TTL = 3600;
const redis = mockRedis as unknown as Redis;

const message = (
  id: string,
  sentAt = '2026-12-03T00:00:00.000Z'
): DmMessage => ({
  id,
  title: 'Note',
  content: '<p>The door is locked.</p>',
  sentAt,
});

const readIds = async () =>
  (await readDmMessages(redis, CODE, 'player-1')).map(m => m.id);

describe('dmMessageQueue', () => {
  beforeEach(() => {
    resetRedis();
    mockRedis.expire.mockClear();
  });

  it('enqueue writes one field per recipient and sets each TTL', async () => {
    await enqueueDmMessage(
      redis,
      CODE,
      ['player-1', 'player-2'],
      message('msg-1'),
      TTL
    );

    for (const key of [HASH_KEY, 'campaign:ABC123:dm-messages:player-2']) {
      expect(getRedisHashes().get(key)?.get('msg-1')).toBe(
        JSON.stringify(message('msg-1'))
      );
      expect(mockRedis.expire).toHaveBeenCalledWith(key, TTL);
    }
  });

  it('reads in send order with ties broken by id', async () => {
    for (const m of [
      message('msg-c', '2026-12-03T00:00:02.000Z'),
      message('msg-b', '2026-12-03T00:00:01.000Z'),
      message('msg-a', '2026-12-03T00:00:01.000Z'),
    ]) {
      await enqueueDmMessage(redis, CODE, ['player-1'], m, TTL);
    }

    expect(await readIds()).toEqual(['msg-a', 'msg-b', 'msg-c']);
  });

  it('accepts values the client already parsed', async () => {
    mockRedis.hgetall.mockResolvedValueOnce({ 'msg-1': message('msg-1') });

    expect(await readDmMessages(redis, CODE, 'player-1')).toEqual([
      message('msg-1'),
    ]);
  });

  it('reads legacy messages first, then hash messages', async () => {
    seedRedis(LEGACY_KEY, [message('legacy-1', '2026-12-04T00:00:00.000Z')]);
    await enqueueDmMessage(redis, CODE, ['player-1'], message('msg-1'), TTL);

    expect(await readIds()).toEqual(['legacy-1', 'msg-1']);
  });

  it('ack removes the id from the hash and from the legacy queue', async () => {
    seedRedis(LEGACY_KEY, [message('legacy-1'), message('legacy-2')]);
    await enqueueDmMessage(redis, CODE, ['player-1'], message('msg-1'), TTL);

    await acknowledgeDmMessage(redis, CODE, 'player-1', 'msg-1', TTL);
    await acknowledgeDmMessage(redis, CODE, 'player-1', 'legacy-1', TTL);

    expect(await readIds()).toEqual(['legacy-2']);
    expect(getRedisHashes().has(HASH_KEY)).toBe(false);

    await acknowledgeDmMessage(redis, CODE, 'player-1', 'legacy-2', TTL);
    expect(getRedisStore().has(LEGACY_KEY)).toBe(false);
  });

  it('delete removes both keys', async () => {
    seedRedis(LEGACY_KEY, [message('legacy-1')]);
    await enqueueDmMessage(redis, CODE, ['player-1'], message('msg-1'), TTL);

    await deleteDmMessages(redis, CODE, 'player-1');

    expect(getRedisHashes().has(HASH_KEY)).toBe(false);
    expect(getRedisStore().has(LEGACY_KEY)).toBe(false);
  });
});
