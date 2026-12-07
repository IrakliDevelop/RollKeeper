import type { CharacterState } from './character';

// Player character interface - contains full CharacterState
export interface PlayerCharacter {
  id: string;
  name: string;
  race: string;
  class: string;
  level: number;
  createdAt: Date;
  updatedAt: Date;
  lastPlayed: Date;
  characterData: CharacterState;
  avatar?: string;
  tags: string[];
  isArchived: boolean;
  campaignCode?: string;
  campaignName?: string;
  syncEnabled?: boolean;
  autoSync?: boolean;
  lastSyncedAt?: string;
}
