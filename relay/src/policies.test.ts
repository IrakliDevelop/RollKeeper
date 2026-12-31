import { describe, it, expect } from 'vitest';
import type { IncomingMessage } from 'node:http';
import type { SyncOp } from '@fieldnotes/sync';
import { withMovementAuthorize } from '@fieldnotes/vtt/server';
import { makePolicies, DM_AUDIENCE } from './policies.js';
import { signBattleMapToken } from './token.js';

const SECRET = 'test-secret';
const ROOM = 'ABC123_bm-1';
const {
  authenticate,
  authorize,
  authorizeLayer,
  canRead,
  canReadFog,
  canReadLayer,
  resolvePresenceAudience,
  seesUnderFog,
} = makePolicies(SECRET);

function req(url: string): { req: IncomingMessage; room: string } {
  return { req: { url } as IncomingMessage, room: ROOM };
}
function tokenFor(
  userId: string,
  role: 'dm' | 'player' | 'display',
  room = ROOM,
  exp = Date.now() + 60_000
) {
  return signBattleMapToken({ userId, role, room, exp }, SECRET);
}
const el = (id: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    type: 'shape',
    position: { x: 0, y: 0 },
    zIndex: 0,
    locked: false,
    layerId: 'l1',
    ...extra,
  }) as never;
const upsert = (id: string, extra: Record<string, unknown> = {}): SyncOp =>
  ({ kind: 'upsert', element: el(id, extra) }) as SyncOp;

describe('authenticate', () => {
  it('accepts a valid token for the right room', async () => {
    const r = await authenticate(
      req(`/?room=${ROOM}&token=${tokenFor('dm-1', 'dm')}`)
    );
    expect(r).toEqual({ userId: 'dm-1', role: 'dm' });
  });
  it('rejects missing token', async () => {
    expect(await authenticate(req(`/?room=${ROOM}`))).toBeNull();
  });
  it('rejects a token for a different room', async () => {
    const t = tokenFor('dm-1', 'dm', 'OTHER_bm-9');
    expect(await authenticate(req(`/?room=${ROOM}&token=${t}`))).toBeNull();
  });
  it('rejects an expired token', async () => {
    const t = tokenFor('dm-1', 'dm', ROOM, Date.now() - 1);
    expect(await authenticate(req(`/?room=${ROOM}&token=${t}`))).toBeNull();
  });
  it('rejects a malformed request target', async () => {
    expect(await authenticate(req('//'))).toBeNull();
  });
});

