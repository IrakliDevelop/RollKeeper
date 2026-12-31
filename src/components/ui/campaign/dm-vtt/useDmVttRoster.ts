'use client';

import { useMemo } from 'react';

import { useBattleMapStore } from '@/store/battleMapStore';
import { useEncounterStore } from '@/store/encounterStore';

import type { Encounter, EncounterEntity } from '@/types/encounter';

interface UseDmVttRosterOptions {
  campaignCode: string;
  battleMapId: string;
}

export function mergeMapCast(
  actors: EncounterEntity[],
  linkedEncounters: Encounter[],
  activeEncounterId: string | null
): EncounterEntity[] {
  const merged = new Map(actors.map(actor => [actor.id, actor]));
  const followed =
    linkedEncounters.find(e => e.isActive) ??
    linkedEncounters.find(e => e.id === activeEncounterId);
  for (const encounter of linkedEncounters) {
    for (const entity of encounter.entities) {
      if (!merged.has(entity.id) || encounter === followed)
        merged.set(entity.id, entity);
    }
  }
  return [...merged.values()];
}

export function useDmVttRoster({
  campaignCode,
  battleMapId,
}: UseDmVttRosterOptions) {
  const battleMap = useBattleMapStore(s =>
    s.getBattleMap(campaignCode, battleMapId)
  );
  const linkedEncounterIds = useMemo(
    () => battleMap?.linkedEncounterIds ?? [],
    [battleMap]
  );

  const encounters = useEncounterStore(s => s.encounters);
  const activeEncounterId = useEncounterStore(s => s.activeEncounterId);
  const actors = battleMap?.actors;
  const linkedEntities = useMemo(
    () =>
      mergeMapCast(
        actors ?? [],
        encounters.filter(encounter =>
          linkedEncounterIds.includes(encounter.id)
        ),
        activeEncounterId
      ),
    [actors, encounters, linkedEncounterIds, activeEncounterId]
  );

  return { battleMap, linkedEncounterIds, linkedEntities };
}
