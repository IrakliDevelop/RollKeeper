import { notFound } from 'next/navigation';

import { buildSeedBundle } from '@/dev/seed/bundle';
import { isDevSeedEnabled } from '@/dev/seed/server/gate';
import { loadSeedSources } from '@/dev/seed/server/loadSources';
import { SeedLoader } from './SeedLoader';

// Reads ROLLKEEPER_DEV_SEED per request; never prerendered.
export const dynamic = 'force-dynamic';

export default async function DevSeedPage({
  searchParams,
}: {
  searchParams: Promise<{ loaded?: string }>;
}) {
  if (!isDevSeedEnabled()) notFound();
  const bundle = buildSeedBundle(await loadSeedSources());
  const { loaded } = await searchParams;
  return (
    <SeedLoader
      campaignCode={bundle.campaignCode}
      seedVersion={bundle.seedVersion}
      summary={bundle.summary}
      links={bundle.links}
      loaded={loaded === '1'}
    />
  );
}
