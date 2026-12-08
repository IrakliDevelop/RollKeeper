import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// s3Upload.ts reads these at import time; fake values only, the client is mocked.
const { send } = vi.hoisted(() => {
  process.env.AWS_S3_REGION = 'us-west-2';
  process.env.AWS_ACCESS_KEY_ID = 'test-access-key';
  process.env.AWS_SECRET_ACCESS_KEY = 'test-secret-key';
  process.env.AWS_S3_BUCKET_NAME = 'rollkeeper-test';
  return { send: vi.fn() };
});

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = send;
  },
  PutObjectCommand: class {
    constructor(readonly input: unknown) {}
  },
  DeleteObjectCommand: class {
    constructor(readonly input: unknown) {}
  },
}));

import { DELETE as deleteAvatar } from '../avatar/delete/route';
import { DELETE as deleteBanner } from '../banner/delete/route';
import { DELETE as deleteNpcPortrait } from '../npc/delete/route';

const BUCKET_HOST = 'https://rollkeeper-test.s3.us-west-2.amazonaws.com';

const routes = [
  { name: 'avatar', handler: deleteAvatar, key: 'avatars/char-1.png' },
  { name: 'banner', handler: deleteBanner, key: 'campaign-banners/c-1.png' },
  { name: 'npc', handler: deleteNpcPortrait, key: 'npc-portraits/npc-1.png' },
];

function deleteRequest(name: string, fileUrl: string) {
  return new NextRequest(
    `http://localhost/api/${name}/delete?url=${encodeURIComponent(fileUrl)}`,
    { method: 'DELETE' }
  );
}

describe.each(routes)('DELETE /api/$name/delete', ({ name, handler, key }) => {
  beforeEach(() => {
    send.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 200 when S3 deletes the object', async () => {
    send.mockResolvedValue({});

    const response = await handler(
      deleteRequest(name, `${BUCKET_HOST}/${key}`)
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('returns 500 when the S3 delete fails', async () => {
    send.mockRejectedValue(new Error('AccessDenied'));

    const response = await handler(
      deleteRequest(name, `${BUCKET_HOST}/${key}`)
    );

    expect(response.status).toBe(500);
    const body: unknown = await response.json();
    expect(body).toEqual({ error: expect.any(String) });
  });

  it('returns 400 for a URL outside the bucket without calling S3', async () => {
    const response = await handler(
      deleteRequest(name, `https://example.com/${key}`)
    );

    expect(response.status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
});
