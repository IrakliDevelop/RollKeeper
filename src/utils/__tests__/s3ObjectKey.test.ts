import { describe, expect, it } from 'vitest';

import { resolveOwnedS3Key, S3_KEY_PREFIXES } from '../s3ObjectKey';

const HOST = 'rollkeeper-test.s3.us-west-2.amazonaws.com';
const resolve = (url: string) =>
  resolveOwnedS3Key(url, HOST, S3_KEY_PREFIXES.avatar);

describe('resolveOwnedS3Key', () => {
  it('returns the key for an object under the prefix', () => {
    expect(resolve(`https://${HOST}/avatars/char-1-1700000000000.png`)).toBe(
      'avatars/char-1-1700000000000.png'
    );
  });

  it.each([
    ['another prefix', `https://${HOST}/notes-assets/map.png`],
    ['a nested path', `https://${HOST}/avatars/nested/a.png`],
    ['a traversal', `https://${HOST}/avatars/..%2Fnotes-assets%2Fmap.png`],
    ['the bare prefix', `https://${HOST}/avatars/`],
    ['another host', 'https://other.s3.us-west-2.amazonaws.com/avatars/a.png'],
    ['a lookalike host', `https://evil.test/x.amazonaws.com/avatars/a.png`],
    ['plain http', `http://${HOST}/avatars/a.png`],
    ['a non-URL', 'x.amazonaws.com/avatars/a.png'],
  ])('refuses %s', (_label, url) => {
    expect(resolve(url)).toBeNull();
  });
});
