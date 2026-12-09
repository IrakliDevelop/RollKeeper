// Ability uses and inventory charges on one combatant. A linked NPC is the
// authority for 'npc'-sourced abilities: the store spends on the NPC and
// these rules only mirror its fresh data onto the encounter entity.
//
// Refusals return null. A refusal check reads the entity the store looked
// up; the matching apply function runs on the entity inside the store's
// update, as the store always did.
import type {
  CampaignNPC,
  EncounterEntity,
  NPCInventoryItem,
  NpcResource,
  StatBlockEntry,
} from '@/types/encounter';
import type { InventoryCost } from '@/types/character';
import { isValidResourceAmount } from '@/utils/npcResources';
import {
  findEntryById,
  getEntryAbilityConfig,
} from '@/utils/statBlockAbilities';

/**
 * The NPC entry behind an ability, or null when it was deleted or is no
 * longer trackable (deletion is authoritative: the ability is dropped).
 */
export function trackableNpcEntry(
  npc: CampaignNPC,
  abilityId: string
): StatBlockEntry | null {
  const npcEntry = findEntryById(npc.monsterStatBlock, abilityId);
  if (!npcEntry || !getEntryAbilityConfig(npcEntry)) return null;
  return npcEntry;
}

export function dropAbility(
  entity: EncounterEntity,
  abilityId: string
): EncounterEntity {
  return {
    ...entity,
    abilities: entity.abilities?.filter(a => a.id !== abilityId),
  };
}

function setAbilityUsed(
  entity: EncounterEntity,
  abilityId: string,
  usedUses: number
) {
  return entity.abilities?.map(a =>
    a.id === abilityId ? { ...a, usedUses } : a
  );
}

function mirrorResourceUsage(
  entity: EncounterEntity,
  freshResources: NpcResource[]
) {
  return entity.resources!.map(r => {
    const nr = freshResources.find(n => n.id === r.id);
    return nr ? { ...r, usesExpended: nr.usesExpended } : r;
  });
}

/**
 * After the NPC store ran a use (success or rejection): copy the NPC's
 * counter, and its resources and inventory when the entry costs them.
 */
export function mirrorNpcAbilityUse(
  entity: EncounterEntity,
  abilityId: string,
  npcEntry: StatBlockEntry,
  fresh: CampaignNPC | undefined
): EncounterEntity {
  const freshUsed = fresh?.abilityUsage?.[abilityId] ?? 0;
  const freshResources = fresh?.resources;
  const freshInventory = fresh?.inventory;
  return {
    ...entity,
    abilities: setAbilityUsed(entity, abilityId, freshUsed),
    ...(npcEntry.resourceCost && freshResources && entity.resources
      ? { resources: mirrorResourceUsage(entity, freshResources) }
      : {}),
    ...(npcEntry.inventoryCost && freshInventory
      ? { inventory: freshInventory.map(item => ({ ...item })) }
      : {}),
  };
}

/** After the NPC store ran a restore: copy the NPC's counter. */
export function mirrorNpcAbilityRestore(
  entity: EncounterEntity,
  abilityId: string,
  fresh: CampaignNPC | undefined
): EncounterEntity {
  const freshUsed = fresh?.abilityUsage?.[abilityId] ?? 0;
  return { ...entity, abilities: setAbilityUsed(entity, abilityId, freshUsed) };
}

/** The resource and inventory snapshots an entity-local use leaves behind. */
export interface AbilityUsePlan {
  resources: NpcResource[] | undefined;
  inventory: NPCInventoryItem[] | undefined;
}

// Resources after paying `entry`'s resource cost, or null when refused.
function payResourceCost(
  entity: EncounterEntity,
  entry: StatBlockEntry | undefined
): { resources: NpcResource[] | undefined } | null {
  const cost = entry?.resourceCost;
  if (!cost) return { resources: entity.resources };
  if (!isValidResourceAmount(cost.amount)) return null; // atomic rejection
  const resource = entity.resources?.find(r => r.id === cost.resourceId);
  if (!resource) return null;
  if (resource.maxUses - resource.usesExpended < cost.amount) return null;
  return {
    resources: entity.resources!.map(r =>
      r.id === cost.resourceId
        ? { ...r, usesExpended: r.usesExpended + cost.amount }
        : r
    ),
  };
}

