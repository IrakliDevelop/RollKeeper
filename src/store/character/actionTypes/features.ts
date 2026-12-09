// Feature, trait, note, proficiency, defense, buff, rest and campaign action
// types of the character store.
import type {
  RichTextContent,
  CharacterBackground,
  TrackableTrait,
  ExtendedFeature,
  ToolProficiency,
  Language,
  TemporaryBuff,
  SheetFavoriteKind,
} from '@/types/character';

export interface CharacterFeatureActions {
  // Rich text content management
  addFeature: (
    feature: Omit<RichTextContent, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateFeature: (id: string, updates: Partial<RichTextContent>) => void;
  deleteFeature: (id: string) => void;
  addTrait: (
    trait: Omit<RichTextContent, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateTrait: (id: string, updates: Partial<RichTextContent>) => void;
  deleteTrait: (id: string) => void;
  addNote: (
    note: Omit<RichTextContent, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateNote: (id: string, updates: Partial<RichTextContent>) => void;
  deleteNote: (id: string) => void;
  reorderNotes: (sourceIndex: number, destinationIndex: number) => void;

  // Trackable trait management
  updateTrackableTrait: (id: string, updates: Partial<TrackableTrait>) => void;
  useTrackableTrait: (id: string) => void;

  // Extended feature management
  addExtendedFeature: (
    feature: Omit<ExtendedFeature, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateExtendedFeature: (
    id: string,
    updates: Partial<ExtendedFeature>
  ) => void;
  deleteExtendedFeature: (id: string) => void;
  useExtendedFeature: (id: string) => void;
  resetExtendedFeatures: (restType: 'short' | 'long') => void;
  reorderExtendedFeatures: (sourceId: string, targetId: string) => void;
  toggleFavoriteFeature: (id: string) => void;
  setSheetFavorite: (
    kind: SheetFavoriteKind,
    id: string,
    pinned: boolean
  ) => void;
  migrateTraitsToExtendedFeatures: () => void;

  // Language management
  addLanguage: (
    language: Omit<Language, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  deleteLanguage: (id: string) => void;

  // Tool proficiency management
  addToolProficiency: (
    tool: Omit<ToolProficiency, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateToolProficiency: (
    id: string,
    updates: Partial<ToolProficiency>
  ) => void;
  deleteToolProficiency: (id: string) => void;

  // Damage immunities / resistances / condition immunities
  addDamageImmunity: (type: string) => void;
  removeDamageImmunity: (type: string) => void;
  addDamageResistance: (type: string) => void;
  removeDamageResistance: (type: string) => void;
  addConditionImmunity: (condition: string) => void;
  removeConditionImmunity: (condition: string) => void;

  // Senses
  addSense: (
    sense: Omit<
      import('@/types/character').CharacterSense,
      'id' | 'createdAt' | 'updatedAt'
    >
  ) => void;
  removeSense: (id: string) => void;

  // Temporary buffs management
  addBuff: (
    buff: Omit<TemporaryBuff, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateBuff: (id: string, updates: Partial<TemporaryBuff>) => void;
  deleteBuff: (id: string) => void;
  toggleBuff: (id: string) => void;
  clearAllBuffs: () => void;

  // Rest management (centralized)
  takeShortRest: () => void; // Resets all short rest abilities, pact magic, reaction
  takeLongRest: () => void; // Resets everything: all abilities, all spell slots, hit dice, HP, etc.

  // Campaign tracking
  updateDaysSpent: (days: number) => void; // Set days spent directly
  incrementDaysSpent: (amount?: number) => void; // Add days (default: 1)
  toggleShareHpWithParty: () => void; // Toggle HP sharing with party members
  setSharePartyView: (enabled: boolean) => void; // Set whether party members can open the read-only sheet view

  updateCharacterBackground: (updates: Partial<CharacterBackground>) => void;
}
