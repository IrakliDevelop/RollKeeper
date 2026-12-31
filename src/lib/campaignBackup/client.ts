import {
  BACKUP_CONTENT_TYPE,
  CAMPAIGN_BACKUP_ENDPOINT,
  MAX_BACKUP_BYTES,
  MAX_SNAPSHOT_BYTES,
  parseRecoveryKey,
} from '@/lib/campaignBackup/protocol';
import {
  CampaignSnapshotError,
  parseCampaignSnapshot,
  preserveLocalMapAssets,
  readCampaignSnapshot,
} from '@/lib/campaignBackup/snapshot';

export class CampaignBackupError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

export function recoveryKeySlot(code: string) {
  return `rollkeeper:dm-backup-key:${code}`;
}

export function lastBackupSlot(code: string) {
  return `rollkeeper:dm-backup-saved-at:${code}`;
}

async function requestLink<T>(details: object): Promise<T> {
  const response = await fetch(CAMPAIGN_BACKUP_ENDPOINT, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(details),
  });
  const result = await response.json();
  if (!response.ok) throw new CampaignBackupError(result.error);
  return result;
}

export async function backUpCampaign(
  storage: Storage,
  code: string,
  dmId: string
) {
  const snapshot = readCampaignSnapshot(storage, code);
  await preserveLocalMapAssets(snapshot);
  const json = new Blob([JSON.stringify(snapshot)], {
    type: 'application/json',
  });
  if (json.size > MAX_SNAPSHOT_BYTES)
    throw new CampaignBackupError('too-large');
  const compressed = await new Response(
    json.stream().pipeThrough(new CompressionStream('gzip'))
  ).arrayBuffer();
  if (compressed.byteLength > MAX_BACKUP_BYTES)
    throw new CampaignBackupError('too-large');
  const checksum = new Uint8Array(
    await crypto.subtle.digest('SHA-256', compressed)
  );
  const sha256 = btoa(String.fromCharCode(...checksum));

  const slot = recoveryKeySlot(code);
  let recoveryKey = storage.getItem(slot);
  if (!recoveryKey || parseRecoveryKey(recoveryKey)?.code !== code) {
    const secret = Array.from(
      crypto.getRandomValues(new Uint8Array(32)),
      byte => byte.toString(16).padStart(2, '0')
    ).join('');
    recoveryKey = `rk1.${code}.${secret}`;
    // Keep the key before uploading so a closed tab or lost response is retryable.
    storage.setItem(slot, recoveryKey);
  }

  const { url, headers } = await requestLink<{
    url: string;
    headers: Record<string, string>;
  }>({
    action: 'upload',
    recoveryKey,
    dmId,
    bytes: compressed.byteLength,
    sha256,
  });
  const response = await fetch(url, {
    method: 'PUT',
    body: new Blob([compressed], { type: BACKUP_CONTENT_TYPE }),
    headers,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) {
    const conflict = response.status === 409 || response.status === 412;
    throw new CampaignBackupError(conflict ? 'retry' : 'upload');
  }

  const savedAt = new Date().toISOString();
  try {
    storage.setItem(lastBackupSlot(code), savedAt);
  } catch {
    // This receipt is only for display. S3 has acknowledged the upload.
  }
  return { recoveryKey, savedAt };
}

export async function loadCampaignBackup(key: string, previous: boolean) {
  const recoveryKey = key.trim();
  const token = parseRecoveryKey(recoveryKey);
  if (!token) throw new CampaignBackupError('invalid-key');
  const { url, savedAt } = await requestLink<{ url: string; savedAt: string }>({
    action: 'download',
    recoveryKey,
    previous,
  });
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok || !response.body) throw new CampaignBackupError('download');

  const reader = response.body
    .pipeThrough(new DecompressionStream('gzip'))
    .getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let json = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_SNAPSHOT_BYTES) {
        await reader.cancel();
        throw new CampaignBackupError('too-large');
      }
      json += decoder.decode(chunk.value, { stream: true });
    }
    json += decoder.decode();
    const snapshot = parseCampaignSnapshot(JSON.parse(json), token.code);
    return { snapshot, recoveryKey, savedAt };
  } catch (error) {
    if (
      error instanceof CampaignBackupError ||
      error instanceof CampaignSnapshotError
    )
      throw error;
    throw new CampaignSnapshotError('invalid');
  } finally {
    reader.releaseLock();
  }
}
