'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useToast } from '@/components/ui/feedback/Toast';
import { useNPCStore } from '@/store/npcStore';

import { mapCastTokenOptions } from './mapCastPlacement';
import { useCombatantTokens } from './useCombatantTokens';
import { useCreatureDrawerState } from './useCreatureDrawerState';
import { useDmVttActions } from './useDmVttActions';
import { useDmVttDragPlacement } from './useDmVttDragPlacement';
import { useDmVttGrid } from './useDmVttGrid';
import { useDmVttInitiative } from './useDmVttInitiative';
import { useDmVttPlacementAndSelection } from './useDmVttPlacementAndSelection';
import { useDmVttPlayersRefresh } from './useDmVttPlayersRefresh';
import { useDmVttRoster } from './useDmVttRoster';
import { useTokenIdentityUpdate } from './useTokenIdentityUpdate';

import type { Viewport } from '@fieldnotes/core';
import type { BattleMapConnectionStatus } from '@/lib/battlemapSync';
import type { ConfigureTokenPlacement } from './combatantToken';
import type { CampaignNPC } from '@/types/encounter';

interface UseDmVttScreenOptions {
  campaignCode: string;
  battleMapId: string;
  dmId: string;
}

/**
 * Composes the DM VTT play-mode screen: linked-encounter roster join,
 * followed-encounter initiative, entity actions + NPC-dialog state
 * (`useDmVttActions`, mirrors `EncounterView.tsx:177-249`), grid control,
 * and tap/drag placement + canvas-selection mapping. Split across sibling
 * hook files to stay under the 150-line file cap — `useDmVttDragPlacement`
 * gates drag-start on `status === 'live'` (same toast as tap-to-arm) and
 * clears any tap-armed pending placement on drop. `armPlacement` is NOT
 * gated on drag — the screen must skip it when `wasDrag()` is true (a
 * completed drag-drop fires a trailing synthetic click on the same row).
 */
export function useDmVttScreen({
  campaignCode,
  battleMapId,
  dmId,
}: UseDmVttScreenOptions) {
  const { battleMap, linkedEncounterIds, linkedEntities } = useDmVttRoster({
    campaignCode,
    battleMapId,
  });

  const [viewport, setViewport] = useState<Viewport | null>(null);
  const viewportRef = useRef<Viewport | null>(null);
  viewportRef.current = viewport;
  const [status, setStatus] = useState<BattleMapConnectionStatus>('connecting');
  const getViewport = useCallback(() => viewportRef.current, []);
  const configurePlacement = useCallback<ConfigureTokenPlacement>(
    (entity, viewport) =>
      mapCastTokenOptions({ campaignCode, battleMapId, viewport }, entity),
    [campaignCode, battleMapId]
  );
  const getCanvasEl = useCallback(
    () => viewportRef.current?.domLayer ?? null,
    []
  );

  const placedIndex = useCombatantTokens(viewport?.store ?? null);

  const {
    canPublish,
    encounter,
    followNote,
    activeEntity,
    handleNextTurn,
    handlePrevTurn,
    retryFailedInitiative,
  } = useDmVttInitiative({
    campaignCode,
    dmId,
    linkedEncounterIds,
    battleMapId,
    placedIndex: viewport ? placedIndex : undefined,
  });

  const { onPlayersPoke, players } = useDmVttPlayersRefresh(
    campaignCode,
    encounter?.id ?? null
  );
  const handlePoke = useCallback(
    (feature: string) => {
      if (feature === 'players') onPlayersPoke();
    },
    [onPlayersPoke]
  );

  const { getNPCsForCampaign } = useNPCStore();
  const npcs = getNPCsForCampaign(campaignCode);
  const [viewingNpc, setViewingNpc] = useState<{
    npc: CampaignNPC;
    entityId: string;
  } | null>(null);
  const onViewNPC = useCallback(
    (npcSourceId: string, entityId: string) => {
      const npc = npcs.find(n => n.id === npcSourceId);
      if (npc) setViewingNpc({ npc, entityId });
    },
    [npcs]
  );

  const [viewingPlayerId, setViewingPlayerId] = useState<string | null>(null);
  const onViewPlayer = useCallback(
    (playerCharacterId: string) => setViewingPlayerId(playerCharacterId),
    []
  );

  const creatureDrawer = useCreatureDrawerState({ encounter, onViewPlayer });

  const { actions, retryFailedEffects } = useDmVttActions({
    campaignCode,
    dmId,
    encounter,
    onViewNPC,
    onViewPlayer,
  });

  // Each players refresh (mount, poke, fallback poll) also re-sends an
  // initiative or condition push the server refused — no faster than that
  // refresh.
  useEffect(() => {
    void retryFailedInitiative();
    retryFailedEffects();
  }, [players, retryFailedInitiative, retryFailedEffects]);

  const { toasts, addToast, dismissToast } = useToast();

  const {
    pendingPlacement,
    tokenConfigRef,
    armPlacement,
    cancelPlacement,
    selectedEntityId,
    studioTab,
    setStudioTab,
    selectEntity,
    handleSelectionChange,
  } = useDmVttPlacementAndSelection({
    status,
    linkedEntities,
    getViewport,
    configurePlacement,
    addToast,
  });

  useEffect(() => {
    if (encounter?.isActive) setStudioTab('initiative');
  }, [encounter?.isActive, setStudioTab]);

  const { drag, startDrag, wasDrag } = useDmVttDragPlacement({
    status,
    getViewport,
    configurePlacement,
    getCanvasEl,
    addToast,
    selectEntity,
    clearPendingPlacement: cancelPlacement,
  });

  const { setGridMode } = useDmVttGrid({
    campaignCode,
    battleMapId,
    battleMap,
    getViewport,
  });

  const updateTokenIdentity = useTokenIdentityUpdate({
    encounterId: encounter?.id,
    getViewport,
  });

  return {
    battleMap,
    linkedEncounterIds,
    linkedEntities,
    placedIndex,
    canPublish,
    encounter,
    followNote,
    activeEntity,
    handleNextTurn,
    handlePrevTurn,
    actions,
    viewport,
    status,
    onViewportReady: setViewport,
    onStatus: setStatus,
    onPoke: handlePoke,
    onSelectionChange: handleSelectionChange,
    tokenConfigRef,
    pendingPlacement,
    armPlacement,
    wasDrag,
    cancelPlacement,
    selectedEntityId,
    selectEntity,
    studioTab,
    setStudioTab,
    drag,
    startDrag,
    getCanvasEl,
    setGridMode,
    updateTokenIdentity,
    toasts,
    addToast,
    dismissToast,
    npcDialog: {
      npc: viewingNpc?.npc ?? null,
      entityId: viewingNpc?.entityId ?? null,
      onClose: () => setViewingNpc(null),
    },
    onViewPlayer,
    creatureDrawer,
    // Looked up at render time so each poke-driven players refresh
    // live-updates an open dialog (same freshness as the encounter page).
    players,
    playerDialog: {
      player: players.find(p => p.playerId === viewingPlayerId) ?? null,
      onClose: () => setViewingPlayerId(null),
    },
  };
}
