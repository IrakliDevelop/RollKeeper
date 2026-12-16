import { snapFootprintCenter } from '@fieldnotes/vtt';

import { cellUnit } from '@/components/ui/campaign/location-map/cellUnit';
import {
  ANNOTATIONS_LAYER_ID,
  PLAYER_BAND_ORDER,
} from '@/components/ui/campaign/location-map/layerContract';
import { playerLayerId } from '@/components/ui/campaign/location-map/playerLayer';
import { playerTokenCharacterId } from '@/components/ui/campaign/location-map/tokenIdentity';
import { buildPlayerEntity } from '@/components/ui/encounter/combat-screen/AddCombatantDialog/buildEntity';
import { useBattleMapStore } from '@/store/battleMapStore';
import { useDmStore } from '@/store/dmStore';
import { useEncounterStore } from '@/store/encounterStore';
import { calculateCharacterArmorClass } from '@/utils/calculations';
import { mergePlayerSyncData } from '@/utils/encounterSync';

import {
  COMBATANT_TOKEN_KIND,
  dispositionColor,
  isCombatantToken,
  stampCombatantToken,
} from './combatantToken';

import type { CanvasElement, Point, Viewport } from '@fieldnotes/core';
import type { CampaignPlayerData } from '@/types/campaign';
import type {
  CombatantTokenKeys,
  TokenPlacementOptions,
} from './combatantToken';
import type { EncounterEntity } from '@/types/encounter';

export interface MapCastTarget {
  campaignCode: string;
  battleMapId: string;
  viewport: Viewport;
}

function castPoint(
  viewport: Viewport,
  center: Point,
  cells: number,
  unit: number
): Point {
  const side = unit * cells;
  const occupied = viewport.store
    .getAll()
    .filter(
      el => (isCombatantToken(el) || playerTokenCharacterId(el)) && 'size' in el
    );
  for (let offset = 0; offset <= occupied.length; offset++) {
    const point = { ...center, x: center.x + offset * (side + unit) };
    const snapped = snapFootprintCenter(point, cells, viewport.toolContext);
    if (
      !occupied.some(el => {
        if (!('size' in el) || !el.size) return false;
        return (
          snapped.x - side / 2 < el.position.x + el.size.w &&
          snapped.x + side / 2 > el.position.x &&
          snapped.y - side / 2 < el.position.y + el.size.h &&
          snapped.y + side / 2 > el.position.y
        );
      })
    )
      return point;
  }
  return center;
}

export function mapCastTokenOptions(
  { campaignCode, battleMapId, viewport }: MapCastTarget,
  entity: EncounterEntity
): TokenPlacementOptions {
  const maps = useBattleMapStore.getState();
  const map = maps.getBattleMap(campaignCode, battleMapId);
  const stored = map?.actors?.find(actor => actor.id === entity.id);
  if (!stored) return {};
  const characterId = stored.playerCharacterId;
  return {
    characterId,
    layerId: characterId
      ? partyLayer(viewport, stored, characterId)
      : ANNOTATIONS_LAYER_ID,
    beforeAdd: map?.hiddenActorIds?.[stored.id]
      ? id => maps.setDmOnly(campaignCode, battleMapId, id, true)
      : undefined,
  };
}

function stampMapActor(
  target: MapCastTarget,
  actor: EncounterEntity,
  point: Point,
  findSpace = false
): CanvasElement {
  const { viewport } = target;
  const options = mapCastTokenOptions(target, actor);
  const unit = cellUnit(viewport.toolContext);
  return stampCombatantToken(
    {
      entityId: actor.id,
      name: actor.name,
      avatarUrl: actor.avatarUrl,
      color: actor.color ?? dispositionColor(actor),
      tokenSize: actor.tokenSize,
      ...options,
    },
    findSpace ? castPoint(viewport, point, actor.tokenSize ?? 1, unit) : point,
    viewport.toolContext
  );
}

export function placeMapCreatures(
  target: MapCastTarget,
  creatures: Omit<EncounterEntity, 'id'>[],
  hidden: boolean,
  point: Point
): boolean {
  const maps = useBattleMapStore.getState();
  const { campaignCode, battleMapId } = target;
  const map = maps.getBattleMap(campaignCode, battleMapId);
  if (!map || !creatures.length) return false;
  const actors = creatures.map(creature => ({
    ...creature,
    id: crypto.randomUUID(),
  }));
  const hiddenActorIds = { ...map.hiddenActorIds };
  if (hidden) for (const actor of actors) hiddenActorIds[actor.id] = true;
  maps.updateBattleMap(campaignCode, battleMapId, {
    actors: [...(map.actors ?? []), ...actors],
    ...(hidden && { hiddenActorIds }),
    updatedAt: new Date().toISOString(),
  });
  const columns = Math.ceil(Math.sqrt(actors.length));
  const spacing =
    cellUnit(target.viewport.toolContext) *
    Math.max(1, ...actors.map(a => a.tokenSize ?? 1));
  target.viewport.transaction(() => {
    actors.forEach((actor, i) =>
      stampMapActor(
        target,
        actor,
        {
          x: point.x + (i % columns) * spacing,
          y: point.y + Math.floor(i / columns) * spacing,
        },
        actors.length > 1
      )
    );
  });
  return true;
}

