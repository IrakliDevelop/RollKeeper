import { closeCombatArchive } from '@/components/ui/encounter/combatLogLifecycle';
import { useCombatLogStore } from '@/store/combatLogStore';
import { useState } from 'react';

import { rollEntityInitiative } from '@/domain/encounter/initiative';
import { useBattleMapStore } from '@/store/battleMapStore';
import { useEncounterStore } from '@/store/encounterStore';
import { createEncounterRuleEnv } from '@/store/encounter/ruleEnv';

import { useMapPlayerRolls } from './useMapPlayerRolls';
import { useCombatantTokens } from './useCombatantTokens';

import type { Viewport } from '@fieldnotes/core';
import type { Encounter, EncounterEntity } from '@/types/encounter';

export interface MapCombatSetupOptions {
  campaignCode: string;
  dmId: string;
  canPublish: boolean;
  battleMapId: string;
  viewport: Viewport | null;
  encounter: Encounter | null;
  linkedEntities: EncounterEntity[];
}

function archiveStartedFight(campaignCode: string) {
  const id = useEncounterStore.getState().activeEncounterId;
  if (id) useCombatLogStore.getState().startArchive(id, campaignCode);
}

export function useMapCombatSetup({
  campaignCode,
  dmId,
  canPublish,
  battleMapId,
  viewport,
  encounter,
  linkedEntities,
}: MapCombatSetupOptions) {
  const map = useBattleMapStore(
    state => state.battleMaps[campaignCode]?.[battleMapId]
  );
  const placedIndex = useCombatantTokens(viewport?.store ?? null);
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [initiatives, setInitiatives] = useState<Record<string, number | null>>(
    {}
  );
  const [error, setError] = useState('');
  const startMapCombat = useEncounterStore(state => state.startMapCombat);
  const endCombat = useEncounterStore(state => state.endCombat);
  const addMapCombatants = useEncounterStore(state => state.addMapCombatants);
  const activeEncounter = encounter?.isActive ? encounter : null;
  const activeIds = new Set(activeEncounter?.entities.map(entity => entity.id));
  const actorIds = new Set(map?.actors?.map(actor => actor.id));
  const legacySetup = !placedIndex.size && actorIds.size === 0;

  const candidates = linkedEntities
    .filter(
      entity =>
        !activeIds.has(entity.id) &&
        (!actorIds.has(entity.id) || placedIndex.has(entity.id))
    )
    .map(entity => {
      const tokens = placedIndex.get(entity.id);
      const hidden = tokens?.every(id => map?.dmOnlyElements[id]) ?? false;
      const checkedByDefault =
        !activeEncounter &&
        (tokens !== undefined || legacySetup) &&
        (!entity.isHidden || tokens !== undefined) &&
        entity.playerDisposition !== 'neutral';
      return {
        entity,
        hidden,
        checked: !hidden && (selectedIds[entity.id] ?? checkedByDefault),
        initiative:
          entity.id in initiatives ? initiatives[entity.id] : entity.initiative,
      };
    });
  const participants = candidates.filter(candidate => candidate.checked);

  const players = participants
    .map(({ entity }) => entity)
    .filter(entity => entity.type === 'player' && entity.playerCharacterId);
  const rolls = useMapPlayerRolls({
    campaignCode,
    battleMapId,
    dmId,
    players,
    setInitiatives,
    enabled: open && !activeEncounter && canPublish,
  });

  function handleOpenChange(next: boolean) {
    setOpen(next);
    setSelectedIds({});
    setInitiatives({});
    setError('');
  }

  function handleRollInitiative() {
    const env = createEncounterRuleEnv();
    setInitiatives(previous => ({
      ...previous,
      ...Object.fromEntries(
        participants
          .filter(
            ({ entity }) => entity.type !== 'player' && !entity.summonOwnerId
          )
          .map(({ entity }) => [
            entity.id,
            entity.type === 'lair' ? 20 : rollEntityInitiative(entity, env),
          ])
      ),
    }));
  }

  function handleConfirm() {
    const entities = participants.map(({ entity, initiative }) => ({
      ...entity,
      initiative,
    }));
    if (activeEncounter) {
      addMapCombatants(activeEncounter.id, entities);
      handleOpenChange(false);
      return;
    }
    const started = startMapCombat(campaignCode, battleMapId, entities);
    if (started) {
      archiveStartedFight(campaignCode);
      handleOpenChange(false);
    } else
      setError(
        'Couldn’t start combat. End any other fight in this campaign and try again.'
      );
  }

  return {
    activeEncounter,
    players,
    rolls,
    candidates,
    endCombat: (id: string) => {
      endCombat(id);
      closeCombatArchive(id);
    },
    error,
    handleConfirm,
    handleOpenChange,
    handleRollInitiative,
    open,
    participants,
    setInitiatives,
    setSelectedIds,
  };
}
