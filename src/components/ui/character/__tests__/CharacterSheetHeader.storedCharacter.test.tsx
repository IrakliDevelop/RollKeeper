/**
 * The header's avatar change also writes the character straight to the
 * roster for immediate display. Pins which stored copy of the character
 * that write starts from.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CharacterSheetHeader from '../CharacterSheetHeader';
import { SheetModeProvider, useSheetModeState } from '../SheetMode';
import { usePlayerStore } from '@/store/playerStore';
import {
  ENVELOPE_MARK,
  ROSTER_MARK,
  STORED_SCENARIOS,
  arrangeScenario,
  type StoredScenario,
} from '@/test/storedCharacterFixtures';

vi.mock('@/components/auth/HeaderTrailing', () => ({
  HeaderTrailing: () => null,
}));
vi.mock('../QRShareDialog', () => ({ QRShareDialog: () => null }));
vi.mock('../AvatarUpload', () => ({
  AvatarUpload: ({
    onAvatarChange,
  }: {
    onAvatarChange: (avatar: string | undefined) => void;
  }) => (
    <button type="button" onClick={() => onAvatarChange('new-avatar.png')}>
      change avatar
    </button>
  ),
}));

const EXPECTED: Record<StoredScenario, { mark: string; revision: number }> = {
  'roster only': { mark: ROSTER_MARK, revision: 3 },
  'envelope fresher': { mark: ENVELOPE_MARK, revision: 4 },
  'envelope staler': { mark: ROSTER_MARK, revision: 3 },
  'legacy slot holds another character': { mark: ROSTER_MARK, revision: 3 },
};

function Harness() {
  const mode = useSheetModeState('char-1');
  return (
    <SheetModeProvider value={mode}>
      <CharacterSheetHeader
        characterId="char-1"
        characterName="Brin"
        characterRace="Dwarf"
        characterClass="Fighter 3"
        characterLevel={3}
        characterAlignment=""
        characterCreatureType="Humanoid"
        saveStatus="saved"
        lastSaved={null}
        hasUnsavedChanges={false}
        onManualSave={vi.fn()}
        onExport={vi.fn()}
        onShowResetModal={vi.fn()}
        onUpdateName={vi.fn()}
      />
    </SheetModeProvider>
  );
}

describe('CharacterSheetHeader avatar write stored character', () => {
  afterEach(() => {
    cleanup();
    usePlayerStore.setState({ characters: [], characterTombstones: {} });
    window.localStorage.clear();
  });

  it.each(STORED_SCENARIOS)('%s', scenario => {
    const entry = arrangeScenario('char-1', scenario);
    usePlayerStore.setState({ characters: [entry], characterTombstones: {} });
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'change avatar' }));

    const stored = usePlayerStore.getState().characters[0]!;
    expect(stored.avatar).toBe('new-avatar.png');
    expect(stored.characterData.avatar).toBe('new-avatar.png');
    expect(stored.characterData.playerName).toBe(EXPECTED[scenario].mark);
    expect(stored.characterData.revision).toBe(EXPECTED[scenario].revision);
  });
});