function createPartyActor(
  player: CampaignPlayerData,
  campaignCode: string
): EncounterEntity {
  const char = player.characterData;
  const colors = useDmStore.getState().getCampaign(campaignCode)?.playerColors;
  const entity = {
    ...buildPlayerEntity(
      {
        id: player.characterId,
        name: player.characterName,
        class: char.class?.name ?? '',
        level: char.level ?? 1,
        armorClass: calculateCharacterArmorClass(char),
        currentHp: char.hitPoints?.current ?? 0,
        maxHp: char.hitPoints?.max ?? 0,
        dexterity: char.abilities?.dexterity ?? 10,
      },
      campaignCode,
      colors
    ),
    id: crypto.randomUUID(),
  };
  return { ...entity, ...mergePlayerSyncData(entity, player) };
}

function partyLayer(
  viewport: Viewport,
  actor: EncounterEntity,
  characterId: string
): string {
  const layerId = playerLayerId(characterId);
  const layers = viewport.layerManager;
  if (!layers.getLayer(layerId)) {
    layers.addLayerDirect({
      id: layerId,
      name: actor.name,
      visible: true,
      locked: false,
      order: PLAYER_BAND_ORDER,
      opacity: 1,
    });
  }
  return layerId;
}

function planPartyPlacement(
  player: CampaignPlayerData,
  campaignCode: string,
  candidates: EncounterEntity[],
  elements: CanvasElement[]
) {
  const characterId = player.characterId;
  const ownedToken = elements.find(
    el => playerTokenCharacterId(el) === characterId
  );
  const linkedToken = elements.find(
    el =>
      isCombatantToken(el) &&
      candidates.some(entity => entity.id === el.entityId)
  );
  const token = ownedToken ?? linkedToken;
  const tokenActor =
    token && isCombatantToken(token)
      ? candidates.find(entity => entity.id === token.entityId)
      : undefined;
  const actor =
    tokenActor ?? candidates[0] ?? createPartyActor(player, campaignCode);
  const needsUpdate =
    !tokenActor || !ownedToken || token?.layerId !== playerLayerId(characterId);
  return { actor, token, needsUpdate };
}

export function placeMapParty(
  target: MapCastTarget,
  players: CampaignPlayerData[],
  point: Point
): number {
  const { campaignCode, battleMapId, viewport } = target;
  const maps = useBattleMapStore.getState();
  const map = maps.getBattleMap(campaignCode, battleMapId);
  if (!map) return 0;

  const actors = [...(map.actors ?? [])];
  const linkedPlayers = useEncounterStore
    .getState()
    .encounters.filter(e => map.linkedEncounterIds?.includes(e.id))
    .flatMap(e => e.entities)
    .filter(entity => entity.type === 'player');
  const planned = new Map<
    string,
    { actor: EncounterEntity; token?: CanvasElement }
  >();
  const elements = viewport.store.getAll();

  for (const player of players) {
    const characterId = player.characterId;
    if (!characterId || !player.characterData || planned.has(characterId))
      continue;
    const candidates = [...actors, ...linkedPlayers].filter(
      entity => entity.playerCharacterId === characterId
    );
    const { actor, token, needsUpdate } = planPartyPlacement(
      player,
      campaignCode,
      candidates,
      elements
    );
    if (!actors.some(entity => entity.id === actor.id)) actors.push(actor);
    if (needsUpdate) planned.set(characterId, { actor, token });
  }

  if (actors.length !== (map.actors?.length ?? 0)) {
    maps.updateBattleMap(campaignCode, battleMapId, {
      actors,
      updatedAt: new Date().toISOString(),
    });
  }
  if (planned.size === 0) return 0;
  viewport.transaction(() => {
    for (const [characterId, { actor, token }] of planned) {
      if (token) {
        const layerId = partyLayer(viewport, actor, characterId);
        const ownership = {
          layerId,
          characterId,
          entityId: actor.id,
          tokenKind: COMBATANT_TOKEN_KIND,
        } satisfies Partial<CanvasElement> & CombatantTokenKeys;
        viewport.store.update(token.id, ownership);
      } else {
        stampMapActor(target, actor, point, true);
      }
    }
  });
  return planned.size;
}
