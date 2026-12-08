import { useState, useEffect, useCallback, useRef } from 'react';
import { PartyMemberHP } from '@/app/api/campaign/[code]/party-hp/route';

const IDLE_TIMEOUT_MS = 5 * 60 * 1000;
const PARTY_REFETCH_DEBOUNCE_MS = 1000;
const ACTIVITY_EVENTS = [
  'mousemove',
  'keydown',
  'mousedown',
  'touchstart',
  'scroll',
] as const;

interface UsePartySyncOptions {
  campaignCode: string | null;
  currentCharacterId: string;
  interval?: number;
  enabled?: boolean;
}

interface UsePartySyncResult {
  partyMembers: PartyMemberHP[];
  loading: boolean;
  /** Immediate refetch (e.g. on a relay poke). Debounced: at most one per second. */
  refetchNow: () => void;
}

export function usePartySync({
  campaignCode,
  currentCharacterId,
  interval = 20000,
  enabled = true,
}: UsePartySyncOptions): UsePartySyncResult {
  const [partyMembers, setPartyMembers] = useState<PartyMemberHP[]>([]);
  const [loading, setLoading] = useState(true);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const idleTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isPausedRef = useRef(false);

  // Polls can overlap (interval tick + poke); an older response must not
  // overwrite a newer one, and polls in flight die with the campaign.
  const pollSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const pollAbortRef = useRef<AbortController | null>(null);

  const fetchPartyHP = useCallback(async () => {
    if (!campaignCode) return;
    const seq = ++pollSeqRef.current;
    const signal = pollAbortRef.current?.signal;
    try {
      const res = await fetch(`/api/campaign/${campaignCode}/party-hp`, {
        signal,
      });
      if (!res.ok) return;
      const data = await res.json();
      if (signal?.aborted || seq < appliedSeqRef.current) return;
      appliedSeqRef.current = seq;
      const members: PartyMemberHP[] = data.members ?? [];
      // Filter out self
      setPartyMembers(
        members.filter(m => m.characterId !== currentCharacterId)
      );
    } catch {
      // Silent failure — party HP is non-critical
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [campaignCode, currentCharacterId]);

  const lastManualFetchRef = useRef(0);
  const trailingFetchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  /**
   * Immediate refetch (poke-triggered). Leading-edge fires immediately; a
   * poke landing inside the debounce window schedules ONE trailing fetch at
   * window expiry instead of being dropped — otherwise the last poke of a
   * burst (e.g. two players hit by one AoE) leaves party HP stale. Repeated
   * pokes inside the window coalesce onto the single pending timeout.
   */
  const refetchNow = useCallback(() => {
    if (!campaignCode) return;
    const now = Date.now();
    const elapsed = now - lastManualFetchRef.current;
    if (elapsed >= PARTY_REFETCH_DEBOUNCE_MS) {
      lastManualFetchRef.current = now;
      fetchPartyHP();
      return;
    }
    if (trailingFetchTimeoutRef.current) return;
    trailingFetchTimeoutRef.current = setTimeout(() => {
      trailingFetchTimeoutRef.current = null;
      lastManualFetchRef.current = Date.now();
      fetchPartyHP();
    }, PARTY_REFETCH_DEBOUNCE_MS - elapsed);
  }, [campaignCode, fetchPartyHP]);

  const stopPolling = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    intervalRef.current = setInterval(fetchPartyHP, interval);
  }, [fetchPartyHP, interval, stopPolling]);

  const pausePolling = useCallback(() => {
    if (isPausedRef.current) return;
    isPausedRef.current = true;
    stopPolling();
  }, [stopPolling]);

  const resumePolling = useCallback(() => {
    if (!isPausedRef.current) return;
    isPausedRef.current = false;
    fetchPartyHP();
    startPolling();
  }, [fetchPartyHP, startPolling]);

  // Visibility detection
  useEffect(() => {
    if (!enabled || !campaignCode) return;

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
  }, [enabled, campaignCode, pausePolling, resumePolling]);

  // Idle detection
  useEffect(() => {
    if (!enabled || !campaignCode) return;

    const resetIdleTimer = () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
      if (isPausedRef.current && !document.hidden) {
        resumePolling();
      }
      idleTimerRef.current = setTimeout(pausePolling, IDLE_TIMEOUT_MS);
    };

    idleTimerRef.current = setTimeout(pausePolling, IDLE_TIMEOUT_MS);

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
  }, [enabled, campaignCode, pausePolling, resumePolling]);

  // Core polling
  useEffect(() => {
    if (!enabled || !campaignCode) {
      setPartyMembers([]);
      setLoading(false);
      return;
    }

    isPausedRef.current = false;
    const controller = new AbortController();
    pollAbortRef.current = controller;
    fetchPartyHP();
    startPolling();

    return () => {
      controller.abort();
      stopPolling();
    };
  }, [campaignCode, enabled, fetchPartyHP, startPolling, stopPolling]);

  // Clear any pending trailing refetchNow fetch on unmount.
  useEffect(() => {
    return () => {
      if (trailingFetchTimeoutRef.current) {
        clearTimeout(trailingFetchTimeoutRef.current);
        trailingFetchTimeoutRef.current = null;
      }
    };
  }, []);

  return { partyMembers, loading, refetchNow };
}
