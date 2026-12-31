'use client';
import { BattleMapMovement } from '../location-map/BattleMapMovement';

import { useCallback, useEffect, useState } from 'react';
import { FieldNotesCanvas, ViewportContext } from '@fieldnotes/react';
import { BattleMapMinimap } from '@/components/ui/campaign/location-map/BattleMapMinimap';
import { BattleMapExportControl } from '@/components/ui/campaign/location-map/BattleMapExportControl';
import { toExportViewport } from '@/components/ui/campaign/location-map/battleMapExport';
import { canvasAssetResolver } from '@/components/ui/campaign/location-map/canvasAssets';
import { useBoardTheme } from '@/components/ui/campaign/location-map/useBoardTheme';
import { BattleMapViewsControl } from '@/components/ui/campaign/location-map/BattleMapViewsControl';
import { PresenceControl } from '@/components/ui/campaign/location-map/PresenceControl';
import MarkerDetailPanel from '@/components/ui/campaign/location-map/MarkerDetailPanel';
import { ToastContainer, useToast } from '@/components/ui/feedback/Toast';
import {
  resolveFogRendererOptions,
  resolvePlayerFogStyle,
  useAppliedFogAppearance,
  useFogPresetControls,
} from '@/components/ui/campaign/location-map/fog';
import { useFogAppearanceProjection } from '@/components/ui/campaign/location-map/fog/useFogAppearanceProjection';
import { useBattleMapStore } from '@/store/battleMapStore';
import type { FogAppearance } from '@/types/battlemap';
import { PlayerPreview } from './PlayerPreview';
import { DmVttToolbar } from './DmVttToolbar';
import {
  useDmBattleMapCanvas,
  type DmBattleMapCanvasProps,
} from './DmBattleMapCanvas.hooks';
import {
  createRollKeeperFogPlugin,
  getViewportFogManager,
  setViewportFogStyle,
} from '@/lib/fieldnotesVtt';

export type { DmBattleMapCanvasProps };

/**
 * DM-role battle-map canvas: play tools (pan/select/draw/arrow/measure/
 * template) + a hidden `dmtoken` tool armed from the roster (Task 8), with
 * editor-identical persistence/live-sync and player-canvas-identical
 * provider/toolbar composition. See `DmBattleMapCanvas.hooks.ts` for the
 * init/persistence/connection wiring.
 */
