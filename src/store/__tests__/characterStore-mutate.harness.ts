// Shared table runner for the characterStore `mutate` characterization tests.
// Each case loads a character, runs one action and pins the store-level
// contract: flags, revision bump, which character fields changed, and that no
// other store field moved. No-op cases pin that the state object is untouched.
import { describe, it, expect } from 'vitest';

import { useCharacterStore, type CharacterStore } from '@/store/characterStore';
import { TAB_ID } from '@/lib/tabIdentity';
import type { CharacterState } from '@/types/character';

export const BASE_REVISION = 10;

// Written by withCanonicalMutation on every change, not by the action.
const STAMPS = new Set<string>(['revision', 'lastMutatedAt', 'lastMutatedBy']);
// The fields a character edit is allowed to write at the store level.
const SAVE_FIELDS = new Set<string>([
  'character',
  'hasUnsavedChanges',
  'saveStatus',
]);

export type ChangingCase = {
  name: string;
  base?: () => CharacterState;
  run: (store: CharacterStore) => void;
  // Character fields whose value is a new reference after the action.
  touched: Array<keyof CharacterState>;
  check: (character: CharacterState, before: CharacterState) => void;
};

export type NoOpCase = {
  name: string;
  base?: () => CharacterState;
  run: (store: CharacterStore) => void;
};

function load(character: CharacterState) {
  window.localStorage.clear();
  useCharacterStore
    .getState()
    .loadCharacterState({ ...character, revision: BASE_REVISION });
  useCharacterStore.setState({ intentWatermarks: {} });
}

function changedCharacterKeys(
  before: CharacterState,
  after: CharacterState
): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys]
    .filter(key => !STAMPS.has(key))
    .filter(
      key =>
        (before as unknown as Record<string, unknown>)[key] !==
        (after as unknown as Record<string, unknown>)[key]
    )
    .sort();
}

export function describeMutateActions(
  title: string,
  baseCharacter: () => CharacterState,
  changing: ChangingCase[],
  noOps: NoOpCase[]
) {
  describe(title, () => {
    it.each(changing.map(c => [c.name, c] as const))(
      '%s sets both flags, bumps revision by 1 and writes only its fields',
      (_name, c) => {
        load((c.base ?? baseCharacter)());
        const before = useCharacterStore.getState();
        expect(before.hasUnsavedChanges).toBe(false);
        expect(before.saveStatus).toBe('saved');
        expect(before.character.revision).toBe(BASE_REVISION);

        c.run(before);
        const after = useCharacterStore.getState();

        expect(after.hasUnsavedChanges).toBe(true);
        expect(after.saveStatus).toBe('saving');
        expect(after.character.revision).toBe(BASE_REVISION + 1);
        expect(after.character.lastMutatedBy).toBe(TAB_ID);
        for (const key of Object.keys(before) as Array<keyof CharacterStore>) {
          if (SAVE_FIELDS.has(key)) continue;
          expect(after[key], `store field ${key}`).toBe(before[key]);
        }
        expect(changedCharacterKeys(before.character, after.character)).toEqual(
          [...c.touched].sort()
        );
        c.check(after.character, before.character);
      }
    );

    if (noOps.length === 0) return;
    it.each(noOps.map(c => [c.name, c] as const))(
      '%s is a no-op',
      (_name, c) => {
        load((c.base ?? baseCharacter)());
        const before = useCharacterStore.getState();
        let calls = 0;
        const unsubscribe = useCharacterStore.subscribe(() => {
          calls += 1;
        });
        c.run(before);
        unsubscribe();
        const after = useCharacterStore.getState();
        expect(calls).toBe(0);
        expect(after).toBe(before);
        expect(after.character.revision).toBe(BASE_REVISION);
        expect(after.hasUnsavedChanges).toBe(false);
        expect(after.saveStatus).toBe('saved');
      }
    );
  });
}