describe('authorize', () => {
  const base = { room: ROOM };
  it('dm may do anything', () => {
    expect(
      authorize({ ...base, userId: 'dm-1', role: 'dm', op: { kind: 'clear' } })
    ).toBe(true);
    expect(
      authorize({
        ...base,
        userId: 'dm-1',
        role: 'dm',
        op: upsert('e1', { audience: DM_AUDIENCE }),
      })
    ).toBe(true);
  });
  it('display may write nothing', () => {
    expect(
      authorize({
        ...base,
        userId: 'display-A',
        role: 'display',
        op: upsert('e1'),
      })
    ).toBe(false);
    expect(
      authorize({
        ...base,
        userId: 'display-A',
        role: 'display',
        op: { kind: 'remove', id: 'e1' },
      })
    ).toBe(false);
  });
  it('player cannot clear', () => {
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: { kind: 'clear' },
      })
    ).toBe(false);
  });
  it('player may create a new element', () => {
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: upsert('new'),
        currentElement: undefined,
      })
    ).toBe(true);
  });
  it('player may not forge dm audience', () => {
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: upsert('new', { audience: DM_AUDIENCE }),
      })
    ).toBe(false);
  });
  it('player may edit own, not others', () => {
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: upsert('e1'),
        currentElement: el('e1', { ownerId: 'p1' }),
      })
    ).toBe(true);
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: upsert('e1'),
        currentElement: el('e1', { ownerId: 'dm-1' }),
      })
    ).toBe(false);
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: { kind: 'remove', id: 'e1' },
        currentElement: el('e1', { ownerId: 'p1' }),
      })
    ).toBe(true);
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: { kind: 'remove', id: 'e1' },
        currentElement: el('e1', { ownerId: 'dm-1' }),
      })
    ).toBe(false);
  });
  it('only the assigned player can move a DM-placed party token', () => {
    const party = {
      tokenKind: 'combatant',
      characterId: 'p1',
      entityId: 'actor-1',
    };
    const move = upsert('e1', {
      ...party,
      position: { x: 20, y: 20 },
      version: 2,
      editor: 'p1',
    });
    const context = {
      ...base,
      userId: 'p1',
      role: 'player',
      currentElement: el('e1', {
        ...party,
        ownerId: 'dm-1',
        version: 1,
        editor: 'dm-1',
      }),
    };
    expect(authorize({ ...context, op: move })).toBe(true);
    expect(authorize({ ...context, userId: 'p2', op: move })).toBe(false);
    expect(
      authorize({
        ...context,
        op: upsert('e1', { ...party, characterId: 'p2' }),
      })
    ).toBe(false);
    expect(
      authorize({
        ...context,
        op: { kind: 'remove', id: 'e1' },
      })
    ).toBe(false);
    expect(
      authorize({
        ...context,
        currentElement: el('e1', { ...party, audience: DM_AUDIENCE }),
        op: move,
      })
    ).toBe(false);
    expect(authorize({ ...context, currentElement: undefined, op: move })).toBe(
      false
    );
    expect(seesUnderFog({ role: 'player', userId: 'p1' }, party)).toBe(true);
    expect(seesUnderFog({ role: 'player', userId: 'p2' }, party)).toBe(false);
  });
  it('player may not reveal a DM-hidden element by upserting it without audience', () => {
    // e1 is player-owned but the DM has hidden it (audience 'dm').
    // The player's op omits the audience field entirely — must still be denied.
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: upsert('e1'),
        currentElement: el('e1', { ownerId: 'p1', audience: DM_AUDIENCE }),
      })
    ).toBe(false);
  });
  it('player may not remove a DM-hidden element even if they own it', () => {
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: { kind: 'remove', id: 'e1' },
        currentElement: el('e1', { ownerId: 'p1', audience: DM_AUDIENCE }),
      })
    ).toBe(false);
  });
  it('dm may reveal a DM-hidden element', () => {
    expect(
      authorize({
        ...base,
        userId: 'dm-1',
        role: 'dm',
        op: upsert('e1'),
        currentElement: el('e1', { ownerId: 'p1', audience: DM_AUDIENCE }),
      })
    ).toBe(true);
  });
  it('lets the assigned player update a DM-created movement record for their party token', async () => {
    // The DM dragged the party token first (or reset its path), so the hub
    // stamps the record with the DM as owner. The movement wrapper authorizes
    // the record as its target token, so the player keeps writing it.
    const party = el('tok-1', {
      tokenKind: 'combatant',
      characterId: 'p1',
      entityId: 'actor-1',
      ownerId: 'dm-1',
    });
    const record = (editor: string) =>
      ({
        id: 'vtt-movement:tok-1',
        type: 'extension',
        extensionType: 'vtt:movement',
        position: { x: 0, y: 0 },
        zIndex: 0,
        locked: false,
        layerId: 'l1',
        ownerId: 'dm-1',
        editor,
        data: {
          targetId: 'tok-1',
          epoch: 'turn-1',
          feet: 10,
          diagonals: 0,
          visibility: 'all',
          trail: [
            [
              { x: 0, y: 0 },
              { x: 10, y: 0 },
            ],
          ],
        },
      }) as never;
    const authorizeMovement = withMovementAuthorize(authorize, {
      getElement: async (_room, id) => (id === 'tok-1' ? party : undefined),
    });
    const context = {
      ...base,
      role: 'player',
      op: { kind: 'upsert', element: record('p1') } as SyncOp,
      currentElement: record('dm-1'),
    };
    await expect(authorizeMovement({ ...context, userId: 'p1' })).resolves.toBe(
      true
    );
    await expect(authorizeMovement({ ...context, userId: 'p2' })).resolves.toBe(
      false
    );
  });
  it('unknown op kinds fail closed for players', () => {
    // authorize is only ever invoked for upsert/remove/clear by the hub;
    // anything else (including a future mutating op kind) must be denied.
    expect(
      authorize({
        ...base,
        userId: 'p1',
        role: 'player',
        op: { kind: 'request-snapshot' } as never,
      })
    ).toBe(false);
  });
});

describe('canRead', () => {
  const base = { room: ROOM };
  it('shared elements visible to all', () => {
    expect(canRead({ ...base, role: 'dm', audience: undefined })).toBe(true);
    expect(canRead({ ...base, role: 'player', audience: undefined })).toBe(
      true
    );
    expect(canRead({ ...base, role: 'display', audience: undefined })).toBe(
      true
    );
  });
  it('dm audience visible to dm only', () => {
    expect(canRead({ ...base, role: 'dm', audience: DM_AUDIENCE })).toBe(true);
    expect(canRead({ ...base, role: 'player', audience: DM_AUDIENCE })).toBe(
      false
    );
    expect(canRead({ ...base, role: 'display', audience: DM_AUDIENCE })).toBe(
      false
    );
  });
});

