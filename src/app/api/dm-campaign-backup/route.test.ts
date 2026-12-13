// @vitest-environment node

import {
  DeleteObjectCommand,
  GetBucketVersioningCommand,
  GetPublicAccessBlockCommand,
  ListObjectVersionsCommand,
  S3Client,
  type ObjectVersion,
} from '@aws-sdk/client-s3';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { verifyDmAuthority } from '@/lib/dmAuth';

import { POST } from './route';

vi.mock('@/lib/dmAuth', () => ({ verifyDmAuthority: vi.fn() }));
vi.mock('@/lib/redis', () => ({ getRedis: () => ({}) }));

const base = {
  action: 'upload',
  recoveryKey: `rk1.ABC123.${'a'.repeat(64)}`,
  dmId: 'dm-test',
  bytes: 350,
  sha256: Buffer.alloc(32).toString('base64'),
};

function request(overrides: Record<string, unknown> = {}, crossSite = false) {
  return new NextRequest('https://rollkeeper.example/api/dm-campaign-backup', {
    method: 'POST',
    headers: { 'sec-fetch-site': crossSite ? 'cross-site' : 'same-origin' },
    body: JSON.stringify({ ...base, ...overrides }),
  });
}

describe('private DM campaign backup signing', () => {
  let versions: ObjectVersion[];
  let publicAccessBlocked: boolean;
  let versioning: string;
  let send: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    versions = [];
    publicAccessBlocked = true;
    versioning = 'Enabled';
    vi.stubEnv('NEXT_PUBLIC_DM_CAMPAIGN_BACKUP_ENABLED', 'true');
    vi.stubEnv('DM_BACKUP_S3_BUCKET', 'rollkeeper-private-fixture');
    vi.stubEnv('DM_BACKUP_S3_REGION', 'us-east-1');
    vi.stubEnv('AWS_S3_BUCKET_NAME', 'rollkeeper-public-fixture');
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'fake-access-key');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'fake-secret-key');
    vi.mocked(verifyDmAuthority).mockResolvedValue('ok');

    send = vi
      .spyOn(S3Client.prototype, 'send')
      .mockImplementation(async command => {
        if (command instanceof GetPublicAccessBlockCommand) {
          return {
            PublicAccessBlockConfiguration: {
              BlockPublicAcls: publicAccessBlocked,
              IgnorePublicAcls: true,
              BlockPublicPolicy: true,
              RestrictPublicBuckets: true,
            },
          };
        }
        if (command instanceof GetBucketVersioningCommand)
          return { Status: versioning };
        if (command instanceof ListObjectVersionsCommand) {
          return {
            Versions: versions.map(version => ({
              ...version,
              Key: command.input.Prefix,
            })),
          };
        }
        if (command instanceof DeleteObjectCommand)
          throw new Error('Backups must never be deleted');
        throw new Error('Unexpected AWS request');
      });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('signs the first upload for the DM, binding object, size, checksum and create-only condition', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(verifyDmAuthority).toHaveBeenCalledWith({}, 'ABC123', 'dm-test');
    const body = await response.json();
    expect(body.headers).toEqual({
      'content-type': 'application/gzip',
      'x-amz-checksum-sha256': base.sha256,
      'if-none-match': '*',
    });
    const url = new URL(body.url);
    expect(url.hostname).toContain('rollkeeper-private-fixture');
    expect(url.pathname).toMatch(
      /^\/dm-campaign-backups\/v1\/ABC123\/[0-9a-f]{64}\.json\.gz$/
    );
    expect(url.href).not.toContain(base.recoveryKey);
    expect(url.searchParams.get('X-Amz-SignedHeaders')?.split(';')).toEqual([
      'content-length',
      'content-type',
      'host',
      'if-none-match',
      'x-amz-checksum-sha256',
    ]);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
  });

  it('denies initial upload when the current DM cannot be verified', async () => {
    vi.mocked(verifyDmAuthority).mockResolvedValue('mismatch');
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'denied' });
  });

  it('uses the recovery key for updates and restores even after the Redis campaign expires', async () => {
    const savedAt = new Date('2026-12-13T11:00:00Z');
    versions = [
      {
        IsLatest: true,
        VersionId: 'latest',
        ETag: '"digest"',
        LastModified: savedAt,
      },
      { IsLatest: false, VersionId: 'previous', LastModified: savedAt },
    ];

    const update = await (await POST(request({ dmId: undefined }))).json();
    expect(update.headers['if-match']).toBe('"digest"');
    expect(
      new URL(update.url).searchParams.get('X-Amz-SignedHeaders')
    ).toContain('if-match');

    const latest = await (
      await POST(request({ action: 'download', dmId: undefined }))
    ).json();
    expect(new URL(latest.url).searchParams.get('versionId')).toBe('latest');
    expect(latest.savedAt).toBe(savedAt.toISOString());

    const previous = await (
      await POST(
        request({ action: 'download', previous: true, dmId: undefined })
      )
    ).json();
    expect(new URL(previous.url).searchParams.get('versionId')).toBe(
      'previous'
    );
    expect(verifyDmAuthority).not.toHaveBeenCalled();
  });

  it('requires the full recovery key and rejects a missing snapshot', async () => {
    expect(
      (await POST(request({ action: 'download', recoveryKey: 'ABC123' })))
        .status
    ).toBe(400);
    expect((await POST(request({ action: 'download' }))).status).toBe(404);
  });

  it('fails closed for unsafe configuration or requests', async () => {
    expect((await POST(request({}, true))).status).toBe(403);
    expect((await POST(request({ bytes: 128 * 1024 * 1024 }))).status).toBe(
      400
    );
    expect(send).not.toHaveBeenCalled();

    vi.stubEnv('DM_BACKUP_S3_BUCKET', 'rollkeeper-public-fixture');
    expect((await POST(request())).status).toBe(503);
    expect(send).not.toHaveBeenCalled();

    vi.stubEnv('DM_BACKUP_S3_BUCKET', 'rollkeeper-private-fixture');
    publicAccessBlocked = false;
    expect((await POST(request())).status).toBe(503);
    publicAccessBlocked = true;
    versioning = 'Suspended';
    expect((await POST(request())).status).toBe(503);
  });
});
