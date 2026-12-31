import { useEffect } from 'react';
import { markBattleMapJoined } from '@/hooks/useJoinedBattleMap';

export function useFollowMap(
  campaignCode: string,
  presentedId: string | undefined | null,
  followPresentation: boolean,
  refetchNow: () => void
) {
  useEffect(() => {
    if (!followPresentation || !presentedId) return;
    markBattleMapJoined(presentedId);
    // The route prop can still be the initial ID after a native history
    // replacement. Compare the actual URL so A → B → A also updates it.
    const url = new URL(window.location.href);
    const pathname = `/player/campaign/${encodeURIComponent(campaignCode)}/battlemap/${encodeURIComponent(presentedId)}`;
    if (url.pathname !== pathname) {
      url.pathname = pathname;
      window.history.replaceState(null, '', url);
    }
  }, [presentedId, campaignCode, followPresentation]);

  // Waiting players have no canvas connection to receive map changes.
  useEffect(() => {
    if (!followPresentation || presentedId) return;
    const timer = window.setInterval(refetchNow, 4000);
    return () => window.clearInterval(timer);
  }, [followPresentation, presentedId, refetchNow]);
}
