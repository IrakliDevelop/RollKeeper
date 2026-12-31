import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAP_LAYER_ID } from './mapLayers';
import { Viewport } from '@fieldnotes/core';
import { FogManager } from '@fieldnotes/vtt';
import {
  createRollKeeperFogPlugin,
  fieldnotesElementRegistry,
  getViewportFogManager,
  getVttGridController,
} from './fieldnotesVtt';

function productionState(fog: unknown, extensionFog: unknown): string {
  return JSON.stringify({
    version: 3,
    camera: { position: { x: 12, y: -4 }, zoom: 1.25 },
    elements: [
      {
        id: 'grid-1',
        type: 'grid',
        position: { x: 0, y: 0 },
        zIndex: -1,
        locked: true,
        layerId: 'default-layer',
        gridType: 'square',
        hexOrientation: 'pointy',
        cellSize: 24,
        strokeColor: '#ccc',
        strokeWidth: 1,
        opacity: 0.5,
      },
      {
        id: 'template-1',
        type: 'template',
        position: { x: 120, y: 96 },
        zIndex: 3,
        locked: false,
        layerId: 'default-layer',
        templateShape: 'cone',
        radius: 72,
        angle: 0.5,
        fillColor: '#ff000040',
        strokeColor: '#f00',
        strokeWidth: 2,
        opacity: 0.8,
        feetPerCell: 5,
        radiusFeet: 15,
        renderStyle: 'cells',
      },
    ],
    layers: [
      {
        id: 'default-layer',
        name: 'Map',
        visible: true,
        locked: false,
        order: 0,
        opacity: 1,
      },
    ],
    activeLayerId: 'default-layer',
    fog,
    extensions: { fog: { version: 1, data: extensionFog } },
  });
}

