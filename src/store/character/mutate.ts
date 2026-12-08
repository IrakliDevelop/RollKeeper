// The character store's `mutate`: the one place that marks a character edit
// as unsaved. Built from the store's wrapped `set` (withCanonicalMutation), so
// a changed character still gets its revision bump and lastMutated stamps.
import type { CharacterState } from '@/types/character';
import type { CharacterStore } from '@/store/character/types';
import {
  withCanonicalMutation,
  type CharacterStoreCreator,
} from '@/store/character/middleware';

export type CharacterStoreSet = Parameters<CharacterStoreCreator>[0];
export type CharacterStoreGet = Parameters<CharacterStoreCreator>[1];

type CharacterRecipe = (
  character: CharacterState,
  state: CharacterStore
) => CharacterState;

export type Mutate = (recipe: CharacterRecipe) => void;

// `recipe` returns the next character. Returning the same object is a no-op:
// the state is left as is, so no revision bump, no flags, no listener call.
export function createMutate(set: CharacterStoreSet): Mutate {
  return recipe => {
    set(state => {
      const next = recipe(state.character, state);
      if (next === state.character) return state;
      return { character: next, hasUnsavedChanges: true, saveStatus: 'saving' };
    });
  };
}

// withCanonicalMutation that also hands the creator a `mutate` built from the
// wrapped `set`. One call, so the store's action object keeps its indentation.
export function withCanonicalMutate(
  creator: (
    set: CharacterStoreSet,
    get: CharacterStoreGet,
    mutate: Mutate
  ) => CharacterStore
): CharacterStoreCreator {
  return withCanonicalMutation((set, get) =>
    creator(set, get, createMutate(set))
  );
}
