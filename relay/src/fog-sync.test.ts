import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import WebSocket from './testSocket.js';
import { createShape } from '@fieldnotes/core';
import { InMemoryHubFanout, MemoryHubBackend } from '@fieldnotes/sync-server';
import {
  createBufferedElementLocalityPlugin,
  startRelay,
  type RelayHandle,
} from './server.js';
import { EphemeralHubFanout } from './ephemeral-fanout.js';
import { signBattleMapToken } from './token.js';
import { DM_AUDIENCE } from './policies.js';

const SECRET = 'fog-sync-test-secret';
let roomCounter = 0;
function nextRoom(): string {
  return `CAMP1_bm-fog-${++roomCounter}`;
}

// Tile records without a `data` field are valid coordinate/version markers.

interface Envelope {
  from: string;
  op: {
    kind: string;
    [key: string]: unknown;
  };
}

function tokenFor(
  userId: string,
  role: 'dm' | 'player' | 'display',
  room: string
): string {
  return signBattleMapToken(
    { userId, role, room, exp: Date.now() + 60_000 },
    SECRET
  );
}

function connect(
  role: 'dm' | 'player' | 'display',
  userId: string,
  port: number,
  room: string
) {
  const token = tokenFor(userId, role, room);
  const ws = new WebSocket(
    `ws://127.0.0.1:${port}/?room=${encodeURIComponent(room)}&token=${token}`
  );
  const messages: Envelope[] = [];
  ws.on('message', data => {
    try {
      messages.push(JSON.parse(String(data)) as Envelope);
    } catch {
      /* ignore */
    }
  });
  const opened = new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  const waitFor = (
    predicate: (m: Envelope) => boolean,
    timeoutMs = 3000
  ): Promise<Envelope> =>
    new Promise((resolve, reject) => {
      const existing = messages.find(predicate);
      if (existing) {
        resolve(existing);
        return;
      }
      const start = Date.now();
      const interval = setInterval(() => {
        const found = messages.find(predicate);
        if (found) {
          clearInterval(interval);
          resolve(found);
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(interval);
          reject(
            new Error(
              `timeout waiting for fog message; received kinds: ${JSON.stringify(messages.map(m => m.op.kind))}`
            )
          );
        }
      }, 10);
    });
  return { ws, messages, opened, waitFor };
}

function send(ws: WebSocket, envelope: Envelope): void {
  ws.send(JSON.stringify(envelope));
}

async function admit(
  ...peers: Array<ReturnType<typeof connect>>
): Promise<void> {
  for (const p of peers) {
    const fromId = `admit-${Math.random().toString(36).slice(2, 8)}`;
    send(p.ws, { from: fromId, op: { kind: 'request-snapshot' } });
    await p.waitFor(m => m.op.kind === 'snapshot' && m.op.to === fromId);
  }
}

function makeDef(
  base: 'covered' | 'revealed',
  generation: string,
  bounds = { x: 0, y: 0, w: 2048, h: 2048 },
  cellSize = 128
) {
  return { version: 1, base, bounds, cellSize, tileCells: 128, generation };
}

function fogMeta(
  from: string,
  version: number,
  definition?: ReturnType<typeof makeDef>
): Envelope {
  return {
    from,
    op: {
      kind: 'fog-meta',
      record: { version, editor: from, ...(definition ? { definition } : {}) },
    },
  };
}

function fogPatch(
  from: string,
  generation: string,
  tiles: Array<{
    x: number;
    y: number;
    version: number;
    editor: string;
    data?: string;
  }>
): Envelope {
  return {
    from,
    op: {
      kind: 'fog-patch',
      generation,
      tiles: tiles.map(t => ({ generation, ...t })),
    },
  };
}

