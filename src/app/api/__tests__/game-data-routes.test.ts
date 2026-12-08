/**
 * Caching contract for the routes that serve /json game data, run against the
 * real loaders and data files: routes that read no request input are
 * prerendered (`force-static`), routes that read the query string stay dynamic
 * with an explicit Cache-Control, and every body keeps the shape it has always
 * had (the loader's output wrapped in the same envelope).
 */
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';

import * as armorRoute from '../armor-db/route';
import * as backgroundsRoute from '../backgrounds/route';
import * as featsRoute from '../feats/route';
import * as racesRoute from '../races/route';
import * as sensesRoute from '../senses/route';
import * as toolsRoute from '../tools/route';
import * as weaponsRoute from '../weapons-db/route';
import * as bestiaryRoute from '../bestiary/route';
import * as bestiarySearchRoute from '../bestiary/search/route';
import * as classesRoute from '../classes/route';
import * as itemsRoute from '../items/route';
import * as magicItemsRoute from '../magic-items/route';
import * as spellsRoute from '../spells/route';

import { loadAllArmors } from '@/utils/armorDataLoader';
import {
  loadAllBackgroundFeatures,
  loadAllBackgrounds,
} from '@/utils/backgroundDataLoader';
import { loadAllBestiary } from '@/utils/bestiaryDataLoader';
import { loadAllClasses } from '@/utils/classDataLoader';
import { loadAllFeats } from '@/utils/featDataLoader';
import { loadAllItems } from '@/utils/itemDataLoader';
import { loadAllMagicItems } from '@/utils/magicItemDataLoader';
import { loadAllRaces } from '@/utils/raceDataLoader';
import { loadAllSenses } from '@/utils/sensesDataLoader';
import { loadAllSpells } from '@/utils/spellDataLoader';
import { loadAllWeapons } from '@/utils/weaponDataLoader';

const CACHE_CONTROL =
  'public, max-age=300, s-maxage=86400, stale-while-revalidate=3600';

function request(url: string): NextRequest {
  return new NextRequest(`http://localhost${url}`);
}

/** Round-trips through JSON so the expectation matches a serialised body. */
function asJson(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

describe('static game data routes', () => {
  it.each([
    ['armor-db', armorRoute],
    ['backgrounds', backgroundsRoute],
    ['feats', featsRoute],
    ['races', racesRoute],
    ['senses', sensesRoute],
    ['tools', toolsRoute],
    ['weapons-db', weaponsRoute],
  ])('/api/%s is prerendered at build time', (_name, route) => {
    expect(route.dynamic).toBe('force-static');
  });

  it('/api/armor-db returns every armor with its total', async () => {
    const res = await armorRoute.GET();
    const items = await loadAllArmors();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(asJson({ items, total: items.length }));
  });

  it('/api/weapons-db returns every weapon with its total', async () => {
    const res = await weaponsRoute.GET();
    const items = await loadAllWeapons();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(asJson({ items, total: items.length }));
  });

  it('/api/backgrounds returns backgrounds, features and the total', async () => {
    const res = await backgroundsRoute.GET();
    const backgrounds = await loadAllBackgrounds();
    const features = await loadAllBackgroundFeatures();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(
      asJson({ backgrounds, features, total: backgrounds.length })
    );
  });

  it('/api/feats returns every feat with its total', async () => {
    const res = await featsRoute.GET();
    const feats = await loadAllFeats();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(asJson({ feats, total: feats.length }));
  });

  it('/api/races returns the bare race array', async () => {
    const res = await racesRoute.GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(asJson(await loadAllRaces()));
  });

  it('/api/senses returns every sense with its total', async () => {
    const res = await sensesRoute.GET();
    const senses = await loadAllSenses();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(asJson({ senses, total: senses.length }));
  });

  it('/api/tools returns sorted artisan tools and instruments', async () => {
    const res = await toolsRoute.GET();
    const body = (await res.json()) as {
      artisans: string[];
      instruments: string[];
    };
    expect(res.status).toBe(200);
    expect(Object.keys(body)).toEqual(['artisans', 'instruments']);
    expect(body.artisans).toContain("Smith's Tools");
    expect(body.instruments).toContain('Lute');
    expect(body.artisans).toEqual([...body.artisans].sort());
    expect(body.instruments).toEqual([...body.instruments].sort());
    expect(new Set(body.artisans).size).toBe(body.artisans.length);
  });
});

describe('dynamic game data routes', () => {
  it.each([
    ['bestiary', bestiaryRoute],
    ['bestiary/search', bestiarySearchRoute],
    ['classes', classesRoute],
    ['items', itemsRoute],
    ['magic-items', magicItemsRoute],
    ['spells', spellsRoute],
  ])('/api/%s stays dynamic', (_name, route) => {
    expect('dynamic' in route).toBe(false);
  });

  it.each([
    ['/api/items', loadAllItems, 'items'],
    ['/api/magic-items', loadAllMagicItems, 'items'],
    ['/api/classes', loadAllClasses, 'classes'],
    ['/api/spells', loadAllSpells, 'spells'],
    ['/api/bestiary', loadAllBestiary, 'monsters'],
  ] as const)(
    '%s returns the full list and a public cache policy',
    async (url, load, key) => {
      const routes = {
        '/api/items': itemsRoute,
        '/api/magic-items': magicItemsRoute,
        '/api/classes': classesRoute,
        '/api/spells': spellsRoute,
        '/api/bestiary': bestiaryRoute,
      };
      const res = await routes[url].GET(request(url));
      const all = await load();
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe(CACHE_CONTROL);
      expect(await res.json()).toEqual(
        asJson({ [key]: all, total: all.length, hasMore: false })
      );

      const page = await routes[url].GET(request(`${url}?limit=3&offset=2`));
      expect(page.headers.get('cache-control')).toBe(CACHE_CONTROL);
      expect(await page.json()).toEqual(
        asJson({
          [key]: all.slice(2, 5),
          total: all.length,
          hasMore: 5 < all.length,
        })
      );
    }
  );

  it('/api/bestiary/search returns ranked matches and a public cache policy', async () => {
    const res = await bestiarySearchRoute.GET(
      request('/api/bestiary/search?q=goblin&limit=5')
    );
    const body = (await res.json()) as {
      monsters: { name: string }[];
      total: number;
      hasMore: boolean;
    };
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(CACHE_CONTROL);
    expect(body.monsters.length).toBeGreaterThan(0);
    expect(body.monsters.length).toBeLessThanOrEqual(5);
    expect(body.monsters[0].name.toLowerCase()).toContain('goblin');
  });
});
