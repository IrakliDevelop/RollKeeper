import { createShape, ElementStore } from '@fieldnotes/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { placeMapCreatures, placeMapParty } from '../mapCastPlacement';
import { isCombatantToken } from '../combatantToken';

import { movableTokenMatch } from '@/components/ui/campaign/location-map/movementTool';
import { useBattleMapStore } from '@/store/battleMapStore';
import { createMockCharacterState, createMockPlayerData } from '@/test/helpers';

import type { Layer, Viewport } from '@fieldnotes/core';
import type { BattleMap } from '@/types/battlemap';

const map: BattleMap = {
  id: 'crypt',
  campaignCode: 'ABC123',
  name: 'Crypt',
  mapImageUrl: '/crypt.png',
  mapImageSize: { w: 800, h: 800 },
  canvasState: '',
  dmOnlyElements: {},
  gridEnabled: false,
  linkedEncounterIds: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const point = { x: 200, y: 300 };
const getMap = () =>
  useBattleMapStore.getState().getBattleMap(map.campaignCode, map.id);

function target() {
  const store = new ElementStore();
  const layers = new Map<string, Layer>();
  const camera = { screenToWorld: (point: { x: number; y: number }) => point };
  return {
    campaignCode: map.campaignCode,
    battleMapId: map.id,
    viewport: {
      store,
      camera,
      transaction: (fn: () => void) => fn(),
      domLayer: document.createElement('div'),
      toolContext: { store, camera, requestRender: vi.fn() },
      layerManager: {
        getLayer: (id: string) => layers.get(id),
        addLayerDirect: (layer: Layer) => layers.set(layer.id, layer),
      },
    } as unknown as Viewport,
  };
}

beforeEach(() => {
  useBattleMapStore.setState({ battleMaps: {} });
  useBattleMapStore.getState().addBattleMap(map.campaignCode, map);
});

describe('map cast placement', () => {
  it('places a portrait once and grants movement to the matching character', () => {
    const dest = target();
    const player = createMockPlayerData({
      characterData: createMockCharacterState({
        avatar: 'https://example.com/hero.png',
      }),
    });
    expect(placeMapParty(dest, [player, player], point)).toBe(1);
    expect(placeMapParty(dest, [player], point)).toBe(0);
    expect(getMap()?.actors).toHaveLength(1);
    const [token] = dest.viewport.store.getAll();
    expect(token).toMatchObject({
      type: 'image',
      src: player.characterData.avatar,
      characterId: player.characterId,
      entityId: getMap()?.actors?.[0].id,
      layerId: `player-${player.characterId}`,
    });
    expect(
      movableTokenMatch({ role: 'player', characterId: player.characterId })(
        token
      )
    ).toBe(true);
    expect(
      movableTokenMatch({ role: 'player', characterId: 'another' })(token)
    ).toBe(false);
  });

  it('uses a character’s existing canvas token and keeps its position and id', () => {
    const dest = target();
    const player = createMockPlayerData();
    const existing = {
      ...createShape({
        position: { x: 444, y: 555 },
        size: { w: 40, h: 40 },
        shape: 'ellipse',
        layerId: `player-${player.characterId}`,
      }),
      tokenKind: 'player',
      characterId: player.characterId,
    };
    dest.viewport.store.add(existing);
    expect(placeMapParty(dest, [player], point)).toBe(1);
    const tokens = dest.viewport.store.getAll();
    expect(tokens).toHaveLength(1);
    expect(isCombatantToken(tokens[0])).toBe(true);
    expect(tokens[0]).toMatchObject({
      id: existing.id,
      position: existing.position,
    });
  });

  it('marks a hidden creature private before the canvas add event', () => {
    const dest = target();
    const observedAudience: boolean[] = [];
    dest.viewport.store.on('add', element => {
      observedAudience.push(getMap()?.dmOnlyElements[element.id] === true);
    });
    expect(
      placeMapCreatures(
        dest,
        ['Goblin 1', 'Goblin 2', 'Goblin 3'].map(name => ({
          type: 'monster' as const,
          name,
          initiative: null,
          initiativeModifier: 2,
          armorClass: 15,
          currentHp: 7,
          maxHp: 7,
          tempHp: 0,
          conditions: [],
        })),
        true,
        point
      )
    ).toBe(true);
    expect(observedAudience).toEqual([true, true, true]);
    expect(
      new Set(
        dest.viewport.store.getAll().map(el => JSON.stringify(el.position))
      ).size
    ).toBe(3);
    const actor = getMap()?.actors?.[0];
    expect(actor?.isHidden).toBeFalsy();
    expect(actor && getMap()?.hiddenActorIds?.[actor.id]).toBe(true);
    expect(getMap()?.linkedEncounterIds).toEqual([]);
  });
});
