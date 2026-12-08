/**
 * The campaign polling hooks can have two polls in flight at once (an
 * interval tick plus a visibility resume or relay poke). A slow older poll
 * must not overwrite the state a newer poll already applied, and a poll still
 * in flight is aborted when the hook unmounts or the campaign changes. Only
 * `fetch` and the clock are faked here.
 */
import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterEach,
  vi,
} from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useCampaignSync } from '@/hooks/useCampaignSync';
import { useLocationSync } from '@/hooks/useLocationSync';
import { usePartySync } from '@/hooks/usePartySync';
import { useSharedCampaignState } from '@/hooks/useSharedCampaignState';
import { useDmStore } from '@/store/dmStore';

interface PendingFetch {
  url: string;
  signal: AbortSignal | undefined;
  respond: (body: unknown) => Promise<void>;
}

/** Every fetch stays pending until the test responds to it. */
function installDeferredFetch(): PendingFetch[] {
  const pending: PendingFetch[] = [];
  global.fetch = vi.fn(
    (input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const signal = init?.signal ?? undefined;
        signal?.addEventListener('abort', () =>
          reject(new DOMException('The operation was aborted.', 'AbortError'))
        );
        pending.push({
          url: String(input),
          signal,
          respond: async body => {
            await act(async () => {
              resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve(body),
              } as Response);
            });
          },
        });
      })
  ) as typeof global.fetch;
  return pending;
}

async function tick(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

let pending: PendingFetch[];
let consoleError: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  await useDmStore.persist.rehydrate();
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  Object.defineProperty(document, 'hidden', { value: false, writable: true });
  pending = installDeferredFetch();
  consoleError = vi.spyOn(console, 'error');
});

afterEach(() => {
  expect(consoleError).not.toHaveBeenCalled();
  consoleError.mockRestore();
  vi.useRealTimers();
});

describe('useCampaignSync', () => {
  const options = {
    code: 'ABC123',
    dmId: 'dm-1',
    campaignName: 'Test Campaign',
    createdAt: '2025-01-01T00:00:00.000Z',
    interval: 10000,
  };
  const body = (name: string) => ({ campaign: { name }, players: [] });

  it('keeps the newer poll when an older one resolves last', async () => {
    const { result } = renderHook(() => useCampaignSync(options));
    await waitFor(() => expect(pending).toHaveLength(1));
    await tick(options.interval);
    expect(pending).toHaveLength(2);

    await pending[1].respond(body('Newer'));
    expect(result.current.campaignName).toBe('Newer');
    await pending[0].respond(body('Older'));
    expect(result.current.campaignName).toBe('Newer');
  });

  it('aborts the poll in flight when the campaign code changes', async () => {
    const { result, rerender } = renderHook(props => useCampaignSync(props), {
      initialProps: options,
    });
    await waitFor(() => expect(pending).toHaveLength(1));

    rerender({ ...options, code: 'XYZ789' });
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].signal?.aborted).toBe(true);
    await pending[1].respond(body('Second'));

    expect(result.current.campaignName).toBe('Second');
    expect(result.current.error).toBeNull();
  });

  it('aborts the poll in flight on unmount', async () => {
    const { unmount } = renderHook(() => useCampaignSync(options));
    await waitFor(() => expect(pending).toHaveLength(1));
    unmount();
    expect(pending[0].signal?.aborted).toBe(true);
  });
});

