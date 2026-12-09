// Save, reset, export and auto-save status actions of the character store.
import { DEFAULT_CHARACTER_STATE, APP_VERSION } from '@/utils/constants';
import type { CharacterSlice } from '@/store/character/types';

export const createPersistenceSlice: CharacterSlice<
  | 'saveCharacter'
  | 'resetCharacter'
  | 'exportCharacter'
  | 'setSaveStatus'
  | 'markSaved'
> = (set, get) => ({
  saveCharacter: () => {
    try {
      // Save to localStorage (handled by persist middleware)
      set({
        saveStatus: 'saved',
        lastSaved: new Date(),
        hasUnsavedChanges: false,
      });
    } catch (error) {
      console.error('Failed to save character:', error);
      set({ saveStatus: 'error' });
    }
  },

  // Clears the sheet in place. Keeps the id (roster entry, URL,
  // envelope key, campaign playerId) and passes the current revision
  // through so withCanonicalMutation bumps it: every revision-gated
  // reader (roster write-back, load arbitration, other tabs, campaign
  // sync) then accepts the reset as newer. The DM XP award ledger is
  // dedup state, not sheet content, so awards never apply twice.
  resetCharacter: () => {
    const { id, revision, appliedDmXpAwardIds } = get().character;
    set({
      character: {
        ...DEFAULT_CHARACTER_STATE,
        id,
        revision,
        appliedDmXpAwardIds,
      },
      saveStatus: 'saved',
      lastSaved: new Date(),
      hasUnsavedChanges: false,
    });
  },

  exportCharacter: () => {
    const state = get();
    return {
      version: APP_VERSION,
      exportDate: new Date().toISOString(),
      character: state.character,
    };
  },

  // Auto-save control
  setSaveStatus: status => {
    set({ saveStatus: status });
  },

  markSaved: () => {
    set({
      saveStatus: 'saved',
      lastSaved: new Date(),
      hasUnsavedChanges: false,
    });
  },
});
