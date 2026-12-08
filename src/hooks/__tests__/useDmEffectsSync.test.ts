import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { buildDmEffects, useDmEffectsSync } from '@/hooks/useDmEffectsSync';
import { createMockEncounterEntity } from '@/test/helpers';

const NOW = '2026-09-19T10:00:00.000Z';

describe('buildDmEffects', () => {
  it('adds DM-source conditions with description and a validated icon', () => {
    const effects = buildDmEffects(
      createMockEncounterEntity({
        type: 'player',
        conditions: [
          {
            id: 'c1',
            name: 'Cursed Blood',
            description: 'Lose 1d4 HP at the start of each turn.',
            icon: 'droplet',
            kind: 'debuff',
            source: 'dm',
          },
          { id: 'c2', name: 'Prone', source: 'dm' },
          { id: 'c3', name: 'Poisoned', source: 'player-sync' },
        ],
      }),
      NOW
    );
    expect(effects).toEqual([
      {
        id: 'c1',
        name: 'Cursed Blood',
        action: 'add',
        description: 'Lose 1d4 HP at the start of each turn.',
        icon: 'droplet',
        kind: 'debuff',
        appliedAt: NOW,
      },
      { id: 'c2', name: 'Prone', action: 'add', appliedAt: NOW },
    ]);
    expect('icon' in effects[1]).toBe(false);
  });

  it('never forwards an icon outside the registry', () => {
    const [effect] = buildDmEffects(
      createMockEncounterEntity({
        type: 'player',
        conditions: [
          {
            id: 'c1',
            name: 'Hexed',
            icon: 'not-an-icon' as never,
            source: 'dm',
          },
        ],
      }),
      NOW
    );
    expect('icon' in effect).toBe(false);
  });

  it('still emits removals for suppressed conditions', () => {
    expect(
      buildDmEffects(
        createMockEncounterEntity({
          type: 'player',
          suppressedConditions: ['Mage Armor'],
        }),
        NOW
      )
    ).toEqual([
      {
        id: 'remove-mage-armor',
        name: 'Mage Armor',
        action: 'remove',
        appliedAt: NOW,
      },
    ]);
  });
});

describe('useDmEffectsSync refused pushes', () => {
  type FetchMock = ReturnType<
    typeof vi.fn<(url: string, init: RequestInit) => Promise<unknown>>
  >;
  let status = 200;

  const poisoned = createMockEncounterEntity({
    type: 'player',
    conditions: [{ id: 'c1', name: 'Poisoned', source: 'dm' }],
  });

  beforeEach(() => {
    vi.useFakeTimers();
    status = 200;
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({ ok: status >= 200 && status < 300, status })
      )
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function renderSync() {
    return renderHook(() =>
      useDmEffectsSync({ campaignCode: 'ABC', dmId: 'dm-1' })
    ).result;
  }

  function sentBodies() {
    return (fetch as FetchMock).mock.calls.map(call => call[1].body as string);
  }

  async function syncAndFlush(
    result: ReturnType<typeof renderSync>,
    playerId = 'p-1'
  ) {
    result.current.syncPlayerEffects(playerId, poisoned);
    await vi.advanceTimersByTimeAsync(600);
  }

  async function retry(result: ReturnType<typeof renderSync>) {
    result.current.retryFailedEffects();
    await vi.advanceTimersByTimeAsync(0);
  }

  it('does not retry a delivered push', async () => {
    const result = renderSync();
    await syncAndFlush(result);
    await retry(result);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('re-sends the same effects on retry once the server recovers', async () => {
    status = 500;
    const result = renderSync();
    await syncAndFlush(result);
    expect(fetch).toHaveBeenCalledTimes(1);

    status = 200;
    await retry(result);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sentBodies()[1]).toBe(sentBodies()[0]);

    await retry(result);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('retries after a network failure', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    (fetch as FetchMock).mockImplementationOnce(() =>
      Promise.reject(new Error('offline'))
    );
    const result = renderSync();
    await syncAndFlush(result);
    await retry(result);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('sends one request per retry call while the server keeps refusing', async () => {
    status = 403;
    const result = renderSync();
    await syncAndFlush(result);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 3; i++) await retry(result);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('retries only the players whose push failed', async () => {
    const result = renderSync();
    await syncAndFlush(result, 'p-1');
    status = 500;
    await syncAndFlush(result, 'p-2');

    status = 200;
    await retry(result);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(JSON.parse(sentBodies()[2]).data.playerId).toBe('p-2');
  });

  it('leaves a failed push to a newer pending sync for the same player', async () => {
    status = 500;
    const result = renderSync();
    await syncAndFlush(result);

    // A newer change is waiting out its debounce: retrying the old
    // effects now would only race it.
    result.current.syncPlayerEffects('p-1', poisoned);
    await retry(result);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not retry older effects once newer ones are delivered', async () => {
    const resolvers: Array<(ok: boolean) => void> = [];
    (fetch as FetchMock).mockImplementation(
      () =>
        new Promise(resolve => {
          resolvers.push(ok => resolve({ ok, status: ok ? 200 : 500 }));
        })
    );
    const result = renderSync();
    await syncAndFlush(result);
    await syncAndFlush(result);

    resolvers[1](true);
    await vi.advanceTimersByTimeAsync(0);
    resolvers[0](false);
    await vi.advanceTimersByTimeAsync(0);

    await retry(result);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
