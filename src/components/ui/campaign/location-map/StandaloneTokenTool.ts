import {
  createBoundText,
  createShape,
  generateKeyBetween,
} from '@fieldnotes/core';
import { snapFootprintCenter } from '@fieldnotes/vtt';

import { cellUnit } from './cellUnit';
import { TOKEN_ELEMENT_INDEX } from './tokenSnap';

import type {
  CanvasElement,
  Point,
  PointerState,
  Tool,
  ToolContext,
} from '@fieldnotes/core';

export const STANDALONE_TOKEN_TOOL_NAME = 'standalone-token';

/**
 * A DM-placed token tied to nothing: no encounter entity, no initiative, no
 * creature drawer. Deliberately NOT `'combatant'` — a combatant token without
 * a real entityId would break the drawer and the placed-token index.
 */
export const STANDALONE_TOKEN_KIND = 'standalone';

export const STANDALONE_TOKEN_DEFAULT_LABEL = 'Token';
export const STANDALONE_TOKEN_SIZES = [1, 2, 3, 4] as const;
export type StandaloneTokenSize = (typeof STANDALONE_TOKEN_SIZES)[number];

/** Longest label the options row accepts; the token itself shows `tokenInitials`. */
export const STANDALONE_TOKEN_LABEL_MAX = 24;

/** Bound text paints just above the token band so the label sits on its disc. */
const STANDALONE_TOKEN_LABEL_INDEX = generateKeyBetween(
  TOKEN_ELEMENT_INDEX,
  null
);

/** Screen-pixel movement above which a gesture is a drag, not a tap. */
export const STANDALONE_TOKEN_SLOP_PX = 8;

/** Extra top-level keys carried on the token's ellipse; they survive the
 * FieldNotes store, exportJSON/loadJSON and sync like combatant keys do. */
export interface StandaloneTokenKeys {
  tokenKind: typeof STANDALONE_TOKEN_KIND;
  label: string;
}

export interface StandaloneTokenConfig {
  label: string;
  /** CSS hex colour; the canvas cannot resolve `var(--…)`. */
  color: string;
  size: StandaloneTokenSize;
}

export function isStandaloneToken(
  el: CanvasElement
): el is CanvasElement & StandaloneTokenKeys {
  return (
    (el as Partial<StandaloneTokenKeys>).tokenKind === STANDALONE_TOKEN_KIND
  );
}

/**
 * What fits on the disc: a label of up to 3 characters as typed, otherwise
 * the first character of each word (up to 3), or the first two letters of a
 * single long word. "Cart 2" → "C2", "Barrel" → "Ba", "Orc" → "Orc".
 */
export function tokenInitials(label: string): string {
  const trimmed = label.trim();
  if (trimmed === '') return '';
  if (trimmed.length <= 3) return trimmed;
  const words = trimmed.split(/\s+/);
  if (words.length === 1) return Array.from(trimmed).slice(0, 2).join('');
  return words
    .slice(0, 3)
    .map(word => Array.from(word)[0])
    .join('')
    .toUpperCase();
}

/** Dark ink on light fills, white on dark ones — the canvas paints the same
 * fill in both app themes, so the contrast is decided by the fill alone. */
export function tokenLabelColor(fill: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(fill)?.[1];
  if (!hex) return '#ffffff';
  const [r, g, b] = [0, 2, 4].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.4 ? '#1a1a1a' : '#ffffff';
}

/**
 * Stamps a grid-snapped ellipse token plus its bound initials label and adds
 * both to the store. Returns the ellipse (the selectable, movable element).
 */
export function stampStandaloneToken(
  config: StandaloneTokenConfig,
  world: Point,
  ctx: ToolContext
): CanvasElement & StandaloneTokenKeys {
  const cells = config.size;
  const center = snapFootprintCenter(world, cells, ctx);
  const side = cells * cellUnit(ctx);
  const label =
    config.label.trim().slice(0, STANDALONE_TOKEN_LABEL_MAX) ||
    STANDALONE_TOKEN_DEFAULT_LABEL;

  const shape = createShape({
    position: { x: center.x - side / 2, y: center.y - side / 2 },
    size: { w: side, h: side },
    shape: 'ellipse',
    fillColor: config.color,
    strokeColor: '#1e293b',
    strokeWidth: 2,
    layerId: ctx.activeLayerId ?? '',
    index: TOKEN_ELEMENT_INDEX,
  });
  const token = {
    ...shape,
    tokenKind: STANDALONE_TOKEN_KIND,
    label,
  } as typeof shape & StandaloneTokenKeys;

  ctx.store.add(token);
  const initials = tokenInitials(label);
  if (initials !== '') {
    ctx.store.add(
      createBoundText(
        token,
        {
          text: initials,
          fontSize: Math.max(12, Math.round(side * 0.36)),
          color: tokenLabelColor(config.color),
          index: STANDALONE_TOKEN_LABEL_INDEX,
        },
        ctx.elementRegistry
      )
    );
  }
  ctx.requestRender();
  return token;
}

/**
 * DM tool: a tap places one standalone token, then hands back to Select with
 * the new token selected so it can be dragged straight away (same hand-back
 * as the marker tool). A drag does nothing, so a mis-press never stamps.
 *
 * `configRef` is read at placement time: the canvas keeps the first tool
 * instance per name, so a constructor capture would go stale.
 */
export class StandaloneTokenTool implements Tool {
  readonly name = STANDALONE_TOKEN_TOOL_NAME;

  private downScreen: Point | null = null;
  private downWorld: Point | null = null;
  private isDrag = false;

  constructor(private readonly configRef: { current: StandaloneTokenConfig }) {}

  onPointerDown(state: PointerState, ctx: ToolContext): void {
    this.downScreen = { x: state.x, y: state.y };
    this.downWorld = ctx.camera.screenToWorld({ x: state.x, y: state.y });
    this.isDrag = false;
  }

  onPointerMove(state: PointerState): void {
    if (!this.downScreen || this.isDrag) return;
    const dx = state.x - this.downScreen.x;
    const dy = state.y - this.downScreen.y;
    if (Math.hypot(dx, dy) > STANDALONE_TOKEN_SLOP_PX) this.isDrag = true;
  }

  onPointerUp(_state: PointerState, ctx: ToolContext): void {
    const downWorld = this.downWorld;
    const wasDrag = this.isDrag;
    this.downScreen = null;
    this.downWorld = null;
    this.isDrag = false;
    if (wasDrag || !downWorld) return;

    const token = stampStandaloneToken(this.configRef.current, downWorld, ctx);
    ctx.switchTool?.('select');
    ctx.setSelection?.([token.id]);
  }

  onActivate(ctx: ToolContext): void {
    ctx.setCursor?.('crosshair');
  }

  onDeactivate(ctx: ToolContext): void {
    this.downScreen = null;
    this.downWorld = null;
    this.isDrag = false;
    ctx.setCursor?.('default');
  }
}
