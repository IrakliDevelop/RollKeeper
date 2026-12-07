import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useDmInitiativeSync } from '../useDmInitiativeSync';
import type {
  InitiativeRollRequest,
  SharedInitiativeState,
} from '@/types/sharedState';

const state: SharedInitiativeState = {
  encounterId: 'enc-1',
  isActive: true,
  round: 1,
  currentEntityId: 'a',
  enemyHpMode: 'off',
  enemyConditionsMode: 'off',
  turnOrder: [],
  updatedAt: '',
};

const request: InitiativeRollRequest = {
  requestId: 'req-1',
  encounterId: 'enc-1',
  encounterName: 'Goblin Ambush',
  requestedAt: 1000,
};

describe('useDmInitiativeSync', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: true }))
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('POSTs the initiative feature with the dmId', async () => {
    const { result } = renderHook(() =>
      useDmInitiativeSync({ campaignCode: 'ABC123', dmId: 'dm-1' })
    );
    await result.current.pushInitiative(state);

    expect(fetch).toHaveBeenCalledWith(
      '/api/campaign/ABC123/shared',
      expect.objectContaining({ method: 'POST' })
    );
    const body = JSON.parse(
      (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body
    );
    expect(body.feature).toBe('initiative');
    expect(body.dmId).toBe('dm-1');
    expect(body.data.encounterId).toBe('enc-1');
  });

  it('POSTs the initiativeRequest feature with the dmId', async () => {
    const { result } = renderHook(() =>
      useDmInitiativeSync({ campaignCode: 'ABC123', dmId: 'dm-1' })
    );
    await result.current.pushInitiativeRequest(request);

    expect(fetch).toHaveBeenCalledWith(
      '/api/campaign/ABC123/shared',
      expect.objectContaining({ method: 'POST' })
    );
    const body = JSON.parse(
      (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body
    );
    expect(body.feature).toBe('initiativeRequest');
    expect(body.dmId).toBe('dm-1');
    expect(body.data.requestId).toBe('req-1');
  });

  it('POSTs a null data payload when clearing the request', async () => {
    const { result } = renderHook(() =>
      useDmInitiativeSync({ campaignCode: 'ABC123', dmId: 'dm-1' })
    );
    await result.current.pushInitiativeRequest(null);

    const body = JSON.parse(
      (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body
    );
    expect(body.feature).toBe('initiativeRequest');
    expect(body.data).toBeNull();
  });

  describe('refused pushes', () => {
    type FetchMock = ReturnType<
      typeof vi.fn<(url: string, init: RequestInit) => Promise<unknown>>
    >;

    function respondWith(status: number) {
      (fetch as FetchMock).mockImplementation(() =>
        Promise.resolve({ ok: status >= 200 && status < 300, status })
      );
    }

    function sentStates() {
      return (fetch as FetchMock).mock.calls.map(
        call => JSON.parse(call[1].body as string).data as SharedInitiativeState
      );
    }

    function renderSync() {
      return renderHook(() =>
        useDmInitiativeSync({ campaignCode: 'ABC123', dmId: 'dm-1' })
      ).result;
    }

    it('reports a non-OK reply as not delivered', async () => {
      respondWith(500);
      const result = renderSync();
      await expect(result.current.pushInitiative(state)).resolves.toBe(false);
      respondWith(200);
      await expect(result.current.pushInitiative(state)).resolves.toBe(true);
    });

    it('re-sends a refused state on retry once the server recovers', async () => {
      respondWith(500);
      const result = renderSync();
      await result.current.pushInitiative(state);

      respondWith(200);
      await result.current.retryFailedInitiative();
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(sentStates()[1]).toEqual(state);

      // Delivered now: further retries send nothing.
      await result.current.retryFailedInitiative();
      await result.current.retryFailedInitiative();
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('never retries a delivered state', async () => {
      const result = renderSync();
      await result.current.pushInitiative(state);
      await result.current.retryFailedInitiative();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('sends one request per retry call while the server keeps refusing', async () => {
      respondWith(403);
      const result = renderSync();
      await result.current.pushInitiative(state);
      for (let i = 0; i < 3; i++) await result.current.retryFailedInitiative();
      expect(fetch).toHaveBeenCalledTimes(4);
    });

    it('retries after a network failure', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      (fetch as FetchMock).mockImplementationOnce(() =>
        Promise.reject(new Error('offline'))
      );
      const result = renderSync();
      await expect(result.current.pushInitiative(state)).resolves.toBe(false);
      await result.current.retryFailedInitiative();
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('does not retry an older state once a newer one is delivered', async () => {
      const resolvers: Array<(ok: boolean) => void> = [];
      (fetch as FetchMock).mockImplementation(
        () =>
          new Promise(resolve => {
            resolvers.push(ok => resolve({ ok, status: ok ? 200 : 500 }));
          })
      );
      const result = renderSync();
      const older = result.current.pushInitiative(state);
      const newer = result.current.pushInitiative({ ...state, round: 2 });

      // The newer state lands first; the older push then fails late.
      resolvers[1](true);
      await newer;
      resolvers[0](false);
      await older;

      await result.current.retryFailedInitiative();
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('does not retry while the latest push is still in flight', async () => {
      (fetch as FetchMock).mockImplementation(() => new Promise(() => {}));
      const result = renderSync();
      void result.current.pushInitiative(state);
      await result.current.retryFailedInitiative();
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });
});
