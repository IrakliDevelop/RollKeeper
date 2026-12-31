'use client';
import { BattleMapMovement } from './BattleMapMovement';
import type { SharedInitiativeState } from '@/types/sharedState';

import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CircleUserRound,
  Trash2,
  Eye,
  Minus,
  EyeOff,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/forms/button';
import { Tooltip, TooltipProvider } from '@/components/ui/primitives/Tooltip';
import { OVERLAY_SURFACE } from '@/components/ui/primitives/variants';
import type { TokenInfoMode } from '@/components/ui/campaign/token-overlay';
import {
  FieldNotesCanvas,
  ViewportContext,
  useActiveTool,
} from '@fieldnotes/react';
import {
  SelectTool,
  ArrowTool,
  PencilTool,
  type CanvasElement,
  type ElementActivationEvent,
  type Tool,
  type Viewport,
} from '@fieldnotes/core';
import type { PathTool } from '@fieldnotes/vtt';
import { MeasureTool } from '@fieldnotes/vtt';
import { BattleMapMinimap } from './BattleMapMinimap';
import { PlayerMapToolControls } from './PlayerMapToolControls';
import { BattleMapExportControl } from './BattleMapExportControl';
import { toExportViewport } from './battleMapExport';
import { canvasAssetResolver } from './canvasAssets';
import { useBoardTheme } from './useBoardTheme';
import { fitPlayerCamera } from './playerCameraFit';
import { playerCanRemove, playerTokenCharacterId } from './tokenIdentity';
import { PlayerHandTool } from './PlayerHandTool';
import { PlayerEraserTool } from './PlayerEraserTool';
import {
  createManagedBattleMapConnection,
  type BattleMapConnectionStatus,
} from '@/lib/battlemapSync';
import { configureFogView, resolvePlayerFogStyle } from './fog';
import {
  applyFogAppearanceMetadata,
  fetchAndApplyFogAppearance,
  getAppliedFogAppearance,
  startFogAppearancePoll,
} from './fog/fogAppearancePoll';
import DmLocationToolOptions, {
  type MovementControls,
} from './DmLocationToolOptions';
import { LiveSyncChip } from './LiveSyncChip';
import { mapToolDefs } from './mapToolDefs';
import { useMarkerRegistration } from './useMarkerRegistration';
import {
  isCombatantToken,
  useMerchantShopActivation,
} from './useMerchantShopActivation';
import { PlayerShopDialog } from '@/components/ui/campaign/player-shop';
import type { Currency } from '@/types/character';
import { useCloseMarkerPanelOnRemove } from './useCloseMarkerPanelOnRemove';
import { resolveMarkerPanelState } from './MarkerDetailPanel/MarkerDetailPanel.utils';
import MarkerDetailPanel from './MarkerDetailPanel';
import type { PublicMarkerDetail } from '@/types/battlemap';
import { ensurePlayerLayer, playerLayerId } from './playerLayer';
import {
  ensureCanonicalLayers,
  subscribePinCanonicalLayers,
} from './layerContract';
import { makeApplyRemoteLayer, publishOwnedLayers } from './layerSync';
import { attachRemoteLaserTrails } from './laserSync';
import { attachRemotePings } from './pingSync';
import { attachRemoteMeasurements } from './measureSync';
import { attachFocusReceiver } from './focusSync';
import {
  PlayerTokenTool,
  PlayerTemplateTool,
  tokenColorForId,
  tokenAvatarUrl,
  buildCircularTokenUrl,
} from './PlayerTokenTool';
import { useOwnTokenBackfill } from './useOwnTokenBackfill';
import { useOwnTokenPresent } from './useOwnTokenPresent';
import {
  SpellTemplateTool,
  type SpellTemplateConfig,
} from '@/components/ui/campaign/player-vtt/SpellTemplateTool';
import { createMovementPathTool } from './movementTool';
import { applyMovementCommit } from './movementCommit';
import { attachPathBroadcast, attachRemotePaths } from './pathSync';
import { characterWalkingSpeed } from './movementSpeed';
import { useCharacterStore } from '@/store/characterStore';
import { useCommittedShopSpend } from '@/hooks/useCommittedShopSpend';
import { attachAwarenessSync } from './awarenessSync';
import type { AwarenessSyncHandle } from './awarenessSync';
import { attachConnectionScope } from './connectionScope';
import { exposeStoreForE2E } from '@/lib/e2eStoreHandles';

import type { MovementResolution } from './movementTool';
import {
  createRollKeeperFogPlugin,
  getViewportFogManager,
  installVttGridController,
} from '@/lib/fieldnotesVtt';