describe('fog-of-war sync (real relay)', () => {
  let handle: RelayHandle;
  let port: number;

  beforeAll(async () => {
    handle = await startRelay({
      secret: SECRET,
      backend: new MemoryHubBackend(),
    });
    port = handle.address().port;
  });

  afterAll(async () => {
    await handle.close();
  });

  it('DM fog-meta is accepted and broadcast; player fog write is denied with correction', async () => {
    const room = nextRoom();
    const dm = connect('dm', 'dm-1', port, room);
    const player = connect('player', 'char1', port, room);
    await Promise.all([dm.opened, player.opened]);
    await admit(dm, player);

    send(dm.ws, fogMeta('dm-1', 1, makeDef('covered', 'gen-1')));

    const playerSeen = await player.waitFor(
      m => m.op.kind === 'fog-meta' && m.from !== 'hub'
    );
    const record = playerSeen.op.record as {
      version: number;
      definition?: unknown;
    };
    expect(record.version).toBe(1);
    expect(record.definition).toBeTruthy();

    send(player.ws, fogMeta('char1', 2, makeDef('revealed', 'gen-2')));
    const correction = await player.waitFor(
      m => m.from === 'hub' && m.op.kind === 'fog-meta'
    );
    const corrRecord = correction.op.record as { version: number };
    expect(corrRecord.version).toBe(1);

    dm.ws.close();
    player.ws.close();
  }, 10_000);

  it('display fog write is denied', async () => {
    const room = nextRoom();
    const dm = connect('dm', 'dm-1', port, room);
    const display = connect('display', 'display-CAMP1', port, room);
    await Promise.all([dm.opened, display.opened]);
    await admit(dm, display);

    send(
      dm.ws,
      fogMeta(
        'dm-1',
        1,
        makeDef('covered', 'gen-d1', { x: 0, y: 0, w: 1024, h: 1024 }, 64)
      )
    );
    await display.waitFor(m => m.op.kind === 'fog-meta' && m.from !== 'hub');

    send(
      display.ws,
      fogMeta(
        'display-CAMP1',
        2,
        makeDef('revealed', 'gen-d2', { x: 0, y: 0, w: 1024, h: 1024 }, 64)
      )
    );
    const correction = await display.waitFor(
      m => m.from === 'hub' && m.op.kind === 'fog-meta'
    );
    expect((correction.op.record as { version: number }).version).toBe(1);

    dm.ws.close();
    display.ws.close();
  }, 10_000);

  it('DM fog-patch tiles propagate to player; player patch is denied with correction', async () => {
    const room = nextRoom();
    const dm = connect('dm', 'dm-1', port, room);
    const player = connect('player', 'char1', port, room);
    await Promise.all([dm.opened, player.opened]);
    await admit(dm, player);

    send(dm.ws, fogMeta('dm-1', 1, makeDef('covered', 'gen-p1')));
    await player.waitFor(m => m.op.kind === 'fog-meta' && m.from !== 'hub');

    send(
      dm.ws,
      fogPatch('dm-1', 'gen-p1', [{ x: 0, y: 0, version: 1, editor: 'dm-1' }])
    );
    const patchSeen = await player.waitFor(
      m => m.op.kind === 'fog-patch' && m.from !== 'hub'
    );
    const tiles = patchSeen.op.tiles as Array<{ x: number; y: number }>;
    expect(tiles.length).toBeGreaterThanOrEqual(1);
    expect(tiles[0].x).toBe(0);
    expect(tiles[0].y).toBe(0);

    send(
      player.ws,
      fogPatch('char1', 'gen-p1', [{ x: 1, y: 0, version: 1, editor: 'char1' }])
    );
    const correction = await player.waitFor(
      m => m.from === 'hub' && m.op.kind === 'fog-patch'
    );
    expect(correction.op.tiles).toBeTruthy();

    dm.ws.close();
    player.ws.close();
  }, 10_000);

  it('late joiner snapshot includes fog', async () => {
    const room = nextRoom();
    const dm = connect('dm', 'dm-1', port, room);
    await dm.opened;
    await admit(dm);

    send(
      dm.ws,
      fogMeta(
        'dm-1',
        1,
        makeDef('covered', 'gen-lj', { x: 0, y: 0, w: 1024, h: 1024 }, 64)
      )
    );

    send(
      dm.ws,
      fogPatch('dm-1', 'gen-lj', [{ x: 0, y: 0, version: 1, editor: 'dm-1' }])
    );

    await new Promise(r => setTimeout(r, 200));

    const late = connect('player', 'char-late', port, room);
    await late.opened;
    send(late.ws, {
      from: 'char-late',
      op: { kind: 'request-snapshot' },
    });
    const snapshot = await late.waitFor(
      m => m.op.kind === 'snapshot' && m.op.to === 'char-late'
    );
    const fog = snapshot.op.extensions?.fog?.data as {
      meta: { version: number; definition?: unknown };
      tiles: unknown[];
    };
    expect(fog).toBeTruthy();
    expect(fog.meta.version).toBe(1);
    expect(fog.meta.definition).toBeTruthy();
    expect(fog.tiles.length).toBeGreaterThanOrEqual(1);

    dm.ws.close();
    late.ws.close();
  }, 10_000);

  it('DM reset (new generation) propagates', async () => {
    const room = nextRoom();
    const dm = connect('dm', 'dm-1', port, room);
    const player = connect('player', 'char1', port, room);
    await Promise.all([dm.opened, player.opened]);
    await admit(dm, player);

    send(
      dm.ws,
      fogMeta(
        'dm-1',
        1,
        makeDef('covered', 'gen-r1', { x: 0, y: 0, w: 512, h: 512 }, 64)
      )
    );
    await player.waitFor(m => m.op.kind === 'fog-meta' && m.from !== 'hub');

    send(
      dm.ws,
      fogPatch('dm-1', 'gen-r1', [{ x: 0, y: 0, version: 1, editor: 'dm-1' }])
    );
    await player.waitFor(m => m.op.kind === 'fog-patch' && m.from !== 'hub');

    send(
      dm.ws,
      fogMeta(
        'dm-1',
        2,
        makeDef('covered', 'gen-r2', { x: 0, y: 0, w: 512, h: 512 }, 64)
      )
    );
    const resetMeta = await player.waitFor(
      m =>
        m.op.kind === 'fog-meta' &&
        m.from !== 'hub' &&
        (m.op.record as { version: number }).version === 2
    );
    const def = (resetMeta.op.record as { definition?: { generation: string } })
      .definition;
    expect(def?.generation).toBe('gen-r2');

    dm.ws.close();
    player.ws.close();
  }, 10_000);

  it('DM-only elements remain absent from player snapshots independent of fog state', async () => {
    const room = nextRoom();
    const dm = connect('dm', 'dm-1', port, room);
    const player = connect('player', 'char1', port, room);
    await Promise.all([dm.opened, player.opened]);
    await admit(dm, player);

    send(dm.ws, {
      from: 'dm-1',
      op: {
        kind: 'upsert',
        element: {
          ...createShape({
            position: { x: 0, y: 0 },
            size: { w: 10, h: 10 },
          }),
          id: 'secret-note',
          audience: DM_AUDIENCE,
        },
      },
    });

    send(dm.ws, {
      from: 'dm-1',
      op: {
        kind: 'upsert',
        element: {
          // Outside the fog bounds set below, so the under-fog gate never
          // withholds it: this test is about the audience filter alone.
          ...createShape({
            position: { x: 1000, y: 1000 },
            size: { w: 10, h: 10 },
          }),
          id: 'public-marker',
        },
      },
    });

    await player.waitFor(
      m =>
        m.op.kind === 'upsert' &&
        (m.op.element as { id: string }).id === 'public-marker'
    );

    send(
      dm.ws,
      fogMeta(
        'dm-1',
        1,
        makeDef('covered', 'gen-ind', { x: 0, y: 0, w: 512, h: 512 }, 64)
      )
    );
    await player.waitFor(m => m.op.kind === 'fog-meta' && m.from !== 'hub');

    send(player.ws, {
      from: 'char1',
      op: { kind: 'request-snapshot' },
    });
    const snapshot = await player.waitFor(
      m => m.op.kind === 'snapshot' && m.op.to === 'char1'
    );
    const elements = snapshot.op.elements as Array<{ id: string }>;
    expect(elements.some(e => e.id === 'secret-note')).toBe(false);
    expect(elements.some(e => e.id === 'public-marker')).toBe(true);

    const fog = snapshot.op.extensions?.fog?.data as {
      meta: { version: number };
    };
    expect(fog.meta.version).toBe(1);

    dm.ws.close();
    player.ws.close();
  }, 10_000);

  it('withholds elements fully under fog from players and the display until the fog is revealed', async () => {
    const room = nextRoom();
    const dm = connect('dm', 'dm-1', port, room);
    const player = connect('player', 'char1', port, room);
    const display = connect('display', 'tv-1', port, room);
    await Promise.all([dm.opened, player.opened, display.opened]);
    await admit(dm, player, display);

    const bounds = { x: 0, y: 0, w: 512, h: 512 };
    send(
      dm.ws,
      fogMeta('dm-1', 1, makeDef('covered', 'gen-gate-1', bounds, 64))
    );
    await player.waitFor(m => m.op.kind === 'fog-meta' && m.from !== 'hub');

    const shape = (
      id: string,
      x: number,
      extra: Record<string, unknown> = {}
    ) => ({
      from: 'dm-1',
      op: {
        kind: 'upsert',
        element: {
          ...createShape({ position: { x, y: 50 }, size: { w: 10, h: 10 } }),
          id,
          ...extra,
        },
      },
    });
    send(dm.ws, shape('ambush', 50));
    // The player's own character token, placed by the DM on their behalf.
    send(
      dm.ws,
      shape('own-token', 100, { tokenKind: 'player', characterId: 'char1' })
    );
    send(dm.ws, shape('in-the-open', 1000));

    const ids = (elements: unknown) =>
      (elements as Array<{ id: string }>).map(e => e.id).sort();
    const liveIds = (peer: ReturnType<typeof connect>) =>
      peer.messages
        .filter(m => m.op.kind === 'upsert')
        .map(m => (m.op.element as { id: string }).id);
    const upsertOf = (id: string) => (m: Envelope) =>
      m.op.kind === 'upsert' && (m.op.element as { id: string }).id === id;

    // `in-the-open` was sent last, so its arrival means the two fogged
    // upserts before it were already routed.
    await player.waitFor(upsertOf('in-the-open'));
    await display.waitFor(upsertOf('in-the-open'));
    expect(liveIds(player)).toContain('own-token');
    expect(liveIds(player)).not.toContain('ambush');
    expect(liveIds(display)).not.toContain('ambush');
    expect(liveIds(display)).not.toContain('own-token');

    send(player.ws, { from: 'char1', op: { kind: 'request-snapshot' } });
    const playerSnapshot = await player.waitFor(
      m => m.op.kind === 'snapshot' && m.op.to === 'char1'
    );
    expect(ids(playerSnapshot.op.elements)).toEqual([
      'in-the-open',
      'own-token',
    ]);

    send(display.ws, { from: 'tv-1', op: { kind: 'request-snapshot' } });
    const displaySnapshot = await display.waitFor(
      m => m.op.kind === 'snapshot' && m.op.to === 'tv-1'
    );
    expect(ids(displaySnapshot.op.elements)).toEqual(['in-the-open']);

    send(dm.ws, { from: 'dm-1', op: { kind: 'request-snapshot' } });
    const dmSnapshot = await dm.waitFor(
      m => m.op.kind === 'snapshot' && m.op.to === 'dm-1'
    );
    expect(ids(dmSnapshot.op.elements)).toEqual([
      'ambush',
      'in-the-open',
      'own-token',
    ]);

    // Revealing the fog delivers what it was hiding, live.
    send(
      dm.ws,
      fogMeta('dm-1', 2, makeDef('revealed', 'gen-gate-2', bounds, 64))
    );
    await player.waitFor(upsertOf('ambush'));
    await display.waitFor(upsertOf('ambush'));
    await display.waitFor(upsertOf('own-token'));

    dm.ws.close();
    player.ws.close();
    display.ws.close();
  }, 10_000);

  it('fog state survives DM disconnect and reconnect', async () => {
    const room = nextRoom();
    const dm1 = connect('dm', 'dm-1', port, room);
    await dm1.opened;
    await admit(dm1);

    send(
      dm1.ws,
      fogMeta(
        'dm-1',
        1,
        makeDef('covered', 'gen-dc', { x: 0, y: 0, w: 1024, h: 1024 }, 64)
      )
    );
    send(
      dm1.ws,
      fogPatch('dm-1', 'gen-dc', [{ x: 0, y: 0, version: 1, editor: 'dm-1' }])
    );

    await new Promise(r => setTimeout(r, 150));
    dm1.ws.close();
    await new Promise<void>(resolve => dm1.ws.once('close', resolve));

    const dm2 = connect('dm', 'dm-1', port, room);
    await dm2.opened;
    send(dm2.ws, { from: 'dm-1', op: { kind: 'request-snapshot' } });
    const snapshot = await dm2.waitFor(
      m => m.op.kind === 'snapshot' && m.op.to === 'dm-1'
    );
    const fog = snapshot.op.extensions?.fog?.data as {
      meta: { version: number; definition?: { generation: string } };
      tiles: unknown[];
    };
    expect(fog).toBeTruthy();
    expect(fog.meta.version).toBe(1);
    expect(fog.meta.definition?.generation).toBe('gen-dc');
    expect(fog.tiles.length).toBeGreaterThanOrEqual(1);

    dm2.ws.close();
  }, 10_000);
});

