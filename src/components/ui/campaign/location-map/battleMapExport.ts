import {
  createRenderHooks,
  exportImage,
  type ExportImageOptions,
  type Viewport,
} from '@fieldnotes/core';
import { FogRenderer, type FogStateV1, type FogStyle } from '@fieldnotes/vtt';

import { createStandaloneMarkerRegistry } from './markerPainter';
import { MARKER_HTML_TYPES } from './markerData';

export interface BattleMapExportRequest {
  audience: 'full' | 'player';
  bounds: 'map' | 'view';
  format: 'png' | 'jpeg';
  /** Map/location display name; becomes the sanitized filename base. */
  name: string;
  mapImageSize?: { w: number; h: number };
  /** DM surfaces only; player surface omits it (store already relay-filtered). */
  dmOnlyElements?: Record<string, boolean>;
  fogState?: FogStateV1 | null;
  /** Applied player style. Set whenever fogState is set so a live editor draft never leaks. */
  fogStyle?: FogStyle;
}

export interface BattleMapExportResult {
  blob: Blob;
  filename: string;
}

export interface ExportCapableViewport {
  exportImage(options: ExportImageOptions): Promise<Blob | null>;
  getVisibleRect(): { x: number; y: number; w: number; h: number };
}

/**
 * Adapts a live viewport to the export seam. Core 0.111 moved export off
 * `Viewport` into the standalone `exportImage(viewport, options)`, which
 * still completes the options with the viewport's registry and theme.
 */
export function toExportViewport(
  viewport: Viewport | null
): ExportCapableViewport | null {
  if (!viewport) return null;
  return {
    exportImage: options => exportImage(viewport, options),
    getVisibleRect: () => viewport.getVisibleRect(),
  };
}

const JPEG_QUALITY = 0.85;

function sanitizeName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'battle-map';
}

/**
 * One export path for every surface. The player-view audience filter is a
 * courtesy preview for the DM — the real privacy boundary stays relay-side
 * canRead (player stores never receive DM-only bytes).
 */
export async function exportBattleMap(
  vp: ExportCapableViewport,
  req: BattleMapExportRequest
): Promise<BattleMapExportResult> {
  const region =
    req.bounds === 'view'
      ? vp.getVisibleRect()
      : req.mapImageSize && req.mapImageSize.w > 0 && req.mapImageSize.h > 0
        ? { x: 0, y: 0, w: req.mapImageSize.w, h: req.mapImageSize.h }
        : undefined;
  const dmOnly = req.audience === 'player' ? (req.dmOnlyElements ?? {}) : null;

  const options: ExportImageOptions = {
    scale: 2,
    scaleMode: 'fit',
    padding: 0,
    format: req.format,
    // The file is the same whichever app theme the exporter has on: a
    // viewport export would otherwise follow the board's dark theme.
    theme: 'light',
    // The live fog plugin exports its current editor/player mode. RollKeeper
    // chooses the audience independently below, so start with an empty hook
    // surface and add only the requested player fog renderer.
    renderHooks: createRenderHooks(),
  };
  // A standalone marker-painter registry, built fresh per export call and
  // thrown away with it — nothing subscribes to it, so no disposal is
  // needed. This is what makes markers paint into every export with no
  // viewport mounted, after teardown, or from a background export path,
  // instead of silently producing a map with the markers missing.
  options.htmlPainters = createStandaloneMarkerRegistry();
  // Redundant with the `expect(MARKER_HTML_TYPES)` call already inside
  // `createStandaloneMarkerRegistry` — kept anyway as defence in depth. If a
  // future edit ever drops that `expect()` call, this explicit set still
  // keeps `strictMissingCanvasHtml` below failing loudly instead of
  // silently letting markers vanish from the export.
  options.expectedCanvasTypes = MARKER_HTML_TYPES;
  // Escalates only the 'missing' case (a declared canvas type with no active
  // painter) to a thrown HtmlPainterMissingError. A DOM-backed html element
  // with no renderHtml stays a non-fatal diagnostic, so this cannot break
  // any existing (non-marker) export.
  options.strictMissingCanvasHtml = true;
  if (req.format === 'jpeg') options.quality = JPEG_QUALITY;
  if (region) options.region = region;
  if (dmOnly) options.filter = el => !dmOnly[el.id];
  if (req.audience === 'player' && req.fogState) {
    // Always make player rendering explicit. On a DM viewport the live mode
    // is normally `editor`; render through an export-only VTT renderer so the
    // live viewport never changes mode or exposes its authoring preview.
    const renderer = new FogRenderer(
      req.fogStyle ? { playerStyle: req.fogStyle } : undefined
    );
    const state = req.fogState;
    options.afterElements = ctx => {
      renderer.renderForExport(ctx, state, 'player');
    };
  }

  const blob = await vp.exportImage(options);
  if (!blob) throw new Error('Export produced no image');

  // Spec contract: <name>-<full|player-view|view>.<ext>. Precedence: the
  // player audience labels the file 'player-view' regardless of bounds;
  // otherwise current-view bounds label it 'view'; otherwise 'full'.
  const variant =
    req.audience === 'player'
      ? 'player-view'
      : req.bounds === 'view'
        ? 'view'
        : 'full';
  const ext = req.format === 'jpeg' ? 'jpg' : 'png';
  return { blob, filename: `${sanitizeName(req.name)}-${variant}.${ext}` };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
