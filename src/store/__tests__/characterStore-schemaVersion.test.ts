/**
 * Loading a saved character through the real store must stay invisible to
 * the single-writer protocol: no revision bump, no unsaved-changes flag, no
 * roster write, and exactly the envelope write the load path already made.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { characterEnvelopeKey } from '@/lib/characterCanonicalStorage';
import { useCharacterStore } from '@/store/characterStore';
import { PLAYER_STORAGE_KEY } from '@/utils/constants';
import type { CharacterState } from '@/types/character';

import { currentShape, midEraBard } from './characterStore-migrate.fixtures';

const ENVELOPE_KEY = characterEnvelopeKey('current-1');

function writesTo(spy: ReturnType<typeof vi.spyOn>, key: string): number {
  return spy.mock.calls.filter(call => call[0] === key).length;
}

function storedEnvelopeCharacter(key: string): Record<string, unknown> {
  const raw = window.localStorage.getItem(key);
  return (JSON.parse(raw ?? 'null') as { state: { character: never } }).state
    .character;
}

let setItemSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  window.localStorage.clear();
  setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
});

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('loading a saved character', () => {
  it('keeps the revision, leaves no unsaved changes and writes the envelope once', () => {
    const saved = currentShape() as unknown as CharacterState;
    useCharacterStore.getState().loadCharacterState(saved);

    const state = useCharacterStore.getState();
    expect(state.character.revision).toBe(12);
    expect(state.character.lastMutatedAt).toBe(1_760_000_000_000);
    expect(state.character.lastMutatedBy).toBe('tab-current');
    expect(state.hasUnsavedChanges).toBe(false);
    expect(state.saveStatus).toBe('saved');
    expect(writesTo(setItemSpy, ENVELOPE_KEY)).toBe(1);
    expect(writesTo(setItemSpy, PLAYER_STORAGE_KEY)).toBe(0);
  });

  it('an older save keeps its revision as well', () => {
    const saved = midEraBard() as unknown as CharacterState;
    useCharacterStore.getState().loadCharacterState(saved);

    const state = useCharacterStore.getState();
    expect(state.character.revision).toBe(saved.revision ?? 0);
    expect(state.hasUnsavedChanges).toBe(false);
    expect(writesTo(setItemSpy, PLAYER_STORAGE_KEY)).toBe(0);
  });

  it('the next real edit bumps the revision once and is written to the envelope', () => {
    useCharacterStore
      .getState()
      .loadCharacterState(currentShape() as unknown as CharacterState);
    useCharacterStore.getState().updateCharacter({ name: 'Renamed' });

    expect(useCharacterStore.getState().character.revision).toBe(13);
    const stored = storedEnvelopeCharacter(ENVELOPE_KEY);
    expect(stored.name).toBe('Renamed');
    expect(stored.revision).toBe(13);
  });
});
