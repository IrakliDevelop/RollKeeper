import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDmCalendarSync } from '@/hooks/useDmCalendarSync';
import { useCalendarStore } from '@/store/calendarStore';
import { CALENDAR_PRESETS } from '@/utils/calendarPresets';

function seedCalendar(currentTime: number) {
  useCalendarStore.setState({
    calendars: [
      {
        campaignCode: 'MANUAL',
        config: CALENDAR_PRESETS[0].create(),
        currentTime,
        startTime: 0,
        events: [],
      },
    ],
  });
}

function pushedCalendarBodies() {
  return vi
    .mocked(fetch)
    .mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
}

describe('useDmCalendarSync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    useCalendarStore.setState({ calendars: [] });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pushes the calendar to /shared once on mount', async () => {
    seedCalendar(1);

    renderHook(() => useDmCalendarSync('MANUAL', 'synthetic-dm'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe(
      '/api/campaign/MANUAL/shared'
    );
    const [body] = pushedCalendarBodies();
    expect(body.feature).toBe('calendar');
    expect(body.dmId).toBe('synthetic-dm');
    expect(body.data.currentTime).toBe(1);
  });

  it('pushes a calendar change after the debounce', async () => {
    renderHook(() => useDmCalendarSync('MANUAL', 'synthetic-dm'));

    act(() => seedCalendar(5));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    const [body] = pushedCalendarBodies();
    expect(body.feature).toBe('calendar');
    expect(body.data.currentTime).toBe(5);
  });

  it('still pushes when storage holds a stale cloud authority marker', async () => {
    localStorage.setItem(
      'rollkeeper:calendar-projection-authority:MANUAL',
      JSON.stringify({
        version: 1,
        authority: 'postgres',
        epoch: 1,
        campaignId: 'campaign-MANUAL',
      })
    );
    renderHook(() => useDmCalendarSync('MANUAL', 'synthetic-dm'));

    act(() => seedCalendar(7));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(pushedCalendarBodies()[0].data.currentTime).toBe(7);
  });
});
