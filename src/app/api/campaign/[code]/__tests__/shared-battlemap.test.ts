import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';

import { createGetRequest, createRouteParams } from '@/test/helpers';
import { getRedisStore, resetRedis } from '@/test/mocks/redis';

import { GET, POST } from '../shared/route';

const endpoint = '/api/campaign/ABC123/shared';
const params = createRouteParams({ code: 'ABC123' });

function post(
  feature: string,
  data: unknown,
  expectedActiveBattleMapId?: string
) {
  return POST(
    new NextRequest(`http://localhost${endpoint}`, {
      method: 'POST',
      body: JSON.stringify({
        feature,
        data,
        dmId: 'dm-1',
        expectedActiveBattleMapId,
      }),
    }),
    params
  );
}

async function getShared() {
  const response = await GET(createGetRequest(endpoint), params);
  return response.json();
}

describe('shared route map presentation', () => {
  beforeEach(() => {
    resetRedis();
    getRedisStore().set('campaign:ABC123', JSON.stringify({ dmId: 'dm-1' }));
  });

  it('clears the intended map and rejects a stale stop', async () => {
    await post('battlemap', { activeBattleMapId: 'old-map' });
    await post('battlemap', { activeBattleMapId: 'new-map' });

    const staleStop = await post(
      'battlemap',
      { activeBattleMapId: null },
      'old-map'
    );
    expect(staleStop.status).toBe(409);
    expect((await getShared()).battleMap.activeBattleMapId).toBe('new-map');

    const stop = await post(
      'battlemap',
      { activeBattleMapId: null },
      'new-map'
    );
    expect(stop.status).toBe(200);
    expect((await getShared()).battleMap.activeBattleMapId).toBeNull();
  });

  it('returns map initiative only while that map is shown', async () => {
    const initiative = {
      encounterId: 'enc-1',
      battleMapId: 'map-1',
      isActive: true,
    };
    await post('initiative', initiative);
    expect((await getShared()).initiative).toBeNull();

    await post('battlemap', { activeBattleMapId: 'map-1' });
    expect((await getShared()).initiative).toBeNull();
    await post('initiative', initiative);
    expect((await getShared()).initiative).toEqual(initiative);

    await post('battlemap', { activeBattleMapId: 'map-2' });
    expect((await getShared()).initiative).toBeNull();

    const legacyInitiative = { encounterId: 'enc-2' };
    await post('initiative', legacyInitiative);
    expect((await getShared()).initiative).toEqual(legacyInitiative);
  });

  it('ignores late turns, restarts and stops on the same map', async () => {
    await post('battlemap', { activeBattleMapId: 'map-1' });
    const turn = {
      battleMapId: 'map-1',
      encounterId: 'fight',
      isActive: true,
      currentEntityId: 'Mira',
      updatedAt: '2026-12-17T00:05:00.000Z',
    };
    const old = { ...turn, updatedAt: '2026-12-17T00:00:00.000Z' };
    await post('initiative', turn);
    await post('initiative', { ...old, currentEntityId: 'guard' });
    await post('initiative', { ...old, encounterId: 'previous' });
    await post('initiative', { ...old, isActive: false });
    expect((await getShared()).initiative).toEqual(turn);
    const ended = {
      ...turn,
      isActive: false,
      updatedAt: '2026-12-17T00:06:00.000Z',
    };
    await post('initiative', ended);
    await post('initiative', turn);
    expect((await getShared()).initiative).toEqual(ended);
  });

  it('ends a private fight without clobbering another fight', async () => {
    const first = {
      encounterId: 'enc-1',
      battleMapId: 'map-1',
      isActive: true,
    };
    const second = {
      encounterId: 'enc-2',
      battleMapId: 'map-2',
      isActive: true,
    };
    await post('battlemap', { activeBattleMapId: 'map-1' });
    await post('initiative', first);
    await post('battlemap', { activeBattleMapId: 'map-2' });

    await post('initiative', { ...first, isActive: false });
    await post('battlemap', { activeBattleMapId: 'map-1' });
    expect((await getShared()).initiative).toEqual({
      ...first,
      isActive: false,
    });

    await post('battlemap', { activeBattleMapId: 'map-2' });
    await post('initiative', second);
    await post('initiative', { ...first, isActive: false });
    await post('initiative', first);
    expect((await getShared()).initiative).toEqual(second);
  });
});
