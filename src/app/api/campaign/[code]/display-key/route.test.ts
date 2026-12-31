import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { campaignSharedKey, campaignDisplayKeyKey } from '@/lib/redis';
import { createRouteParams } from '@/test/helpers';
import { getRedisStore, resetRedis } from '@/test/mocks/redis';
import { GET } from './route';

const code = 'ABC123';
function read(key: string) {
  return GET(
    new NextRequest('http://localhost/api/campaign/ABC123/display-key', {
      headers: { 'x-display-key': key },
    }),
    createRouteParams({ code })
  );
}

describe('TV presentation', () => {
  beforeEach(() => {
    resetRedis();
    getRedisStore().set(campaignDisplayKeyKey(code), 'current');
  });
  it('rejects missing and rotated keys', async () => {
    expect((await read('')).status).toBe(403);
    expect((await read('old')).status).toBe(403);
  });
  it('waits when the DM is preparing and returns only the presented ID', async () => {
    expect(await (await read('current')).json()).toEqual({ id: null });
    getRedisStore().set(
      campaignSharedKey(code, 'battlemap'),
      JSON.stringify({ activeBattleMapId: 'crypt', name: 'Secret crypt' })
    );
    const response = await read('current');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ id: 'crypt' });
  });
});
