import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readStoredCharacter } from '../storedCharacter';
import { characterEnvelopeKey } from '../characterCanonicalStorage';
import {
  ENVELOPE_MARK,
  ROSTER_MARK,
  snapshotLocalStorage,
  storedCharacter,
  writeEnvelope,
  writeLegacySlot,
} from '@/test/storedCharacterFixtures';
import type { CharacterState } from '@/types/character';

const roster = (overrides: Partial<CharacterState> = {}) =>
  storedCharacter('char-1', { playerName: ROSTER_MARK, ...overrides });
const envelope = (overrides: Partial<CharacterState> = {}) =>
  storedCharacter('char-1', { playerName: ENVELOPE_MARK, ...overrides });

describe('readStoredCharacter', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('returns the roster blob when there is no envelope', () => {
    const blob = roster({ revision: 3 });
    expect(readStoredCharacter({ id: 'char-1', characterData: blob })).toBe(
      blob
    );
  });

  it('returns the envelope when the entry has no roster blob', () => {
    writeEnvelope(envelope({ revision: 1 }));
    expect(readStoredCharacter({ id: 'char-1' })?.playerName).toBe(
      ENVELOPE_MARK
    );
    expect(
      readStoredCharacter({ id: 'char-1', characterData: null })?.playerName
    ).toBe(ENVELOPE_MARK);
  });

  it('returns null when there is neither', () => {
    expect(readStoredCharacter({ id: 'char-1' })).toBeNull();
  });

  it('returns the envelope when it is fresher', () => {
    writeEnvelope(envelope({ revision: 4 }));
    const read = readStoredCharacter({
      id: 'char-1',
      characterData: roster({ revision: 3 }),
    });
    expect(read.playerName).toBe(ENVELOPE_MARK);
  });

  it('returns the roster blob when it is fresher', () => {
    writeEnvelope(envelope({ revision: 2 }));
    const blob = roster({ revision: 3 });
    expect(readStoredCharacter({ id: 'char-1', characterData: blob })).toBe(
      blob
    );
  });

  it.each([
    [
      'later lastMutatedAt',
      { lastMutatedAt: 200 },
      { lastMutatedAt: 100 },
      ENVELOPE_MARK,
    ],
    [
      'earlier lastMutatedAt',
      { lastMutatedAt: 100 },
      { lastMutatedAt: 200 },
      ROSTER_MARK,
    ],
    [
      'greater lastMutatedBy',
      { lastMutatedAt: 100, lastMutatedBy: 'tab-b' },
      { lastMutatedAt: 100, lastMutatedBy: 'tab-a' },
      ENVELOPE_MARK,
    ],
    [
      'smaller lastMutatedBy',
      { lastMutatedAt: 100, lastMutatedBy: 'tab-a' },
      { lastMutatedAt: 100, lastMutatedBy: 'tab-b' },
      ROSTER_MARK,
    ],
    ['identical stamps (the envelope wins ties)', {}, {}, ENVELOPE_MARK],
  ])(
    'equal revisions, envelope with %s',
    (_label, envelopeStamps, rosterStamps, expected) => {
      writeEnvelope(envelope({ revision: 3, ...envelopeStamps }));
      const read = readStoredCharacter({
        id: 'char-1',
        characterData: roster({ revision: 3, ...rosterStamps }),
      });
      expect(read.playerName).toBe(expected);
    }
  );

  it('ignores an envelope that is not valid JSON', () => {
    window.localStorage.setItem(characterEnvelopeKey('char-1'), '{not json');
    const blob = roster({ revision: 3 });
    expect(readStoredCharacter({ id: 'char-1', characterData: blob })).toBe(
      blob
    );
    expect(readStoredCharacter({ id: 'char-1' })).toBeNull();
  });

  it('ignores an envelope without a character', () => {
    window.localStorage.setItem(
      characterEnvelopeKey('char-1'),
      JSON.stringify({ state: {}, version: 0 })
    );
    const blob = roster({ revision: 3 });
    expect(readStoredCharacter({ id: 'char-1', characterData: blob })).toBe(
      blob
    );
  });

  it('ignores the legacy slot when it holds another character', () => {
    writeLegacySlot(storedCharacter('char-2', { revision: 9 }));
    const blob = roster({ revision: 3 });
    expect(readStoredCharacter({ id: 'char-1', characterData: blob })).toBe(
      blob
    );
    expect(readStoredCharacter({ id: 'char-1' })).toBeNull();
  });

  it('reads the legacy slot when it holds this character', () => {
    writeLegacySlot(envelope({ revision: 4 }));
    const read = readStoredCharacter({
      id: 'char-1',
      characterData: roster({ revision: 3 }),
    });
    expect(read.playerName).toBe(ENVELOPE_MARK);
  });

  it('prefers the per-character envelope over the legacy slot', () => {
    writeLegacySlot(envelope({ revision: 9, playerName: 'from-legacy' }));
    writeEnvelope(envelope({ revision: 4 }));
    expect(readStoredCharacter({ id: 'char-1' })?.playerName).toBe(
      ENVELOPE_MARK
    );
  });

  it('ignores an envelope whose character has another id', () => {
    // The app never writes this; a per-character key holding another
    // character is treated as absent, exactly as the sheet load does.
    window.localStorage.setItem(
      characterEnvelopeKey('char-1'),
      JSON.stringify({
        state: { character: storedCharacter('char-2', { revision: 4 }) },
        version: 0,
      })
    );
    const read = readStoredCharacter({
      id: 'char-1',
      characterData: roster({ revision: 3 }),
    });
    expect(read.id).toBe('char-1');
    expect(read.revision).toBe(3);
  });

  it('looks the envelope up by the blob id, then the entry id', () => {
    writeEnvelope(envelope({ revision: 4 }));
    const read = readStoredCharacter({
      id: 'roster-entry-id',
      characterData: roster({ revision: 3 }),
    });
    expect(read.playerName).toBe(ENVELOPE_MARK);
    expect(readStoredCharacter({ id: 'char-1' })?.playerName).toBe(
      ENVELOPE_MARK
    );
  });

  it('returns the roster blob during server rendering', () => {
    writeEnvelope(envelope({ revision: 4 }));
    vi.stubGlobal('window', undefined);
    const blob = roster({ revision: 3 });
    expect(readStoredCharacter({ id: 'char-1', characterData: blob })).toBe(
      blob
    );
    expect(readStoredCharacter({ id: 'char-1' })).toBeNull();
  });

  it('never writes to storage', () => {
    writeEnvelope(envelope({ revision: 4 }));
    writeLegacySlot(storedCharacter('char-2'));
    const before = snapshotLocalStorage();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');

    readStoredCharacter({ id: 'char-1', characterData: roster() });
    readStoredCharacter({ id: 'char-1' });
    readStoredCharacter({ id: 'char-2' });

    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
    expect(snapshotLocalStorage()).toEqual(before);
  });
});
