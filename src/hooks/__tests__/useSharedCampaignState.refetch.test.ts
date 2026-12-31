import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSharedCampaignState } from '@/hooks/useSharedCampaignState';

const EMPTY_STATE = {
  calendar: null,
  messages: [],
  dmEffects: [],
  customCounter: null,
  transfers: [],
  initiative: null,
  battleMap: null,
};

describe('useSharedCampaignState.refetchNow', () => {
  let fetchMock: ReturnType<typeof vi.fn<() => Promise<Response>>>;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn(async () => new Response(JSON.stringify(EMPTY_STATE)));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('fetches immediately and catches the final turn of a burst before the next poll', async () => {
    const { result, unmount } = renderHook(() =>
      useSharedCampaignState('CAMP1', 'player-1')
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    fetchMock.mockClear();

    await act(async () => {
      result.current.refetchNow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(30);
      fetchMock.mockImplementation(async () =>
        Response.json({
          ...EMPTY_STATE,
          initiative: { isActive: true, currentEntityId: 'guard-2' },
        })
      );
      result.current.refetchNow();
      result.current.refetchNow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.sharedState?.initiative?.currentEntityId).toBe(
      'guard-2'
    );
    unmount();
  });

  it('cancels queued refreshes and resets the cooldown on player change and unmount', async () => {
    const { result, rerender, unmount } = renderHook(
      player => useSharedCampaignState('CAMP1', player),
      { initialProps: 'player-1' }
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    act(() => {
      result.current.refetchNow();
      result.current.refetchNow();
    });
    rerender('player-2');
    fetchMock.mockClear();
    await act(() => vi.advanceTimersByTimeAsync(50));
    act(() => {
      result.current.refetchNow();
      result.current.refetchNow();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(250));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    act(() => {
      result.current.refetchNow();
      result.current.refetchNow();
    });
    unmount();
    fetchMock.mockClear();
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
