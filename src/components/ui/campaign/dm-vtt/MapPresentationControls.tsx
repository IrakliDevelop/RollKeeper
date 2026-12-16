'use client';

import { useRef, useState } from 'react';

import { Button } from '@/components/ui/forms/button';
import { useActiveBattleMap } from '@/hooks/useActiveBattleMapId';
import { useDmBattleMapSync } from '@/hooks/useDmBattleMapSync';
import { useBattleMapStore } from '@/store/battleMapStore';

import type { BattleMapConnectionStatus } from '@/lib/battlemapSync';

interface MapPresentationControlsProps {
  campaignCode: string;
  battleMapId: string;
  dmId: string;
  mapName: string;
  status: BattleMapConnectionStatus | 'disabled';
}

export function MapPresentationControls({
  campaignCode,
  battleMapId,
  dmId,
  mapName,
  status,
}: MapPresentationControlsProps) {
  const activeMap = useActiveBattleMap(campaignCode, 10_000);
  const activeId = activeMap?.activeBattleMapId;
  const localName = useBattleMapStore(state =>
    activeId ? state.battleMaps[campaignCode]?.[activeId]?.name : undefined
  );
  const { setPresentation } = useDmBattleMapSync(campaignCode, dmId);
  const [pending, setPending] = useState<'show' | 'stop'>();
  const [error, setError] = useState('');
  const pendingRef = useRef(false);

  async function handlePresentationChange(action: 'show' | 'stop') {
    if (pendingRef.current || (action === 'stop' && !activeId)) return;
    if (action === 'show' && status !== 'live') {
      setError(
        'The map hasn’t connected yet. Try showing it again when it connects.'
      );
      return;
    }
    setError('');
    pendingRef.current = true;
    setPending(action);
    const saved =
      action === 'show'
        ? await setPresentation(battleMapId, mapName)
        : await setPresentation(null, undefined, activeId ?? undefined);
    if (!saved) {
      setError(
        action === 'show'
          ? "Couldn't show the map. Try again."
          : "Couldn't stop showing the map. Check which map players see and try again."
      );
    }
    pendingRef.current = false;
    setPending(undefined);
  }

  return (
    <>
      <span
        className="type-small text-muted max-w-full min-w-0 truncate sm:max-w-56"
        role="status"
      >
        {activeId
          ? `Players see: ${localName || activeMap?.name || 'Battle map'}`
          : activeMap === undefined
            ? 'Players see: Unknown'
            : 'Players see: No map'}
      </span>
      {activeId !== battleMapId && (
        <Button
          variant="primary"
          size="sm"
          className="shrink-0"
          onClick={() => void handlePresentationChange('show')}
          loading={pending === 'show'}
          disabled={pending !== undefined}
        >
          Show to players
        </Button>
      )}
      {activeId && (
        <Button
          size="sm"
          className="shrink-0"
          onClick={() => void handlePresentationChange('stop')}
          loading={pending === 'stop'}
          disabled={pending !== undefined}
        >
          Stop showing
        </Button>
      )}
      {error && (
        <span
          className="type-small text-blood-text max-w-64 shrink-0 whitespace-normal"
          role="alert"
        >
          {error}
        </span>
      )}
    </>
  );
}