describe('authorizeLayer', () => {
  const layerDef = (id: string) => ({
    id,
    name: id,
    visible: true,
    locked: false,
    order: 500,
    opacity: 1,
  });
  const upsertOp = (id: string) =>
    ({
      kind: 'layer-upsert',
      layer: layerDef(id),
      version: 1,
      editor: 'x',
    }) as const;
  const removeOp = (id: string) =>
    ({ kind: 'layer-remove', id, version: 2, editor: 'x' }) as const;
  const base = { room: ROOM };

  it('dm may edit any layer definition', () => {
    expect(
      authorizeLayer({
        ...base,
        userId: 'dm1',
        role: 'dm',
        op: upsertOp('layer-props'),
      })
    ).toBe(true);
    expect(
      authorizeLayer({
        ...base,
        userId: 'dm1',
        role: 'dm',
        op: removeOp('player-p1'),
      })
    ).toBe(true);
  });

  it('a player may only define or remove their own player layer', () => {
    expect(
      authorizeLayer({
        ...base,
        userId: 'p1',
        role: 'player',
        op: upsertOp('player-p1'),
      })
    ).toBe(true);
    expect(
      authorizeLayer({
        ...base,
        userId: 'p1',
        role: 'player',
        op: removeOp('player-p1'),
      })
    ).toBe(true);
    expect(
      authorizeLayer({
        ...base,
        userId: 'p1',
        role: 'player',
        op: upsertOp('player-p2'),
      })
    ).toBe(false);
    expect(
      authorizeLayer({
        ...base,
        userId: 'p1',
        role: 'player',
        op: upsertOp('layer-annotations'),
      })
    ).toBe(false);
    expect(
      authorizeLayer({
        ...base,
        userId: 'p1',
        role: 'player',
        op: removeOp('layer-map'),
      })
    ).toBe(false);
  });

  it('display and unknown roles are read-only; missing userId fails closed', () => {
    expect(
      authorizeLayer({
        ...base,
        userId: 'd1',
        role: 'display',
        op: upsertOp('player-d1'),
      })
    ).toBe(false);
    expect(
      authorizeLayer({
        ...base,
        userId: undefined,
        role: 'player',
        op: upsertOp('player-undefined'),
      })
    ).toBe(false);
  });
});

describe('read hooks required next to canRead (sync-server 0.31)', () => {
  it('presence resolves to no audience, which canRead admits for every role', () => {
    const audience = resolvePresenceAudience({
      userId: 'p1',
      role: 'player',
      room: ROOM,
      lane: 'default',
      data: { kind: 'ping' },
    });
    expect(audience).toBeUndefined();
    for (const role of ['dm', 'player', 'display']) {
      expect(canRead({ userId: 'u', role, room: ROOM, audience })).toBe(true);
    }
  });

  it('every room member receives every layer definition', () => {
    const layer = { id: 'layer-map' } as never;
    for (const role of ['dm', 'player', 'display']) {
      expect(canReadLayer({ userId: 'u', role, room: ROOM, layer })).toBe(true);
    }
  });

  it('only battle-map roles read fog', () => {
    expect(canReadFog({ role: 'dm' })).toBe(true);
    expect(canReadFog({ role: 'player' })).toBe(true);
    expect(canReadFog({ role: 'display' })).toBe(true);
    expect(canReadFog({ role: 'spectator' })).toBe(false);
    expect(canReadFog({})).toBe(false);
  });
});

describe('seesUnderFog', () => {
  const monster = { ownerId: 'dm-1', tokenKind: 'combatant' };

  it('the DM sees everything under fog', () => {
    expect(seesUnderFog({ role: 'dm', userId: 'dm-1' }, monster)).toBe(true);
  });

  it('a player sees only what is theirs', () => {
    const viewer = { role: 'player', userId: 'char1' };
    expect(seesUnderFog(viewer, monster)).toBe(false);
    expect(seesUnderFog(viewer, { ownerId: 'char1' })).toBe(true);
    // Their own character's token, even when the DM placed it.
    expect(
      seesUnderFog(viewer, {
        ownerId: 'dm-1',
        tokenKind: 'player',
        characterId: 'char1',
      })
    ).toBe(true);
    // Another player's token, and a non-token element naming their id.
    expect(
      seesUnderFog(viewer, {
        ownerId: 'char2',
        tokenKind: 'player',
        characterId: 'char2',
      })
    ).toBe(false);
    expect(
      seesUnderFog(viewer, { ownerId: 'dm-1', characterId: 'char1' })
    ).toBe(false);
  });

  it('the display, unknown roles and a player without an id see nothing under fog', () => {
    const own = { ownerId: 'tv-1' };
    expect(seesUnderFog({ role: 'display', userId: 'tv-1' }, own)).toBe(false);
    expect(seesUnderFog({ userId: 'tv-1' }, own)).toBe(false);
    expect(seesUnderFog({ role: 'player' }, { ownerId: undefined })).toBe(
      false
    );
    expect(seesUnderFog({ role: 'player', userId: '' }, { ownerId: '' })).toBe(
      false
    );
  });
});
