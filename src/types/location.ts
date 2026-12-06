import type {
  FogAppearance,
  MarkerDetail,
  PublicMarkerDetail,
  SavedCameraView,
} from './battlemap';

export interface GridSettings {
  gridType: 'square' | 'hex';
  hexOrientation?: 'pointy' | 'flat';
  cellSize: number;
  strokeColor: string;
  strokeWidth: number;
  opacity: number;
}

export interface LocationMap {
  id: string;
  campaignCode: string;
  name: string;
  mapImageUrl: string;
  mapImageSize: { w: number; h: number };
  canvasState: string;
  dmOnlyElements: Record<string, boolean>;
  gridEnabled: boolean;
  gridSettings?: GridSettings;
  cameraViews?: SavedCameraView[];
  fogAppearance?: FogAppearance;
  /** Marker detail records keyed by their `ref` (see `MarkerDetail.id`).
   * DM product state — the public projection is added separately in B8. */
  markers?: MarkerDetail[];
  createdAt: string;
  updatedAt: string;
}

/** Lightweight metadata for list views and Redis sync */
export interface LocationMetadata {
  id: string;
  name: string;
  mapImageUrl: string;
  updatedAt: string;
}

/** Payload sent to Redis when DM syncs to players */
export interface SyncedLocation {
  id: string;
  name: string;
  mapImageUrl: string;
  mapImageSize: { w: number; h: number };
  snapshotUrl?: string; // Rendered PNG of the canvas (no dmOnly elements)
  /** World-to-pixel scale, pixel offset and dimensions of the published snapshot. */
  snapshotFrame?: [
    scale: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ];
  canvasState: string; // filtered — no dmOnly elements (legacy, empty when snapshot used)
  gridEnabled: boolean;
  gridSettings?: GridSettings;
  /** Public marker projection — `dmNotes` is unreachable by construction.
   * Built only by `buildPublicMarkerDetails`; never assign a `MarkerDetail`
   * here. */
  markers?: PublicMarkerDetail[];
  updatedAt: string;
}
