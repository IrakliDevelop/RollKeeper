/**
 * Loading a saved character through the real store must stay invisible to
 * the single-writer protocol: no revision bump, no unsaved-changes flag, no
 * roster write, and exactly the envelope write the load path already made.
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';

import { characterEnvelopeKey } from '@/lib/characterCanonicalStorage';
import { useCharacterStore } from '@/store/characterStore';
import { usePlayerStore } from '@/store/playerStore';
import {
  APP_VERSION,
  CHARACTER_SCHEMA_VERSION,
  PLAYER_STORAGE_KEY,
} from '@/utils/constants';
import type { CharacterState } from '@/types/character';

import { currentShape, midEraBard } from './characterStore-migrate.fixtures';

const ENVELOPE_KEY = characterEnvelopeKey('current-1');

type SetItemSpy = MockInstance<Storage['setItem']>;

function writesTo(spy: SetItemSpy, key: string): number {
  return spy.mock.calls.filter(call => call[0] === key).length;
}

function storedEnvelopeCharacter(key: string): Record<string, unknown> {
  const raw = window.localStorage.getItem(key);
  return (JSON.parse(raw ?? 'null') as { state: { character: never } }).state
    .character;
}

let setItemSpy: SetItemSpy;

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
    // The save had no version; the loaded character carries the current one.
    expect('schemaVersion' in saved).toBe(false);
    expect(state.character.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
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
    expect(stored.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
  });

  it('a save from a newer build keeps its higher version through load and edit', () => {
    const saved = {
      ...currentShape(),
      schemaVersion: 999,
    } as unknown as CharacterState;
    useCharacterStore.getState().loadCharacterState(saved);
    expect(useCharacterStore.getState().character.schemaVersion).toBe(999);
    expect(useCharacterStore.getState().character.revision).toBe(12);

    useCharacterStore.getState().updateCharacter({ name: 'Renamed' });
    expect(storedEnvelopeCharacter(ENVELOPE_KEY).schemaVersion).toBe(999);
  });
});

describe('creating, resetting, importing and exporting', () => {
  it('reset gives a blank sheet at the current version, as one real edit', () => {
    useCharacterStore.getState().loadCharacterState({
      ...currentShape(),
      schemaVersion: 999,
    } as unknown as CharacterState);
    useCharacterStore.getState().resetCharacter();

    const { character } = useCharacterStore.getState();
    expect(character.id).toBe('current-1');
    expect(character.revision).toBe(13);
    expect(character.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
    expect(storedEnvelopeCharacter(ENVELOPE_KEY).schemaVersion).toBe(
      CHARACTER_SCHEMA_VERSION
    );
  });

  it('a new roster character starts at the current version', () => {
    const id = usePlayerStore.getState().createCharacter('Fresh');
    const created = usePlayerStore.getState().getCharacterById(id);
    expect(created?.characterData.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
  });

  it('an imported file without a version is stamped when the sheet loads it', () => {
    const file = {
      version: APP_VERSION,
      exportDate: '2026-01-01T00:00:00.000Z',
      character: currentShape() as unknown as CharacterState,
    };
    const id = usePlayerStore.getState().importCharacter(file);
    const entry = usePlayerStore.getState().getCharacterById(id)!;
    // The roster keeps the file's character as it was.
    expect('schemaVersion' in entry.characterData).toBe(false);

    useCharacterStore.getState().loadCharacterState(entry.characterData);
    const { character, hasUnsavedChanges } = useCharacterStore.getState();
    expect(character.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
    expect(character.revision).toBe(entry.characterData.revision);
    expect(hasUnsavedChanges).toBe(false);
  });

  it('export keeps its app-version wrapper; the character carries its own version', () => {
    useCharacterStore
      .getState()
      .loadCharacterState(currentShape() as unknown as CharacterState);
    const exported = useCharacterStore.getState().exportCharacter();
    expect(exported.version).toBe(APP_VERSION);
    expect(exported.character.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
  });
});
