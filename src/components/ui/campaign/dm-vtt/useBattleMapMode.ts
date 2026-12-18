'use client';

import { useEffect, useState } from 'react';

import type { BattleMap } from '@/types/battlemap';

export type BattleMapPageMode = 'setup' | 'play';

export function useBattleMapMode(
  battleMapId: string,
  hasHydrated: boolean,
  getBattleMap: () => BattleMap | undefined
) {
  const [modeChoice, setModeChoice] = useState<{
    id: string;
    mode: BattleMapPageMode;
  }>();
  const map = getBattleMap();
  const startsBlank = !!map && !map.mapImageUrl && !map.canvasState;
  useEffect(() => {
    if (!hasHydrated || modeChoice?.id === battleMapId) return;
    // The encounter picker can create a blank map that still needs a background.
    setModeChoice({ id: battleMapId, mode: startsBlank ? 'setup' : 'play' });
  }, [hasHydrated, battleMapId, modeChoice?.id, startsBlank]);

  return {
    mode: modeChoice?.id === battleMapId ? modeChoice.mode : null,
    handleModeChange,
  };

  function handleModeChange(mode: BattleMapPageMode) {
    setModeChoice({ id: battleMapId, mode });
  }
}
