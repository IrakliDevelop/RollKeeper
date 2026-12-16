import { useCallback } from 'react';

import { notifyBattleMapPresentation } from '@/hooks/useActiveBattleMapId';
import type { SharedBattleMapState } from '@/types/sharedState';

/** DM-side: publish or clear the campaign's presented map. */
export function useDmBattleMapSync(campaignCode: string, dmId: string) {
  const setPresentation = useCallback(
    async (
      battleMapId: string | null,
      name?: string,
      expectedActiveBattleMapId?: string
    ) => {
      const data: SharedBattleMapState = {
        activeBattleMapId: battleMapId,
        name,
        updatedAt: new Date().toISOString(),
      };
      try {
        const response = await fetch(`/api/campaign/${campaignCode}/shared`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            feature: 'battlemap',
            data,
            dmId,
            expectedActiveBattleMapId,
          }),
        });
        if (response.ok) {
          notifyBattleMapPresentation(campaignCode, data);
          return true;
        }
      } catch (error) {
        console.warn('Failed to push battle map activation:', error);
      }
      notifyBattleMapPresentation(campaignCode);
      return false;
    },
    [campaignCode, dmId]
  );

  const pushActive = useCallback(
    async (battleMapId: string | null, name?: string) => {
      await setPresentation(battleMapId, name);
    },
    [setPresentation]
  );

  return { pushActive, setPresentation };
}