describe('fog multi-instance fan-out (real relay pair)', () => {
  let fanout: InMemoryHubFanout;
  let handleA: RelayHandle;
  let handleB: RelayHandle;
  let portA: number;
  let portB: number;

  beforeAll(async () => {
    fanout = new InMemoryHubFanout();
    handleA = await startRelay({
      secret: SECRET,
      backend: new MemoryHubBackend(),
      fanout: new EphemeralHubFanout(fanout),
    });
    handleB = await startRelay({
      secret: SECRET,
      backend: new MemoryHubBackend(),
      fanout: new EphemeralHubFanout(fanout),
    });
    portA = handleA.address().port;
    portB = handleB.address().port;
  });

  afterAll(async () => {
    await Promise.all([handleA.close(), handleB.close()]);
  });

  it('DM fog on instance A reaches player on instance B via fan-out', async () => {
    const room = nextRoom();
    const dm = connect('dm', 'dm-1', portA, room);
    const player = connect('player', 'char1', portB, room);
    await Promise.all([dm.opened, player.opened]);
    await admit(dm, player);

    send(
      dm.ws,
      fogMeta(
        'dm-1',
        1,
        makeDef('covered', 'gen-fan', { x: 0, y: 0, w: 512, h: 512 }, 64)
      )
    );
    const seen = await player.waitFor(
      m => m.op.kind === 'fog-meta' && m.from !== 'hub'
    );
    const record = seen.op.record as {
      version: number;
      definition?: { generation: string };
    };
    expect(record.version).toBe(1);
    expect(record.definition?.generation).toBe('gen-fan');

    dm.ws.close();
    player.ws.close();
  }, 10_000);

  it('cross-instance production fan-out carries fog but never DM-only element bytes', async () => {
    const room = nextRoom();
    const dm = connect('dm', 'dm-1', portA, room);
    const player = connect('player', 'char1', portB, room);
    await Promise.all([dm.opened, player.opened]);
    await admit(dm, player);

    send(dm.ws, {
      from: 'dm-1',
      op: {
        kind: 'upsert',
        element: {
          ...createShape({ position: { x: 1, y: 1 }, size: { w: 10, h: 10 } }),
          id: 'cross-instance-secret-bytes',
          audience: DM_AUDIENCE,
        },
      },
    });
    send(
      dm.ws,
      fogMeta(
        'dm-1',
        1,
        makeDef('covered', 'gen-private-fanout', {
          x: 0,
          y: 0,
          w: 512,
          h: 512,
        })
      )
    );
    await player.waitFor(
      message => message.op.kind === 'fog-meta' && message.from !== 'hub'
    );

    expect(JSON.stringify(player.messages)).not.toContain(
      'cross-instance-secret-bytes'
    );
    expect(JSON.stringify(player.messages)).toContain('gen-private-fanout');
    dm.ws.close();
    player.ws.close();
  }, 10_000);
});

