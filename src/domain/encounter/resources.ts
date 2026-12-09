// Class resources and legendary actions on one combatant. A linked NPC is
// the authority for resources: these rules compute against its values and
// mirror the result onto the entity's snapshot.
import type { EncounterEntity, NpcResource } from '@/types/encounter';

/** Resource deleted on the NPC: deletion is authoritative, drop the snapshot. */
export function dropResource(
  entity: EncounterEntity,
  resourceId: string
): EncounterEntity {
  return {
    ...entity,
    resources: entity.resources?.filter(r => r.id !== resourceId),
  };
}

/**
 * Spending against the NPC's resource: ok when enough uses remain, and the
 * expenditure the NPC and the entity should both hold afterwards.
 */
export function spendFromNpcResource(
  npcRes: NpcResource,
  amount: number
): { ok: boolean; usesExpended: number } {
  const ok = npcRes.maxUses - npcRes.usesExpended >= amount;
  const usesExpended = ok ? npcRes.usesExpended + amount : npcRes.usesExpended;
  return { ok, usesExpended };
}

/** Restoring against the NPC's resource, never below 0 expended. */
export function restoreToNpcResource(
  npcRes: NpcResource,
  amount: number
): number {
  return Math.max(0, npcRes.usesExpended - amount);
}

/** The NPC's resource list with one resource's expenditure set. */
export function withResourceExpended(
  resources: NpcResource[],
  resourceId: string,
  usesExpended: number
): NpcResource[] {
  return resources.map(r => (r.id === resourceId ? { ...r, usesExpended } : r));
}

/** Replaces the entity's snapshot of one resource with the NPC's copy. */
export function mirrorNpcResource(
  entity: EncounterEntity,
  npcRes: NpcResource,
  usesExpended: number
): EncounterEntity {
  return {
    ...entity,
    resources: entity.resources?.map(r =>
      r.id === npcRes.id ? { ...npcRes, usesExpended } : r
    ),
  };
}

/** Entity-local spend refusal: fewer uses left than the amount. */
export function lacksResourceUses(
  snapshot: NpcResource,
  amount: number
): boolean {
  return snapshot.maxUses - snapshot.usesExpended < amount;
}

export function spendEntityResource(
  entity: EncounterEntity,
  resourceId: string,
  amount: number
): EncounterEntity {
  return {
    ...entity,
    resources: entity.resources?.map(r =>
      r.id === resourceId ? { ...r, usesExpended: r.usesExpended + amount } : r
    ),
  };
}

export function restoreEntityResource(
  entity: EncounterEntity,
  resourceId: string,
  amount: number
): EncounterEntity {
  return {
    ...entity,
    resources: entity.resources?.map(r =>
      r.id === resourceId
        ? { ...r, usesExpended: Math.max(0, r.usesExpended - amount) }
        : r
    ),
  };
}

/**
 * Spends a legendary action. Returns the same entity when it has no pool,
 * the action is unknown, or the cost would pass the maximum.
 */
export function spendLegendaryAction(
  entity: EncounterEntity,
  actionId: string
): EncounterEntity {
  if (!entity.legendaryActions) return entity;
  const action = entity.legendaryActions.actions.find(a => a.id === actionId);
  if (!action) return entity;
  const newUsed = entity.legendaryActions.usedActions + action.cost;
  if (newUsed > entity.legendaryActions.maxActions) return entity;
  return {
    ...entity,
    legendaryActions: { ...entity.legendaryActions, usedActions: newUsed },
  };
}

/** Always writes legendaryActions, undefined when there is no pool. */
export function resetLegendaryActions(
  entity: EncounterEntity
): EncounterEntity {
  return {
    ...entity,
    legendaryActions: entity.legendaryActions
      ? { ...entity.legendaryActions, usedActions: 0 }
      : undefined,
  };
}