interface PlayerBattleMapCanvasProps {
  initiative?: SharedInitiativeState | null;
  campaignCode: string;
  battleMapId: string;
  characterId: string;
  /**
   * Fallback display name for this client's own awareness identity, used
   * only while `character.playerName` (the character-store field) is
   * empty — see the identity effect in the component body.
   */
  characterName?: string;
  characterAvatar?: string;
  /** Chrome rendered INSIDE the ViewportContext.Provider (may use useActiveTool). */
  children?: React.ReactNode;
  /** Connection status surfaced upward (Live chip stays internal too). */
  onStatus?: (status: BattleMapConnectionStatus) => void;
  /** Relay poke passthrough (wire to useSharedCampaignState().refetchNow). */
  onPoke?: (feature: string) => void;
  /** Mutable config consumed by the registered SpellTemplateTool. */
  spellTemplateConfigRef?: React.MutableRefObject<SpellTemplateConfig | null>;
  /** Hide the island's Back to sheet link. */
  hideBackButton?: boolean;
  /** Hangs below the island and the movement strip (the casting banner). */
  toolControlsFooter?: React.ReactNode;
  /** Show/hide/compact toggle for the token decoration overlay (optional — non-VTT routes render no toggle). */
  tokenInfoToggle?: { mode: TokenInfoMode | null; onCycle: () => void };
  /** Surfaces export-control failures; the host owns the toast container. */
  onExportError: (message: string) => void;
  /**
   * Public marker details available to resolve a tapped pin's panel state.
   * No caller supplies this yet, and that is correct: `SyncedBattleMap.markers`
   * is declared but has no live producer (owner decision recorded in task B8)
   * — battle maps sync live over the relay rather than through the snapshot
   * payload. So today every shared marker a player taps resolves to the
   * `unpublished` state, which is exactly spec §6.6's behaviour: until a
   * detail arrives, a player tapping a shared marker sees its live `label`
   * and kind with a distinct "details not shared yet" state, because the
   * label rides the element itself. Defaults to `[]` so the panel still
   * resolves correctly with no producer wired.
   */
  markers?: PublicMarkerDetail[];
  /** `sharedState.transfers` — the pending item-transfer queue, already
   *  scoped to this character server-side. Fed into `useCommittedShopSpend`
   *  alongside the local purchase receipt so the shop dialog's effective
   *  purse survives a VTT reload, not just a dialog close/reopen. */
  pendingTransfers?: { id: string; costCopper?: number }[];
  /** Own-token double-tap → open the character sheet drawer (VTT sheet drawer). */
  onOpenOwnSheet?: () => void;
  /** A party member's token double-tap → open their read-only limited-view
   *  sheet, keyed by that token's `characterId`. */
  onOpenPartySheet?: (characterId: string) => void;
}

const EMPTY_PUBLIC_MARKERS: PublicMarkerDetail[] = [];
const EMPTY_APPLIED_TRANSFER_IDS: string[] = [];

const PLAYER_TOOLS: { name: string; label: string; Icon: LucideIcon }[] = [
  ...mapToolDefs(['hand', 'select']),
  { name: 'token', label: 'Place token', Icon: CircleUserRound },
  ...mapToolDefs(['pencil', 'eraser', 'arrow', 'measure', 'path', 'template']),
];

const ICON_BUTTON_CLASS = 'w-9 shrink-0 px-0';

const TOKEN_INFO_ICON: Record<TokenInfoMode, typeof Eye> = {
  full: Eye,
  compact: Minus,
  off: EyeOff,
};

const TOKEN_INFO_LABEL: Record<TokenInfoMode, string> = {
  full: 'Token info: full',
  compact: 'Token info: compact',
  off: 'Token info: hidden',
};

/**
 * This receive site's role for `attachFocusReceiver`. Pulled out to a named,
 * directly-assertable constant — swapping this literal with the display
 * page's `DISPLAY_FOCUS_OPTIONS` would otherwise pass type-check, lint, and
 * every test while making a DM's "send to the TV" move every player's
 * camera instead. See PlayerBattleMapCanvas.focusOptions.test.ts.
 */
export const PLAYER_FOCUS_OPTIONS = {
  role: 'player',
  color: '#F4C430',
} as const;

