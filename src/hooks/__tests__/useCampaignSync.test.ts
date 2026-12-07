import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useCampaignSync } from '@/hooks/useCampaignSync';
import {
  mockFetchResponse,
  mockFetchSequence,
  resetFetch,
} from '@/test/mocks/fetch';
import { createMockPlayerData } from '@/test/helpers';

const { dmStoreHydrated } = vi.hoisted(() => ({
  dmStoreHydrated: { current: true },
}));

vi.mock('@/hooks/useDmStoreHydrated', () => ({
  useDmStoreHydrated: () => dmStoreHydrated.current,
}));

describe('useCampaignSync', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    resetFetch();
    dmStoreHydrated.current = true;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const defaultOptions = {
    code: 'ABC123',
    dmId: 'dm-1',
    campaignName: 'Test Campaign',
    createdAt: '2025-01-01T00:00:00.000Z',
    interval: 10000,
    enabled: true,
  };

  it('starts with loading=true', () => {
    mockFetchResponse(200, { campaign: { name: 'Test' }, players: [] });
    const { result } = renderHook(() => useCampaignSync(defaultOptions));
    expect(result.current.loading).toBe(true);
  });

  it('fetches players and sets loading=false', async () => {
    const player = createMockPlayerData();
    mockFetchResponse(200, {
      campaign: {
        code: 'ABC123',
        name: 'Test Campaign',
        createdAt: '2025-01-01',
      },
      players: [player],
    });

    const { result } = renderHook(() => useCampaignSync(defaultOptions));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.players).toHaveLength(1);
    expect(result.current.campaignName).toBe('Test Campaign');
    expect(result.current.error).toBeNull();
  });

  it('sets campaignName from response', async () => {
    mockFetchResponse(200, {
      campaign: { name: 'Dragon Slayers' },
      players: [],
    });

    const { result } = renderHook(() => useCampaignSync(defaultOptions));

    await waitFor(() => {
      expect(result.current.campaignName).toBe('Dragon Slayers');
    });
  });

  it('auto-restores campaign when campaign is null', async () => {
    const fetchFn = mockFetchSequence([
      { status: 200, body: { campaign: null, players: [] } },
    ]);

    const { result } = renderHook(() => useCampaignSync(defaultOptions));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(fetchFn).toHaveBeenCalledTimes(2);

    const secondCall = (fetchFn as ReturnType<typeof vi.fn>).mock.calls[1];
    expect(secondCall[0]).toBe('/api/campaign/ABC123');
    expect(secondCall[1]?.method).toBe('PUT');

    expect(result.current.campaignName).toBe('Test Campaign');
  });

  it('does not fetch or restore until the DM store has loaded', async () => {
    dmStoreHydrated.current = false;
    const fetchFn = mockFetchSequence([
      { status: 200, body: { campaign: null, players: [] } },
    ]);

    const { rerender } = renderHook(() => useCampaignSync(defaultOptions));
    await new Promise(r => setTimeout(r, 50));

    expect(fetchFn as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();

    dmStoreHydrated.current = true;
    rerender();

    await waitFor(() => {
      expect(fetchFn).toHaveBeenCalledTimes(2);
    });
    const restore = (fetchFn as ReturnType<typeof vi.fn>).mock.calls[1];
    expect(restore[1]?.method).toBe('PUT');
    expect(JSON.parse(restore[1]?.body as string).dmId).toBe('dm-1');
  });

  it('sets error on fetch failure', async () => {
    mockFetchResponse(500, { error: 'Server error' });

    const { result } = renderHook(() => useCampaignSync(defaultOptions));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBeTruthy();
  });

  it('refresh triggers a new fetch', async () => {
    const fetchFn = mockFetchResponse(200, {
      campaign: { name: 'Test' },
      players: [],
    });

    const { result } = renderHook(() => useCampaignSync(defaultOptions));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const callCount = (fetchFn as ReturnType<typeof vi.fn>).mock.calls.length;

    await act(async () => {
      await result.current.refresh();
    });

    expect(
      (fetchFn as ReturnType<typeof vi.fn>).mock.calls.length
    ).toBeGreaterThan(callCount);
  });

  it('does not fetch when enabled is false', async () => {
    const fetchFn = mockFetchResponse(200, {
      campaign: { name: 'Test' },
      players: [],
    });

    renderHook(() => useCampaignSync({ ...defaultOptions, enabled: false }));

    await new Promise(r => setTimeout(r, 50));

    expect(fetchFn as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
  });

  describe('activity-aware polling', () => {
    it('pauses polling when tab becomes hidden', async () => {
      const fetchFn = mockFetchResponse(200, {
        campaign: { name: 'Test' },
        players: [],
      });

      renderHook(() => useCampaignSync(defaultOptions));

      await waitFor(() => {
        expect(fetchFn as ReturnType<typeof vi.fn>).toHaveBeenCalled();
      });

      const callsAfterInit = (fetchFn as ReturnType<typeof vi.fn>).mock.calls
        .length;

      // Simulate tab hidden
      Object.defineProperty(document, 'hidden', {
        value: true,
        writable: true,
      });
      document.dispatchEvent(new Event('visibilitychange'));

      // Advance past several poll intervals
      await act(async () => {
        vi.advanceTimersByTime(30000);
      });

      // No new fetches should have happened
      expect((fetchFn as ReturnType<typeof vi.fn>).mock.calls.length).toBe(
        callsAfterInit
      );

      // Restore
      Object.defineProperty(document, 'hidden', {
        value: false,
        writable: true,
      });
    });

    it('resumes polling with immediate fetch when tab becomes visible', async () => {
      const fetchFn = mockFetchResponse(200, {
        campaign: { name: 'Test' },
        players: [],
      });

      renderHook(() => useCampaignSync(defaultOptions));

      await waitFor(() => {
        expect(fetchFn as ReturnType<typeof vi.fn>).toHaveBeenCalled();
      });

      // Hide tab
      Object.defineProperty(document, 'hidden', {
        value: true,
        writable: true,
      });
      document.dispatchEvent(new Event('visibilitychange'));

      const callsWhilePaused = (fetchFn as ReturnType<typeof vi.fn>).mock.calls
        .length;

      // Show tab again
      Object.defineProperty(document, 'hidden', {
        value: false,
        writable: true,
      });
      document.dispatchEvent(new Event('visibilitychange'));

      // Should trigger an immediate fetch on resume
      await waitFor(() => {
        expect(
          (fetchFn as ReturnType<typeof vi.fn>).mock.calls.length
        ).toBeGreaterThan(callsWhilePaused);
      });
    });

    it('pauses polling after idle timeout', async () => {
      const fetchFn = mockFetchResponse(200, {
        campaign: { name: 'Test' },
        players: [],
      });

      renderHook(() =>
        useCampaignSync({ ...defaultOptions, idleTimeout: 5000 })
      );

      await waitFor(() => {
        expect(fetchFn as ReturnType<typeof vi.fn>).toHaveBeenCalled();
      });

      // Advance past the idle timeout
      await act(async () => {
        vi.advanceTimersByTime(6000);
      });

      const callsAfterIdle = (fetchFn as ReturnType<typeof vi.fn>).mock.calls
        .length;

      // Advance past several poll intervals
      await act(async () => {
        vi.advanceTimersByTime(30000);
      });

      // No new fetches should have happened
      expect((fetchFn as ReturnType<typeof vi.fn>).mock.calls.length).toBe(
        callsAfterIdle
      );
    });

    it('resumes polling on user activity after idle pause', async () => {
      const fetchFn = mockFetchResponse(200, {
        campaign: { name: 'Test' },
        players: [],
      });

      renderHook(() =>
        useCampaignSync({ ...defaultOptions, idleTimeout: 5000 })
      );

      await waitFor(() => {
        expect(fetchFn as ReturnType<typeof vi.fn>).toHaveBeenCalled();
      });

      // Go idle
      await act(async () => {
        vi.advanceTimersByTime(6000);
      });

      const callsAfterIdle = (fetchFn as ReturnType<typeof vi.fn>).mock.calls
        .length;

      // Simulate user activity
      window.dispatchEvent(new Event('mousemove'));

      // Should fetch immediately on resume
      await waitFor(() => {
        expect(
          (fetchFn as ReturnType<typeof vi.fn>).mock.calls.length
        ).toBeGreaterThan(callsAfterIdle);
      });
    });
  });

  describe('restore after the campaign record expired', () => {
    // GET /players keeps reporting the campaign as missing until a PUT
    // succeeds; the PUT answers with `restoreStatus`.
    function mockExpiredCampaign(initialRestoreStatus: number) {
      const server = { restoreStatus: initialRestoreStatus, restored: false };
      const fn = vi.fn((url: string, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          const status = server.restoreStatus;
          if (status === 200) server.restored = true;
          return Promise.resolve({
            ok: status >= 200 && status < 300,
            status,
            json: () => Promise.resolve({}),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              campaign: server.restored ? { name: 'Test Campaign' } : null,
              players: [],
            }),
        });
      });
      global.fetch = fn as unknown as typeof global.fetch;
      return { fn, server };
    }

    function restoreCount(fn: ReturnType<typeof vi.fn>) {
      return fn.mock.calls.filter(([, init]) => init?.method === 'PUT').length;
    }

    async function pollTicks(count: number) {
      for (let i = 0; i < count; i++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(defaultOptions.interval);
        });
      }
    }

    it('stops asking after the server refuses the restore', async () => {
      const { fn } = mockExpiredCampaign(403);
      const { result } = renderHook(() => useCampaignSync(defaultOptions));
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(restoreCount(fn)).toBe(1);

      await pollTicks(3);

      // Polling goes on; the refused restore is not repeated.
      expect(
        fn.mock.calls.filter(([, init]) => init?.method !== 'PUT').length
      ).toBe(4);
      expect(restoreCount(fn)).toBe(1);
      // Same display as before the change: local name, no new error.
      expect(result.current.campaignName).toBe('Test Campaign');
      expect(result.current.error).toBeNull();
    });

    it('asks again when the dmId changes after a refusal', async () => {
      const { fn } = mockExpiredCampaign(403);
      const { result, rerender } = renderHook(
        (props: { dmId: string }) =>
          useCampaignSync({ ...defaultOptions, dmId: props.dmId }),
        { initialProps: { dmId: 'dm-1' } }
      );
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(restoreCount(fn)).toBe(1);

      rerender({ dmId: 'dm-2' });
      await waitFor(() => expect(restoreCount(fn)).toBe(2));
      const last = fn.mock.calls.filter(
        ([, init]) => init?.method === 'PUT'
      )[1];
      expect(JSON.parse(last[1]?.body as string).dmId).toBe('dm-2');
    });

    it('retries a restore that failed with a server error on the next poll', async () => {
      const { fn, server } = mockExpiredCampaign(500);
      const { result } = renderHook(() => useCampaignSync(defaultOptions));
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(restoreCount(fn)).toBe(1);

      await pollTicks(2);
      expect(restoreCount(fn)).toBe(3);

      // The server recovers: one more restore, then the campaign exists.
      server.restoreStatus = 200;
      await pollTicks(1);
      expect(restoreCount(fn)).toBe(4);
      await pollTicks(2);
      expect(restoreCount(fn)).toBe(4);
    });
  });
});
