import { vi } from 'vitest';

const store = new Map<string, string>();
const sets = new Map<string, Set<string>>();
const lists = new Map<string, string[]>();
const hashes = new Map<string, Map<string, string>>();

export function resetRedis() {
  store.clear();
  sets.clear();
  lists.clear();
  hashes.clear();
}

export function seedRedis(key: string, value: unknown) {
  store.set(key, typeof value === 'string' ? value : JSON.stringify(value));
}

export function seedRedisSet(key: string, members: string[]) {
  sets.set(key, new Set(members));
}

export function seedRedisList(key: string, values: string[]) {
  lists.set(key, [...values]);
}

export function seedRedisHash(key: string, fields: Record<string, string>) {
  hashes.set(key, new Map(Object.entries(fields)));
}

export function getRedisStore() {
  return store;
}

export function getRedisHashes() {
  return hashes;
}

/**
 * Makes plain `get` calls on keys containing `keyFragment` (every key when it
 * is omitted) yield to the timer queue after reading, for the duration of
 * `run`. Two requests that each do GET -> change -> SET then both read before
 * either writes, the interleaving real network latency produces. Without it
 * the in-memory mock settles a request's GET and SET in one microtask run and
 * a lost-update race never shows.
 */
export async function withSlowReads<T>(
  run: () => Promise<T>,
  keyFragment = ''
): Promise<T> {
  const original = mockRedis.get.getMockImplementation();
  mockRedis.get.mockImplementation(async (key: string) => {
    const value = store.get(key) ?? null;
    if (key.includes(keyFragment)) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    return value;
  });
  try {
    return await run();
  } finally {
    if (original) mockRedis.get.mockImplementation(original);
  }
}

export function getRedisSet(key: string): Set<string> {
  return sets.get(key) ?? new Set();
}

export function getRedisLists() {
  return lists;
}

interface MockPipeline {
  get(key: string): MockPipeline;
  set(key: string, value: string): MockPipeline;
  hset(key: string, kv: Record<string, unknown>): MockPipeline;
  zadd(
    key: string,
    scoreMember: { score: number; member: string }
  ): MockPipeline;
  expire(key: string, seconds: number): MockPipeline;
  exec(): Promise<unknown[]>;
}

const makePipeline = (): MockPipeline => {
  // Each queued command is (re-)run against the live spies below so tests
  // that assert on e.g. `mockRedis.zadd` see calls made through a pipeline
  // too, and `mockRejectedValueOnce` on a spy surfaces as a rejection here.
  const commands: Array<() => unknown> = [];
  const pipeline: MockPipeline = {
    get: (key: string) => {
      commands.push(() => store.get(key) ?? null);
      return pipeline;
    },
    set: (key: string, value: string) => {
      commands.push(() => {
        store.set(
          key,
          typeof value === 'string' ? value : JSON.stringify(value)
        );
        return 'OK';
      });
      return pipeline;
    },
    hset: (key: string, kv: Record<string, unknown>) => {
      commands.push(() => mockRedis.hset(key, kv));
      return pipeline;
    },
    zadd: (key: string, scoreMember: { score: number; member: string }) => {
      commands.push(() => mockRedis.zadd(key, scoreMember));
      return pipeline;
    },
    expire: (key: string, seconds: number) => {
      commands.push(() => mockRedis.expire(key, seconds));
      return pipeline;
    },
    exec: async () => {
      // Sequential and awaited (not `commands.map(fn => fn())`), matching
      // real pipeline semantics: commands run in order, and a rejecting
      // command fails the whole `exec()` rather than becoming an unawaited,
      // unhandled rejection.
      const results: unknown[] = [];
      for (const run of commands) {
        results.push(await run());
      }
      return results;
    },
  };
  return pipeline;
};

