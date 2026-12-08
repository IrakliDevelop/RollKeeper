import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { useDmCounterSync } from '@/hooks/useDmCounterSync';
import { useDmStore } from '@/store/dmStore';

// A fresh counters object each call: the hook re-runs on a new
// playerCounters identity, which is how a store update re-triggers it.
function seedCampaign(counters: Record<string, number> = { 'p-1': 2 }) {
  useDmStore.setState({
    campaigns: [
      {
        code: 'ABC',
        name: 'Test',
        createdAt: new Date().toISOString(),
        customCounterLabel: 'Luck',
        playerCounters: { ...counters },
      },
    ],
  });
}

function mockFetchStatus(status: number) {
  return vi.spyOn(global, 'fetch').mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
  } as Response);
}

describe('useDmCounterSync', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers();
    seedCampaign();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('pushes the label and counters to /shared', async () => {
    const fetchMock = mockFetchStatus(200);

    renderHook(() => useDmCounterSync('ABC', 'dm-1'));
    await vi.advanceTimersByTimeAsync(600);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/campaign/ABC/shared');
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.feature).toBe('counters');
    expect(body.dmId).toBe('dm-1');
    expect(body.data.label).toBe('Luck');
    expect(body.data.counters).toEqual({ 'p-1': 2 });
  });

  it('does not re-push the same counters after a delivered push', async () => {
    const fetchMock = mockFetchStatus(200);

    const { rerender } = renderHook(() => useDmCounterSync('ABC', 'dm-1'));
    await vi.advanceTimersByTimeAsync(600);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    seedCampaign();
    rerender();
    await vi.advanceTimersByTimeAsync(600);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('re-sends the same counters on the next store update after the server refused the push', async () => {
    const fetchMock = mockFetchStatus(500);

    const { rerender } = renderHook(() => useDmCounterSync('ABC', 'dm-1'));
    await vi.advanceTimersByTimeAsync(600);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Server recovers; same counters, new object identity.
    fetchMock.mockResolvedValue({ ok: true, status: 200 } as Response);
    seedCampaign();
    rerender();
    await vi.advanceTimersByTimeAsync(600);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Now delivered: a further identical update sends nothing.
    seedCampaign();
    rerender();
    await vi.advanceTimersByTimeAsync(600);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sends at most one request per store update while the server keeps refusing', async () => {
    const fetchMock = mockFetchStatus(403);

    const { rerender } = renderHook(() => useDmCounterSync('ABC', 'dm-1'));
    await vi.advanceTimersByTimeAsync(600);
    // No store change: time passing alone never re-sends.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 3; i++) {
      seedCampaign();
      rerender();
      await vi.advanceTimersByTimeAsync(10_000);
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('still pushes when storage holds a stale cloud authority marker', async () => {
    localStorage.setItem(
      'rollkeeper:campaign-settings-projection-authority:ABC',
      JSON.stringify({
        version: 1,
        authority: 'postgres',
        epoch: 1,
        campaignId: 'campaign-ABC',
      })
    );
    const fetchMock = mockFetchStatus(200);

    try {
      renderHook(() => useDmCounterSync('ABC', 'dm-1'));
      await vi.advanceTimersByTimeAsync(600);

      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      localStorage.clear();
    }
  });
});
