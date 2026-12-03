import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET } from '../route';

describe('GET /api/assets/proxy', () => {
  beforeEach(() => {
    process.env.AWS_S3_BUCKET_NAME = 'rollkeeper-test';
    process.env.AWS_S3_REGION = 'us-west-2';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.AWS_S3_BUCKET_NAME;
    delete process.env.AWS_S3_REGION;
  });

  it('proxies an image from the configured bucket and region', async () => {
    const upstream = new Response(new Uint8Array([1, 2, 3]), {
      headers: { 'content-type': 'image/png' },
    });
    const fetchMock = vi.fn().mockResolvedValue(upstream);
    vi.stubGlobal('fetch', fetchMock);
    const assetUrl =
      'https://rollkeeper-test.s3.us-west-2.amazonaws.com/notes-assets/map.png';
    const request = new NextRequest(
      `http://localhost/api/assets/proxy?url=${encodeURIComponent(assetUrl)}`
    );

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(fetchMock).toHaveBeenCalledWith(assetUrl);
  });

  it('rejects a URL from a different region', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const assetUrl =
      'https://rollkeeper-test.s3.eu-central-1.amazonaws.com/map.png';
    const request = new NextRequest(
      `http://localhost/api/assets/proxy?url=${encodeURIComponent(assetUrl)}`
    );

    const response = await GET(request);

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a lookalike hostname', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const assetUrl =
      'https://rollkeeper-test.s3.us-west-2.amazonaws.com.attacker.test/map.png';
    const request = new NextRequest(
      `http://localhost/api/assets/proxy?url=${encodeURIComponent(assetUrl)}`
    );

    const response = await GET(request);

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  async function proxyWithContentType(contentType: string) {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<svg onload="alert(1)"/>', {
          headers: { 'content-type': contentType },
        })
      )
    );
    const assetUrl =
      'https://rollkeeper-test.s3.us-west-2.amazonaws.com/notes-assets/a.svg';
    return GET(
      new NextRequest(
        `http://localhost/api/assets/proxy?url=${encodeURIComponent(assetUrl)}`
      )
    );
  }

  it('serves an SVG as an inert document', async () => {
    const response = await proxyWithContentType('image/svg+xml');

    expect(response.headers.get('content-type')).toBe('image/svg+xml');
    expect(response.headers.get('content-security-policy')).toContain(
      'sandbox'
    );
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('downgrades a non-media content type to a download', async () => {
    const response = await proxyWithContentType('text/html; charset=utf-8');

    expect(response.headers.get('content-type')).toBe(
      'application/octet-stream'
    );
    expect(response.headers.get('content-disposition')).toBe('attachment');
    expect(response.headers.get('content-security-policy')).toContain(
      'sandbox'
    );
  });
});
