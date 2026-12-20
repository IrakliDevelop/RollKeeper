vi.mock('@/components/ui/campaign/location-map/BattleMapMovement', () => ({
  BattleMapMovement: () => null,
}));
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, within, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Viewport, createHtmlElement, createStroke } from '@fieldnotes/core';

import { PlayerBattleMapCanvas } from '../PlayerBattleMapCanvas';
import DmLocationToolOptions from '../DmLocationToolOptions';
import { ViewportContext } from '@fieldnotes/react';
import MarkerDetailPanel from '../MarkerDetailPanel';
import { MARKER_TOOL_NAME } from '../DmMarkerTool';
import { MARKER_HTML_TYPE, buildMarkerData } from '../markerData';
import { PLAYER_TOKEN_KIND } from '../PlayerTokenTool';
import { playerLayerId } from '../playerLayer';
import { ANNOTATIONS_LAYER_ID } from '../layerContract';
import type { PublicMarkerDetail } from '@/types/battlemap';
import type { CanvasElement } from '@fieldnotes/core';

// Task B11 — three negative properties about the player surface, each with a
// same-file, same-harness positive control per CONSTRAINTS-B:
//   1. no marker placement tool (functional tools list + toolbar button list)
//   2. no DM edit affordance in a "ready" panel state (positive control:
//      mode="dm" on the identical resolved state)
//   3. no marker kind/colour picker on the options strip (positive control:
//      DmLocationToolOptions WITH markerControls supplied — the DM path)

let mockActiveTool = 'hand';

vi.mock('@fieldnotes/react', async importOriginal => {
  const actual = await importOriginal<typeof import('@fieldnotes/react')>();
  return {
    ...actual,
    // The only @fieldnotes mock in this file, and it is @fieldnotes/react's
    // pure DOM-mount component (not @fieldnotes/core): jsdom has no live
    // canvas rendering pipeline. `onReady` is invoked manually below with a
    // REAL `Viewport` built against a stubbed canvas 2D context — see
    // `stubCanvas()`.
    FieldNotesCanvas: vi.fn(() => null),
    // Forced only for the third test of the first describe below (rendering
    // the options strip with activeTool === MARKER_TOOL_NAME): the player
    // tool list never contains a marker tool for real (that is exactly what
    // the FIRST test pins), so there is no way to reach this state through
    // genuine tool activation. Every other test in this file leaves this at
    // the harmless default 'hand'.
    useActiveTool: () => [mockActiveTool, vi.fn()] as const,
  };
});

import { FieldNotesCanvas } from '@fieldnotes/react';

vi.mock('../BattleMapMinimap', () => ({ BattleMapMinimap: () => null }));
vi.mock('../BattleMapExportControl', () => ({
  BattleMapExportControl: () => null,
}));

/** jsdom has no canvas 2D context — stub it so constructing a real `Viewport`
 * doesn't throw. Duplicated (not imported) from `selectionEvents.integration
 * .test.tsx`: stub the browser API, never an @fieldnotes module. */
function stubCanvas(): void {
  const origCreate = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    const el = origCreate(tag);
    if (tag === 'canvas') {
      const canvas = el as HTMLCanvasElement;
      vi.spyOn(canvas, 'getContext').mockReturnValue({
        // Back-reference to the owning element: `@fieldnotes/core`'s
        // internal render loop reads `ctx.canvas.width`/`height` on every
        // frame. Every other test in this file only ever wraps its actions
        // in synchronous `act()` calls, so a real rAF tick never lands
        // before `vp.destroy()` runs; the async loot-claim test below
        // awaits real interactions (`userEvent`, `findByRole`) that do let
        // a queued frame fire while the viewport is still alive, which is
        // what first exposed this gap.
        canvas,
        save: vi.fn(),
        restore: vi.fn(),
        scale: vi.fn(),
        translate: vi.fn(),
        fillRect: vi.fn(),
        clearRect: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        closePath: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
        arc: vi.fn(),
        arcTo: vi.fn(),
        ellipse: vi.fn(),
        quadraticCurveTo: vi.fn(),
        bezierCurveTo: vi.fn(),
        drawImage: vi.fn(),
        setTransform: vi.fn(),
        setLineDash: vi.fn(),
        roundRect: vi.fn(),
        fillText: vi.fn(),
        measureText: vi.fn().mockReturnValue({ width: 40 }),
        createLinearGradient: vi.fn(),
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 0,
        globalAlpha: 1,
        font: '',
        textBaseline: '',
        textAlign: '',
        lineCap: '',
        lineJoin: '',
      } as unknown as CanvasRenderingContext2D);
    }
    return el;
  });
}

