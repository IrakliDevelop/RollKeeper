import { describe, it, expect, beforeEach } from 'vitest';

import { useCharacterStore } from '@/store/characterStore';
import { initCrossTabCharacterSync } from '@/lib/crossTabCharacterSync';
import { characterEnvelopeKey } from '@/lib/characterCanonicalStorage';
import {
  CHARACTER_SCHEMA_VERSION,
  DEFAULT_CHARACTER_STATE,
} from '@/utils/constants';
import type { CharacterState } from '@/types/character';

const baseCharacter = (revision: number, extra: object = {}): CharacterState =>
  ({
    ...DEFAULT_CHARACTER_STATE,
    id: 'sync-char',
    revision,
    ...extra,
  }) as unknown as CharacterState;

const fireEnvelopeEvent = (
  character: CharacterState,
  watermarks: object = {},
  appliedTransferIds?: string[]
) => {
  const key = characterEnvelopeKey(character.id);
  const newValue = JSON.stringify({
    state: {
      character,
      intentWatermarks: watermarks,
      ...(appliedTransferIds ? { appliedTransferIds } : {}),
    },
    version: 0,
  });
  window.dispatchEvent(
    new StorageEvent('storage', { key, newValue, storageArea: localStorage })
  );
};

describe('cross-tab character envelope sync', () => {
  let teardown: () => void;

  beforeEach(() => {
    teardown?.();
    useCharacterStore.getState().loadCharacterState(baseCharacter(5));
    useCharacterStore.setState({ appliedTransferIds: [] });
    teardown = initCrossTabCharacterSync(useCharacterStore);
  });

  it('adopts a strictly newer revision and its watermarks', () => {
    fireEnvelopeEvent(baseCharacter(6, { name: 'newer' }), {
      tabX: { seq: 3, lastSeen: 1 },
    });
    expect(useCharacterStore.getState().character.revision).toBe(6);
    expect(useCharacterStore.getState().intentWatermarks.tabX?.seq).toBe(3);
  });

  it('rejects equal revision without fresher stamps (legacy stamp-less)', () => {
    fireEnvelopeEvent(baseCharacter(5, { name: 'imposter' }));
    expect(useCharacterStore.getState().character.name).not.toBe('imposter');
  });

  it('adopts equal revision with strictly greater stamps (tiebreak)', () => {
    useCharacterStore
      .getState()
      .loadCharacterState(baseCharacter(5, { lastMutatedAt: 100 }));
    fireEnvelopeEvent(
      baseCharacter(5, { name: 'tiebreak-winner', lastMutatedAt: 200 })
    );
    expect(useCharacterStore.getState().character.name).toBe('tiebreak-winner');
  });

  it('ignores a different character id', () => {
    const other = { ...baseCharacter(99), id: 'other-char' };
    fireEnvelopeEvent(other as CharacterState);
    expect(useCharacterStore.getState().character.id).toBe('sync-char');
    expect(useCharacterStore.getState().character.revision).toBe(5);
  });

  it('ignores older revisions', () => {
    fireEnvelopeEvent(baseCharacter(4, { name: 'stale' }));
    expect(useCharacterStore.getState().character.revision).toBe(5);
  });

  describe('schema version stamp', () => {
    const unstamped = (revision: number, extra: object = {}) => {
      const character: Partial<CharacterState> = baseCharacter(revision, extra);
      delete character.schemaVersion;
      return character as CharacterState;
    };

    it('a follower adopting a stamped envelope keeps its version and revision', () => {
      fireEnvelopeEvent(
        baseCharacter(6, { name: 'stamped', schemaVersion: 1 })
      );
      const { character } = useCharacterStore.getState();
      expect(character.name).toBe('stamped');
      expect(character.revision).toBe(6);
      expect(character.schemaVersion).toBe(1);
    });

    it('adopting an unstamped newer envelope stamps it without a bump', () => {
      fireEnvelopeEvent(unstamped(6, { name: 'from an older build' }));
      const { character, hasUnsavedChanges } = useCharacterStore.getState();
      expect(character.name).toBe('from an older build');
      expect(character.revision).toBe(6);
      expect(character.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
      expect(hasUnsavedChanges).toBe(false);
    });

    it('a higher version from a newer build is not lowered', () => {
      fireEnvelopeEvent(baseCharacter(6, { schemaVersion: 999 }));
      expect(useCharacterStore.getState().character.schemaVersion).toBe(999);
    });

    it('an envelope that differs only in the stamp is not fresher', () => {
      fireEnvelopeEvent(unstamped(5, { name: 'unstamped twin' }));
      expect(useCharacterStore.getState().character.name).not.toBe(
        'unstamped twin'
      );
    });

    it('a leader loading an unstamped save keeps its revision', () => {
      useCharacterStore.getState().loadCharacterState(unstamped(9));
      const { character } = useCharacterStore.getState();
      expect(character.revision).toBe(9);
      expect(character.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
    });
  });

  describe('appliedTransferIds propagation (Important #2 follow-through)', () => {
    it('adopts a strictly newer revision and its applied-transfer ledger', () => {
      // This is what closes the gap a reclassified-to-CANONICAL
      // `recordAppliedTransfer` leaves open on its own: a follower tab's
      // own reactive `appliedTransferIds` never updates just because the
      // leader executed the forwarded intent — it converges here.
      // `recordAppliedTransfer` alone never bumps the character's revision
      // (it doesn't touch `character`), so a write it triggers by itself
      // never reaches this listener at all; what actually carries it here
      // is whichever CANONICAL action for the same transfer bumps the
      // revision alongside it (a later `updateCurrency`, for a transfer
      // with a cost — see the implementation comment for why the item-add
      // itself is one write too early).
      fireEnvelopeEvent(baseCharacter(6, { name: 'newer' }), {}, [
        'transfer-1',
        'transfer-2',
      ]);
      expect(useCharacterStore.getState().appliedTransferIds).toEqual([
        'transfer-1',
        'transfer-2',
      ]);
    });

    it('merges the incoming ledger into the local one instead of replacing it (unlike intentWatermarks)', () => {
      // `appliedTransferIds` is a real ledger with actual removals now
      // (`clearAppliedTransfer`), not a monotonically-advancing map — a
      // wholesale replace could drop an id THIS tab still needs (its own
      // stale `pending` batch still holds that transfer) just because the
      // incoming write is behind or already cleared it. Over-retaining an
      // id is always safe; under-retaining re-applies (and, with a cost
      // attached, re-charges) it.
      useCharacterStore.setState({ appliedTransferIds: ['local-only'] });
      fireEnvelopeEvent(baseCharacter(6), {}, ['transfer-1']);
      expect(useCharacterStore.getState().appliedTransferIds).toEqual([
        'transfer-1',
        'local-only',
      ]);
    });

    it('does not touch the ledger when the event is rejected (equal revision, no fresher stamps)', () => {
      useCharacterStore.setState({ appliedTransferIds: ['transfer-1'] });
      fireEnvelopeEvent(baseCharacter(5, { name: 'imposter' }), {}, []);
      expect(useCharacterStore.getState().appliedTransferIds).toEqual([
        'transfer-1',
      ]);
    });

    it('preserves the local ledger when the incoming envelope has no appliedTransferIds key (backward compatibility)', () => {
      // An old envelope with no key defaults to an empty list on the
      // incoming side (`?? []`); merged with the local ledger, that's a
      // no-op, not a wipe — the pre-merge "replace" behavior would have
      // dropped 'transfer-1' here even though nothing said to forget it.
      useCharacterStore.setState({ appliedTransferIds: ['transfer-1'] });
      fireEnvelopeEvent(baseCharacter(6, { name: 'newer' }));
      expect(useCharacterStore.getState().appliedTransferIds).toEqual([
        'transfer-1',
      ]);
    });
  });
});
