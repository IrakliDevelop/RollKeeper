'use client';

import type { SelectTool } from '@fieldnotes/core';
import { useState } from 'react';

import { PlayerDetailDialog } from '@/components/ui/campaign/PlayerDetailDialog';
import { TokenDecorationLayer } from '@/components/ui/campaign/token-overlay';
import { useDmTokenDecorations } from '@/components/ui/campaign/token-overlay/useDmTokenDecorations';
import { useTokenInfoMode } from '@/components/ui/campaign/token-overlay/useTokenInfoToggle';
import { ToastContainer } from '@/components/ui/feedback/Toast';
import { TooltipProvider } from '@/components/ui/primitives/Tooltip';

import { DmBattleMapCanvas } from './DmBattleMapCanvas';
import { CreatureDrawer } from './CreatureDrawer';
import { sheetPillEntity } from './CreatureDrawer/CreatureDrawer.utils';
import { CreatureSheetPill } from './CreatureSheetPill';
import { useDmVttScreen } from './DmVttScreen.hooks';
import { DmVttNpcDialog } from './DmVttNpcDialog';
import { DmVttTopBar } from './DmVttTopBar';
import { PlacementBanner } from './PlacementBanner';
import { RosterDragGhost } from './RosterDragGhost';
import { MapActorEditor } from './MapActorEditor';
import { MapCastControls } from './MapCastControls';
import { MapTracker } from './MapTracker';
import { useDmStore } from '@/store/dmStore';
import { MapCombatControls } from './MapCombatControls';
import { RosterTray } from './RosterTray';
import { StudioPanel } from './StudioPanel';
import { TokenDragDistanceBadge } from './TokenDragDistanceBadge';
import { TokenPlacementController } from './TokenPlacementController';
import { TurnControl } from './TurnControl';

import type { DmVttGridMode, DmVttMode } from './DmVttTopBar';

interface DmVttScreenProps {
  campaignCode: string;
  battleMapId: string;
  dmId: string;
  mode: DmVttMode;
  onModeChange: (mode: DmVttMode) => void;
}

/**
 * DM VTT play-mode screen: battle map canvas with the roster tray, studio
 * panel, turn control, drag-distance badge, and top chrome composed as
 * canvas children (so they share `useActiveTool` context, per
 * `TokenPlacementController`). The Selected tab's "View NPC details" action
 * is delegated to `DmVttNpcDialog` (mirrors `EncounterView`'s NPC statblock
 * viewer).
 */