export function DmBattleMapCanvas(props: DmBattleMapCanvasProps) {
  const boardTheme = useBoardTheme();
  const {
    children,
    sessionControls,
    tokenInfoToggle,
    campaignCode,
    battleMapId,
    onExportError,
  } = props;
  const {
    viewport,
    battleMap,
    tools,
    handleReady,
    handleClearDrawings,
    hiddenPlacementActive,
    handleToggleHiddenPlacement,
    hiddenElementCount,
    handleRevealAll,
    selectedElementId,
    selectedElementIsDmOnly,
    handleToggleSelectedDmOnly,
    measureSharing,
    handleSetMeasureSharing,
    pathSharing,
    handleSetPathSharing,
    movementDash,
    handleSetMovementDash,
    awarenessRoster,
    cursorSharing,
    handleSetCursorSharing,
    showPlayerCursors,
    handleSetShowPlayerCursors,
    handleGoToCameraView,
    handleSendCameraView,
    markerControls,
    tokenControls,
    selectedElementIsMarker,
    markerAudienceNotice,
    markerPanelOpen,
    markerPanelState,
    markerPanelIsDmOnly,
    handleSetMarkerAudience,
    handleCloseMarkerPanel,
    handleSaveMarkerDetail,
    handleDeleteMarker,
    portalState,
    fogControls,
  } = useDmBattleMapCanvas(props);
  const { toasts, addToast, dismissToast } = useToast();
  const updateBattleMap = useBattleMapStore(s => s.updateBattleMap);
  const { appearance: fogAppearance, fingerprint: fogFingerprint } =
    useAppliedFogAppearance(battleMap?.fogAppearance);
  const [fogPlugin] = useState(() =>
    createRollKeeperFogPlugin(resolveFogRendererOptions(fogAppearance))
  );
  useFogAppearanceProjection({
    enabled:
      Boolean(process.env.NEXT_PUBLIC_BATTLEMAP_RELAY_URL) &&
      battleMap !== undefined,
    campaignCode,
    battleMapId,
    dmId: props.dmId,
    appearance: fogAppearance,
    onError: () => {
      addToast({
        type: 'error',
        title: 'Fog appearance not shared',
        message:
          'Your local choice was saved, but connected viewers may still see the previous appearance. Reopen the map or change the setting to retry.',
      });
    },
  });

  useEffect(() => {
    if (viewport) {
      setViewportFogStyle(viewport, resolveFogRendererOptions(fogAppearance));
    }
    // fogFingerprint stands in for fogAppearance: same material, same effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport, fogFingerprint]);

  const handleFogAppearanceChange = useCallback(
    (appearance: FogAppearance) => {
      if (viewport) {
        setViewportFogStyle(viewport, resolveFogRendererOptions(appearance));
      }
      updateBattleMap(campaignCode, battleMapId, { fogAppearance: appearance });
    },
    [viewport, updateBattleMap, campaignCode, battleMapId]
  );
  const fogPresetControls = useFogPresetControls({
    campaignCode,
    viewport,
    applied: fogAppearance,
    onApply: handleFogAppearanceChange,
  });
  // Session-scoped only — pure UI state, no connection dependency. Off by
  // default; the DM opts in each session before a focus request can move
  // anyone else's camera.
  const [cameraSharing, setCameraSharing] = useState(false);

  return (
    <ViewportContext.Provider value={viewport}>
      <div className="bg-surface fixed inset-0">
        {viewport && (
          <div className="absolute bottom-16 left-3 z-20">
            <BattleMapMovement
              movable
              viewport={viewport}
              campaignCode={campaignCode}
              battleMapId={battleMapId}
              dash={movementDash}
              onDashChange={handleSetMovementDash}
            />
          </div>
        )}
        <FieldNotesCanvas
          tools={tools}
          defaultTool="hand"
          theme={boardTheme}
          onReady={handleReady}
          className="h-full w-full"
          snapToGrid
          options={{
            plugins: [fogPlugin],
            assets: canvasAssetResolver,
            requiredCapabilities: ['vtt:fog'],
          }}
        />
        {viewport && (
          <DmVttToolbar
            sessionControls={sessionControls}
            onClearDrawings={handleClearDrawings}
            tokenInfoToggle={tokenInfoToggle}
            hiddenPlacementActive={hiddenPlacementActive}
            onToggleHiddenPlacement={handleToggleHiddenPlacement}
            hiddenElementCount={hiddenElementCount}
            onRevealAll={handleRevealAll}
            selectedElementId={selectedElementId}
            selectedElementIsDmOnly={selectedElementIsDmOnly}
            onToggleSelectedDmOnly={handleToggleSelectedDmOnly}
            selectedElementIsMarker={selectedElementIsMarker}
            markerAudienceNotice={markerAudienceNotice}
            markerControls={markerControls}
            tokenControls={tokenControls}
            measureSharing={{
              enabled: measureSharing,
              onChange: handleSetMeasureSharing,
            }}
            movementControls={{
              sharing: {
                enabled: pathSharing,
                onChange: handleSetPathSharing,
              },
              dash: {
                enabled: movementDash,
                onChange: handleSetMovementDash,
              },
            }}
            fogControls={fogControls}
            fogPresetControls={fogPresetControls}
            exportControl={
              <>
                <PlayerPreview
                  viewport={viewport}
                  getHidden={() =>
                    useBattleMapStore
                      .getState()
                      .getBattleMap(campaignCode, battleMapId)
                      ?.dmOnlyElements ?? {}
                  }
                  getFogStyle={() => resolvePlayerFogStyle(fogAppearance)}
                />
                <BattleMapExportControl
                  getViewport={() => toExportViewport(viewport)}
                  name={battleMap?.name ?? 'battle-map'}
                  mapImageSize={battleMap?.mapImageSize}
                  getDmOnlyElements={() =>
                    useBattleMapStore
                      .getState()
                      .getBattleMap(campaignCode, battleMapId)
                      ?.dmOnlyElements ?? {}
                  }
                  getFogState={() => getViewportFogManager(viewport).getState()}
                  getFogStyle={() => resolvePlayerFogStyle(fogAppearance)}
                  onError={onExportError}
                />
              </>
            }
            viewsControl={
              <BattleMapViewsControl
                getViewport={() => viewport}
                views={battleMap?.cameraViews ?? []}
                sharingEnabled={cameraSharing}
                onSharingChange={setCameraSharing}
                onSaveView={(view, name) => {
                  const next = [
                    ...(battleMap?.cameraViews ?? []),
                    { id: crypto.randomUUID(), name, view },
                  ];
                  useBattleMapStore
                    .getState()
                    .updateBattleMap(campaignCode, battleMapId, {
                      cameraViews: next,
                    });
                }}
                onGoToView={handleGoToCameraView}
                onSend={handleSendCameraView}
                onRenameView={(id, name) => {
                  const next = (battleMap?.cameraViews ?? []).map(v =>
                    v.id === id ? { ...v, name } : v
                  );
                  useBattleMapStore
                    .getState()
                    .updateBattleMap(campaignCode, battleMapId, {
                      cameraViews: next,
                    });
                }}
                onDeleteView={id => {
                  const next = (battleMap?.cameraViews ?? []).filter(
                    v => v.id !== id
                  );
                  useBattleMapStore
                    .getState()
                    .updateBattleMap(campaignCode, battleMapId, {
                      cameraViews: next,
                    });
                }}
              />
            }
            presenceControl={
              <PresenceControl
                campaignCode={campaignCode}
                roster={awarenessRoster}
                cursorSharing={cursorSharing}
                onCursorSharingChange={handleSetCursorSharing}
                showPlayerCursors={showPlayerCursors}
                onShowPlayerCursorsChange={handleSetShowPlayerCursors}
              />
            }
          />
        )}
        {viewport && (
          <BattleMapMinimap placement="bottom-left" defaultCollapsed />
        )}

        {/* Mounted only while a marker is active. Painting and activation are
            connection-independent, so this panel opens with no relay URL
            configured — see `useMarkerRegistration` in the hook. */}
        {markerPanelOpen && (
          <MarkerDetailPanel
            open
            mode="dm"
            campaignCode={props.campaignCode}
            dmId={props.dmId}
            state={markerPanelState}
            portalState={portalState}
            onClose={handleCloseMarkerPanel}
            onSave={patch => {
              handleSaveMarkerDetail(patch);
              addToast({
                type: 'success',
                title: 'Marker saved',
                message: 'Marker details were updated.',
              });
              handleCloseMarkerPanel();
            }}
            onPersist={handleSaveMarkerDetail}
            onDelete={handleDeleteMarker}
            isDmOnly={markerPanelIsDmOnly}
            onAudienceChange={handleSetMarkerAudience}
            audienceNotice={markerAudienceNotice}
          />
        )}
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        {viewport && children}
      </div>
    </ViewportContext.Provider>
  );
}
