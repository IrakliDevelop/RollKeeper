import { describe, expect, it, vi } from 'vitest';
import { createShape, type Viewport } from '@fieldnotes/core';

import { fitPlayerCamera } from '../playerCameraFit';

function fakeViewport(elements: ReturnType<typeof createShape>[] = []) {
  const fitToContent = vi.fn();
  const cameraFit = vi.fn();
  const vp = {
    fitToContent,
    getCanvasSize: () => ({ w: 800, h: 600 }),
    store: { getAll: () => elements },
    layerManager: { isLayerVisible: (id: string) => id !== 'hidden' },
    camera: { fitToContent: cameraFit },
  } as unknown as Viewport;
  return { vp, fitToContent, cameraFit };
}

const shape = (x: number, y: number, layerId = 'l1') => ({
  ...createShape({ position: { x, y }, size: { w: 10, h: 10 } }),
  layerId,
});

describe('fitPlayerCamera', () => {
  it('fits the content when the map has no fog', () => {
    const { vp, fitToContent, cameraFit } = fakeViewport([shape(0, 0)]);
    fitPlayerCamera(vp, null);
    expect(fitToContent).toHaveBeenCalledWith(60);
    expect(cameraFit).not.toHaveBeenCalled();
  });

  it('frames the whole fogged map even when only the own token was received', () => {
    // The relay withholds everything fully under fog, so a player joining a
    // covered map holds just their own token: fitting that alone would zoom
    // right into it.
    const { vp, fitToContent, cameraFit } = fakeViewport([shape(100, 100)]);
    fitPlayerCamera(vp, { x: 0, y: 0, w: 1600, h: 1000 });
    expect(fitToContent).not.toHaveBeenCalled();
    expect(cameraFit).toHaveBeenCalledWith(
      { x: 0, y: 0, w: 1600, h: 1000 },
      800,
      600,
      60
    );
  });

  it('still includes visible content outside the fog bounds', () => {
    const { vp, cameraFit } = fakeViewport([
      shape(2000, -50),
      shape(-900, 0, 'hidden'),
    ]);
    fitPlayerCamera(vp, { x: 0, y: 0, w: 1600, h: 1000 });
    expect(cameraFit).toHaveBeenCalledWith(
      { x: 0, y: -50, w: 2010, h: 1050 },
      800,
      600,
      60
    );
  });
});