export function PlayerToolbar({
  status,
  hasSelection,
  onDeleteSelected,
  tokenInfoToggle,
  characterId,
  exportControl,
  showBackLink,
  movementControls,
}: {
  status: BattleMapConnectionStatus;
  hasSelection: boolean;
  onDeleteSelected: () => void;
  tokenInfoToggle?: { mode: TokenInfoMode | null; onCycle: () => void };
  characterId: string;
  exportControl?: React.ReactNode;
  showBackLink: boolean;
  movementControls?: MovementControls;
}) {
  const [activeTool, setTool] = useActiveTool();
  const TokenInfoIcon = tokenInfoToggle
    ? TOKEN_INFO_ICON[tokenInfoToggle.mode ?? 'compact']
    : null;
  const hasOwnToken = useOwnTokenPresent(characterId);
  useOwnTokenBackfill(characterId);
  const needsTokenHint =
    status === 'live' && !hasOwnToken && activeTool !== 'token';
  const hintId = useId();
  const toolRefs = useRef(new Map<string, HTMLButtonElement>());

  const setToolRef = (name: string) => (node: HTMLButtonElement | null) => {
    if (node) toolRefs.current.set(name, node);
    else toolRefs.current.delete(name);
  };

  // The tool row scrolls sideways on narrow screens; keep the active tool on
  // screen without moving the page.
  useEffect(() => {
    toolRefs.current.get(activeTool)?.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
    });
  }, [activeTool]);

  return (
    <TooltipProvider>
      <div
        className={`${OVERLAY_SURFACE} pointer-events-auto flex max-w-full min-w-0 flex-col overflow-hidden`}
      >
        <div
          data-testid="player-toolbar"
          className="flex items-center gap-2 p-1"
        >
          {showBackLink && (
            <>
              <Tooltip content="Back to sheet" side="bottom">
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="w-9 shrink-0 gap-1.5 px-0 lg:w-auto lg:px-3"
                  aria-label="Back to sheet"
                >
                  <Link href={`/player/characters/${characterId}`}>
                    <ArrowLeft size={16} aria-hidden />
                    <span className="hidden lg:inline">Back to sheet</span>
                  </Link>
                </Button>
              </Tooltip>
              <span aria-hidden className="bg-divider h-6 w-px shrink-0" />
            </>
          )}
          <div className="scrollbar-thin flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain">
            {PLAYER_TOOLS.map(({ name, label, Icon }) => (
              <Tooltip key={name} content={label} side="bottom">
                <Button
                  ref={setToolRef(name)}
                  variant="ghost"
                  size="sm"
                  disabled={name === 'token' && hasOwnToken}
                  selected={activeTool === name}
                  aria-pressed={activeTool === name}
                  onClick={() => setTool(name)}
                  className={ICON_BUTTON_CLASS}
                  aria-label={label}
                  aria-describedby={
                    name === 'token' && needsTokenHint ? hintId : undefined
                  }
                >
                  <Icon size={16} aria-hidden />
                </Button>
              </Tooltip>
            ))}
          </div>
          {(hasSelection ||
            (tokenInfoToggle && TokenInfoIcon) ||
            exportControl) && (
            <>
              <span aria-hidden className="bg-divider h-6 w-px shrink-0" />
              <div className="flex shrink-0 items-center gap-1">
                {hasSelection && (
                  <Tooltip content="Delete selected" side="bottom">
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={onDeleteSelected}
                      className={ICON_BUTTON_CLASS}
                      aria-label="Delete selected"
                    >
                      <Trash2 size={16} aria-hidden />
                    </Button>
                  </Tooltip>
                )}
                {tokenInfoToggle && TokenInfoIcon && (
                  <Tooltip
                    content={
                      TOKEN_INFO_LABEL[tokenInfoToggle.mode ?? 'compact']
                    }
                    side="bottom"
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={tokenInfoToggle.onCycle}
                      className={ICON_BUTTON_CLASS}
                      aria-label={
                        TOKEN_INFO_LABEL[tokenInfoToggle.mode ?? 'compact']
                      }
                    >
                      <TokenInfoIcon size={16} aria-hidden />
                    </Button>
                  </Tooltip>
                )}
                {exportControl}
              </div>
            </>
          )}
          <span className="shrink-0 pr-2">
            <LiveSyncChip status={status} />
          </span>
        </div>
        {/* The island's own border is the bottom edge; the row's would double it.
            Width 0 so the options row never widens the island (tools would
            shift on every tool switch); min-w-full stretches it back to the
            tool row's width and the row wraps. */}
        <div
          hidden={activeTool === 'hand' && !needsTokenHint}
          className="border-divider w-0 min-w-full border-t empty:hidden [&>div]:border-b-0"
        >
          <DmLocationToolOptions
            mode="battlemap"
            movementControls={movementControls}
            trailing={
              needsTokenHint ? (
                <span id={hintId} className="type-small text-body">
                  Place your token on the map
                </span>
              ) : undefined
            }
          />
        </div>
      </div>
    </TooltipProvider>
  );
}

/** Selected ids that still exist and that the player may delete. */
function removableSelection(vp: Viewport, ids: readonly string[]): string[] {
  return ids.filter(id => {
    const element = vp.store.getById(id);
    return element !== undefined && playerCanRemove(element);
  });
}