export const mockRedis = {
  get: vi.fn(async (key: string) => store.get(key) ?? null),

  set: vi.fn(async (key: string, value: string) => {
    store.set(key, typeof value === 'string' ? value : JSON.stringify(value));
    return 'OK';
  }),

  del: vi.fn(async (...keys: string[]) => {
    let count = 0;
    for (const key of keys) {
      if (store.delete(key)) count++;
      if (sets.delete(key)) count++;
      if (lists.delete(key)) count++;
      if (hashes.delete(key)) count++;
    }
    return count;
  }),

  exists: vi.fn(
    async (...keys: string[]) =>
      keys.filter(
        key =>
          store.has(key) || sets.has(key) || lists.has(key) || hashes.has(key)
      ).length
  ),

  sadd: vi.fn(async (key: string, ...members: string[]) => {
    if (!sets.has(key)) sets.set(key, new Set());
    const s = sets.get(key)!;
    let added = 0;
    for (const m of members) {
      if (!s.has(m)) {
        s.add(m);
        added++;
      }
    }
    return added;
  }),

  smembers: vi.fn(async (key: string) => [...(sets.get(key) ?? [])]),

  srem: vi.fn(async (key: string, ...members: string[]) => {
    const s = sets.get(key);
    if (!s) return 0;
    let removed = 0;
    for (const m of members) {
      if (s.delete(m)) removed++;
    }
    return removed;
  }),

  sismember: vi.fn(async (key: string, member: string) => {
    return sets.get(key)?.has(member) ? 1 : 0;
  }),

  lpush: vi.fn(async (key: string, ...values: string[]) => {
    if (!lists.has(key)) lists.set(key, []);
    const list = lists.get(key)!;
    list.unshift(...[...values].reverse());
    return list.length;
  }),

  lrange: vi.fn(async (key: string, start: number, stop: number) => {
    const list = lists.get(key) ?? [];
    const end = stop === -1 ? list.length : stop + 1;
    return list.slice(start, end);
  }),

  ltrim: vi.fn(async (key: string, start: number, stop: number) => {
    const list = lists.get(key);
    if (!list) return 'OK';
    const end = stop === -1 ? list.length : stop + 1;
    lists.set(key, list.slice(start, end));
    return 'OK';
  }),

  rpush: vi.fn(async (key: string, ...values: string[]) => {
    if (!lists.has(key)) lists.set(key, []);
    const list = lists.get(key)!;
    list.push(...values);
    return list.length;
  }),

  lrem: vi.fn(async (key: string, count: number, value: string) => {
    const list = lists.get(key);
    if (!list) return 0;
    const limit = count === 0 ? Infinity : Math.abs(count);
    let removed = 0;
    // count >= 0 removes head-to-tail — the only direction the app uses
    for (let i = 0; i < list.length && removed < limit; ) {
      if (list[i] === value) {
        list.splice(i, 1);
        removed++;
      } else {
        i++;
      }
    }
    return removed;
  }),

  llen: vi.fn(async (key: string) => (lists.get(key) ?? []).length),

  // Emulates the production Lua scripts atomically against the in-memory maps.
  eval: vi.fn(async (script: string, keys: string[], args: string[]) => {
    if (script.includes('campaign-shared-state-cas')) {
      const [conditionKey, destinationKey] = keys;
      const [expectedJson, next] = args;
      const raw = store.get(conditionKey);
      if (!raw) return 0;
      const current = JSON.parse(raw);
      const expected = Object.entries(JSON.parse(expectedJson));
      if (expected.some(([field, value]) => current?.[field] !== value))
        return 0;
      const [, , , mapId, updatedAt] = args;
      if (mapId) {
        const saved = JSON.parse(store.get(destinationKey) ?? 'null');
        if (saved?.battleMapId === mapId && saved.updatedAt > updatedAt)
          return 0;
      }
      store.set(destinationKey, next);
      return 1;
    }
    if (script.includes('campaign-player-cas-v1')) {
      const [playerKey, playersKey, removedKey] = keys;
      const [
        incomingRevisionRaw,
        incomingCharacterRaw,
        playerDataRaw,
        playerId,
      ] = args;
      if (store.has(removedKey)) return ['removed', ''];
      const existingRaw = store.get(playerKey);
      if (existingRaw) {
        const existing = JSON.parse(existingRaw);
        const storedRevision = existing.characterData?.revision ?? 0;
        const incomingRevision = Number(incomingRevisionRaw);
        if (incomingRevision < storedRevision) return ['stale', existingRaw];
        if (incomingRevision === storedRevision) {
          if (JSON.stringify(existing.characterData) === incomingCharacterRaw) {
            return ['identical', existingRaw];
          }
          return ['conflict', existingRaw];
        }
      }
      store.set(playerKey, playerDataRaw);
      if (!sets.has(playersKey)) sets.set(playersKey, new Set());
      sets.get(playersKey)!.add(playerId);
      return ['written', playerDataRaw];
    }
    if (script.includes('RPUSH') && script.includes('LLEN')) {
      const [key] = keys;
      const [value, cap] = args;
      const list = lists.get(key) ?? [];
      if (list.length >= Number(cap)) return 'full';
      lists.set(key, list);
      list.push(value);
      return 'ok';
    }
    // ENQUEUE_ITEM_TRANSFER_SCRIPT (itemTransferQueue.ts) — atomic
    // GET -> push -> SET against `store` directly (no `await` between the
    // read and the write) so concurrently-issued `eval` calls in a
    // `Promise.all` can never interleave the way the route's old plain
    // `redis.get`/`redis.set` pair could.
    if (script.includes('local queue = raw and cjson.decode(raw) or {}')) {
      const [key] = keys;
      const [transferJson] = args;
      const raw = store.get(key);
      const queue = raw ? JSON.parse(raw) : [];
      queue.push(JSON.parse(transferJson));
      const encoded = JSON.stringify(queue);
      store.set(key, encoded);
      return encoded;
    }
    // ACK_ITEM_TRANSFER_SCRIPT (itemTransferQueue.ts) — atomic
    // GET -> filter -> SET/DEL, same atomicity guarantee as above.
    if (script.includes('local transfers = cjson.decode(raw)')) {
      const [key] = keys;
      const [idsJson] = args;
      const raw = store.get(key);
      if (!raw) return '[]';
      const transfers = JSON.parse(raw) as { id: string }[];
      const ackedIds = new Set<string>(JSON.parse(idsJson));
      const remaining = transfers.filter(t => !ackedIds.has(t.id));
      if (remaining.length === 0) {
        store.delete(key);
        return '[]';
      }
      const encoded = JSON.stringify(remaining);
      store.set(key, encoded);
      return encoded;
    }
    throw new Error('mockRedis.eval: unrecognized script');
  }),

  // Same signature as @upstash/redis: `hset(key, { field: value, ... })`,
  // resolving to the number of fields that were new.
  hset: vi.fn(async (key: string, kv: Record<string, unknown>) => {
    if (!hashes.has(key)) hashes.set(key, new Map());
    const h = hashes.get(key)!;
    let added = 0;
    for (const [field, value] of Object.entries(kv)) {
      if (!h.has(field)) added++;
      h.set(field, typeof value === 'string' ? value : JSON.stringify(value));
    }
    return added;
  }),

  hget: vi.fn(async (key: string, field: string) => {
    return hashes.get(key)?.get(field) ?? null;
  }),

  hdel: vi.fn(async (key: string, ...fields: string[]) => {
    const h = hashes.get(key);
    if (!h) return 0;
    let removed = 0;
    for (const f of fields) {
      if (h.delete(f)) removed++;
    }
    // Redis removes a hash once its last field is gone.
    if (h.size === 0) hashes.delete(key);
    return removed;
  }),

  // The real client parses JSON field values; this mock returns stored text,
  // so callers must handle both (the return type allows either).
  hgetall: vi.fn(
    async (key: string): Promise<Record<string, unknown> | null> => {
      const h = hashes.get(key);
      if (!h || h.size === 0) return null;
      return Object.fromEntries(h.entries());
    }
  ),

  expire: vi.fn<(key: string, seconds: number) => Promise<number>>(
    async () => 1
  ),

  zadd: vi.fn<
    (
      key: string,
      scoreMember: { score: number; member: string }
    ) => Promise<number>
  >(async () => 1),

  pipeline: vi.fn(() => makePipeline()),
};

