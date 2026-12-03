export const S3_KEY_PREFIXES = {
  avatar: 'avatars/',
  banner: 'campaign-banners/',
  npcPortrait: 'npc-portraits/',
} as const;

export type S3KeyPrefix =
  (typeof S3_KEY_PREFIXES)[keyof typeof S3_KEY_PREFIXES];

/**
 * Returns the object key only when the URL points at our bucket and the key
 * sits directly under the given prefix. Delete routes take a URL from the
 * client, so anything else must be refused.
 */
export function resolveOwnedS3Key(
  fileUrl: string,
  bucketHostname: string,
  prefix: S3KeyPrefix
): string | null {
  let parsed: URL;
  try {
    parsed = new URL(fileUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== bucketHostname) {
    return null;
  }

  let key: string;
  try {
    key = decodeURIComponent(parsed.pathname.slice(1));
  } catch {
    return null;
  }
  if (!key.startsWith(prefix)) return null;

  const fileName = key.slice(prefix.length);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(fileName)) return null;
  return key;
}
