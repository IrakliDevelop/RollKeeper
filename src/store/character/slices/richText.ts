// Rich text content actions (features, traits, notes) of the character store.
import type { RichTextContent } from '@/types/character';
import { generateId } from '@/store/character/migrate';
import type { CharacterSlice } from '@/store/character/types';

const createFeaturesAndTraitsSlice: CharacterSlice<
  | 'addFeature'
  | 'updateFeature'
  | 'deleteFeature'
  | 'addTrait'
  | 'updateTrait'
  | 'deleteTrait'
> = (set, get, mutate) => ({
  addFeature: feature => {
    mutate(character => {
      const newFeature: RichTextContent = {
        ...feature,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      return {
        ...character,
        features: [...character.features, newFeature],
      };
    });
  },

  updateFeature: (id, updates) => {
    mutate(character => ({
      ...character,
      features: character.features.map(feature =>
        feature.id === id
          ? {
              ...feature,
              ...updates,
              updatedAt: new Date().toISOString(),
            }
          : feature
      ),
    }));
  },

  deleteFeature: id => {
    mutate(character => ({
      ...character,
      features: character.features.filter(feature => feature.id !== id),
    }));
  },

  addTrait: trait => {
    mutate(character => {
      const newTrait: RichTextContent = {
        ...trait,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      return {
        ...character,
        traits: [...character.traits, newTrait],
      };
    });
  },

  updateTrait: (id, updates) => {
    mutate(character => ({
      ...character,
      traits: character.traits.map(trait =>
        trait.id === id
          ? {
              ...trait,
              ...updates,
              updatedAt: new Date().toISOString(),
            }
          : trait
      ),
    }));
  },

  deleteTrait: id => {
    mutate(character => ({
      ...character,
      traits: character.traits.filter(trait => trait.id !== id),
    }));
  },
});

const createNotesSlice: CharacterSlice<
  'addNote' | 'updateNote' | 'deleteNote' | 'reorderNotes'
> = (set, get, mutate) => ({
  addNote: (note: Omit<RichTextContent, 'id' | 'createdAt' | 'updatedAt'>) => {
    mutate(character => {
      const newNote: RichTextContent = {
        ...note,
        id: generateId(),
        order: character.notes.length, // Set order to the end
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      return {
        ...character,
        notes: [...character.notes, newNote],
      };
    });
  },

  updateNote: (id: string, updates: Partial<RichTextContent>) => {
    mutate(character => ({
      ...character,
      notes: character.notes.map(note =>
        note.id === id
          ? { ...note, ...updates, updatedAt: new Date().toISOString() }
          : note
      ),
    }));
  },

  deleteNote: (id: string) => {
    mutate(character => ({
      ...character,
      notes: character.notes.filter(note => note.id !== id),
    }));
  },

  reorderNotes: (sourceIndex: number, destinationIndex: number) => {
    mutate(character => {
      const notes = [...character.notes];
      const [removed] = notes.splice(sourceIndex, 1);
      notes.splice(destinationIndex, 0, removed);

      // Update order property
      const updatedNotes = notes.map((note, index) => ({
        ...note,
        order: index,
        updatedAt: new Date().toISOString(),
      }));

      return {
        ...character,
        notes: updatedNotes,
      };
    });
  },
});

type RichTextSlice = CharacterSlice<
  | 'addFeature'
  | 'updateFeature'
  | 'deleteFeature'
  | 'addTrait'
  | 'updateTrait'
  | 'deleteTrait'
  | 'addNote'
  | 'updateNote'
  | 'deleteNote'
  | 'reorderNotes'
>;

export const createRichTextSlice: RichTextSlice = (set, get, mutate) => ({
  ...createFeaturesAndTraitsSlice(set, get, mutate),
  ...createNotesSlice(set, get, mutate),
});
