import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { POST } from '../route';
import DevSeedPage from '@/app/dev/seed/page';
import { isDevSeedEnabled } from '@/dev/seed/server/gate';

function seedRequest(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('http://seed.localhost:3100/api/dev/seed', {
    method: 'POST',
    headers,
  });
}

describe('dev seed gate', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is on only outside production with ROLLKEEPER_DEV_SEED=1', () => {
    expect(isDevSeedEnabled({ NODE_ENV: 'development' })).toBe(false);
    expect(
      isDevSeedEnabled({ NODE_ENV: 'development', ROLLKEEPER_DEV_SEED: 'true' })
    ).toBe(false);
    expect(
      isDevSeedEnabled({ NODE_ENV: 'production', ROLLKEEPER_DEV_SEED: '1' })
    ).toBe(false);
    expect(
      isDevSeedEnabled({ NODE_ENV: 'development', ROLLKEEPER_DEV_SEED: '1' })
    ).toBe(true);
  });

  it('the API route returns 404 when the flag is off', async () => {
    vi.stubEnv('ROLLKEEPER_DEV_SEED', '');
    const res = await POST(seedRequest({ 'x-rollkeeper-csrf': '1' }));
    expect(res.status).toBe(404);
  });

  it('the API route returns 404 in production even with the flag', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ROLLKEEPER_DEV_SEED', '1');
    const res = await POST(seedRequest({ 'x-rollkeeper-csrf': '1' }));
    expect(res.status).toBe(404);
  });

  it('the API route refuses a request without the CSRF header', async () => {
    vi.stubEnv('ROLLKEEPER_DEV_SEED', '1');
    const res = await POST(seedRequest());
    expect(res.status).toBe(403);
  });

  it('the page is not found when the flag is off', async () => {
    vi.stubEnv('ROLLKEEPER_DEV_SEED', '');
    await expect(
      DevSeedPage({ searchParams: Promise.resolve({}) })
    ).rejects.toMatchObject({ digest: expect.stringContaining('404') });
  });
});
