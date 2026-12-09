// Initiative order of the combatants in an encounter.
import type { EncounterEntity } from '@/types/encounter';

// Initiative descending. Lair actions lose ties, then summons sort after
// non-summons; other ties keep their current order.
function compareInitiative(a: EncounterEntity, b: EncounterEntity): number {
  const aInit = a.initiative ?? -Infinity;
  const bInit = b.initiative ?? -Infinity;
  if (aInit !== bInit) return bInit - aInit;
  if (a.type === 'lair' && b.type !== 'lair') return 1;
  if (b.type === 'lair' && a.type !== 'lair') return -1;
  if (a.summonOwnerId && !b.summonOwnerId) return 1;
  if (b.summonOwnerId && !a.summonOwnerId) return -1;
  return 0;
}

function groupSummonsByOwner(
  sorted: EncounterEntity[]
): Map<string, EncounterEntity[]> {
  const summonsByOwner = new Map<string, EncounterEntity[]>();
  for (const e of sorted) {
    if (e.summonOwnerId) {
      const list = summonsByOwner.get(e.summonOwnerId) ?? [];
      list.push(e);
      summonsByOwner.set(e.summonOwnerId, list);
    }
  }
  return summonsByOwner;
}

// Sort entities by initiative (descending), with lair actions losing ties and
// each player's summons placed directly after that player.
export function getSortedEntities(
  entities: EncounterEntity[]
): EncounterEntity[] {
  const sorted = [...entities].sort(compareInitiative);
  const summonsByOwner = groupSummonsByOwner(sorted);
  const result: EncounterEntity[] = [];

  // Each non-summon entity followed by its summons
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