export function DmVttScreen({
  campaignCode,
  battleMapId,
  dmId,
  mode,
  onModeChange,
}: DmVttScreenProps) {
  const vtt = useDmVttScreen({ campaignCode, battleMapId, dmId });
  const [rosterCollapsed, setRosterCollapsed] = useState(false);
  const [studioCollapsed, setStudioCollapsed] = useState(false);
  const [tokenInfoMode, cycleTokenInfo] = useTokenInfoMode(
    'rollkeeper-vtt-token-info-dm'
  );
  const decorations = useDmTokenDecorations(vtt.linkedEntities);

  const pillEntity = sheetPillEntity({
    entities: vtt.encounter?.entities,
    selectedEntityId: vtt.selectedEntityId,
    drawerOpen: vtt.creatureDrawer.entity !== null,
    placementPending: vtt.pendingPlacement !== null,
  });

  const gridMode: DmVttGridMode = vtt.battleMap?.gridEnabled
    ? (vtt.battleMap.gridSettings?.gridType ?? 'hex')
    : 'off';

  return (
    <DmBattleMapCanvas
      campaignCode={campaignCode}
      battleMapId={battleMapId}
      dmId={dmId}
      onStatus={vtt.onStatus}
      onPoke={vtt.onPoke}
      onViewportReady={vtt.onViewportReady}
      tokenConfigRef={vtt.tokenConfigRef}
      onSelectionChange={vtt.onSelectionChange}
      onOpenCombatant={vtt.creatureDrawer.open}
      tokenInfoToggle={{ mode: tokenInfoMode, onCycle: cycleTokenInfo }}
      onExportError={message =>
        vtt.addToast({ type: 'error', title: 'Export failed', message })
      }
      sessionControls={
        <DmVttTopBar
          campaignCode={campaignCode}
          battleMapId={battleMapId}
          dmId={dmId}
          mapName={vtt.battleMap?.name ?? 'Battle map'}
          status={vtt.status}
          gridMode={gridMode}
          onSetGridMode={vtt.setGridMode}
          mode={mode}
          onModeChange={onModeChange}
        />
      }
    >
      <TokenDecorationLayer decorations={decorations} mode={tokenInfoMode} />
      <TokenPlacementController
        pending={vtt.pendingPlacement}
        configRef={vtt.tokenConfigRef}
        onCancel={vtt.cancelPlacement}
      />
      {vtt.pendingPlacement && (
        <PlacementBanner
          entityName={vtt.pendingPlacement.entityName}
          onCancel={vtt.cancelPlacement}
        />
      )}
      {/* Floating panels' tooltips; the top bar sits under the dock's own
          provider and PlacementBanner (above) has no tooltip. */}
      <TooltipProvider>
        <div className="pointer-events-none absolute inset-0 z-10">
          <RosterTray
            castControls={
              <div className="flex flex-col gap-1">
                <MapCastControls
                  campaignCode={campaignCode}
                  battleMapId={battleMapId}
                  dmId={dmId}
                  viewport={vtt.status === 'live' ? vtt.viewport : null}
                />
                <MapActorEditor
                  campaignCode={campaignCode}
                  battleMapId={battleMapId}
                  actor={vtt.battleMap?.actors?.find(
                    a => a.id === vtt.selectedEntityId
                  )}
                  encounter={vtt.encounter}
                />
                <MapTracker
                  campaignCode={campaignCode}
                  battleMapId={battleMapId}
                  vtt={vtt}
                />
                <MapCombatControls
                  dmId={dmId}
                  canPublish={vtt.canPublish}
                  campaignCode={campaignCode}
                  battleMapId={battleMapId}
                  viewport={vtt.viewport}
                  encounter={vtt.encounter}
                  linkedEntities={vtt.linkedEntities}
                />
              </div>
            }
            hiddenElements={vtt.battleMap?.dmOnlyElements}
            entities={vtt.linkedEntities}
            placedIndex={vtt.placedIndex}
            armedEntityId={vtt.pendingPlacement?.config.entityId ?? null}
            onArmPlacement={entity =>
              !vtt.wasDrag() && vtt.armPlacement(entity)
            }
            onSelectEntity={id => {
              const ids = vtt.placedIndex.get(id);
              if (ids?.length && vtt.viewport) {
                vtt.viewport.setTool('select');
                vtt.viewport.toolManager
                  .getTool<SelectTool>('select')
                  ?.setSelection(ids);
              }
              vtt.selectEntity(id);
            }}
            onDragStart={vtt.startDrag}
            onViewPlayer={vtt.onViewPlayer}
            collapsed={rosterCollapsed}
            onToggleCollapsed={() => setRosterCollapsed(v => !v)}
            hasLinkedEncounter={vtt.linkedEncounterIds.length > 0}
          />
          <RosterDragGhost drag={vtt.drag} />
          {pillEntity && (
            <CreatureSheetPill
              name={pillEntity.name}
              onOpen={() => vtt.creatureDrawer.open(pillEntity.id)}
            />
          )}
          {vtt.actions &&
            (vtt.encounter?.isActive ||
              (vtt.selectedEntityId &&
                vtt.encounter?.entities.some(
                  e => e.id === vtt.selectedEntityId
                ))) && (
              <StudioPanel
                encounter={vtt.encounter}
                selectedEntityId={vtt.selectedEntityId}
                onSelectEntity={vtt.selectEntity}
                actions={vtt.actions}
                activeTab={vtt.studioTab}
                onTabChange={vtt.setStudioTab}
                encounterHref={
                  vtt.battleMap?.combatEncounterId === vtt.encounter?.id
                    ? undefined
                    : `/dm/campaign/${campaignCode}/encounters/${vtt.encounter?.id ?? ''}`
                }
                collapsed={studioCollapsed}
                onToggleCollapsed={() => setStudioCollapsed(v => !v)}
                followNote={vtt.followNote}
                onTokenIdentityChange={vtt.updateTokenIdentity}
              />
            )}
          {vtt.encounter?.isActive && (
            <TurnControl
              primary={vtt.canPublish}
              round={vtt.encounter.round}
              activeName={vtt.activeEntity?.name ?? '—'}
              onNext={vtt.handleNextTurn}
              onPrev={vtt.handlePrevTurn}
            />
          )}
          <TokenDragDistanceBadge
            viewport={vtt.viewport}
            canvasEl={vtt.getCanvasEl()}
          />
        </div>
      </TooltipProvider>
      {vtt.actions && (
        <CreatureDrawer
          entity={vtt.creatureDrawer.entity}
          actions={vtt.actions}
          isTurn={vtt.activeEntity?.id === vtt.creatureDrawer.entity?.id}
          onClose={vtt.creatureDrawer.close}
          onTokenIdentityChange={vtt.updateTokenIdentity}
        />
      )}
      <ToastContainer toasts={vtt.toasts} onDismiss={vtt.dismissToast} />
      <DmVttNpcDialog
        campaignCode={campaignCode}
        encounterId={vtt.encounter?.id}
        {...vtt.npcDialog}
      />
      <MapPlayerDialog campaignCode={campaignCode} {...vtt.playerDialog} />
    </DmBattleMapCanvas>
  );
}

function MapPlayerDialog({
  campaignCode,
  player,
  onClose,
}: ReturnType<typeof useDmVttScreen>['playerDialog'] & {
  campaignCode: string;
}) {
  const campaign = useDmStore(s => s.getCampaign(campaignCode));
  if (!player) return null;
  return (
    <PlayerDetailDialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
      player={player}
      customCounterLabel={campaign?.customCounterLabel}
      counterValue={campaign?.playerCounters?.[player.playerId] ?? 0}
      onAdjustCounter={
        campaign?.customCounterLabel
          ? delta =>
              useDmStore
                .getState()
                .adjustPlayerCounter(campaignCode, player.playerId, delta)
          : undefined
      }
    />
  );
}
