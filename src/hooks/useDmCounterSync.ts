import { useEffect, useRef, useCallback } from 'react';
import { useDmStore } from '@/store/dmStore';
import type { SharedCustomCounter } from '@/types/sharedState';
import { legacyCampaignSettingsProjectionAllowed } from '@/lib/durableDm/campaignSettingsLegacyProjection';

const DEBOUNCE_MS = 500;

export function useDmCounterSync(campaignCode: string, dmId: string) {
  const campaign = useDmStore(state => state.getCampaign(campaignCode));
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const lastPushedRef = useRef<string>('');
  const latestFingerprintRef = useRef<string>('');

  const pushCounters = useCallback(
    async (label: string, counters: Record<string, number>) => {
      if (!legacyCampaignSettingsProjectionAllowed(localStorage, campaignCode))
        return true;
      const data: SharedCustomCounter = {
        label,
        counters,
        updatedAt: new Date().toISOString(),
      };

      try {
        const res = await fetch(`/api/campaign/${campaignCode}/shared`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ feature: 'counters', data, dmId }),
        });
        return res.ok;
      } catch (err) {
        console.warn('Failed to sync custom counter:', err);
        return false;
      }
    },
    [campaignCode, dmId]
  );

  useEffect(() => {
    if (!legacyCampaignSettingsProjectionAllowed(localStorage, campaignCode))
      return;
    const label = campaign?.customCounterLabel;
    const counters = campaign?.playerCounters;

    const fingerprint = JSON.stringify({ label, counters });
    latestFingerprintRef.current = fingerprint;
    if (fingerprint === lastPushedRef.current) return;

    if (debounceRef.current) clearTimeout(debounceRef.current);

    // Same rule as useDmSettingsSync: only fingerprint a delivered push, so a
    // refused or offline POST is re-sent on the next counter update instead
    // of being remembered as sent. The staleness check keeps a late reply
    // from claiming delivery of counters the DM has already changed.
    const deliver = async () => {
      if (!label) {
        lastPushedRef.current = fingerprint;
        return;
      }
      // pushCounters never rejects: failures come back as false.
      const ok = await pushCounters(label, counters ?? {});
      if (ok && latestFingerprintRef.current === fingerprint) {
        lastPushedRef.current = fingerprint;
      }
    };
    debounceRef.current = setTimeout(() => {
      void deliver();
    }, DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [
    campaign?.customCounterLabel,
    campaign?.playerCounters,
    campaignCode,
    pushCounters,
  ]);
}