export function PlayerBattleMapCanvas({
  campaignCode,
  battleMapId,
  characterId,
  characterName,
  characterAvatar,
  children,
  initiative,
  onStatus: onStatusProp,
  onPoke,
  spellTemplateConfigRef,
  hideBackButton = false,
  toolControlsFooter,
  tokenInfoToggle,
  onExportError,
  markers: suppliedMarkers = EMPTY_PUBLIC_MARKERS,
  pendingTransfers,
  onOpenOwnSheet,
  onOpenPartySheet,
}: PlayerBattleMapCanvasProps) {
  const boardTheme = useBoardTheme();
  const fogPlugin = useMemo(() => createRollKeeperFogPlugin(), []);
  const [publishedMarkers, setPublishedMarkers] =
    useState<PublicMarkerDetail[]>(suppliedMarkers);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [status, setStatus] = useState<BattleMapConnectionStatus>('connecting');
  const [hasSelection, setHasSelection] = useState(false);
  const [activeMarkerElementId, setActiveMarkerElementId] = useState<
    string | null
  >(null);
  const connectionRef = useRef<{ stop: () => void } | null>(null);
  const laserCleanupRef = useRef<(() => void) | null>(null);
  // `viewport` is state, so a plain closure over it would be null inside a
  // tool built on the first render (mirrors DmBattleMapCanvas.hooks.ts).
  const viewportRef = useRef<Viewport | null>(null);
  const movementCommitUnsubRef = useRef<(() => void) | null>(null);
  const [movementDash, setMovementDash] = useState(false);
  const movementDashRef = useRef(false);
  const handleSetMovementDash = useCallback((enabled: boolean) => {
    movementDashRef.current = enabled;
    setMovementDash(enabled);
  }, []);
  // Own-character speed source (spec decision 3): character.speed + buffs,
  // fallback 30 ft when no character is loaded. Read live per path. Gated on
  // IDENTITY, not mere presence: `character` from `useCharacterStore` is
  // never null once a character has ever loaded, so during a roster switch
  // it can briefly still hold the PREVIOUS character's name/speed while
  // `characterId` (this route's prop) has already moved on — resolving to
  // null (→ the tool's own 30 ft default) until the store catches up avoids
  // stamping a path with the wrong character's name/speed.
  // Local input lock only. Never publish this flag to the DM's player layer.
  const waitingForTurn = Boolean(
    initiative?.isActive &&
      !initiative.turnOrder.some(
        entry =>
          entry.entityId === initiative.currentEntityId &&
          entry.playerCharacterId === characterId
      )
  );
  const waitingRef = useRef(waitingForTurn);
  waitingRef.current = waitingForTurn;
  useEffect(() => {
    if (!viewport) return;
    const layerId = playerLayerId(characterId);
    if (!viewport.layerManager.getLayer(layerId)) return;
    viewport.layerManager.updateLayerDirect(layerId, {
      locked: waitingForTurn,
    });
    if (waitingForTurn) {
      viewport.toolManager.getTool<SelectTool>('select')?.setSelection([]);
      viewport.setTool('hand');
    }
    viewport.requestRender();
  }, [viewport, characterId, waitingForTurn]);

  const ownMovementRef = useRef<MovementResolution | null>(null);
  const character = useCharacterStore(s => s.character);
  useEffect(() => {
    ownMovementRef.current =
      character && character.id === characterId
        ? { name: character.name, walkFeet: characterWalkingSpeed(character) }
        : null;
  }, [character, characterId]);
  // Awareness identity name: same identity gate as `ownMovementRef` above —
  // during a roster switch `character` can briefly still hold the PREVIOUS
  // character until the store catches up, so it only counts when its id
  // matches this route's `characterId`. Falls back to the `characterName`
  // prop when the character store has no `playerName` yet.
  const awarenessNameRef = useRef<string>(characterName ?? '');
  const awarenessRef = useRef<AwarenessSyncHandle | null>(null);
  useEffect(() => {
    const own = character && character.id === characterId ? character : null;
    const name = (own?.playerName || characterName || '').trim();
    awarenessNameRef.current = name;
    awarenessRef.current?.setIdentity({
      id: characterId,
      name,
      role: 'player',
    });
  }, [character, characterId, characterName]);
  // The connection is created once inside the fire-once `handleReady`
  // callback; a plain closure over `onPoke` would go stale if the prop's
  // identity changes later after the connection is already established.
  // Read the latest value via a ref instead.
  const onPokeRef = useRef(onPoke);
  onPokeRef.current = onPoke;
  // Read by the (single, canvas-retained) token tool at placement time;
  // starts as the square avatar and upgrades to the circular render async.
  const tokenSrcRef = useRef<string | null>(tokenAvatarUrl(characterAvatar));
  // Read at placement time by the (single, canvas-retained) token tool.
  const characterIdRef = useRef<string | null>(characterId);
  characterIdRef.current = characterId;

  // Read at gesture time via `sheetTokens` below — never captured, so a
  // parent re-render that hands in a new `onOpenOwnSheet` identity never
  // tears down and re-creates the marker registration effect.
  const onOpenOwnSheetRef = useRef(onOpenOwnSheet);
  onOpenOwnSheetRef.current = onOpenOwnSheet;
  const onOpenPartySheetRef = useRef(onOpenPartySheet);
  onOpenPartySheetRef.current = onOpenPartySheet;

  const refreshMarkers = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/campaign/${campaignCode}/battlemaps/${battleMapId}/markers`
      );
      if (!response.ok) return;
      const data = (await response.json()) as {
        markers?: PublicMarkerDetail[];
      };
      setPublishedMarkers(data.markers ?? []);
    } catch (error) {
      // Marker details are a best-effort companion to the live canvas relay.
      // Keep the last projection when the endpoint is unavailable; activation
      // can retry, and a marker poke will refresh connected clients later.
      console.warn('Failed to refresh marker details:', error);
    }
  }, [battleMapId, campaignCode]);

  useEffect(() => {
    setPublishedMarkers(suppliedMarkers);
    void refreshMarkers();
  }, [refreshMarkers, suppliedMarkers]);

  useEffect(() => {
    const avatar = tokenAvatarUrl(characterAvatar);
    tokenSrcRef.current = avatar;
    if (!avatar) return;
    let cancelled = false;
    void buildCircularTokenUrl(
      avatar,
      tokenColorForId(characterId),
      characterId
    ).then(url => {
      if (!cancelled && url) tokenSrcRef.current = url;
    });
    return () => {
      cancelled = true;
    };
  }, [characterAvatar, characterId]);

  const tools = useMemo<Tool[]>(() => {
    const color = tokenColorForId(characterId);
    // Shared instance: PlayerHandTool hands a press on a movable element off
    // to this select tool so the same gesture drags it.
    const selectTool = new SelectTool();
    return [
      new PlayerHandTool(selectTool),
      selectTool,
      new PlayerTokenTool(color, tokenSrcRef, characterIdRef),
      new PencilTool({ color, width: 3 }),
      new PlayerEraserTool(() => characterIdRef.current),
      new ArrowTool({ color, width: 2 }),
      new MeasureTool({ feetPerCell: 5 }),
      createMovementPathTool({
        getViewport: () => viewportRef.current,
        role: 'player',
        // `characterIdRef.current`, not the bare `characterId` closed over
        // here: this file's convention (see `characterIdRef` above) is to
        // read identity through the ref, not a construction-time capture.
        // `MovementToolConfig.characterId` is a plain string, not a live
        // getter, so this still freezes at whatever the ref holds THIS
        // render — a full fix (characterId tracking a route change with no
        // remount) needs an SDK-type change (a function instead of a
        // string) and is out of scope here; `movableTokenMatch` reads it
        // once per tool construction either way.
        characterId: characterIdRef.current ?? undefined,
        resolveMovement: () => ownMovementRef.current,
        isDashActive: () => movementDashRef.current,
      }),
      new PlayerTemplateTool({
        templateShape: 'circle',
        feetPerCell: 5,
        fillColor: `${color}80`,
        strokeColor: color,
        strokeWidth: 2,
        renderStyle: 'geometric',
      }),
      ...(spellTemplateConfigRef
        ? [new SpellTemplateTool(spellTemplateConfigRef)]
        : []),
    ];
  }, [characterId, spellTemplateConfigRef]);

  const handleMarkerActivate = useCallback(
    (event: ElementActivationEvent) => {
      setActiveMarkerElementId(event.element.id);
      void refreshMarkers();
    },
    [refreshMarkers]
  );

  // OUTSIDE the `if (relayUrl)` guard in `handleReady`, and NOT part of
  // `laserCleanupRef` or any other connection-scoped cleanup: painter
  // registration and single-tap activation are connection-independent (spec
  // §7.2) — players can open a marker's read-only panel with no relay URL
  // configured.
  // Merchant token → shop dialog (Task 11): shares this SAME registration's
  // `setActivation` slot via `isExtraActivatable`/`onActivateExtra` rather
  // than a second, independent `useMarkerRegistration`-shaped call — see
  // that hook's doc comment on why a second call would silently replace
  // this one instead of adding a recognized element kind.
  const {
    openShop,
    handleActivate: handleShopTokenActivate,
    closeShop,
  } = useMerchantShopActivation(campaignCode);

  // Own-token AND party-member-token double-tap → sheet drawer (VTT sheet
  // drawer): shares this SAME registration's `setActivation` slot via
  // `sheetTokens` rather than a second, independent
  // `useMarkerRegistration`-shaped call — see that hook's doc comment on why
  // a second call would silently replace this one instead of adding a
  // recognized element kind. A given player token is only activatable while
  // the matching handler is supplied: this client's own token needs
  // `onOpenOwnSheet`, another party member's needs `onOpenPartySheet`.
  const sheetTokens = useMemo(
    () => ({
      isActivatable: (el: Readonly<CanvasElement>) => {
        const id = playerTokenCharacterId(el);
        if (!id) return false;
        return id === characterId
          ? onOpenOwnSheetRef.current !== undefined
          : onOpenPartySheetRef.current !== undefined;
      },
      onActivate: (e: ElementActivationEvent) => {
        const id = playerTokenCharacterId(e.element);
        if (!id) return;
        if (id === characterId) onOpenOwnSheetRef.current?.();
        else onOpenPartySheetRef.current?.(id);
      },
    }),
    [characterId]
  );

  useMarkerRegistration({
    viewport,
    gesture: 'single',
    markerDetails: publishedMarkers,
    onActivateMarker: handleMarkerActivate,
    isExtraActivatable: element =>
      isCombatantToken(element) && !playerTokenCharacterId(element),
    onActivateExtra: handleShopTokenActivate,
    sheetTokens,
  });

  const ownCharacterCurrency: Currency | null =
    character && character.id === characterId ? character.currency : null;

  // Purchases committed this VTT visit but not yet debited from
  // `ownCharacterCurrency` — see `useCommittedShopSpend`'s doc comment for
  // why (queue vs. sessionStorage receipt union) and how it survives both
  // a dialog close/reopen and a full VTT reload. Guarded by the same
  // `character.id === characterId` identity check as `ownCharacterCurrency`
  // above, so a stale `characterStore` (e.g. mid roster-switch) can never
  // sweep receipts against a different character's ledger.
  const appliedTransferIdsRaw = useCharacterStore(s => s.appliedTransferIds);
  const appliedTransferIds =
    character && character.id === characterId
      ? appliedTransferIdsRaw
      : EMPTY_APPLIED_TRANSFER_IDS;
  const { committedCopper, recordCommit } = useCommittedShopSpend({
    characterId,
    pendingTransfers,
    appliedTransferIds,
  });

  const activeMarkerElement =
    activeMarkerElementId !== null
      ? (viewport?.store.getById(activeMarkerElementId) ?? null)
      : null;
  const markerPanelState = resolveMarkerPanelState(
    activeMarkerElement,
    publishedMarkers,
    'player'
  );
  const handleCloseMarkerPanel = useCallback(() => {
    setActiveMarkerElementId(null);
  }, []);

  const handleClaimLoot = useCallback(
    async (entryId: string, quantity: number): Promise<number> => {
      if (markerPanelState.kind !== 'ready')
        throw new Error('This loot container is no longer available.');
      const response = await fetch(
        `/api/campaign/${campaignCode}/battlemaps/${battleMapId}/markers`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-rollkeeper-csrf': '1',
          },
          body: JSON.stringify({
            playerId: characterId,
            markerId: markerPanelState.detail.id,
            entryId,
            quantity,
            requestId: crypto.randomUUID(),
          }),
        }
      );
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        markers?: PublicMarkerDetail[];
        claim?: { grantedQuantity?: number };
      };
      if (!response.ok) {
        throw new Error(
          data.error === 'depleted'
            ? 'Someone else claimed the last one.'
            : data.error === 'locked'
              ? 'This container is locked.'
              : 'Could not claim that item.'
        );
      }
      setPublishedMarkers(data.markers ?? []);
      return data.claim?.grantedQuantity ?? quantity;
    },
    [battleMapId, campaignCode, characterId, markerPanelState]
  );

  // `activeMarkerElement` above is a bare render-time `getById` with no store
  // subscription. When the DM hides a marker the relay sends the player a
  // REMOVE, and without this the open panel would keep showing the pin's
  // label and body until some unrelated re-render.
  useCloseMarkerPanelOnRemove(
    viewport,
    activeMarkerElementId,
    handleCloseMarkerPanel
  );

  const handleReady = (vp: Viewport) => {
    setViewport(vp);
    viewportRef.current = vp;
    // Mirrors the DM canvases (`DmBattleMapCanvas.hooks.ts`,
    // `DmLocationEditor.hooks.ts`) — dev/test-only, no-ops in production.
    exposeStoreForE2E('viewport', vp);

    const fogManager = fogPlugin.manager;
    installVttGridController(vp);
    configureFogView(fogManager, 'player', false);

    // Canonical bands: map (locked) at the bottom, DM annotations (locked
    // for players) above it, this player's own layer in the player band on
    // top — see layerContract.ts. ensurePlayerLayer runs AFTER ensure so the
    // player's own layer ends up active.
    ensureCanonicalLayers(vp, 'player');
    ensurePlayerLayer(vp, characterId);
    // Players never edit the DM annotations layer — keep it pinned locked so
    // their hit-testing and marquee skip DM content (the relay rejects their
    // writes to it anyway).
    subscribePinCanonicalLayers(vp, () => ({ annotationsLocked: true }));

    // Selection state for the touch-friendly delete button. Only elements
    // the player may remove count, so a selected party token alone hides it.
    const selectTool = vp.toolManager.getTool<SelectTool>('select');
    const hasRemovable = () =>
      removableSelection(vp, selectTool?.selectedIds ?? []).length > 0;
    if (selectTool) {
      selectTool.onSelectionChange(() => {
        setHasSelection(hasRemovable());
      });
    }
    vp.toolManager.onChange(() => {
      const active = vp.toolManager.activeTool?.name === 'select';
      setHasSelection(active ? hasRemovable() : false);
    });

    // Movement commit: connection-independent — moving a token needs no
    // relay connection at all, so this runs unconditionally, before the
    // relay-gated block below.
    movementCommitUnsubRef.current?.();
    const movementTool = vp.toolManager.getTool<PathTool>('path');
    if (movementTool) {
      movementCommitUnsubRef.current = movementTool.onCommit(emission => {
        applyMovementCommit(emission, {
          viewport: vp,
          role: 'player',
          // Built fresh inside this per-commit callback, reading the LIVE
          // ref rather than closing over `handleReady`'s `characterId` —
          // `handleReady` itself only runs once (passed as `onReady`), so a
          // bare `characterId` here would freeze at mount-time forever.
          characterId: characterIdRef.current ?? undefined,
          resolveMovement: () => ownMovementRef.current,
          // No combat log on the player surface this cycle (locked decision 2).
        });
      });
    }

    const relayUrl = process.env.NEXT_PUBLIC_BATTLEMAP_RELAY_URL;
    if (!relayUrl) return;
    // Re-attach: tear down the OLD connection-scoped handles BEFORE stopping
    // the old connection, so their final frames (awareness `cleared`, etc.)
    // ride the still-live socket — the same order the unmount effect uses.
    laserCleanupRef.current?.();
    laserCleanupRef.current = null;
    connectionRef.current?.stop();
    connectionRef.current = null;
    const ownLayerId = playerLayerId(characterId);
    const connection = createManagedBattleMapConnection({
      relayUrl,
      campaignCode,
      battleMapId,
      store: vp.store,
      clientId: characterId,
      tokenRequest: { role: 'player', battleMapId, playerId: characterId },
      fog: { manager: fogManager },
      // Layer definitions sync (replaces the unknown-layer mirror): remote
      // layers apply locked for players — hit-test and marquee skip content
      // they cannot edit (the relay rejects their writes to it anyway) —
      // while their own layer is never locked or removed by remote records.
      layers: {
        applyLayer: makeApplyRemoteLayer(vp, 'player', {
          ownLayerId,
          onApplied: () => {
            if (waitingRef.current)
              vp.layerManager.updateLayerDirect(ownLayerId, { locked: true });
            vp.requestRender();
          },
        }),
      },
      onStatus: s => {
        setStatus(s);
        onStatusProp?.(s);
        if (s === 'live') {
          requestAnimationFrame(() =>
            fitPlayerCamera(
              vp,
              fogManager.getState()?.definition.bounds ?? null
            )
          );
          // Managed sendPresence drops while not live, so the attach-time
          // frame may be lost; announce on every live transition (first
          // connect AND reconnect) — the heartbeat self-heals otherwise.
          awarenessRef.current?.announce();
        }
      },
      onTokenMetadata: meta => {
        applyFogAppearanceMetadata(
          vp,
          meta.fogAppearance,
          meta.fogAppearanceUpdatedAt
        );
      },
      onPoke: feature => {
        if (feature === 'markers') void refreshMarkers();
        if (feature === 'fog-appearance') {
          fetchAndApplyFogAppearance(
            vp,
            `/api/campaign/${campaignCode}/battlemaps/${battleMapId}/fog-appearance?role=player&playerId=${encodeURIComponent(characterId)}`
          );
        }
        onPokeRef.current?.(feature);
      },
    });
    connectionRef.current = connection;
    // Teach the room this player's own layer (the relay only accepts a
    // player's writes to player-<characterId>).
    publishOwnedLayers(
      vp,
      'player',
      def => connection.publishLayerUpsert(def),
      ownLayerId
    );
    // Render remote laser trails + map pings (DM pointer). Players do not
    // broadcast — product policy today; the wiring is role-based so enabling
    // them later is configuration, not code.
    //
    // The whole attach sequence runs inside a connection scope: if any
    // helper below throws, everything already created is unwound (in push
    // order) and the NEW connection is stopped before the error surfaces —
    // no half-attached handles, no orphaned socket. On success the returned
    // composite cleanup is what laserCleanupRef carries forward (unmount and
    // re-attach both call it before connection.stop()).
    try {
      laserCleanupRef.current = attachConnectionScope(connection, scope => {
        scope.push(attachRemoteLaserTrails(vp, connection));
        scope.push(attachRemotePings(vp, connection).dispose);
        scope.push(attachRemoteMeasurements(vp, connection).dispose);
        scope.push(
          attachFocusReceiver(vp, connection, PLAYER_FOCUS_OPTIONS).dispose
        );
        scope.push(attachRemotePaths(vp, connection).dispose);
        // Player self-paths always broadcast (spec decision 5) — no sharing
        // toggle on this surface.
        if (movementTool) {
          scope.push(
            attachPathBroadcast(movementTool, connection, {
              role: 'player',
              viewport: vp,
              // Players hold no dmOnlyElements state; DM-only elements never
              // reach them (relay canRead), so an own-token anchor cannot be
              // DM-only from this client's view.
              isDmOnlyElement: () => false,
              getElement: id => vp.store.getById(id) ?? null,
            }).dispose
          );
        }

        // Shared presence: players publish their cursor always (path
        // precedent — quiet-by-default is the DM's viewer switch), no
        // colour on the wire, never selection/tool; they draw the DM's
        // cursor only (awarenessSync CURSOR_RULES.player). No share or
        // viewer control on this surface. Pushed last so the `cleared`
        // frame rides the live socket before connection.stop().
        const awareness = attachAwarenessSync(vp, connection, {
          identity: {
            id: characterId,
            name: awarenessNameRef.current,
            role: 'player',
          },
          shareCursor: true,
          showPlayerCursors: true,
        });
        awarenessRef.current = awareness;
        scope.push(() => {
          awarenessRef.current = null;
          awareness.dispose();
        });

        scope.push(
          startFogAppearancePoll({
            viewport: vp,
            url: `/api/campaign/${campaignCode}/battlemaps/${battleMapId}/fog-appearance?role=player&playerId=${encodeURIComponent(characterId)}`,
          })
        );
      });
    } catch (error) {
      // attachConnectionScope already disposed every helper it saw and
      // stopped `connection`; drop the dead reference so unmount and the
      // next re-attach do not stop it twice, then surface the error.
      connectionRef.current = null;
      throw error;
    }
  };

  const handleDeleteSelected = useCallback(() => {
    const vp = viewport;
    if (!vp) return;
    const selectTool = vp.toolManager.getTool<SelectTool>('select');
    if (!selectTool) return;
    const ids = removableSelection(vp, selectTool.selectedIds);
    if (ids.length === 0) return;
    vp.removeElements(ids);
    selectTool.setSelection([]);
  }, [viewport]);

  useEffect(
    () => () => {
      laserCleanupRef.current?.();
      movementCommitUnsubRef.current?.();
      connectionRef.current?.stop();
    },
    []
  );

  return (
    <ViewportContext.Provider value={viewport}>
      <div className="bg-surface fixed inset-0">
        <FieldNotesCanvas
          tools={tools}
          defaultTool="hand"
          theme={boardTheme}
          onReady={handleReady}
          className="h-full w-full"
          options={{
            plugins: [fogPlugin],
            assets: canvasAssetResolver,
            requiredCapabilities: ['vtt:fog'],
          }}
          snapToGrid
        />
        <BattleMapBootstrapPrivacyCover status={status} />
        {viewport && (
          <PlayerMapToolControls footer={toolControlsFooter}>
            <PlayerToolbar
              status={status}
              hasSelection={hasSelection}
              onDeleteSelected={handleDeleteSelected}
              tokenInfoToggle={tokenInfoToggle}
              characterId={characterId}
              showBackLink={!hideBackButton}
              movementControls={{
                dash: {
                  enabled: movementDash,
                  onChange: handleSetMovementDash,
                },
              }}
              exportControl={
                <BattleMapExportControl
                  getViewport={() => toExportViewport(viewport)}
                  name="battle-map"
                  getFogState={() => getViewportFogManager(viewport).getState()}
                  getFogStyle={() =>
                    resolvePlayerFogStyle(getAppliedFogAppearance(viewport))
                  }
                  onError={onExportError}
                />
              }
            />
            <BattleMapMovement
              viewport={viewport}
              campaignCode={campaignCode}
              battleMapId={battleMapId}
              characterId={characterId}
              initiative={initiative}
              dash={movementDash}
              onDashChange={handleSetMovementDash}
            />
          </PlayerMapToolControls>
        )}
        {viewport && <BattleMapMinimap defaultCollapsed />}
        {/* Mounted only while a marker is active. Painting and activation
            are connection-independent, so this panel opens with no relay
            URL configured — see `useMarkerRegistration` above. Read-only:
            no `onSave`, no `onDelete` — the player surface asks for
            mode="player", which MarkerDetailPanel enforces structurally. */}
        {activeMarkerElementId !== null && (
          <MarkerDetailPanel
            open
            mode="player"
            state={markerPanelState}
            onClose={handleCloseMarkerPanel}
            onClaimLoot={handleClaimLoot}
          />
        )}
        {/* Mounted only once a merchant token's tap has been confirmed
            (Task 11) against the shop index and the shop's own live
            projection — see `useMerchantShopActivation`. `initialShop` is
            that SAME confirmed record, so this dialog never re-fetches the
            identical URL its own `useShopData` would otherwise fetch on
            open. `ownCharacterCurrency` guards against opening before this
            route's own character has loaded. */}
        {openShop && ownCharacterCurrency && (
          <PlayerShopDialog
            open
            onOpenChange={open => {
              if (!open) closeShop();
            }}
            campaignCode={campaignCode}
            npcId={openShop.npcId}
            playerId={characterId}
            initialShop={openShop.shop}
            purse={ownCharacterCurrency}
            committedCopper={committedCopper}
            onPurchaseCommitted={recordCommit}
          />
        )}
        {viewport && children}
      </div>
    </ViewportContext.Provider>
  );
}

/** Opaque until the authoritative element and fog snapshot has been applied. */
export function BattleMapBootstrapPrivacyCover({
  status,
  message,
}: {
  status: BattleMapConnectionStatus;
  message?: string;
}) {
  if (status === 'live') return null;
  return (
    <div
      data-testid="battlemap-bootstrap-privacy-cover"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#fff',
        background: '#000',
        pointerEvents: 'none',
      }}
    >
      {message ?? (status === 'denied' ? 'Access denied' : 'Connecting…')}
    </div>
  );
}