describe('usePartySync', () => {
  const options = {
    campaignCode: 'ABC123',
    currentCharacterId: 'char-self',
    interval: 10000,
  };
  const body = (current: number) => ({
    members: [
      {
        characterId: 'char-other',
        characterName: 'Gandalf',
        playerName: 'Player One',
        className: 'Wizard',
        level: 10,
        armorClass: 13,
        hitPoints: { current, max: 80, temporary: 0 },
        lastSynced: '2025-01-01T00:00:00.000Z',
      },
    ],
  });

  it('keeps the newer poll when an older one resolves last', async () => {
    const { result } = renderHook(() => usePartySync(options));
    await waitFor(() => expect(pending).toHaveLength(1));
    await tick(options.interval);
    expect(pending).toHaveLength(2);

    await pending[1].respond(body(20));
    expect(result.current.partyMembers[0]?.hitPoints?.current).toBe(20);
    await pending[0].respond(body(60));
    expect(result.current.partyMembers[0]?.hitPoints?.current).toBe(20);
  });

  it('aborts the poll in flight when the campaign code changes', async () => {
    const { rerender } = renderHook(props => usePartySync(props), {
      initialProps: options,
    });
    await waitFor(() => expect(pending).toHaveLength(1));
    rerender({ ...options, campaignCode: 'XYZ789' });
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].signal?.aborted).toBe(true);
  });

  it('aborts the poll in flight on unmount', async () => {
    const { unmount } = renderHook(() => usePartySync(options));
    await waitFor(() => expect(pending).toHaveLength(1));
    unmount();
    expect(pending[0].signal?.aborted).toBe(true);
  });
});

describe('useSharedCampaignState', () => {
  const body = (message: string) => ({
    messages: [{ id: message }],
    transfers: [],
  });

  it('keeps the newer poll when an older one resolves last', async () => {
    const { result } = renderHook(() =>
      useSharedCampaignState('ABC123', 'player-1')
    );
    await waitFor(() => expect(pending).toHaveLength(1));
    await tick(15000);
    expect(pending).toHaveLength(2);

    await pending[1].respond(body('newer'));
    expect(result.current.sharedState?.messages[0]?.id).toBe('newer');
    await pending[0].respond(body('older'));
    expect(result.current.sharedState?.messages[0]?.id).toBe('newer');
  });

  it('aborts the poll in flight when the campaign code changes', async () => {
    const { result, rerender } = renderHook(
      ({ code }) => useSharedCampaignState(code, 'player-1'),
      { initialProps: { code: 'ABC123' } }
    );
    await waitFor(() => expect(pending).toHaveLength(1));

    rerender({ code: 'XYZ789' });
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].signal?.aborted).toBe(true);
    // The aborted poll must not end the new campaign's loading state.
    expect(result.current.loading).toBe(true);
    await pending[1].respond(body('second'));

    expect(result.current.sharedState?.messages[0]?.id).toBe('second');
    expect(result.current.error).toBeNull();
  });

  it('aborts the poll in flight on unmount', async () => {
    const { unmount } = renderHook(() =>
      useSharedCampaignState('ABC123', 'player-1')
    );
    await waitFor(() => expect(pending).toHaveLength(1));
    unmount();
    expect(pending[0].signal?.aborted).toBe(true);
  });
});

describe('useLocationSync', () => {
  const body = (name: string) => ({
    locations: [{ id: 'loc-1', name, updatedAt: name }],
  });

  it('keeps the newer poll when an older one resolves last', async () => {
    const { result } = renderHook(() => useLocationSync('ABC123'));
    await waitFor(() => expect(pending).toHaveLength(1));
    await tick(20_000);
    expect(pending).toHaveLength(2);

    await pending[1].respond(body('Newer'));
    expect(result.current.locations[0]?.name).toBe('Newer');
    await pending[0].respond(body('Older'));
    expect(result.current.locations[0]?.name).toBe('Newer');
  });

  it('aborts the poll in flight when the campaign code changes', async () => {
    const { rerender } = renderHook(({ code }) => useLocationSync(code), {
      initialProps: { code: 'ABC123' },
    });
    await waitFor(() => expect(pending).toHaveLength(1));
    rerender({ code: 'XYZ789' });
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0].signal?.aborted).toBe(true);
  });

  it('aborts the poll in flight on unmount', async () => {
    const { unmount } = renderHook(() => useLocationSync('ABC123'));
    await waitFor(() => expect(pending).toHaveLength(1));
    unmount();
    expect(pending[0].signal?.aborted).toBe(true);
  });
});