vi.mock('@/lib/redis', () => ({
  getRedis: () => mockRedis,
  getRawRedis: () => mockRedis,
  campaignKey: (code: string) => `campaign:${code}`,
  campaignXpKey: (code: string, playerId: string) =>
    `campaign:${code}:xp:${playerId}`,
  campaignPlayersKey: (code: string) => `campaign:${code}:players`,
  campaignPlayerKey: (code: string, playerId: string) =>
    `campaign:${code}:player:${playerId}`,
  campaignSharedKey: (code: string, feature: string) =>
    `campaign:${code}:shared:${feature}`,
  campaignMessagesKey: (code: string, playerId: string) =>
    `campaign:${code}:messages:${playerId}`,
  campaignMessageHashKey: (code: string, playerId: string) =>
    `campaign:${code}:dm-messages:${playerId}`,
  campaignEffectsKey: (code: string, playerId: string) =>
    `campaign:${code}:effects:${playerId}`,
  campaignTransfersKey: (code: string, playerId: string) =>
    `campaign:${code}:transfers:${playerId}`,
  campaignRemovedKey: (code: string, playerId: string) =>
    `campaign:${code}:removed:${playerId}`,
  campaignLocationsKey: (code: string) => `campaign:${code}:locations`,
  campaignLocationKey: (code: string, locationId: string) =>
    `campaign:${code}:location:${locationId}`,
  campaignBattleMapsKey: (code: string) => `campaign:${code}:battlemaps`,
  campaignBattleMapKey: (code: string, battleMapId: string) =>
    `campaign:${code}:battlemap:${battleMapId}`,
  campaignDisplayKeyKey: (code: string) => `campaign:${code}:displaykey`,
  campaignFogAppearanceKey: (code: string, battleMapId: string) =>
    `campaign:${code}:fog-appearance:${battleMapId}`,
  campaignLiveMapRoomsKey: (code: string) => `campaign:${code}:live-maps`,
  campaignLiveLocationRoomsKey: (code: string) =>
    `campaign:${code}:live-locations`,
  characterShareKey: (characterId: string) => `character:share:${characterId}`,
  refreshCampaignTTL: vi.fn(async () => {}),
  SLIDING_TTL_SECONDS: 60 * 24 * 60 * 60,
  CHARACTER_SHARE_TTL_SECONDS: 24 * 60 * 60,
}));
