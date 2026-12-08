/**
 * A force-static route whose loader comes back empty must fail `next build`
 * rather than prerender the empty body for the life of the deploy. At request
 * time (`next dev`) it answers exactly as it always has.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';

vi.mock('@/utils/armorDataLoader', () => ({ loadAllArmors: vi.fn() }));
vi.mock('@/utils/raceDataLoader', () => ({ loadAllRaces: vi.fn() }));

import { loadAllArmors } from '@/utils/armorDataLoader';
import { loadAllRaces } from '@/utils/raceDataLoader';
import { EmptyGameDataPrerenderError } from '@/utils/gameDataServer';
import { GET as armorGET } from '../armor-db/route';
import { GET as racesGET } from '../races/route';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe('force-static game data routes with an empty loader result', () => {
  it('throw during next build so the build fails', async () => {
    vi.stubEnv('NEXT_PHASE', PHASE_PRODUCTION_BUILD);
    vi.mocked(loadAllArmors).mockResolvedValue([]);
    vi.mocked(loadAllRaces).mockResolvedValue([]);

    await expect(armorGET()).rejects.toBeInstanceOf(
      EmptyGameDataPrerenderError
    );
    await expect(racesGET()).rejects.toBeInstanceOf(
      EmptyGameDataPrerenderError
    );
  });

  it('answer as before at request time', async () => {
    vi.mocked(loadAllArmors).mockResolvedValue([]);
    vi.mocked(loadAllRaces).mockResolvedValue([]);

    const armor = await armorGET();
    expect(armor.status).toBe(200);
    expect(await armor.json()).toEqual({ items: [], total: 0 });

    const races = await racesGET();
    expect(races.status).toBe(200);
    expect(await races.json()).toEqual([]);
  });

  it('still return 500 when the loader throws during the build', async () => {
    vi.stubEnv('NEXT_PHASE', PHASE_PRODUCTION_BUILD);
    vi.mocked(loadAllArmors).mockRejectedValue(new Error('EIO'));

    const res = await armorGET();
    expect(res.status).toBe(500);
  });
});