describe('RollKeeper Field Notes VTT boundary', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    const context = new Proxy(
      {
        canvas: { width: 800, height: 600 },
        measureText: () => ({ width: 0 }),
      },
      {
        get: (target, key) =>
          key in target ? target[key as keyof typeof target] : vi.fn(),
      }
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      context as unknown as CanvasRenderingContext2D
    );
    container = document.createElement('div');
    Object.defineProperties(container, {
      clientWidth: { value: 800 },
      clientHeight: { value: 600 },
    });
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    vi.restoreAllMocks();
  });

  // Chromium can crash after cache eviction if a JPEG used by a thumbnail or
  // another canvas is later drawn as an ImageBitmap derived from that element.
  it('does not convert loaded map images into bitmaps', async () => {
    const image = document.createElement('img');
    const convert = vi.fn().mockResolvedValue({ close: vi.fn() });
    vi.stubGlobal('createImageBitmap', convert);
    vi.stubGlobal(
      'Image',
      class {
        constructor() {
          return image;
        }
      }
    );
    const viewport = new Viewport(container);
    try {
      viewport.addImage('/crypt.jpg', { x: 0, y: 0 }, { w: 3640, h: 4760 });
      await vi.waitFor(() => expect(image.onload).toBeTypeOf('function'));
      image.dispatchEvent(new Event('load'));
      expect(convert).not.toHaveBeenCalled();
    } finally {
      viewport.destroy();
      vi.unstubAllGlobals();
    }
  });

  it('uses one token width per five feet without snapping and prefers explicit grid settings', () => {
    const viewport = new Viewport(container, {
      elementRegistry: fieldnotesElementRegistry,
    });
    try {
      const controller = getVttGridController(viewport);
      const id = viewport.addImage(
        '/crypt.jpg',
        { x: 0, y: 0 },
        { w: 3640, h: 4760 }
      );
      viewport.store.update(id, { locked: true, layerId: MAP_LAYER_ID });
      const service = viewport.constraintProxy;
      expect(service.getConstraintInfo()).toMatchObject({
        type: 'gridless',
        cellSize: 148.75,
      });
      const point = { x: 27.6, y: 189.1 };
      expect(service.constrainPoint(point)).toEqual(point);
      controller.add({ gridType: 'square', cellSize: 50 });
      expect(service.getConstraintInfo()).toMatchObject({
        gridType: 'square',
        cellSize: 50,
      });
      expect(service.constrainPoint(point)).toEqual({ x: 50, y: 200 });
      controller.remove();
      expect(service.getConstraintInfo()?.cellSize).toBe(148.75);
    } finally {
      viewport.destroy();
    }
  });

  it('registers legacy and runtime grid/template shapes in the shared registry', () => {
    expect(fieldnotesElementRegistry.getAdapterByLegacyType('grid')?.type).toBe(
      'vtt:grid'
    );
    expect(
      fieldnotesElementRegistry.getAdapterByLegacyType('template')?.type
    ).toBe('vtt:template');
    expect(fieldnotesElementRegistry.getAdapter('vtt:grid')).toBeDefined();
    expect(fieldnotesElementRegistry.getAdapter('vtt:template')).toBeDefined();
  });

  it('loads a production-shaped v3 map and exports canonical v6 state', () => {
    const legacyManager = new FogManager({
      idFactory: () => 'legacy-generation',
    });
    const extensionManager = new FogManager({
      idFactory: () => 'extension-generation',
    });
    const legacyFog = legacyManager.initialize({
      bounds: { x: 0, y: 0, w: 512, h: 512 },
      base: 'revealed',
      cellSize: 16,
    });
    const extensionFog = extensionManager.initialize({
      bounds: { x: 0, y: 0, w: 512, h: 512 },
      base: 'covered',
      cellSize: 32,
    });
    const plugin = createRollKeeperFogPlugin();
    const viewport = new Viewport(container, {
      elementRegistry: fieldnotesElementRegistry,
      plugins: [plugin],
      requiredCapabilities: ['vtt:fog'],
    });

    viewport.loadJSON(productionState(legacyFog, extensionFog));
    expect(viewport.store.getById('grid-1')).toMatchObject({
      type: 'extension',
      extensionType: 'vtt:grid',
      data: { cellSize: 24 },
    });
    expect(viewport.store.getById('template-1')).toMatchObject({
      type: 'extension',
      extensionType: 'vtt:template',
      data: { templateShape: 'cone', radius: 72 },
    });
    expect(getViewportFogManager(viewport)).toBe(plugin.manager);
    expect(plugin.manager.getState()?.definition.base).toBe('covered');

    const exported = JSON.parse(viewport.exportJSON()) as {
      version: number;
      elements: Array<{ type: string; extensionType?: string }>;
      extensions: { fog: { version: number; data: unknown } };
      fog?: unknown;
    };
    expect(exported.version).toBe(6);
    expect(
      exported.elements.map(element => [element.type, element.extensionType])
    ).toEqual([
      ['extension', 'vtt:grid'],
      ['extension', 'vtt:template'],
    ]);
    expect(exported.extensions.fog).toEqual({ version: 1, data: extensionFog });
    expect(exported.fog).toBeUndefined();

    viewport.destroy();
  });

  it('migrates v3 top-level fog into canonical v6 extensions after centralized registration', () => {
    const legacyManager = new FogManager({ idFactory: () => 'legacy-only' });
    const legacyFog = legacyManager.initialize({
      bounds: { x: 0, y: 0, w: 256, h: 256 },
      base: 'covered',
      cellSize: 16,
    });
    const plugin = createRollKeeperFogPlugin();
    const viewport = new Viewport(container, {
      elementRegistry: fieldnotesElementRegistry,
      plugins: [plugin],
      requiredCapabilities: ['vtt:fog'],
    });

    viewport.loadJSON(
      JSON.stringify({
        version: 3,
        camera: { position: { x: 0, y: 0 }, zoom: 1 },
        elements: [],
        layers: [],
        activeLayerId: 'default-layer',
        fog: legacyFog,
      })
    );

    const exported = JSON.parse(viewport.exportJSON()) as {
      version: number;
      extensions: { fog: { version: number; data: unknown } };
      fog?: unknown;
    };
    expect(exported.version).toBe(6);
    expect(exported.extensions.fog).toEqual({ version: 1, data: legacyFog });
    expect(exported.fog).toBeUndefined();
    viewport.destroy();
  });
});