function makeViewport(): Viewport {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', {
    value: 800,
    configurable: true,
  });
  Object.defineProperty(container, 'clientHeight', {
    value: 600,
    configurable: true,
  });
  document.body.appendChild(container);
  return new Viewport(container);
}

/** Pulls the `onReady` callback the (mocked) `FieldNotesCanvas` most
 * recently received, and invokes it with a real `Viewport` inside `act`. */
function fireReady(vp: Viewport): void {
  const lastCall = vi.mocked(FieldNotesCanvas).mock.calls.at(-1);
  const onReady = lastCall?.[0]?.onReady;
  if (!onReady) {
    throw new Error('FieldNotesCanvas was not rendered with an onReady prop');
  }
  act(() => onReady(vp));
}

function renderPlayer(
  overrides: Partial<React.ComponentProps<typeof PlayerBattleMapCanvas>> = {}
) {
  return render(
    <PlayerBattleMapCanvas
      campaignCode="CODE"
      battleMapId="map-1"
      characterId="char-1"
      onExportError={() => {}}
      {...overrides}
    />
  );
}

describe('PlayerBattleMapCanvas: no marker placement, no edit affordance, no kind picker', () => {
  beforeEach(() => {
    mockActiveTool = 'hand';
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new TypeError('marker endpoint unavailable')
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('contains a failed background marker refresh instead of leaking an unhandled rejection', async () => {
    stubCanvas();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { unmount } = renderPlayer();

    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalledWith(
        'Failed to refresh marker details:',
        expect.any(TypeError)
      );
    });

    unmount();
  });

  it('omits the marker tool from the canvas and lists only player tools in the toolbar', () => {
    stubCanvas();
    const vp = makeViewport();

    const { unmount } = renderPlayer();
    fireReady(vp);

    const toolsProp = vi.mocked(FieldNotesCanvas).mock.calls.at(-1)?.[0]?.tools;
    const toolNames = (Array.isArray(toolsProp) ? toolsProp : []).map(
      t => t.name
    );
    expect(toolNames.length).toBeGreaterThan(0);
    expect(toolNames).toContain('select');
    expect(toolNames).not.toContain(MARKER_TOOL_NAME);

    // PLAYER_TOOLS (the toolbar's own button list) is not exported, so pin
    // it through the rendered, already-exported `PlayerToolbar`: an
    // exhaustive label list means an added marker entry would show up here
    // as an unexpected extra button rather than silently passing a
    // "does not contain 'Marker'" check alone.
    const toolbar = screen.getByTestId('player-toolbar');
    const labels = within(toolbar)
      .getAllByRole('button')
      .map(b => b.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Pan',
      'Select',
      'Place token',
      'Draw',
      'Eraser',
      'Arrow',
      'Measure',
      'Move',
      'Template',
    ]);

    unmount();
    vp.destroy();
  });

  it('registers a stroke eraser that only erases the player’s own unlocked strokes', () => {
    stubCanvas();
    const vp = makeViewport();
    const { unmount } = renderPlayer();
    try {
      fireReady(vp);
      const tools = vi.mocked(FieldNotesCanvas).mock.calls.at(-1)?.[0]?.tools;
      const eraser = tools?.find(tool => tool.name === 'eraser');
      if (!eraser) throw new Error('The player canvas has no eraser');

      const ownLayer = playerLayerId('char-1');
      const addStroke = (layerId: string, y: number, locked = false) => {
        const stroke = createStroke({
          layerId,
          locked,
          points: [
            { x: 20, y, pressure: 0.5 },
            { x: 80, y, pressure: 0.5 },
          ],
        });
        vp.store.add(stroke);
        return stroke.id;
      };
      const own = addStroke(ownLayer, 40);
      const ownOnDrag = addStroke(ownLayer, 90);
      const locked = addStroke(ownLayer, 40, true);
      const dm = addStroke(ANNOTATIONS_LAYER_ID, 40);
      const remote = addStroke(playerLayerId('char-2'), 90);
      const pointer = (y: number) => ({
        ...vp.camera.worldToScreen({ x: 50, y }),
        pressure: 0.5,
        pointerType: 'mouse' as const,
        shiftKey: false,
      });

      act(() => {
        eraser.onPointerDown(pointer(40), vp.toolContext);
        eraser.onPointerMove(pointer(90), vp.toolContext);
        eraser.onPointerUp(pointer(90), vp.toolContext);
      });

      expect(vp.store.getById(own)).toBeUndefined();
      expect(vp.store.getById(ownOnDrag)).toBeUndefined();
      expect(vp.store.getById(locked)).toBeDefined();
      expect(vp.store.getById(dm)).toBeDefined();
      expect(vp.store.getById(remote)).toBeDefined();
    } finally {
      unmount();
      vp.destroy();
    }
  });

  it('a "ready" player panel state renders no Save, no Delete, no textarea, and no "DM notes" text; mode="dm" on the identical resolved state is the positive control', () => {
    stubCanvas();
    const vp = makeViewport();
    const activateSpy = vi.spyOn(vp, 'onElementActivate');

    const detail: PublicMarkerDetail = {
      id: 'ref-1',
      title: 'Cellar Door',
      body: 'Locked, needs a key.',
    };
    const { unmount } = renderPlayer({ markers: [detail] });
    fireReady(vp);

    const data = buildMarkerData({ kind: 'door', ref: 'ref-1' });
    const markerEl = createHtmlElement({
      position: { x: 0, y: 0 },
      size: { w: 40, h: 40 },
      htmlType: MARKER_HTML_TYPE,
      data: { ...data },
    });
    act(() => {
      vp.store.add(markerEl);
    });

    const listener = activateSpy.mock.calls[0]?.[0];
    if (!listener) {
      throw new Error(
        'expected useMarkerRegistration to have subscribed via onElementActivate'
      );
    }
    act(() => {
      listener({
        element: markerEl,
        world: { x: 0, y: 0 },
        pointerType: 'mouse',
        gesture: 'single',
      });
    });

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(dialog.querySelector('textarea')).toBeNull();
    expect(dialog.textContent).not.toContain('DM notes');
    // Sanity: this really is the "ready" branch, not one of the message
    // states — the live title is on screen.
    expect(within(dialog).getByText('Cellar Door')).toBeInTheDocument();

    unmount();
    vp.destroy();

    // Positive control: the SAME resolved data/detail pair, rendered
    // directly through MarkerDetailPanel in mode="dm", surfaces all four —
    // proving the queries above would have caught it had the player surface
    // also rendered the edit form. Mutation-verified: swapping the player
    // canvas's real mode="player" for mode="dm" fails the negative
    // assertions above (see task-B11-report.md mutation 6).
    render(
      <MarkerDetailPanel
        open
        mode="dm"
        state={{
          kind: 'ready',
          data,
          detail: {
            id: detail.id,
            title: detail.title,
            body: detail.body,
            status: detail.status,
            dmNotes: 'Key is under the mat.',
          },
        }}
        onClose={() => {}}
        onSave={() => {}}
        onDelete={() => {}}
      />
    );
    const dmDialog = screen.getByRole('dialog');
    expect(
      within(dmDialog).getByRole('button', { name: 'Save' })
    ).toBeInTheDocument();
    expect(
      within(dmDialog).getByRole('button', { name: 'Delete' })
    ).toBeInTheDocument();
    expect(dmDialog.querySelectorAll('[contenteditable="true"]').length).toBe(
      3
    );
    expect(dmDialog.textContent).toContain('DM notes');
  });

  it('the marker kind/colour picker never renders on the player options strip, even with activeTool forced to "marker"; DmLocationToolOptions WITH markerControls supplied (the DM path) is the positive control', () => {
    mockActiveTool = MARKER_TOOL_NAME;
    stubCanvas();
    const vp = makeViewport();

    const { unmount } = renderPlayer();
    fireReady(vp);

    expect(screen.queryByTestId('marker-tool-options')).toBeNull();

    unmount();
    vp.destroy();

    // Positive control needs its own real Viewport in context:
    // `DmLocationToolOptions` unconditionally calls `useSelectionOps()`,
    // which throws outside a `ViewportContext.Provider` — this is not a
    // stand-in, just a second real (empty) viewport to satisfy that hook.
    const controlVp = makeViewport();
    render(
      <ViewportContext.Provider value={controlVp}>
        <DmLocationToolOptions
          mode="battlemap"
          markerControls={{
            kind: 'door',
            color: 'blue',
            onKindChange: () => {},
            onColorChange: () => {},
          }}
        />
      </ViewportContext.Provider>
    );
    expect(screen.getByTestId('marker-tool-options')).toBeInTheDocument();
    controlVp.destroy();
  });
});

