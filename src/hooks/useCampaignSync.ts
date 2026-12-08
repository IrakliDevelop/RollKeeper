import { useState, useEffect, useCallback, useRef } from 'react';
import { useDmStoreHydrated } from '@/hooks/useDmStoreHydrated';
import { CampaignPlayerData } from '@/types/campaign';

const IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 3 minutes
const ACTIVITY_EVENTS = [
  'mousemove',
  'keydown',
  'mousedown',
  'touchstart',
  'scroll',
] as const;

/**
 * A 4xx refusal of the restore (wrong owner, membership or CSRF denial, bad
 * body) will be refused again on every poll. 408 and 429 are the 4xx codes
 * that can clear up on their own; 5xx and network failures are retried.
 */
function isPermanentRefusal(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

interface UseCampaignSyncOptions {
  code: string;
  dmId: string;
  campaignName: string;
  createdAt: string;
  interval?: number;
  enabled?: boolean;
  idleTimeout?: number;
}

interface UseCampaignSyncResult {
  players: CampaignPlayerData[];
  campaignName: string | null;
  loading: boolean;
  error: string | null;
  lastFetched: Date | null;
  refresh: () => Promise<void>;
}

export function useCampaignSync({
  code,
  dmId,
  campaignName: localCampaignName,
  createdAt,
  interval = 10000,
  enabled: enabledOption = true,
  idleTimeout = IDLE_TIMEOUT_MS,
}: UseCampaignSyncOptions): UseCampaignSyncResult {
  // A missing campaign is restored under the caller's dmId and local name.
  // Both come from the DM store, so polling waits until it has loaded;
  // restoring earlier would hand the campaign to a throwaway dmId.
  const dmStoreHydrated = useDmStoreHydrated();
  const enabled = enabledOption && dmStoreHydrated;
  const [players, setPlayers] = useState<CampaignPlayerData[]>([]);
  const [campaignName, setCampaignName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const restoringRef = useRef(false);
  // `${code}:${dmId}` whose restore the server refused for good.
  const restoreRefusedForRef = useRef<string | null>(null);
  const idleTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isPausedRef = useRef(false);
  // Polls can overlap (interval tick + resume); an older response must not
  // overwrite a newer one, and polls in flight die with the campaign.
  const pollSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const pollAbortRef = useRef<AbortController | null>(null);

  const restoreCampaign = useCallback(async () => {
    const restoreKey = `${code}:${dmId}`;
    if (restoringRef.current || restoreRefusedForRef.current === restoreKey)
      return;
    restoringRef.current = true;
    try {
      const res = await fetch(`/api/campaign/${code}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dmId,
          campaignName: localCampaignName,
          createdAt,
        }),
      });
      // Stop asking until the campaign or dmId changes (or the page
      // reloads); polling itself carries on unchanged.
      if (isPermanentRefusal(res.status))
        restoreRefusedForRef.current = restoreKey;
    } finally {
      restoringRef.current = false;
    }
  }, [code, dmId, localCampaignName, createdAt]);

  const fetchPlayers = useCallback(async () => {
    const seq = ++pollSeqRef.current;
    const signal = pollAbortRef.current?.signal;
    const isStale = () => signal?.aborted || seq < appliedSeqRef.current;
    try {
      const res = await fetch(`/api/campaign/${code}/players`, { signal });
      if (!res.ok) {
        throw new Error('Failed to fetch players');
      }

      const data = await res.json();

      if (data.campaign === null) {
        await restoreCampaign();
      }
      if (isStale()) return;
      appliedSeqRef.current = seq;

      setCampaignName(
        data.campaign === null
          ? localCampaignName
          : (data.campaign?.name ?? null)
      );
      setPlayers(data.players ?? []);
      setError(null);
      setLastFetched(new Date());
    } catch (err) {
      if (isStale()) return;
      setError(
        err instanceof Error ? err.message : 'Failed to fetch player data'
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [code, localCampaignName, restoreCampaign]);

  const stopPolling = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    intervalRef.current = setInterval(fetchPlayers, interval);
  }, [fetchPlayers, interval, stopPolling]);

  const pausePolling = useCallback(() => {
    if (isPausedRef.current) return;
    isPausedRef.current = true;
    stopPolling();
  }, [stopPolling]);

  const resumePolling = useCallback(() => {
    if (!isPausedRef.current) return;
    isPausedRef.current = false;
    // Fetch immediately to catch up, then resume normal interval
    fetchPlayers();
    startPolling();
  }, [fetchPlayers, startPolling]);

  // Visibility change: pause when tab is hidden, resume when visible
  useEffect(() => {
    if (!enabled || !code) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        pausePolling();
      } else {
        resumePolling();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, code, pausePolling, resumePolling]);

  // Idle detection: pause after no activity for idleTimeout
  useEffect(() => {
    if (!enabled || !code) return;

    const resetIdleTimer = () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }

      // If we were paused due to idle, resume now
      if (isPausedRef.current && !document.hidden) {
        resumePolling();
      }

      idleTimerRef.current = setTimeout(pausePolling, idleTimeout);
    };

    // Start the idle timer
    idleTimerRef.current = setTimeout(pausePolling, idleTimeout);

    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, resetIdleTimer, { passive: true });
    }

    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
      for (const event of ACTIVITY_EVENTS) {
        window.removeEventListener(event, resetIdleTimer);
      }
    };
  }, [enabled, code, idleTimeout, pausePolling, resumePolling]);

  // Core polling: initial fetch + interval
  useEffect(() => {
    if (!enabled || !code) return;

    isPausedRef.current = false;
    const controller = new AbortController();
    pollAbortRef.current = controller;
    fetchPlayers();
    startPolling();

    return () => {
      controller.abort();
      stopPolling();
    };
  }, [code, enabled, fetchPlayers, startPolling, stopPolling]);

  return {
    players,
    campaignName,
    loading,
    error,
    lastFetched,
    refresh: fetchPlayers,
  };
}
