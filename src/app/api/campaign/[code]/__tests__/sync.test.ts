import { describe, it, expect, beforeEach } from 'vitest';
import {
  resetRedis,
  getRedisStore,
  getRedisSet,
  seedRedis,
  seedRedisSet,
} from '@/test/mocks/redis';
import {
  createNextRequest,
  createRouteParams,
  createMockCharacterState,
} from '@/test/helpers';
import { POST } from '../sync/route';
import { NextRequest } from 'next/server';

describe('POST /api/campaign/[code]/sync', () => {
  beforeEach(() => {
    resetRedis();
    seedRedis('campaign:ABC123', { dmId: 'dm-1', campaignName: 'Test' });
  });

  it('syncs player data and returns success', async () => {
    const charData = createMockCharacterState();
    const req = createNextRequest('/api/campaign/ABC123/sync', {
      method: 'POST',
      body: {
        playerId: 'player-1',
        playerName: 'Alice',
        characterId: 'char-1',
        characterName: 'Thorn',
        characterData: charData,
      },
    });

    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'ABC123' })
    );
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.lastSynced).toBeDefined();

    const stored = getRedisStore().get('campaign:ABC123:player:player-1');
    expect(stored).toBeDefined();

    const playerSet = getRedisSet('campaign:ABC123:players');
    expect(playerSet.has('player-1')).toBe(true);
  });

  it('still syncs when the campaign record expired but the roster survives', async () => {
    resetRedis();
    seedRedisSet('campaign:ABC123:players', ['__init__']);
    const req = createNextRequest('/api/campaign/ABC123/sync', {
      method: 'POST',
      body: {
        playerId: 'player-1',
        characterData: createMockCharacterState(),
      },
    });

    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'ABC123' })
    );

    expect(res.status).toBe(200);
  });

  it('returns 404 and stores nothing for a code that was never a campaign', async () => {
    const req = createNextRequest('/api/campaign/MISSING/sync', {
      method: 'POST',
      body: {
        playerId: 'player-1',
        characterData: createMockCharacterState(),
      },
    });

    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'MISSING' })
    );

    expect(res.status).toBe(404);
    expect(getRedisStore().has('campaign:MISSING:player:player-1')).toBe(false);
    expect(getRedisSet('campaign:MISSING:players').has('player-1')).toBe(false);
  });

  it('returns 400 when playerId is missing', async () => {
    const req = createNextRequest('/api/campaign/ABC123/sync', {
      method: 'POST',
      body: { characterData: createMockCharacterState() },
    });

    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'ABC123' })
    );
    expect(res.status).toBe(400);
  });

  it('returns 400 when characterData is missing', async () => {
    const req = createNextRequest('/api/campaign/ABC123/sync', {
      method: 'POST',
      body: { playerId: 'player-1' },
    });

    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'ABC123' })
    );
    expect(res.status).toBe(400);
  });

  it('defaults playerName to "Unknown Player" when not provided', async () => {
    const req = createNextRequest('/api/campaign/ABC123/sync', {
      method: 'POST',
      body: {
        playerId: 'player-1',
        characterData: createMockCharacterState(),
      },
    });

    await POST(req as NextRequest, createRouteParams({ code: 'ABC123' }));

    const stored = getRedisStore().get('campaign:ABC123:player:player-1');
    const parsed = JSON.parse(stored!);
    expect(parsed.playerName).toBe('Unknown Player');
  });

  it('returns 410 when the player was removed from the campaign', async () => {
    seedRedis('campaign:ABC123:removed:player-1', '1');

    const req = createNextRequest('/api/campaign/ABC123/sync', {
      method: 'POST',
      body: {
        playerId: 'player-1',
        characterData: createMockCharacterState(),
      },
    });

    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'ABC123' })
    );
    const data = await res.json();

    expect(res.status).toBe(410);
    expect(data.error).toBe('removed');
    // Nothing was written:
    expect(getRedisStore().has('campaign:ABC123:player:player-1')).toBe(false);
    expect(getRedisSet('campaign:ABC123:players').has('player-1')).toBe(false);
  });

  it('removal marker for one player does not affect another', async () => {
    seedRedis('campaign:ABC123:removed:player-1', '1');

    const req = createNextRequest('/api/campaign/ABC123/sync', {
      method: 'POST',
      body: {
        playerId: 'player-2',
        characterData: createMockCharacterState(),
      },
    });

    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'ABC123' })
    );

    expect(res.status).toBe(200);
    expect(getRedisSet('campaign:ABC123:players').has('player-2')).toBe(true);
  });
});
