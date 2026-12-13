import { createHash } from 'node:crypto';

import {
  GetBucketVersioningCommand,
  GetObjectCommand,
  GetPublicAccessBlockCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { NextRequest, NextResponse } from 'next/server';

import {
  BACKUP_CONTENT_TYPE,
  MAX_BACKUP_BYTES,
  campaignBackupEnabled,
  parseRecoveryKey,
} from '@/lib/campaignBackup/protocol';
import { verifyDmAuthority } from '@/lib/dmAuth';
import { rejectHybridGuestPrivilegeEscalation } from '@/lib/guestRouteResponses';
import { getRedis } from '@/lib/redis';

const LINK_LIFETIME_SECONDS = 300;

function reply(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: NextRequest) {
  const bucket = process.env.DM_BACKUP_S3_BUCKET;
  const region = process.env.DM_BACKUP_S3_REGION;
  if (
    !campaignBackupEnabled() ||
    !bucket ||
    !region ||
    bucket === process.env.AWS_S3_BUCKET_NAME
  ) {
    return reply({ error: 'unavailable' }, 503);
  }

  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return reply({ error: 'denied' }, 403);
  }
  const denied = rejectHybridGuestPrivilegeEscalation(request);
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    recoveryKey?: unknown;
    dmId?: unknown;
    bytes?: unknown;
    sha256?: unknown;
    previous?: unknown;
  } | null;
  const key =
    typeof body?.recoveryKey === 'string'
      ? parseRecoveryKey(body.recoveryKey)
      : null;
  if (
    !body ||
    !key ||
    (body.action !== 'upload' && body.action !== 'download')
  ) {
    return reply({ error: 'invalid' }, 400);
  }

  const { bytes, sha256 } = body;
  const upload =
    typeof bytes === 'number' &&
    Number.isSafeInteger(bytes) &&
    bytes > 0 &&
    bytes <= MAX_BACKUP_BYTES &&
    typeof sha256 === 'string' &&
    /^[A-Za-z0-9+/]{43}=$/.test(sha256)
      ? { bytes, sha256 }
      : null;
  if (body.action === 'upload' && !upload) {
    return reply({ error: 'invalid' }, 400);
  }

  const accessKeyId = process.env.DM_BACKUP_S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.DM_BACKUP_S3_SECRET_ACCESS_KEY;
  if (Boolean(accessKeyId) !== Boolean(secretAccessKey)) {
    return reply({ error: 'unavailable' }, 503);
  }
  const s3 = new S3Client({
    region,
    credentials:
      accessKeyId && secretAccessKey
        ? { accessKeyId, secretAccessKey }
        : undefined,
  });
  const objectKey = `dm-campaign-backups/v1/${key.code}/${createHash('sha256').update(key.secret).digest('hex')}.json.gz`;
  const object = { Bucket: bucket, Key: objectKey };

  try {
    const privacy = await s3.send(
      new GetPublicAccessBlockCommand({ Bucket: bucket })
    );
    const block = privacy.PublicAccessBlockConfiguration;
    if (
      !block?.BlockPublicAcls ||
      !block.IgnorePublicAcls ||
      !block.BlockPublicPolicy ||
      !block.RestrictPublicBuckets
    ) {
      return reply({ error: 'unavailable' }, 503);
    }

    const listing = await s3.send(
      new ListObjectVersionsCommand({
        Bucket: bucket,
        Prefix: objectKey,
        MaxKeys: 2,
      })
    );
    const versions = (listing.Versions ?? []).filter(
      version => version.Key === objectKey
    );
    const latest = versions.find(version => version.IsLatest);

    if (body.action === 'download') {
      const version =
        body.previous === true
          ? versions.find(candidate => !candidate.IsLatest)
          : latest;
      if (!version?.VersionId || !version.LastModified) {
        return reply({ error: 'missing' }, 404);
      }
      const url = await getSignedUrl(
        s3,
        new GetObjectCommand({
          ...object,
          VersionId: version.VersionId,
          ResponseCacheControl: 'no-store',
        }),
        { expiresIn: LINK_LIFETIME_SECONDS }
      );
      return reply({ url, savedAt: version.LastModified.toISOString() });
    }

    if (!upload) return reply({ error: 'invalid' }, 400);
    if (
      !latest &&
      (typeof body.dmId !== 'string' ||
        (await verifyDmAuthority(getRedis(), key.code, body.dmId)) !== 'ok')
    ) {
      return reply({ error: 'denied' }, 403);
    }
    const versioning = await s3.send(
      new GetBucketVersioningCommand({ Bucket: bucket })
    );
    if (versioning.Status !== 'Enabled' || (latest && !latest.ETag)) {
      return reply({ error: 'unavailable' }, 503);
    }

    // Sign the length, checksum and precondition so the upload cannot change
    // its size or payload and an older upload cannot overwrite a newer one.
    const condition = latest?.ETag
      ? {
          name: 'if-match',
          value: latest.ETag,
          input: { IfMatch: latest.ETag },
        }
      : { name: 'if-none-match', value: '*', input: { IfNoneMatch: '*' } };
    const headers = {
      'content-type': BACKUP_CONTENT_TYPE,
      'x-amz-checksum-sha256': upload.sha256,
      [condition.name]: condition.value,
    };
    const url = await getSignedUrl(
      s3,
      new PutObjectCommand({
        ...object,
        ContentType: BACKUP_CONTENT_TYPE,
        ContentLength: upload.bytes,
        ChecksumSHA256: upload.sha256,
        ...condition.input,
      }),
      {
        expiresIn: LINK_LIFETIME_SECONDS,
        signableHeaders: new Set([
          'content-length',
          'content-type',
          condition.name,
        ]),
        unhoistableHeaders: new Set(['x-amz-checksum-sha256']),
      }
    );
    return reply({ url, headers });
  } catch {
    // AWS errors can contain signed URLs and request details.
    return reply({ error: 'unavailable' }, 503);
  } finally {
    s3.destroy();
  }
}
