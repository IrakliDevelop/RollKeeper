/**
 * Hand-built Field Notes canvas state (format version 6, the SDK's
 * `CANVAS_STATE_VERSION`) for the seeded battle map and location. The
 * element shapes mirror what the app's own tools stamp:
 * `stampCombatantToken` (combatant tokens), `stampStandaloneToken` (a token
 * with a bound initials label), `markerWrites.createMarker` (`rk-marker`
 * pins) and `useDmVttGrid` (the `vtt:grid` extension). The seed guard test
 * loads every state through a real `Viewport` to prove the SDK accepts it.
 */

export const CANVAS_STATE_VERSION = 6;
export const MAP_LAYER_ID = 'layer-map';
export const ANNOTATIONS_LAYER_ID = 'layer-annotations';

/** Fractional z-order keys the app uses (see location-map/tokenSnap.ts). */
const INDEX = {
  background: 'a0',
  grid: 'a1',
  note: 'a2',
  marker: 'bFK',
  token: 'bG8',
  tokenLabel: 'bG9',
} as const;

/** Must equal COMBATANT_TOKEN_KIND / STANDALONE_TOKEN_KIND (pinned in tests). */
export const SEED_COMBATANT_TOKEN_KIND = 'combatant';
export const SEED_STANDALONE_TOKEN_KIND = 'standalone';
/** Must equal MARKER_HTML_TYPE (pinned in tests). */
export const SEED_MARKER_HTML_TYPE = 'rk-marker';

type CanvasRecord = Record<string, unknown> & { id: string };

interface Placement {
  x: number;
  y: number;
  layerId: string;
  index: string;
}

function base(
  id: string,
  type: string,
  { x, y, layerId, index }: Placement
): CanvasRecord {
  return {
    id,
    type,
    position: { x, y },
    index,
    version: 1,
    locked: layerId === MAP_LAYER_ID,
    layerId,
  };
}

export function backgroundImage(
  id: string,
  src: string,
  size: { w: number; h: number }
): CanvasRecord {
  return {
    ...base(id, 'image', {
      x: 0,
      y: 0,
      layerId: MAP_LAYER_ID,
      index: INDEX.background,
    }),
    size,
    src,
  };
}

export function squareGrid(id: string, cellSize: number): CanvasRecord {
  return {
    ...base(id, 'extension', {
      x: 0,
      y: 0,
      layerId: MAP_LAYER_ID,
      index: INDEX.grid,
    }),
    extensionType: 'vtt:grid',
    data: {
      gridType: 'square',
      hexOrientation: 'pointy',
      cellSize,
      strokeColor: '#94a3b8',
      strokeWidth: 1,
      opacity: 0.4,
    },
  };
}

export interface TokenPlacement {
  elementId: string;
  /** Top-left cell of the footprint. */
  cell: { col: number; row: number };
  cells: number;
  color: string;
}

function tokenShape(placement: TokenPlacement, cellSize: number): CanvasRecord {
  const side = placement.cells * cellSize;
  return {
    ...base(placement.elementId, 'shape', {
      x: placement.cell.col * cellSize,
      y: placement.cell.row * cellSize,
      layerId: ANNOTATIONS_LAYER_ID,
      index: INDEX.token,
    }),
    size: { w: side, h: side },
    shape: 'ellipse',
    fillColor: placement.color,
    strokeColor: '#1e293b',
    strokeWidth: 2,
  };
}

export function combatantToken(
  placement: TokenPlacement,
  entityId: string,
  cellSize: number
): CanvasRecord {
  return {
    ...tokenShape(placement, cellSize),
    entityId,
    tokenKind: SEED_COMBATANT_TOKEN_KIND,
  };
}

/** A standalone token plus its bound initials label (two elements). */
export function standaloneToken(
  placement: TokenPlacement,
  label: string,
  initials: string,
  cellSize: number
): CanvasRecord[] {
  const token = {
    ...tokenShape(placement, cellSize),
    tokenKind: SEED_STANDALONE_TOKEN_KIND,
    label,
  };
  const side = placement.cells * cellSize;
  const fontSize = Math.max(12, Math.round(side * 0.36));
  const text: CanvasRecord = {
    ...base(`${placement.elementId}-label`, 'text', {
      x: placement.cell.col * cellSize,
      y: placement.cell.row * cellSize + side / 2 - fontSize * 0.6,
      layerId: ANNOTATIONS_LAYER_ID,
      index: INDEX.tokenLabel,
    }),
    parentId: placement.elementId,
    containerId: placement.elementId,
    size: { w: side, h: Math.round(fontSize * 1.2) },
    text: initials,
    fontSize,
    color: '#ffffff',
    textAlign: 'center',
    wrap: true,
    autoResize: true,
  };
  return [token, text];
}

export interface MarkerPin {
  elementId: string;
  ref: string;
  kind: 'door' | 'trap' | 'loot' | 'npc' | 'secret' | 'note';
  label: string;
  color: 'red' | 'blue' | 'purple' | 'amber' | 'emerald' | 'orange';
  x: number;
  y: number;
}

export function markerPin(pin: MarkerPin): CanvasRecord {
  return {
    ...base(pin.elementId, 'html', {
      x: pin.x,
      y: pin.y,
      layerId: ANNOTATIONS_LAYER_ID,
      index: INDEX.marker,
    }),
    size: { w: 40, h: 40 },
    htmlType: SEED_MARKER_HTML_TYPE,
    data: {
      v: 1,
      kind: pin.kind,
      ref: pin.ref,
      label: pin.label,
      color: pin.color,
    },
  };
}

export function stickyNote(
  id: string,
  x: number,
  y: number,
  text: string
): CanvasRecord {
  return {
    ...base(id, 'note', {
      x: x,
      y: y,
      layerId: ANNOTATIONS_LAYER_ID,
      index: INDEX.note,
    }),
    size: { w: 200, h: 110 },
    text,
    backgroundColor: '#fef3c7',
    textColor: '#1a1a1a',
  };
}

/** The serialized `canvasState` string a battle map or location stores. */
export function canvasState(elements: CanvasRecord[]): string {
  return JSON.stringify({
    version: CANVAS_STATE_VERSION,
    camera: { position: { x: 0, y: 0 }, zoom: 1 },
    elements,
    layers: [
      {
        id: MAP_LAYER_ID,
        name: 'Map',
        visible: true,
        locked: true,
        order: 0,
        opacity: 1,
      },
      {
        id: ANNOTATIONS_LAYER_ID,
        name: 'Annotations',
        visible: true,
        locked: false,
        order: 100,
        opacity: 1,
      },
    ],
    activeLayerId: ANNOTATIONS_LAYER_ID,
  });
}
