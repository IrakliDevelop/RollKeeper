import { describe, expect, it } from 'vitest';

import {
  parseProjectionAuthorityMarker,
  type ProjectionAuthorityMarker,
} from './campaignSettingsProjectionMarker';

/**
 * `parseProjectionAuthorityMarker` backs `/dm`'s flag-independent routed
 * check. Each validation clause -- the `version` check, the `authority`
 * whitelist, the `epoch` type check and the `campaignId` type check -- is
 * guarded here, at the module that owns the parser.
 */
describe('parseProjectionAuthorityMarker', () => {
  const valid: ProjectionAuthorityMarker = {
    version: 1,
    authority: 'postgres',
    epoch: 1,
    campaignId: 'cloud-a',
  };

  it('returns null for a null raw value', () => {
    expect(parseProjectionAuthorityMarker(null)).toBeNull();
  });

  it('returns null for unparseable JSON', () => {
    expect(parseProjectionAuthorityMarker('{not valid json')).toBeNull();
  });

  it('parses a well-formed marker', () => {
    expect(parseProjectionAuthorityMarker(JSON.stringify(valid))).toEqual(
      valid
    );
  });

  it('rejects a marker with an unrecognized version', () => {
    expect(
      parseProjectionAuthorityMarker(JSON.stringify({ ...valid, version: 2 }))
    ).toBeNull();
  });

  it('rejects a marker whose authority is outside the known set', () => {
    expect(
      parseProjectionAuthorityMarker(
        JSON.stringify({ ...valid, authority: 'sqlite' })
      )
    ).toBeNull();
  });

  it('rejects a marker whose epoch is not a number', () => {
    expect(
      parseProjectionAuthorityMarker(JSON.stringify({ ...valid, epoch: '1' }))
    ).toBeNull();
  });

  it('rejects a marker whose campaignId is not a string', () => {
    expect(
      parseProjectionAuthorityMarker(
        JSON.stringify({ ...valid, campaignId: 42 })
      )
    ).toBeNull();
  });
});
