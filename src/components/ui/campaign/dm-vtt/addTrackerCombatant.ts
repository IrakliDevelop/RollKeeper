import { useBattleMapStore } from '@/store/battleMapStore';
import { useEncounterStore } from '@/store/encounterStore';
import type { EncounterEntity } from '@/types/encounter';

// Tracker additions can fight off-map. Keep them in the roster for later
// placement, including after an ad hoc encounter is discarded.
export function addTrackerCombatant(
  campaignCode: string,
  battleMapId: string,
  encounterId: string,
  data: Omit<EncounterEntity, 'id'>
) {
  const maps = useBattleMapStore.getState();
  const map = maps.getBattleMap(campaignCode, battleMapId);
  const store = useEncounterStore.getState();
  if (
    !map?.linkedEncounterIds.includes(encounterId) ||
    !store.getEncounter(encounterId)?.isActive
  )
    return;
  const actor = { ...data, id: crypto.randomUUID() };
  if (map.combatEncounterId === encounterId || actor.type === 'player') {
    maps.updateBattleMap(campaignCode, battleMapId, {
      actors: [...(map.actors ?? []), actor],
      updatedAt: new Date().toISOString(),
    });
  }
  store.addMapCombatants(encounterId, [actor]);
}
