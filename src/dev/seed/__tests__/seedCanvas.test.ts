import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Viewport } from '@fieldnotes/core';

import '@/lib/fieldnotesVtt';
import { buildSeedBundle } from '../bundle';
import {
  SEED_COMBATANT_TOKEN_KIND,
  SEED_MARKER_HTML_TYPE,
  SEED_PLAYER_BAND_ORDER,
  SEED_STANDALONE_TOKEN_KIND,
  seedPlayerLayerId,
} from '../canvas';
import {
  SEED_BATTLE_MAP_ID,
  SEED_CAMPAIGN_CODE,
  SEED_LOCATION_ID,
  SEED_STORE_KEYS,
} from '../constants';
import { loadSeedSources } from '../server/loadSources';
import { COMBATANT_TOKEN_KIND } from '@/components/ui/campaign/location-map/tokenIdentity';
import { STANDALONE_TOKEN_KIND } from '@/components/ui/campaign/location-map/StandaloneTokenTool';
import { MARKER_HTML_TYPE } from '@/components/ui/campaign/location-map/markerData';
import { playerLayerId } from '@/components/ui/campaign/location-map/playerLayer';
import { playerTokenCharacterId } from '@/components/ui/campaign/location-map/tokenIdentity';
import { PLAYER_BAND_ORDER } from '@/lib/mapLayers';

let canvases: Record<string, string>;

beforeAll(async () => {
  const bundle = buildSeedBundle(await loadSeedSources());
  const state = (key: string): unknown =>
    (JSON.parse(bundle.entries[key]) as { state: unknown }).state;
  const maps = state(SEED_STORE_KEYS.battleMap) as {
    battleMaps: Record<string, Record<string, { canvasState: string }>>;
  };
  const locations = state(SEED_STORE_KEYS.location) as {
    locations: Record<string, Record<string, { canvasState: string }>>;
  };
  canvases = {
    battleMap:
      maps.battleMaps[SEED_CAMPAIGN_CODE][SEED_BATTLE_MAP_ID].canvasState,
    location:
      locations.locations[SEED_CAMPAIGN_CODE][SEED_LOCATION_ID].canvasState,
  };
}, 60_000);

const containers: HTMLElement[] = [];

function makeViewport(): Viewport {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 800 });
  Object.defineProperty(container, 'clientHeight', { value: 600 });
  document.body.appendChild(container);
  containers.push(container);
  return new Viewport(container);
}

afterEach(() => {
  for (const container of containers.splice(0)) container.remove();
});

describe('seed canvas states', () => {
  it('use the app token and marker identifiers', () => {
    expect(SEED_COMBATANT_TOKEN_KIND).toBe(COMBATANT_TOKEN_KIND);
    expect(SEED_STANDALONE_TOKEN_KIND).toBe(STANDALONE_TOKEN_KIND);
    expect(SEED_MARKER_HTML_TYPE).toBe(MARKER_HTML_TYPE);
    expect(SEED_PLAYER_BAND_ORDER).toBe(PLAYER_BAND_ORDER);
    expect(seedPlayerLayerId('pc-1')).toBe(playerLayerId('pc-1'));
  });

  it("links every party token to its character on that player's layer", () => {
    const vp = makeViewport();
    vp.loadJSON(canvases.battleMap);
    const party = vp.store
      .getAll()
      .map(el => ({ el, characterId: playerTokenCharacterId(el) }))
      .filter(
        (entry): entry is { el: (typeof entry)['el']; characterId: string } =>
          entry.characterId !== undefined
      );
    expect(party.map(p => p.characterId).sort()).toEqual([
      'seed-pc-brakka',
      'seed-pc-pip',
      'seed-pc-sereth',
      'seed-pc-wren',
    ]);
    for (const { el, characterId } of party) {
      expect(el.layerId).toBe(playerLayerId(characterId));
      const layer = vp.layerManager.getLayer(el.layerId);
      expect(layer).toMatchObject({ locked: false, order: PLAYER_BAND_ORDER });
    }
  });

  it.each(['battleMap', 'location'])(
    'the %s canvas loads in a Field Notes viewport intact',
    name => {
      const raw = JSON.parse(canvases[name]) as {
        elements: Array<Record<string, unknown> & { id: string }>;
      };
      const vp = makeViewport();
      vp.loadJSON(canvases[name]);
      const loaded = vp.store.getAll();
      expect(loaded.map(el => el.id).sort()).toEqual(
        raw.elements.map(el => el.id).sort()
      );
      for (const original of raw.elements) {
        const el = vp.store.getById(original.id) as unknown as Record<
          string,
          unknown
        >;
        for (const key of [
          'tokenKind',
          'entityId',
          'characterId',
          'label',
          'htmlType',
        ]) {
          expect(el[key], `${original.id}.${key}`).toEqual(original[key]);
        }
      }
    }
  );
});
