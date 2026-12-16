import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

import { useBattleMapStore } from '@/store/battleMapStore';
import { useEncounterStore } from '@/store/encounterStore';
import { useNPCStore } from '@/store/npcStore';
import { createMockEncounter, createMockEncounterEntity } from '@/test/helpers';
import { useDmVttScreen } from '../DmVttScreen.hooks';

import type { Viewport } from '@fieldnotes/core';
import type { BattleMap } from '@/types/battlemap';
import type { CampaignNPC } from '@/types/encounter';

function makeBattleMap(overrides: Partial<BattleMap> = {}): BattleMap {
  return {
    id: 'bm-1',
    campaignCode: 'ABC',
    name: 'The Ruins',
    mapImageUrl: '',
    mapImageSize: { w: 100, h: 100 },
    canvasState: '',
    dmOnlyElements: {},
    gridEnabled: false,
    linkedEncounterIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Fake canvas store: `getAll`/`on` satisfy `useCombatantTokens`, `getById`
 * resolves the ids seeded in `tokensById` to combatant-token elements, `add`
 * records stamped tokens for the drag-to-place tests. Also supplies
 * `domLayer` (drop-bounds element) and `camera`/`toolContext` so a full
 * pointer drag-and-drop can be simulated end to end via `startDrag`. */
function makeFakeViewport(tokensById: Record<string, string>): Viewport {
  const domLayer = document.createElement('div');
  domLayer.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 1000,
      bottom: 1000,
      width: 1000,
      height: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;

  const store = {
    getAll: () => [],
    on: () => () => {},
    getById: (id: string) => {
      const entityId = tokensById[id];
      return entityId ? { id, tokenKind: 'combatant', entityId } : undefined;
    },
    add: () => {},
  };
  const toolContext = {
    store,
    requestRender: () => {},
    gridSize: 40,
    gridType: 'square',
    activeLayerId: 'dm-layer',
    snapToGrid: false,
  };
  return {
    store,
    domLayer,
    camera: { screenToWorld: (p: { x: number; y: number }) => p },
    toolContext,
  } as unknown as Viewport;
}

function makeNPC(overrides: Partial<CampaignNPC> = {}): CampaignNPC {
  return {
    id: 'npc-1',
    campaignCode: 'ABC',
    name: 'Grizzlebeard',
    armorClass: '14',
    maxHp: 22,
    speed: '30 ft.',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function resetStores() {
  useBattleMapStore.setState({ battleMaps: {} });
  useEncounterStore.setState({ encounters: [], activeEncounterId: null });
  useNPCStore.setState({ npcsByCampaign: {} });
}

describe('useDmVttScreen', () => {
  beforeEach(() => {
    resetStores();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: true }))
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  function seed() {
    useBattleMapStore.setState({
      battleMaps: {
        ABC: { 'bm-1': makeBattleMap({ linkedEncounterIds: ['enc-1'] }) },
      },
    });
    useEncounterStore.setState({
      encounters: [
        createMockEncounter({
          id: 'enc-1',
          campaignCode: 'ABC',
          isActive: true,
          entities: [
            createMockEncounterEntity({
              id: 'known-1',
              name: 'Aria',
              type: 'player',
            }),
          ],
        }),
      ],
    });
  }

  it('armPlacement sets pending with the correct config/color once live', () => {
    seed();
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );

    act(() => result.current.onStatus('live'));
    act(() =>
      result.current.armPlacement(
        createMockEncounterEntity({
          id: 'known-1',
          name: 'Aria',
          type: 'player',
        })
      )
    );

    expect(result.current.pendingPlacement?.entityName).toBe('Aria');
    expect(result.current.pendingPlacement?.config).toMatchObject({
      entityId: 'known-1',
      name: 'Aria',
      color: '#12855C',
    });
  });

  it('armPlacement uses entity.color over the disposition color when set', () => {
    seed();
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );

    act(() => result.current.onStatus('live'));
    act(() =>
      result.current.armPlacement(
        createMockEncounterEntity({
          id: 'known-1',
          name: 'Aria',
          type: 'player',
          color: '#a855f7',
        })
      )
    );

    expect(result.current.pendingPlacement?.config).toMatchObject({
      color: '#a855f7',
    });
  });

  it('config.onPlaced clears pending SYNCHRONOUSLY and selects the entity', () => {
    seed();
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );
    act(() => result.current.onStatus('live'));
    act(() =>
      result.current.armPlacement(
        createMockEncounterEntity({
          id: 'known-1',
          name: 'Aria',
          type: 'player',
        })
      )
    );
    const { config } = result.current.pendingPlacement!;

    act(() => config.onPlaced());

    expect(result.current.pendingPlacement).toBeNull();
    expect(result.current.selectedEntityId).toBe('known-1');
    expect(result.current.studioTab).toBe('selected');
  });

  it('cancelPlacement clears pending', () => {
    seed();
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );
    act(() => result.current.onStatus('live'));
    act(() =>
      result.current.armPlacement(
        createMockEncounterEntity({
          id: 'known-1',
          name: 'Aria',
          type: 'player',
        })
      )
    );

    act(() => result.current.cancelPlacement());

    expect(result.current.pendingPlacement).toBeNull();
  });

  it('startDrag is a no-op while offline and fires the not-connected toast', () => {
    seed();
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );
    act(() => result.current.onViewportReady(makeFakeViewport({})));
    // Never call onStatus('live') — status stays at its 'connecting' default.

    act(() =>
      result.current.startDrag(
        createMockEncounterEntity({
          id: 'known-1',
          name: 'Aria',
          type: 'player',
        }),
        { clientX: 100, clientY: 100 } as React.PointerEvent
      )
    );

    expect(result.current.drag).toBeNull();
    expect(
      result.current.toasts.some(
        t => t.type === 'info' && t.title === 'Not connected'
      )
    ).toBe(true);
  });

  it("drag-drop of a different entity clears an armed entity's pending placement and selects the dropped one", () => {
    seed();
    useEncounterStore.setState({
      encounters: [
        createMockEncounter({
          id: 'enc-1',
          campaignCode: 'ABC',
          isActive: true,
          entities: [
            createMockEncounterEntity({
              id: 'known-1',
              name: 'Aria',
              type: 'player',
            }),
            createMockEncounterEntity({
              id: 'known-2',
              name: 'Boss',
              type: 'monster',
            }),
          ],
        }),
      ],
    });
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );
    act(() => result.current.onStatus('live'));
    act(() => result.current.onViewportReady(makeFakeViewport({})));

    // Arm entity A via tap.
    act(() =>
      result.current.armPlacement(
        createMockEncounterEntity({
          id: 'known-1',
          name: 'Aria',
          type: 'player',
        })
      )
    );
    expect(result.current.pendingPlacement?.config.entityId).toBe('known-1');

    // Drag entity B onto the canvas and drop it.
    act(() =>
      result.current.startDrag(
        createMockEncounterEntity({
          id: 'known-2',
          name: 'Boss',
          type: 'monster',
        }),
        { clientX: 100, clientY: 100 } as React.PointerEvent
      )
    );
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: 130,
          clientY: 140,
          bubbles: true,
        })
      );
    });
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          clientX: 130,
          clientY: 140,
          bubbles: true,
        })
      );
    });

    expect(result.current.pendingPlacement).toBeNull();
    expect(result.current.selectedEntityId).toBe('known-2');
  });

  it('onSelectionChange maps a known combatant token to its entity and flips the tab', () => {
    seed();
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );
    act(() =>
      result.current.onViewportReady(makeFakeViewport({ tokenElId: 'known-1' }))
    );

    act(() => result.current.onSelectionChange(['tokenElId']));

    expect(result.current.selectedEntityId).toBe('known-1');
    expect(result.current.studioTab).toBe('selected');
  });

  it('onSelectionChange fires an info toast and leaves selection unset for an unlinked token', () => {
    seed();
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );
    act(() =>
      result.current.onViewportReady(
        makeFakeViewport({ tokenElId: 'known-1', staleTokenEl: 'ghost-1' })
      )
    );
    // First select the known entity so we can prove the stale selection
    // actually clears it back to null, rather than merely starting null.
    act(() => result.current.onSelectionChange(['tokenElId']));
    expect(result.current.selectedEntityId).toBe('known-1');

    act(() => result.current.onSelectionChange(['staleTokenEl']));

    expect(result.current.selectedEntityId).toBeNull();
    expect(
      result.current.toasts.some(
        t =>
          t.type === 'info' &&
          t.title === 'Unlinked token' &&
          t.message.includes('no longer in the encounter')
      )
    ).toBe(true);
  });

  it('actions.onViewNPC opens npcDialog with the matching NPC and entityId; onClose resets it', () => {
    seed();
    useNPCStore.setState({ npcsByCampaign: { ABC: [makeNPC()] } });
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );

    expect(result.current.npcDialog.npc).toBeNull();

    act(() => result.current.actions?.onViewNPC?.('npc-1', 'known-1'));

    expect(result.current.npcDialog.npc?.id).toBe('npc-1');
    expect(result.current.npcDialog.entityId).toBe('known-1');

    act(() => result.current.npcDialog.onClose());

    expect(result.current.npcDialog.npc).toBeNull();
    expect(result.current.npcDialog.entityId).toBeNull();
  });

  it('actions.onViewNPC is a no-op for an npcSourceId with no matching NPC', () => {
    seed();
    const { result } = renderHook(() =>
      useDmVttScreen({ campaignCode: 'ABC', battleMapId: 'bm-1', dmId: 'dm-1' })
    );

    act(() => result.current.actions?.onViewNPC?.('does-not-exist', 'known-1'));

    expect(result.current.npcDialog.npc).toBeNull();
  });

  describe('refused initiative and condition pushes', () => {
    let serverDown = true;

    function isPush(init: RequestInit | undefined, feature: string) {
      return (
        init?.method === 'POST' &&
        JSON.parse(init.body as string).feature === feature
      );
    }

    function pushCount(feature: string) {
      return vi
        .mocked(fetch)
        .mock.calls.filter(([, init]) => isPush(init, feature)).length;
    }

    function initiativePushCount() {
      return pushCount('initiative');
    }

    beforeEach(() => {
      // Unmount hooks left by earlier tests: they would push initiative
      // through this test's fetch mock when seed() updates the stores.
      cleanup();
      vi.useFakeTimers();
      serverDown = true;
      vi.stubGlobal(
        'fetch',
        vi.fn((_url: string, init?: RequestInit) => {
          const refused = serverDown && init?.method === 'POST';
          return Promise.resolve({
            ok: !refused,
            status: refused ? 403 : 200,
            json: () =>
              Promise.resolve({
                players: [],
                battleMap: { activeBattleMapId: 'bm-1' },
              }),
          });
        })
      );
    });
    afterEach(() => vi.useRealTimers());

    async function poke(onPoke: (feature: string) => void) {
      // Past the players-refresh debounce window, so each poke fetches.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100);
        onPoke('players');
        await vi.advanceTimersByTimeAsync(0);
      });
    }

    it('re-sends a refused initiative push on each players refresh, once per refresh, until delivered', async () => {
      seed();
      const { result } = renderHook(() =>
        useDmVttScreen({
          campaignCode: 'ABC',
          battleMapId: 'bm-1',
          dmId: 'dm-1',
        })
      );
      act(() => result.current.onViewportReady(makeFakeViewport({})));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      const afterMount = initiativePushCount();
      expect(afterMount).toBeGreaterThanOrEqual(1);

      // Permanent refusal: one retry per refresh, never more.
      for (let i = 0; i < 3; i++) await poke(result.current.onPoke);
      expect(initiativePushCount()).toBe(afterMount + 3);

      // The server recovers: the next refresh delivers it ...
      serverDown = false;
      await poke(result.current.onPoke);
      expect(initiativePushCount()).toBe(afterMount + 4);

      // ... and later refreshes send nothing more.
      await poke(result.current.onPoke);
      await poke(result.current.onPoke);
      expect(initiativePushCount()).toBe(afterMount + 4);
    });

    it('re-sends a refused condition push on each players refresh until delivered', async () => {
      seed();
      useEncounterStore.setState({
        encounters: [
          createMockEncounter({
            id: 'enc-1',
            campaignCode: 'ABC',
            isActive: true,
            entities: [
              createMockEncounterEntity({
                id: 'known-1',
                name: 'Aria',
                type: 'player',
                playerCharacterId: 'char-1',
              }),
            ],
          }),
        ],
      });
      const { result } = renderHook(() =>
        useDmVttScreen({
          campaignCode: 'ABC',
          battleMapId: 'bm-1',
          dmId: 'dm-1',
        })
      );
      // Let the mount's players refresh land first.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      await act(async () => {
        result.current.actions?.onAddCondition('known-1', {
          name: 'Poisoned',
        });
        await vi.advanceTimersByTimeAsync(600);
      });
      expect(pushCount('effects')).toBe(1);

      for (let i = 0; i < 3; i++) await poke(result.current.onPoke);
      expect(pushCount('effects')).toBe(4);

      serverDown = false;
      await poke(result.current.onPoke);
      expect(pushCount('effects')).toBe(5);

      await poke(result.current.onPoke);
      expect(pushCount('effects')).toBe(5);
    });
  });
});
