import { useEffect, useState } from 'react';

import type {
  SharedBattleMapState,
  SharedCampaignState,
} from '@/types/sharedState';

const MAP_PRESENTATION_EVENT = 'rollkeeper:map-presentation';

export function notifyBattleMapPresentation(
  campaignCode: string,
  battleMap?: SharedBattleMapState
) {
  window.dispatchEvent(
    new CustomEvent(MAP_PRESENTATION_EVENT, {
      detail: { campaignCode, battleMap },
    })
  );
}

/** Undefined while the audience is unknown, null when no map is being shown. */
export function useActiveBattleMap(
  campaignCode: string | null,
  interval = 60_000
) {
  const [result, setResult] = useState<{
    campaignCode: string;
    battleMap: SharedBattleMapState | null;
  }>();

  useEffect(() => {
    if (!campaignCode) return;
    let requestId = 0;

    async function fetchActiveMap() {
      const id = ++requestId;
      try {
        const res = await fetch(
          `/api/campaign/${campaignCode}/shared?role=dm`,
          {
            cache: 'no-store',
          }
        );
        if (!res.ok) return;
        const data: SharedCampaignState = await res.json();
        if (id === requestId && campaignCode) {
          setResult({ campaignCode, battleMap: data.battleMap ?? null });
        }
      } catch {
        // Keep the last confirmed presentation and retry at the next poll.
      }
    }

    function handlePresentationChange(event: Event) {
      const { detail } = event as CustomEvent<{
        campaignCode: string;
        battleMap?: SharedBattleMapState;
      }>;
      if (detail.campaignCode !== campaignCode) return;
      if (detail.battleMap) {
        ++requestId;
        setResult({ campaignCode, battleMap: detail.battleMap });
      } else {
        void fetchActiveMap();
      }
    }

    function handleVisibilityChange() {
      if (!document.hidden) void fetchActiveMap();
    }

    void fetchActiveMap();
    const timer = setInterval(fetchActiveMap, interval);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener(MAP_PRESENTATION_EVENT, handlePresentationChange);

    return () => {
      ++requestId;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener(
        MAP_PRESENTATION_EVENT,
        handlePresentationChange
      );
    };
  }, [campaignCode, interval]);

  return result?.campaignCode === campaignCode ? result.battleMap : undefined;
}

export function useActiveBattleMapId(
  campaignCode: string | null
): string | null {
  return useActiveBattleMap(campaignCode)?.activeBattleMapId ?? null;
}
