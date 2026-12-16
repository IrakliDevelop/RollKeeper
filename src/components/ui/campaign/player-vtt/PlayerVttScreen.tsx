'use client';

import Link from 'next/link';
import { markBattleMapJoined } from '@/hooks/useJoinedBattleMap';
import { Button } from '@/components/ui/forms/button';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { PlayerBattleMapCanvas } from '@/components/ui/campaign/location-map/PlayerBattleMapCanvas';
import { TokenDecorationLayer } from '@/components/ui/campaign/token-overlay';
import { usePlayerTokenDecorations } from '@/components/ui/campaign/token-overlay/usePlayerTokenDecorations';
import { useTokenInfoMode } from '@/components/ui/campaign/token-overlay/useTokenInfoToggle';
import { InitiativeRollPrompt } from '@/components/ui/campaign/InitiativeRollPrompt';
import { useInitiativePrompt } from '@/components/ui/campaign/useInitiativePrompt';
import { ToastContainer } from '@/components/ui/feedback/Toast';
import { TooltipProvider } from '@/components/ui/primitives/Tooltip';
import { useReactionTurnReset } from '@/hooks/useReactionTurnReset';

import { CastingBanner } from './CastingBanner';
import { CharacterDock } from './CharacterDock';
import { CombatPanel } from './CombatPanel';
import { usePlayerVttState } from './PlayerVttScreen.hooks';
import { SheetDrawer } from './SheetDrawer';
import { SpellPlacementController } from './SpellPlacementController';
import { StatusEffectTray } from './StatusEffectTray';
import { useSheetDrawerState } from './useSheetDrawerState';
import { useVttRest } from './useVttRest';

interface PlayerVttScreenProps {
  campaignCode: string;
  battleMapId: string;
  characterId: string;
  followPresentation?: boolean;
}

/** Below this viewport width both side panels default to collapsed (spec §1a). */
const COLLAPSE_BREAKPOINT_PX = 1100;
const defaultCollapsed = () =>
  typeof window !== 'undefined' && window.innerWidth < COLLAPSE_BREAKPOINT_PX;

/**
 * Player VTT screen: battle map canvas + combat panel + character dock +
 * status tray, composed as canvas children so they share `useActiveTool`
 * context (required by `SpellPlacementController`).
 */
