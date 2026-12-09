// Pure helpers over encounters and their entities, shared by the encounter
// store's slices.
import type { Encounter, EncounterEntity } from '@/types/encounter';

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

// Sort entities by initiative (descending), with lair actions losing ties
export function getSortedEntities(
  entities: EncounterEntity[]
): EncounterEntity[] {
  // First pass: standard initiative sort
  const sorted = [...entities].sort((a, b) => {
    const aInit = a.initiative ?? -Infinity;
    const bInit = b.initiative ?? -Infinity;
    if (aInit !== bInit) return bInit - aInit;
    // Lair actions lose ties
    if (a.type === 'lair' && b.type !== 'lair') return 1;
    if (b.type === 'lair' && a.type !== 'lair') return -1;
    // Summons sort after their owner (non-summons first at same initiative)
    if (a.summonOwnerId && !b.summonOwnerId) return 1;
    if (b.summonOwnerId && !a.summonOwnerId) return -1;
    // Ties: preserve current order
    return 0;
  });

  // Second pass: move summons directly after their owner
  const result: EncounterEntity[] = [];
  const summonsByOwner = new Map<string, EncounterEntity[]>();

  // Group summons by owner
  for (const e of sorted) {
    if (e.summonOwnerId) {
      const list = summonsByOwner.get(e.summonOwnerId) ?? [];
      list.push(e);
      summonsByOwner.set(e.summonOwnerId, list);
    }
  }

  // Build result: each non-summon entity followed by its summons
  for (const e of sorted) {
    if (e.summonOwnerId) continue; // handled below their owner
    result.push(e);
    const ownerKey = e.playerCharacterId;
    if (ownerKey && summonsByOwner.has(ownerKey)) {
      result.push(...summonsByOwner.get(ownerKey)!);
      summonsByOwner.delete(ownerKey);
    }
  }

  // Append any orphaned summons (owner not in encounter)
  for (const summons of summonsByOwner.values()) {
    result.push(...summons);
  }

  return result;
}

export function applyTurnStart(
  entities: EncounterEntity[],
  incomingTurn: number
): EncounterEntity[] {
  return entities.map((e, i) => {
    if (i !== incomingTurn) return e;
    let next = e;
    if (next.hasUsedReaction) next = { ...next, hasUsedReaction: false };
    if (next.legendaryActions && next.legendaryActions.usedActions > 0) {
      next = {
        ...next,
        legendaryActions: { ...next.legendaryActions, usedActions: 0 },
      };
    }
    if (next.conditions.some(c => typeof c.rounds === 'number')) {
      next = {
        ...next,
        conditions: next.conditions
          .map(c =>
            typeof c.rounds === 'number' ? { ...c, rounds: c.rounds - 1 } : c
          )
          .filter(c => !(typeof c.rounds === 'number' && c.rounds <= 0)),
      };
    }
    return next;
  });
}
