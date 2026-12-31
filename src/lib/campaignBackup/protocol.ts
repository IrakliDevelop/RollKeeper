export const CAMPAIGN_BACKUP_ENDPOINT = '/api/dm-campaign-backup';
export const BACKUP_CONTENT_TYPE = 'application/gzip';
export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;
export const MAX_SNAPSHOT_BYTES = 128 * 1024 * 1024;

export function parseRecoveryKey(value: string) {
  const match = /^rk1\.([A-Z0-9]{6})\.([0-9a-f]{64})$/.exec(value);
  return match ? { code: match[1], secret: match[2] } : null;
}

export function campaignBackupEnabled(): boolean {
  return process.env.NEXT_PUBLIC_DM_CAMPAIGN_BACKUP_ENABLED === 'true';
}