export function PlayerVttScreen({
  campaignCode,
  battleMapId,
  characterId,
  followPresentation = false,
}: PlayerVttScreenProps) {
  const {
    character,
    sharedState,
    refetchNow,
    liveInitiative,
    partyMembers,
    refetchPartyHpNow,
    handleEndTurn,
    pendingPlacement,
    requestPlacement,
    cancelPlacement,
    spellTemplateConfigRef,
    connectionStatus,
    setConnectionStatus,
    toasts,
    addToast,
    dismissToast,
    showAttackRoll,
    showShortRest,
  } = usePlayerVttState(campaignCode, characterId);
  const handleRested = useVttRest({
    campaignCode,
    characterId,
    sharedCalendar: sharedState?.calendar,
    addToast,
    showShortRest,
  });

  const handleReactionAutoReset = useCallback(() => {
    addToast({
      type: 'info',
      title: 'Reaction refreshed',
      message: 'Your turn started',
    });
  }, [addToast]);
  useReactionTurnReset(liveInitiative, characterId, handleReactionAutoReset);

  const [combatCollapsed, setCombatCollapsed] = useState(defaultCollapsed);
  const [dockCollapsed, setDockCollapsed] = useState(defaultCollapsed);
  const sheetReady = character.id === characterId;
  const {
    sheetOpen,
    openTarget,
    openSheet,
    openSheetFromDock,
    openPartySheet,
    closeSheet,
    sheetButtonRef,
    handleSheetCloseAutoFocus,
  } = useSheetDrawerState({
    sheetReady,
    dockCollapsed,
    setDockCollapsed,
  });
  const [tokenInfoMode, cycleTokenInfo] = useTokenInfoMode(
    'rollkeeper-vtt-token-info-player'
  );
  const decorations = usePlayerTokenDecorations(liveInitiative);
  const initiativePrompt = useInitiativePrompt({
    campaignCode,
    characterId,
    sharedState,
  });

  const handlePoke = useCallback(
    (feature: string) => {
      if (feature === 'initiative') refetchNow();
      if (feature === 'players') refetchPartyHpNow();
    },
    [refetchNow, refetchPartyHpNow]
  );

  const spellCasting = useMemo(
    () => ({
      onCastPlacement: requestPlacement,
      connectionLive: connectionStatus === 'live',
      hasPendingPlacement: pendingPlacement !== null,
      onCancelPlacement: cancelPlacement,
    }),
    [requestPlacement, connectionStatus, pendingPlacement, cancelPlacement]
  );

  const presentedId = followPresentation
    ? sharedState?.battleMap?.activeBattleMapId
    : battleMapId;
  useFollowMap(
    { campaignCode, battleMapId },
    presentedId,
    followPresentation,
    refetchNow
  );

  if (!presentedId) {
    return (
      <main className="bg-surface text-body flex min-h-dvh flex-col items-center justify-center gap-3">
        <p role="status" className="type-body">
          {sharedState
            ? 'Waiting for the DM to show a map.'
            : 'Checking for a shared map…'}
        </p>
        <Button asChild variant="secondary">
          <Link href={`/player/characters/${characterId}`}>
            Back to character
          </Link>
        </Button>
      </main>
    );
  }

  return (
    <PlayerBattleMapCanvas
      key={presentedId}
      initiative={sharedState?.initiative}
      campaignCode={campaignCode}
      battleMapId={presentedId}
      characterId={characterId}
      characterName={character.name}
      characterAvatar={character.avatar}
      onStatus={setConnectionStatus}
      onPoke={handlePoke}
      spellTemplateConfigRef={spellTemplateConfigRef}
      tokenInfoToggle={{ mode: tokenInfoMode, onCycle: cycleTokenInfo }}
      onExportError={message =>
        addToast({ type: 'error', title: 'Export failed', message })
      }
      pendingTransfers={sharedState?.transfers}
      onOpenOwnSheet={openSheet}
      onOpenPartySheet={openPartySheet}
      toolControlsFooter={
        pendingPlacement ? (
          <CastingBanner
            spellName={pendingPlacement.spellName}
            aoe={pendingPlacement.aoe}
            onCancel={cancelPlacement}
          />
        ) : null
      }
    >
      <TokenDecorationLayer decorations={decorations} mode={tokenInfoMode} />
      <SpellPlacementController
        pending={pendingPlacement}
        configRef={spellTemplateConfigRef}
        onCancel={cancelPlacement}
      />
      <div className="pointer-events-none absolute inset-0 z-10">
        <TooltipProvider>
          <CombatPanel
            state={liveInitiative}
            characterId={characterId}
            onEndTurn={handleEndTurn}
            collapsed={combatCollapsed}
            onToggleCollapsed={() => setCombatCollapsed(v => !v)}
          />
          <CharacterDock
            collapsed={dockCollapsed}
            onToggleCollapsed={() => setDockCollapsed(v => !v)}
            addToast={addToast}
            onCastPlacement={requestPlacement}
            connectionLive={connectionStatus === 'live'}
            hasPendingPlacement={pendingPlacement !== null}
            onCancelPlacement={cancelPlacement}
            onOpenSheet={sheetReady ? openSheetFromDock : undefined}
            sheetButtonRef={sheetButtonRef}
          />
          <StatusEffectTray />
          <SheetDrawer
            open={sheetOpen}
            onClose={closeSheet}
            onCloseAutoFocus={handleSheetCloseAutoFocus}
            addToast={addToast}
            showAttackRoll={showAttackRoll}
            onRested={handleRested}
            spellCasting={spellCasting}
            openTarget={openTarget}
            partyMembers={partyMembers}
          />
          {initiativePrompt.showPrompt && initiativePrompt.request && (
            <InitiativeRollPrompt
              request={initiativePrompt.request}
              modifier={
                character.initiative.isOverridden
                  ? character.initiative.value
                  : Math.floor((character.abilities.dexterity - 10) / 2)
              }
              onSubmit={initiativePrompt.handleSubmit}
              onDismiss={initiativePrompt.dismiss}
            />
          )}
        </TooltipProvider>
      </div>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </PlayerBattleMapCanvas>
  );
}

function useFollowMap(
  {
    campaignCode,
    battleMapId,
  }: Pick<PlayerVttScreenProps, 'campaignCode' | 'battleMapId'>,
  presentedId: string | undefined | null,
  followPresentation: boolean,
  refetchNow: () => void
) {
  useEffect(() => {
    if (!followPresentation || !presentedId) return;
    markBattleMapJoined(presentedId);
    if (presentedId !== battleMapId) {
      const url = new URL(window.location.href);
      url.pathname = `/player/campaign/${encodeURIComponent(campaignCode)}/battlemap/${encodeURIComponent(presentedId)}`;
      window.history.replaceState(null, '', url);
    }
  }, [presentedId, battleMapId, campaignCode, followPresentation]);

  // Waiting players have no canvas connection to receive map changes.
  useEffect(() => {
    if (!followPresentation || presentedId) return;
    const timer = window.setInterval(refetchNow, 4000);
    return () => window.clearInterval(timer);
  }, [followPresentation, presentedId, refetchNow]);
}
