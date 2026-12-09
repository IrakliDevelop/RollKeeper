// Pure helpers over encounters and their entities, shared by the encounter
// store's slices.
import type { Encounter, EncounterEntity } from '@/types/encounter';

// Moved to the encounter rules; re-exported so importers stay unchanged.
export { getSortedEntities } from '@/domain/encounter/order';
export { applyTurnStart } from '@/domain/encounter/turns';

// Helper to update an entity within an encounter
export function updateEntityInEncounter(
  encounters: Encounter[],
  encounterId: string,
  entityId: string,
  updater: (entity: EncounterEntity) => EncounterEntity
): Encounter[] {
  return encounters.map(enc => {
    if (enc.id !== encounterId) return enc;
    return {
      ...enc,
      updatedAt: new Date().toISOString(),
      entities: enc.entities.map(e => (e.id === entityId ? updater(e) : e)),
    };
  });
}

export function updateEncounterById(
  encounters: Encounter[],
  encounterId: string,
  updater: (enc: Encounter) => Encounter
): Encounter[] {
  return encounters.map(enc => (enc.id === encounterId ? updater(enc) : enc));
}
