/**
 * Which stored copy of the character the join request sends to the
 * campaign, and that joining never writes to localStorage.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { JoinCampaignDialog } from './JoinCampaignDialog';
import {
  ENVELOPE_MARK,
  ROSTER_MARK,
  STORED_SCENARIOS,
  arrangeScenario,
  snapshotLocalStorage,
  type StoredScenario,
} from '@/test/storedCharacterFixtures';
import type { CharacterState } from '@/types/character';

const EXPECTED: Record<StoredScenario, { mark: string; revision: number }> = {
  'roster only': { mark: ROSTER_MARK, revision: 3 },
  'envelope fresher': { mark: ENVELOPE_MARK, revision: 4 },
  'envelope staler': { mark: ROSTER_MARK, revision: 3 },
  'legacy slot holds another character': { mark: ROSTER_MARK, revision: 3 },
};

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

interface JoinBody {
  playerId: string;
  playerName: string;
  characterId: string;
  characterName: string;
  characterData: CharacterState;
}

describe('JoinCampaignDialog stored character', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    window.localStorage.clear();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/join')
        ? json({ success: true })
        : json({ campaign: { campaignName: 'Ashes' } })
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it.each(STORED_SCENARIOS)('%s', async scenario => {
    const entry = arrangeScenario('char-1', scenario);
    const onJoin = vi.fn();
    const before = snapshotLocalStorage();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const user = userEvent.setup();
    render(
      <JoinCampaignDialog
        open
        onOpenChange={vi.fn()}
        characters={[entry]}
        onJoin={onJoin}
        preselectedCharacterId="char-1"
      />
    );

    await user.type(
      screen.getByRole('textbox', { name: 'Campaign code' }),
      'abc123'
    );
    await user.click(screen.getByRole('button', { name: 'Join campaign' }));
    await waitFor(() => expect(onJoin).toHaveBeenCalled());

    const joinCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/join')
    )!;
    const body = JSON.parse(joinCall[1].body as string) as JoinBody;
    expect(body.playerId).toBe('char-1');
    expect(body.characterId).toBe('char-1');
    expect(body.characterName).toBe(entry.name);
    expect(body.playerName).toBe(EXPECTED[scenario].mark);
    expect(body.characterData.playerName).toBe(EXPECTED[scenario].mark);
    expect(body.characterData.revision).toBe(EXPECTED[scenario].revision);
    expect(setItem).not.toHaveBeenCalled();
    expect(snapshotLocalStorage()).toEqual(before);
  });
});