/**
 * The `'player'` role argument the surface passes to `resolveMarkerPanelState`.
 * It is what selects `unpublished` over `missing-detail`, and since a player's
 * `markers` list is empty until the DM publishes, it is the branch EVERY
 * marker a player taps resolves through. Nothing else on the branch observes
 * it: the two states share their copy, so only the testid separates them.
 */
describe('PlayerBattleMapCanvas: an unpublished marker resolves in the player role', () => {
  beforeEach(() => {
    mockActiveTool = 'hand';
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('tapping a pin with no published detail shows the player "unpublished" state, never the DM "missing-detail" one', () => {
    stubCanvas();
    const vp = makeViewport();
    const activateSpy = vi.spyOn(vp, 'onElementActivate');

    const { unmount } = renderPlayer({ markers: [] });
    fireReady(vp);

    const markerEl = createHtmlElement({
      position: { x: 0, y: 0 },
      size: { w: 40, h: 40 },
      htmlType: MARKER_HTML_TYPE,
      data: { ...buildMarkerData({ kind: 'door', ref: 'ref-unpublished' }) },
    });
    act(() => {
      vp.store.add(markerEl);
    });

    const listener = activateSpy.mock.calls[0]?.[0];
    if (!listener) {
      throw new Error(
        'expected useMarkerRegistration to have subscribed via onElementActivate'
      );
    }
    act(() => {
      listener({
        element: markerEl,
        world: { x: 0, y: 0 },
        pointerType: 'touch',
        gesture: 'single',
      });
    });

    const dialog = screen.getByRole('dialog');
    // The testid is the discriminator: `missing-detail` in player mode renders
    // byte-identical copy under `marker-panel-state-missing-detail`, so a role
    // argument of 'dm' here would leave a text-only assertion green.
    expect(
      within(dialog).getByTestId('marker-panel-state-unpublished')
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByTestId('marker-panel-state-missing-detail')
    ).toBeNull();
    expect(dialog.textContent).toContain('Not published yet');

    unmount();
    vp.destroy();
  });
});

/**
 * Panel staleness. `activeMarkerElement` is a bare render-time
 * `viewport.store.getById(...)` with no store subscription, so when the DM
 * hides a shared marker — the relay sends the player a REMOVE — the open panel
 * would otherwise keep showing the pin's label and body until some unrelated
 * re-render happened to knock it over.
 */
describe('PlayerBattleMapCanvas: an open marker panel does not outlive its element', () => {
  beforeEach(() => {
    mockActiveTool = 'hand';
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('removing the active element closes the panel; removing a DIFFERENT element leaves it open', () => {
    stubCanvas();
    const vp = makeViewport();
    const activateSpy = vi.spyOn(vp, 'onElementActivate');

    const { unmount } = renderPlayer({
      markers: [{ id: 'ref-1', title: 'Cellar Door', body: 'Locked.' }],
    });
    fireReady(vp);

    const makePin = (ref: string) =>
      createHtmlElement({
        position: { x: 0, y: 0 },
        size: { w: 40, h: 40 },
        htmlType: MARKER_HTML_TYPE,
        data: { ...buildMarkerData({ kind: 'door', ref }) },
      });
    const active = makePin('ref-1');
    const other = makePin('ref-2');
    act(() => {
      vp.store.add(active);
      vp.store.add(other);
    });

    const listener = activateSpy.mock.calls[0]?.[0];
    if (!listener) {
      throw new Error(
        'expected useMarkerRegistration to have subscribed via onElementActivate'
      );
    }
    act(() => {
      listener({
        element: active,
        world: { x: 0, y: 0 },
        pointerType: 'touch',
        gesture: 'single',
      });
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Positive control FIRST, same harness: an UNRELATED removal must not
    // close the panel, so the assertion below cannot be satisfied by a
    // listener that closes on every remove.
    act(() => {
      vp.store.remove(other.id);
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    act(() => {
      vp.store.remove(active.id);
    });
    expect(screen.queryByRole('dialog')).toBeNull();

    unmount();
    vp.destroy();
  });
});

/**
 * Task 8 / controller ruling R2: the claim route returns
 * `claim.grantedQuantity`, which can be less than what the player asked for
 * when another player claimed some of the stack first. `handleClaimLoot`
 * must read that field and resolve with it (not silently swallow it), so the
 * panel's status line can tell the player how many they actually got.
 */
describe('PlayerBattleMapCanvas: claiming loot surfaces a partial grant', () => {
  beforeEach(() => {
    mockActiveTool = 'hand';
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('reports how many units were actually granted when fewer than requested were left', async () => {
    stubCanvas();
    const vp = makeViewport();
    const activateSpy = vi.spyOn(vp, 'onElementActivate');

    const lootDetail: PublicMarkerDetail = {
      id: 'ref-1',
      title: 'Chest',
      body: '',
      loot: [
        {
          id: 'loot-1',
          name: 'Arrows',
          itemKind: 'inventory',
          quantity: 8,
          remainingQuantity: 8,
        },
      ],
    };
    // Discriminate on method: the background `refreshMarkers` GET (fired on
    // mount and again after activation) must keep returning the pre-claim
    // ledger, or the panel would render "Claim 4" from the start and the
    // partial-grant path this test exists to cover would never be reached.
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            success: true,
            claim: { grantedQuantity: 4 },
            markers: [
              {
                ...lootDetail,
                loot: [{ ...lootDetail.loot?.[0], remainingQuantity: 4 }],
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({ markers: [lootDetail] }),
      } as Response;
    });

    const { unmount } = renderPlayer({ markers: [lootDetail] });
    fireReady(vp);

    const markerEl = createHtmlElement({
      position: { x: 0, y: 0 },
      size: { w: 40, h: 40 },
      htmlType: MARKER_HTML_TYPE,
      data: { ...buildMarkerData({ kind: 'loot', ref: 'ref-1' }) },
    });
    act(() => {
      vp.store.add(markerEl);
    });

    const listener = activateSpy.mock.calls[0]?.[0];
    if (!listener) {
      throw new Error(
        'expected useMarkerRegistration to have subscribed via onElementActivate'
      );
    }
    act(() => {
      listener({
        element: markerEl,
        world: { x: 0, y: 0 },
        pointerType: 'touch',
        gesture: 'single',
      });
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Claim 8' }));

    const status = await screen.findByText(/claimed 4 of 8/i);
    expect(status).toHaveAttribute('role', 'status');
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: expect.stringContaining('"quantity":8'),
      })
    );

    unmount();
    vp.destroy();
  });
});

/**
 * Task 2 (battlemap sheet drawer PR1): own-token double-tap → `onOpenOwnSheet`.
 * Reuses this file's established pattern of spying on a real `Viewport`'s
 * methods to inspect what `useMarkerRegistration` wired up, plus one new
 * technique: spying (call-through) on `vp.setActivation` to capture the real
 * `ActivationOptions` the effect passed in, so `isActivatable`/`gesture` can
 * be asserted directly instead of only inferred from side effects. The
 * activation-dispatch path (double-tap → `onOpenOwnSheet`) is still proven
 * end-to-end via `vp.onElementActivate`, as the other describe blocks in
 * this file do.
 */
describe('PlayerBattleMapCanvas: own-token double-tap opens the sheet drawer', () => {
  beforeEach(() => {
    mockActiveTool = 'hand';
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  function tokenEl(overrides: Record<string, unknown> = {}): CanvasElement {
    return {
      id: `tok-${Math.random()}`,
      type: 'shape',
      position: { x: 0, y: 0 },
      size: { w: 40, h: 40 },
      zIndex: 0,
      locked: false,
      layerId: 'l1',
      ...overrides,
    } as unknown as CanvasElement;
  }

  /** The `isActivatable`/`gesture` functions from the most recent real
   *  `vp.setActivation(...)` call the registration effect made. */
  function activationOptions(vp: Viewport) {
    const options = vi.mocked(vp.setActivation).mock.calls.at(-1)?.[0];
    if (!options) {
      throw new Error(
        'expected useMarkerRegistration to have called setActivation'
      );
    }
    return options;
  }

  function resolveGesture(
    options: ReturnType<typeof activationOptions>,
    el: CanvasElement
  ): string | null {
    return typeof options.gesture === 'function'
      ? options.gesture(el)
      : options.gesture;
  }

  function isActivatable(
    options: ReturnType<typeof activationOptions>,
    el: CanvasElement
  ): boolean {
    if (!options.isActivatable) {
      throw new Error(
        'expected setActivation options to include isActivatable'
      );
    }
    return options.isActivatable(el);
  }

  it('an own stamped player token is activatable (gesture "double"), and a double activation calls onOpenOwnSheet', () => {
    stubCanvas();
    const vp = makeViewport();
    vi.spyOn(vp, 'setActivation');
    vi.spyOn(vp, 'onElementActivate');
    const onOpenOwnSheet = vi.fn();

    const { unmount } = renderPlayer({ characterId: 'char-1', onOpenOwnSheet });
    fireReady(vp);

    const own = tokenEl({
      tokenKind: PLAYER_TOKEN_KIND,
      characterId: 'char-1',
    });
    act(() => {
      vp.store.add(own);
    });

    const options = activationOptions(vp);
    expect(isActivatable(options, own)).toBe(true);
    expect(resolveGesture(options, own)).toBe('double');

    const listener = vi.mocked(vp.onElementActivate).mock.calls[0]?.[0];
    if (!listener) {
      throw new Error(
        'expected useMarkerRegistration to have subscribed via onElementActivate'
      );
    }
    act(() =>
      listener({
        element: own,
        world: { x: 0, y: 0 },
        pointerType: 'touch',
        gesture: 'double',
      })
    );

    expect(onOpenOwnSheet).toHaveBeenCalledTimes(1);

    unmount();
    vp.destroy();
  });

  it('a combatant token is not a sheet token: the merchant path follows the surface gesture, never double', () => {
    stubCanvas();
    const vp = makeViewport();
    vi.spyOn(vp, 'setActivation');
    const onOpenOwnSheet = vi.fn();

    const { unmount } = renderPlayer({ characterId: 'char-1', onOpenOwnSheet });
    fireReady(vp);

    const combatant = tokenEl({ tokenKind: 'combatant', entityId: 'npc-1' });

    const options = activationOptions(vp);
    // Activatable overall via the merchant `isExtraActivatable` path, but not
    // a SHEET token: its gesture follows the surface `gesture` ('single').
    expect(resolveGesture(options, combatant)).toBe('single');

    unmount();
    vp.destroy();
  });

  it("without onOpenPartySheet, another character's player token is not activatable", () => {
    stubCanvas();
    const vp = makeViewport();
    vi.spyOn(vp, 'setActivation');
    const onOpenOwnSheet = vi.fn();

    const { unmount } = renderPlayer({ characterId: 'char-1', onOpenOwnSheet });
    fireReady(vp);

    const otherPlayer = tokenEl({
      tokenKind: PLAYER_TOKEN_KIND,
      characterId: 'char-2',
    });

    const options = activationOptions(vp);
    expect(isActivatable(options, otherPlayer)).toBe(false);

    unmount();
    vp.destroy();
  });

  it('with onOpenPartySheet, another character\'s player token is activatable (gesture "double"), and activation calls onOpenPartySheet with that characterId — never onOpenOwnSheet', () => {
    stubCanvas();
    const vp = makeViewport();
    vi.spyOn(vp, 'setActivation');
    vi.spyOn(vp, 'onElementActivate');
    const onOpenOwnSheet = vi.fn();
    const onOpenPartySheet = vi.fn();

    const { unmount } = renderPlayer({
      characterId: 'char-1',
      onOpenOwnSheet,
      onOpenPartySheet,
    });
    fireReady(vp);

    const otherPlayer = tokenEl({
      tokenKind: PLAYER_TOKEN_KIND,
      characterId: 'char-2',
    });
    act(() => {
      vp.store.add(otherPlayer);
    });

    const options = activationOptions(vp);
    expect(isActivatable(options, otherPlayer)).toBe(true);
    expect(resolveGesture(options, otherPlayer)).toBe('double');

    const listener = vi.mocked(vp.onElementActivate).mock.calls[0]?.[0];
    if (!listener) {
      throw new Error(
        'expected useMarkerRegistration to have subscribed via onElementActivate'
      );
    }
    act(() =>
      listener({
        element: otherPlayer,
        world: { x: 0, y: 0 },
        pointerType: 'touch',
        gesture: 'double',
      })
    );

    expect(onOpenPartySheet).toHaveBeenCalledTimes(1);
    expect(onOpenPartySheet).toHaveBeenCalledWith('char-2');
    expect(onOpenOwnSheet).not.toHaveBeenCalled();

    unmount();
    vp.destroy();
  });

  it('without onOpenOwnSheet, an own stamped player token is not a sheet token', () => {
    stubCanvas();
    const vp = makeViewport();
    vi.spyOn(vp, 'setActivation');

    // No `onOpenOwnSheet` supplied.
    const { unmount } = renderPlayer({ characterId: 'char-1' });
    fireReady(vp);

    const own = tokenEl({
      tokenKind: PLAYER_TOKEN_KIND,
      characterId: 'char-1',
    });

    const options = activationOptions(vp);
    expect(isActivatable(options, own)).toBe(false);
    expect(resolveGesture(options, own)).toBe(null);

    unmount();
    vp.destroy();
  });
});
