import type { AssetResolver } from '@fieldnotes/core';

import { uploadAsset } from '@/utils/uploadAsset';

/** Upload to S3 via /api/assets/upload; base64 data-URL fallback when S3 is
 *  not configured. Returns the canonical (non-proxied) src to store. */
export async function uploadCanvasImage(file: File): Promise<string> {
  try {
    return await uploadAsset(file, `canvas-${Date.now()}`);
  } catch {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
}

/**
 * Host upload for images dropped on, pasted into or imported to a canvas
 * (core 0.108 `ViewportOptions.assets`). Without it core inlines every such
 * image as base64 in the synced canvas state; with it they take the same
 * path as the toolbar's image picker, so the element carries a hosted URL.
 */
export const canvasAssetResolver: AssetResolver = {
  async upload(file) {
    return { src: await uploadCanvasImage(file) };
  },
};
