import { NextResponse, type NextRequest } from 'next/server';

import { getRedis } from '@/lib/redis';
import { buildSeedBundle } from '@/dev/seed/bundle';
import { isDevSeedEnabled } from '@/dev/seed/server/gate';
import { loadSeedSources } from '@/dev/seed/server/loadSources';
import { writeSeedToRedis } from '@/dev/seed/server/writeRedis';

/**
 * Local seed loader (`npm run dev:seeded`). Writes the seed campaign to
 * Redis and returns the localStorage entries for the page to apply.
 * 404 everywhere except `next dev` with ROLLKEEPER_DEV_SEED=1.
 */
export async function POST(request: NextRequest) {
  if (!isDevSeedEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  // Same custom header the campaign routes require: a cross-site form
  // cannot send it, so another page cannot reset the seed.
  if (request.headers.get('x-rollkeeper-csrf') !== '1') {
    return NextResponse.json({ error: 'Missing header' }, { status: 403 });
  }
  try {
    const bundle = buildSeedBundle(await loadSeedSources());
    const { deletedKeys } = await writeSeedToRedis(getRedis(), bundle.redis);
    return NextResponse.json({
      seedVersion: bundle.seedVersion,
      campaignCode: bundle.campaignCode,
      entries: bundle.entries,
      links: bundle.links,
      summary: bundle.summary,
      redis: { players: bundle.redis.players.length, deletedKeys },
    });
  } catch (error) {
    console.error('Seed load failed:', error);
    return NextResponse.json(
      { error: "Couldn't write the seed campaign to Redis." },
      { status: 500 }
    );
  }
}
