// Language and tool proficiency actions of the character store.
import type { ToolProficiency, Language } from '@/types/character';
import { generateId } from '@/store/character/migrate';
import type { CharacterSlice } from '@/store/character/types';

export const createProficienciesSlice: CharacterSlice<
  | 'addLanguage'
  | 'deleteLanguage'
  | 'addToolProficiency'
  | 'updateToolProficiency'
  | 'deleteToolProficiency'
> = (set, get, mutate) => ({
  // Language management
  addLanguage: (language: Omit<Language, 'id' | 'createdAt' | 'updatedAt'>) => {
    mutate(character => {
      const newLanguage: Language = {
        ...language,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      return {
        ...character,
        languages: [...(character.languages || []), newLanguage],
      };
    });
  },

  deleteLanguage: (id: string) => {
    mutate(character => ({
      ...character,
      languages: (character.languages || []).filter(lang => lang.id !== id),
    }));
  },

  // Tool proficiency management
  addToolProficiency: (
    tool: Omit<ToolProficiency, 'id' | 'createdAt' | 'updatedAt'>
  ) => {
    mutate(character => {
      const newTool: ToolProficiency = {
        ...tool,
        id: generateId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      return {
        ...character,
        toolProficiencies: [...(character.toolProficiencies || []), newTool],
      };
    });
  },

  updateToolProficiency: (id: string, updates: Partial<ToolProficiency>) => {
    mutate(character => ({
      ...character,
      toolProficiencies: (character.toolProficiencies || []).map(tool =>
        tool.id === id
          ? {
              ...tool,
              ...updates,
              updatedAt: new Date().toISOString(),
            }
          : tool
      ),
    }));
  },

  deleteToolProficiency: (id: string) => {
    mutate(character => ({
      ...character,
      toolProficiencies: (character.toolProficiencies || []).filter(
        tool => tool.id !== id
      ),
    }));
  },
});
