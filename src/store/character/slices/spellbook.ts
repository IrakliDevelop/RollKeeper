// Spellbook actions of the character store.
import type { CharacterSlice } from '@/store/character/types';

export const createSpellbookSlice: CharacterSlice<
  | 'addSpellToSpellbook'
  | 'removeSpellFromSpellbook'
  | 'toggleSpellFavorite'
  | 'prepareSpell'
  | 'unprepareSpell'
  | 'reorderSpells'
> = (set, get, mutate) => ({
  addSpellToSpellbook: spellId => {
    mutate(character => {
      const isAlreadyKnown = character.spellbook.knownSpells.includes(spellId);
      if (!isAlreadyKnown) {
        return {
          ...character,
          spellbook: {
            ...character.spellbook,
            knownSpells: [...character.spellbook.knownSpells, spellId],
          },
        };
      }
      return character;
    });
  },

  removeSpellFromSpellbook: spellId => {
    mutate(character => ({
      ...character,
      spellbook: {
        ...character.spellbook,
        knownSpells: character.spellbook.knownSpells.filter(
          id => id !== spellId
        ),
        preparedSpells: character.spellbook.preparedSpells.filter(
          id => id !== spellId
        ),
        favoriteSpells: character.spellbook.favoriteSpells.filter(
          id => id !== spellId
        ),
      },
    }));
  },

  toggleSpellFavorite: spellId => {
    mutate(character => {
      const isFavorite = character.spellbook.favoriteSpells.includes(spellId);
      return {
        ...character,
        spellbook: {
          ...character.spellbook,
          favoriteSpells: isFavorite
            ? character.spellbook.favoriteSpells.filter(id => id !== spellId)
            : [...character.spellbook.favoriteSpells, spellId],
        },
      };
    });
  },

  prepareSpell: spellId => {
    mutate(character => {
      const isAlreadyPrepared =
        character.spellbook.preparedSpells.includes(spellId);
      if (!isAlreadyPrepared) {
        return {
          ...character,
          spellbook: {
            ...character.spellbook,
            preparedSpells: [...character.spellbook.preparedSpells, spellId],
          },
        };
      }
      return character;
    });
  },

  unprepareSpell: spellId => {
    mutate(character => ({
      ...character,
      spellbook: {
        ...character.spellbook,
        preparedSpells: character.spellbook.preparedSpells.filter(
          id => id !== spellId
        ),
      },
    }));
  },

  reorderSpells: (sourceIndex: number, destinationIndex: number) => {
    mutate(character => {
      const spells = [...character.spells];
      const [removed] = spells.splice(sourceIndex, 1);
      spells.splice(destinationIndex, 0, removed);

      return {
        ...character,
        spells,
      };
    });
  },
});