function takeFromStack(
  inventory: NPCInventoryItem[] | undefined,
  cost: InventoryCost
) {
  return inventory?.map(candidate =>
    candidate.id === cost.inventoryItemId
      ? { ...candidate, quantity: candidate.quantity - cost.quantity }
      : candidate
  );
}

// Inventory after paying `entry`'s inventory cost, or null when refused.
function payInventoryCost(
  entity: EncounterEntity,
  entry: StatBlockEntry | undefined
): { inventory: NPCInventoryItem[] | undefined } | null {
  const inventoryCost = entry?.inventoryCost;
  if (!inventoryCost) return { inventory: entity.inventory };
  if (!isValidResourceAmount(inventoryCost.quantity)) return null;
  const item = entity.inventory?.find(
    candidate => candidate.id === inventoryCost.inventoryItemId
  );
  if (!item || item.quantity < inventoryCost.quantity) return null;
  return { inventory: takeFromStack(entity.inventory!, inventoryCost) };
}

/**
 * Entity-local use (entity-sourced ability, unlinked entity, or NPC gone).
 * The combined cost is atomic against the entity's own snapshots; null when
 * refused (unknown ability, no uses left, cost unpaid or malformed).
 */
export function planAbilityUse(
  entity: EncounterEntity,
  abilityId: string
): AbilityUsePlan | null {
  const target = entity.abilities?.find(a => a.id === abilityId);
  if (!target) return null;
  const max = target.maxUses ?? Infinity;
  if (target.usedUses >= max) return null;
  const entry = findEntryById(entity.monsterStatBlock, abilityId);
  const paidResources = payResourceCost(entity, entry);
  if (!paidResources) return null;
  const paidInventory = payInventoryCost(entity, entry);
  if (!paidInventory) return null;
  return {
    resources: paidResources.resources,
    inventory: paidInventory.inventory,
  };
}

/** Applies a planned entity-local use. Always writes both snapshots. */
export function applyAbilityUse(
  entity: EncounterEntity,
  abilityId: string,
  plan: AbilityUsePlan
): EncounterEntity {
  return {
    ...entity,
    abilities: entity.abilities?.map(a =>
      a.id === abilityId ? { ...a, usedUses: a.usedUses + 1 } : a
    ),
    resources: plan.resources,
    inventory: plan.inventory,
  };
}

/** Entity-local restore: one use back, never below 0. */
export function restoreAbilityUse(
  entity: EncounterEntity,
  abilityId: string
): EncounterEntity {
  return {
    ...entity,
    abilities: entity.abilities?.map(a =>
      a.id === abilityId ? { ...a, usedUses: Math.max(0, a.usedUses - 1) } : a
    ),
  };
}

/**
 * The inventory cost an entry charges, or null when the entry is unknown,
 * charges nothing, or its quantity is malformed.
 */
export function inventoryEntryCost(
  entity: EncounterEntity,
  entryId: string
): InventoryCost | null {
  const entry = findEntryById(entity.monsterStatBlock, entryId);
  const cost = entry?.inventoryCost;
  if (!entry || !cost || !isValidResourceAmount(cost.quantity)) return null;
  return cost;
}

/** The entity's stack covering `cost`, or null when it is missing or short. */
export function stackForCost(
  entity: EncounterEntity,
  cost: InventoryCost
): NPCInventoryItem | null {
  const item = entity.inventory?.find(
    candidate => candidate.id === cost.inventoryItemId
  );
  if (!item || item.quantity < cost.quantity) return null;
  return item;
}

export function spendInventoryCost(
  entity: EncounterEntity,
  cost: InventoryCost
): EncounterEntity {
  return { ...entity, inventory: takeFromStack(entity.inventory, cost) };
}

/** After the NPC store spent an entry: copy the NPC's inventory. */
export function mirrorNpcInventory(
  entity: EncounterEntity,
  fresh: CampaignNPC | undefined
): EncounterEntity {
  return { ...entity, inventory: fresh?.inventory?.map(item => ({ ...item })) };
}
