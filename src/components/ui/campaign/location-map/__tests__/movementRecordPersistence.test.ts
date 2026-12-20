import { describe, it, expect, vi, afterEach } from 'vitest';
import { Viewport, createShape } from '@fieldnotes/core';
import type { CanvasElement } from '@fieldnotes/core';
import { isValidEnvelope } from '@fieldnotes/sync';
import type { PathEmission } from '@fieldnotes/vtt';

import '@/lib/fieldnotesVtt';
import { configureMovement, recordMovementPath } from '../movementTracking';
import { repairCanvasStateForLoad } from '../canvasStateRepair';
import { COMBATANT_TOKEN_KIND } from '../tokenIdentity';

/**
 * Regression coverage for a DM battle-map data-loss bug: the first move of a
 * tracked token added its movement record with `version: 0`. The element
 * store accepts that and `exportJSON` persists it, but `loadJSON` rejects any
 * element whose version is not a positive integer, so the next page load
 * threw, the canvas came up empty, and the empty canvas was saved over the
 * map. The SDK's own placement path (`createMovementRecord`, used by
 * Teleport) writes the same `version: 0`, so the load path repairs it too.
 */

/**
 * jsdom has no canvas 2D context: stub `getContext` on any canvas the
 * Viewport creates so construction and its render loop don't throw. Copied
 * from movementCommit.test.tsx (same directory) — stub the browser API,
 * never an @fieldnotes module.
 */
function stubCanvas(): void {
  const origCreate = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    const el = origCreate(tag);
    if (tag === 'canvas') {
      const canvas = el as HTMLCanvasElement;
      vi.spyOn(canvas, 'getContext').mockReturnValue({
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

function tokenAt(x: number, y: number, entityId: string) {
  return {
    ...createShape({
      position: { x, y },
      size: { w: 40, h: 40 },
      shape: 'ellipse',
      strokeColor: '#000',
      strokeWidth: 1,
      fillColor: '#c0392b',
    }),
    zIndex: 1000,
    tokenKind: COMBATANT_TOKEN_KIND,
    entityId,
  };
}

function makeViewport(): Viewport {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: 800 });
  Object.defineProperty(container, 'clientHeight', { value: 600 });
  document.body.appendChild(container);
  return new Viewport(container);
}

function emission(waypoints: PathEmission['waypoints']): PathEmission {
  return {
    anchorKey: 'tok-1',
    waypoints,
    cursor: null,
    segments: [],
    totalCells: 1,
    totalFeet: 5,
    color: '#F4C430',
    rangeBands: [],
  };
}

/** The persisted shape of a first move made through the SDK's Teleport
 * path: a movement record added with `version: 0`. */
const SDK_PLACED_STATE = JSON.stringify({
  version: 6,
  camera: { position: { x: 0, y: 0 }, zoom: 1 },
  elements: [
    {
      id: 'tok-1',
      type: 'shape',
      position: { x: 360, y: 260 },
      size: { w: 80, h: 80 },
      locked: false,
      layerId: 'layer-annotations',
      shape: 'ellipse',
      strokeColor: '#1e293b',
      strokeWidth: 2,
      fillColor: '#c0392b',
      tokenKind: COMBATANT_TOKEN_KIND,
      entityId: 'entity-1',
      index: 'a1',
      version: 2,
    },
    {
      id: 'vtt-movement:tok-1',
      type: 'extension',
      position: { x: 0, y: 0 },
      index: 'a2',
      version: 0,
      locked: true,
      layerId: 'layer-annotations',
      extensionType: 'vtt:movement',
      data: {
        targetId: 'tok-1',
        epoch: 'round-1',
        feet: 5,
        diagonals: 0,
        visibility: 'all',
        trail: [
          [
            { x: 360, y: 300 },
            { x: 400, y: 300 },
          ],
        ],
      },
      dataVersion: 1,
    },
  ],
  layers: [
    {
      id: 'layer-annotations',
      name: 'Annotations',
      visible: true,
      locked: false,
      order: 100,
      opacity: 1,
    },
  ],
  activeLayerId: 'layer-annotations',
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('movement record persistence', () => {
  it('keeps the final drag and first SDK movement record valid in one sync batch', () => {
    stubCanvas();
    const vp = makeViewport();
    const [token, record] = JSON.parse(SDK_PLACED_STATE).elements as [
      CanvasElement,
      CanvasElement,
    ];
    const validBatch = () =>
      isValidEnvelope({
        from: 'player',
        op: {
          kind: 'batch',
          ops: vp.store.getAll().map(element => ({ kind: 'upsert', element })),
        },
      });

    vp.store.add(token);
    configureMovement(
      vp,
      new Map([[token.id, { epoch: 'round-1', bands: [], visibility: 'all' }]])
    );
    vp.transaction(() => {
      vp.store.update(token.id, { position: { x: 400, y: 260 } });
      vp.store.add(record);
    });
    expect(vp.store.getById(record.id)?.version).toBe(1);
    expect(validBatch()).toBe(true);
    vp.undo();
    expect(vp.store.getById(record.id)).toBeUndefined();
    expect(vp.store.getById(token.id)?.position).toEqual(token.position);
    vp.redo();
    expect(vp.store.getById(record.id)).toBeDefined();
    expect(validBatch()).toBe(true);
    vp.destroy();
  });

  it("a token's first recorded move survives an export and reload", () => {
    stubCanvas();
    const vp = makeViewport();
    vp.store.add({
      ...tokenAt(100, 100, 'entity-1'),
      id: 'tok-1',
      layerId: vp.layerManager.activeLayerId,
    });
    configureMovement(
      vp,
      new Map([['tok-1', { epoch: 'round-1', bands: [], visibility: 'all' }]])
    );
    vp.transaction(() => {
      vp.store.update('tok-1', { position: { x: 140, y: 100 } });
      recordMovementPath(
        vp,
        'tok-1',
        emission([
          { x: 120, y: 120 },
          { x: 160, y: 120 },
        ])
      );
    });

    const reloaded = makeViewport();
    expect(() => reloaded.loadJSON(vp.exportJSON())).not.toThrow();
    expect(reloaded.store.getById('vtt-movement:tok-1')).toBeDefined();
    expect(reloaded.store.getById('tok-1')?.position).toEqual({
      x: 140,
      y: 100,
    });
  });

  it('repairs a saved record the SDK added with version 0 so the map loads', () => {
    stubCanvas();
    expect(() => makeViewport().loadJSON(SDK_PLACED_STATE)).toThrow(
      /invalid version/
    );

    const vp = makeViewport();
    vp.loadJSON(repairCanvasStateForLoad(SDK_PLACED_STATE));

    expect(vp.store.getAll().map(el => el.id)).toEqual([
      'tok-1',
      'vtt-movement:tok-1',
    ]);
    expect(vp.store.getById('vtt-movement:tok-1')?.version).toBe(1);
  });

  it('leaves a loadable state and an unparseable string untouched', () => {
    const valid = SDK_PLACED_STATE.replace('"version":0', '"version":3');
    expect(repairCanvasStateForLoad(valid)).toBe(valid);
    expect(repairCanvasStateForLoad('not json')).toBe('not json');
    expect(repairCanvasStateForLoad('')).toBe('');
  });
});
