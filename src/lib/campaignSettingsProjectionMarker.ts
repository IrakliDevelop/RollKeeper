export type ProjectionAuthorityMarker = {
  version: 1;
  authority: 'indexedDB' | 'postgres' | 'legacy_restored';
  epoch: number;
  campaignId: string;
  namespace?: `user:${string}`;
};

export function campaignSettingsProjectionAuthorityKey(campaignCode: string) {
  return `rollkeeper:campaign-settings-projection-authority:${campaignCode}`;
}

/**
 * Parses and validates a raw `localStorage` value into a
 * `ProjectionAuthorityMarker`, or `null` if it is missing, malformed, or
 * fails shape validation (wrong `version`, unrecognized `authority`,
 * non-numeric `epoch`, non-string `campaignId`).
 *
 * Deliberately UNFLAGGED: `/dm`'s dashboard hardening (spec R2b) reads the
 * marker a browser may still hold from a build that ran the campaign
 * settings cloud family, whatever the flags say now.
 */
export function parseProjectionAuthorityMarker(
  raw: string | null
): ProjectionAuthorityMarker | null {
  if (!raw) return null;
  try {
    const marker = JSON.parse(raw) as Partial<ProjectionAuthorityMarker>;
    if (
      marker.version !== 1 ||
      !['indexedDB', 'postgres', 'legacy_restored'].includes(
        marker.authority ?? ''
      ) ||
      typeof marker.epoch !== 'number' ||
      typeof marker.campaignId !== 'string'
    )
      return null;
    return marker as ProjectionAuthorityMarker;
  } catch {
    return null;
  }
}
