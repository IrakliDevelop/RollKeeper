import { describe, it, expect, vi, beforeEach } from 'vitest';

import { canvasAssetResolver } from '../canvasAssets';

const uploadAsset = vi.hoisted(() => vi.fn());
vi.mock('@/utils/uploadAsset', () => ({ uploadAsset }));

const file = new File(['map'], 'cave.png', { type: 'image/png' });

describe('canvasAssetResolver', () => {
  beforeEach(() => {
    uploadAsset.mockReset();
  });

  it('gives a dropped image the hosted URL from the asset upload', async () => {
    uploadAsset.mockResolvedValue('https://bucket.s3.eu.amazonaws.com/a.png');
    await expect(
      canvasAssetResolver.upload(file, { kind: 'drop' })
    ).resolves.toEqual({ src: 'https://bucket.s3.eu.amazonaws.com/a.png' });
    expect(uploadAsset).toHaveBeenCalledWith(
      file,
      expect.stringMatching(/^canvas-\d+$/)
    );
  });

  it('falls back to an inline data URL when the upload is unavailable', async () => {
    uploadAsset.mockRejectedValue(new Error('Failed to prepare asset upload'));
    const { src } = await canvasAssetResolver.upload(file, { kind: 'paste' });
    expect(src).toMatch(/^data:image\/png;base64,/);
  });
});
