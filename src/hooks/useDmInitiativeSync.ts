import { useCallback, useRef } from 'react';
import type {
  InitiativeRollRequest,
  SharedInitiativeState,
} from '@/types/sharedState';

interface UseDmInitiativeSyncOptions {
  campaignCode: string;
  dmId: string;
}

/** The most recent initiative state handed to `pushInitiative`. */
interface InitiativeIntent {
  campaignCode: string;
  state: SharedInitiativeState;
  status: 'sending' | 'delivered' | 'failed';
}

export function useDmInitiativeSync({
  campaignCode,
  dmId,
}: UseDmInitiativeSyncOptions) {
  const latestRef = useRef<InitiativeIntent | null>(null);

  // Same rule as useDmSettingsSync: only a 2xx reply counts as delivered.
  // A refused or offline push stays 'failed' until a newer state replaces it
  // or `retryFailedInitiative` gets it through; a reply that lands after a
  // newer push only updates its own (no longer latest) intent.
  const pushInitiative = useCallback(
    async (state: SharedInitiativeState) => {
      const intent: InitiativeIntent = {
        campaignCode,
        state,
        status: 'sending',
      };
      latestRef.current = intent;
      let ok = false;
      try {
        const res = await fetch(`/api/campaign/${campaignCode}/shared`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ feature: 'initiative', data: state, dmId }),
        });
        ok = res.ok;
      } catch (err) {
        console.warn('Failed to sync initiative state:', err);
      }
      intent.status = ok ? 'delivered' : 'failed';
      return ok;
    },
    [campaignCode, dmId]
  );

  /**
   * Re-sends the latest initiative state if its push failed. Callers invoke
   * it from an existing refresh (the player poll), so retries never run
   * faster than that cadence; it does nothing while a push is in flight or
   * once the latest state is delivered.
   */
  const retryFailedInitiative = useCallback(async () => {
    const latest = latestRef.current;
    if (latest?.status !== 'failed' || latest.campaignCode !== campaignCode)
      return;
    await pushInitiative(latest.state);
  }, [campaignCode, pushInitiative]);

  const pushInitiativeRequest = useCallback(
    async (data: InitiativeRollRequest | null, clearRequestId?: string) => {
      try {
        const response = await fetch(`/api/campaign/${campaignCode}/shared`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-rollkeeper-csrf': '1',
          },
          body: JSON.stringify({
            feature: 'initiativeRequest',
            data,
            dmId,
            clearRequestId,
          }),
          keepalive: data === null,
        });
        return response.ok;
      } catch (err) {
        console.warn('Failed to push initiative request:', err);
        return false;
      }
    },
    [campaignCode, dmId]
  );

  return { pushInitiative, pushInitiativeRequest, retryFailedInitiative };
}
