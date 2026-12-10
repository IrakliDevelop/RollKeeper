// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { ensureCharacterEnvelopes } from '@/lib/characterEnvelopeBackfill';
import { makeCharacter } from '@/utils/__tests__/test-utils';

describe('ensureCharacterEnvelopes on the server', () => {
  it('does nothing', async () => {
    let ran = false;
    const result = await ensureCharacterEnvelopes(
      [{ id: 'char-a', characterData: makeCharacter({ id: 'char-a' }) }],
      {
        runExclusive: async () => {
          ran = true;
          return true;
        },
      }
    );

    expect(ran).toBe(false);
    expect(result.seeded).toEqual([]);
    expect(result.present).toBe(0);
  });
});
