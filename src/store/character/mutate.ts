// The character store's `mutate`: the one place that marks a character edit
// as unsaved. Built from the store's wrapped `set` (withCanonicalMutation), so
// a changed character still gets its revision bump and lastMutated stamps.
import type { CharacterState } from '@/types/character';
import type { CharacterStore } from '@/store/characterStore';
import type { CharacterStoreCreator } from '@/store/character/middleware';

type CharacterStoreSet = Parameters<CharacterStoreCreator>[0];

type CharacterRecipe = (
  character: CharacterState,
  state: CharacterStore
) => CharacterState;

// `recipe` returns the next character. Returning the same object is a no-op:
// the state is left as is, so no revision bump, no flags, no listener call.
export function createMutate(set: CharacterStoreSet) {
  return (recipe: CharacterRecipe): void => {
    set(state => {
      const next = recipe(state.character, state);
      if (next === state.character) return state;
      return { character: next, hasUnsavedChanges: true, saveStatus: 'saving' };
    });
  };
}
