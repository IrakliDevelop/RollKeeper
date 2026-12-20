import { useCallback, useEffect, useMemo, useRef } from 'react';

import { useBattleMapStore } from '@/store/battleMapStore';
import { useEncounterStore, getSortedEntities } from '@/store/encounterStore';
import { useActiveBattleMapId } from '@/hooks/useActiveBattleMapId';
import { useDmInitiativeSync } from '@/hooks/useDmInitiativeSync';
import { useTurnRequestSync } from '@/hooks/useTurnRequestSync';
import { buildSharedInitiative } from '@/utils/buildSharedInitiative';

interface UseDmVttInitiativeOptions {
  campaignCode: string;
  dmId: string;
  linkedEncounterIds: string[];
  battleMapId?: string;
  placedIndex?: ReadonlyMap<string, string[]>;
}

interface PublishedCombat {
  campaignCode: string;
  battleMapId?: string;
  encounterId: string;
}

function findHiddenCombatants(
  placedIndex: UseDmVttInitiativeOptions['placedIndex'],
  dmOnlyElements?: Readonly<Record<string, boolean>>
) {
  const ids = new Set<string>();
  if (placedIndex && dmOnlyElements) {
    for (const [entityId, tokens] of placedIndex) {
      if (tokens.length && tokens.every(id => dmOnlyElements[id]))
        ids.add(entityId);
    }
  }
  return ids;
}

export function useDmVttInitiative({
  campaignCode,
  dmId,
  linkedEncounterIds,
  battleMapId,
  placedIndex,
}: UseDmVttInitiativeOptions) {
  const encounters = useEncounterStore(state => state.encounters);
  const combatConfig = useEncounterStore(state => state.combatConfig);
  const nextTurn = useEncounterStore(state => state.nextTurn);
  const prevTurn = useEncounterStore(state => state.prevTurn);
  const dmOnlyElements = useBattleMapStore(state =>
    battleMapId
      ? state.battleMaps[campaignCode]?.[battleMapId]?.dmOnlyElements
      : undefined
  );
  const shownMapId = useActiveBattleMapId(battleMapId ? campaignCode : null);
  const canPublish = !battleMapId || shownMapId === battleMapId;
  const lastCombat = useRef<PublishedCombat | null>(null);
  const clearing = useRef(false);
  const { pushInitiative, retryFailedInitiative: retryPush } =
    useDmInitiativeSync({
      campaignCode,
      dmId,
    });

  const { encounter, activeCount } = useMemo(() => {
    const linked = encounters.filter(e => linkedEncounterIds.includes(e.id));
    const active = linked.filter(e => e.isActive);
    return {
      encounter: active[0] ?? (linked.length === 1 ? linked[0] : null),
      activeCount: active.length,
    };
  }, [encounters, linkedEncounterIds]);

  const activeEntity = useMemo(() => {
    if (!encounter?.isActive) return null;
    return getSortedEntities(encounter.entities)[encounter.currentTurn] ?? null;
  }, [encounter]);

  const hiddenIds = useMemo(
    () => findHiddenCombatants(placedIndex, dmOnlyElements),
    [placedIndex, dmOnlyElements]
  );

  const active = encounter?.isActive && encounter.campaignCode === campaignCode;

  useEffect(() => {
    if (active && encounter) {
      lastCombat.current = {
        campaignCode,
        battleMapId,
        encounterId: encounter.id,
      };
      if (!canPublish || (battleMapId && !placedIndex)) return;
      const state = buildSharedInitiative(encounter, combatConfig);
      if (battleMapId) state.battleMapId = battleMapId;
      state.turnOrder = state.turnOrder.filter(
        entry => !hiddenIds.has(entry.entityId)
      );
      if (state.currentEntityId && hiddenIds.has(state.currentEntityId)) {
        state.currentEntityId = null;
      }
      clearing.current = false;
      void pushInitiative(state);
      return;
    }

    const previous = lastCombat.current;
    if (
      previous?.campaignCode !== campaignCode ||
      previous.battleMapId !== battleMapId
    )
      return;
    lastCombat.current = null;
    clearing.current = true;
    // The API only clears a scoped tracker when it still represents this
    // encounter, including when the DM closes a fight on a private map.
    void pushInitiative({
      encounterId: previous.encounterId,
      battleMapId,
      isActive: false,
      round: 0,
      currentEntityId: null,
      turnOrder: [],
      enemyHpMode: combatConfig.enemyHpDisplay,
      enemyConditionsMode: combatConfig.enemyConditionsDisplay ?? 'off',
      updatedAt: new Date().toISOString(),
    });
  }, [
    active,
    battleMapId,
    canPublish,
    campaignCode,
    combatConfig,
    encounter,
    hiddenIds,
    placedIndex,
    pushInitiative,
  ]);

  useTurnRequestSync({
    campaignCode,
    encounterId: encounter?.id,
    isActive: canPublish && !!active,
  });

  const retryFailedInitiative = useCallback(async () => {
    if (canPublish || clearing.current) await retryPush();
  }, [canPublish, retryPush]);

  const handleNextTurn = useCallback(() => {
    if (encounter?.isActive) nextTurn(encounter.id);
  }, [encounter, nextTurn]);

  const handlePrevTurn = useCallback(() => {
    if (encounter?.isActive) prevTurn(encounter.id);
  }, [encounter, prevTurn]);

  return {
    canPublish,
    encounter,
    followNote:
      encounter && activeCount > 1 ? `Following: ${encounter.name}` : null,
    activeEntity,
    handleNextTurn,
    handlePrevTurn,
    retryFailedInitiative,
  };
}