describe('fog authorizeFog policy (unit-level)', () => {
  it('authorizeFog from makePolicies allows dm and denies player/display/missing', async () => {
    const { makePolicies } = await import('./policies.js');
    const { authorizeFog } = makePolicies('test');
    const base = {
      room: 'R_bm',
      op: {
        kind: 'fog-meta' as const,
        record: { version: 1, editor: 'x' },
      },
      current: undefined,
    };
    expect(authorizeFog({ ...base, role: 'dm', userId: 'dm-1' })).toBe(true);
    expect(authorizeFog({ ...base, role: 'dm', userId: '' })).toBe(false);
    expect(authorizeFog({ ...base, role: 'player', userId: 'p1' })).toBe(false);
    expect(authorizeFog({ ...base, role: 'display', userId: 'd1' })).toBe(
      false
    );
    expect(authorizeFog({ ...base, role: undefined, userId: undefined })).toBe(
      false
    );
    expect(authorizeFog({ ...base, role: '', userId: 'x' })).toBe(false);
  });
});

describe('buffered element operation locality', () => {
  it('marks element writes local without changing shared VTT operation locality', async () => {
    const plugin = createBufferedElementLocalityPlugin();
    const context = {
      room: 'R_bm',
      connectionId: 'dm-1',
      role: 'dm',
      userId: 'dm-1',
      backend: new MemoryHubBackend(),
      backendPlugin: () => undefined,
    };
    const elementOp = {
      kind: 'upsert' as const,
      element: createShape({
        position: { x: 0, y: 0 },
        size: { w: 10, h: 10 },
      }),
    };
    const local = await plugin.process?.(elementOp, context, async op => ({
      accepted: op,
      corrections: [],
    }));
    const fogOp = fogMeta('dm-1', 1, makeDef('covered', 'gen-locality')).op;
    const shared = await plugin.process?.(
      fogOp as Parameters<NonNullable<typeof plugin.process>>[0],
      context,
      async op => ({ accepted: op, corrections: [], locality: 'shared' })
    );

    expect(local?.locality).toBe('local');
    expect(shared?.locality).toBe('shared');
  });
});
