// Links between encounter entities and their campaign NPC records in the
// NPC store: HP write-back, stat-edit write-back, ability reconcile and the
// linked-NPC lookups the ability, resource and rest actions route through.
import { useNPCStore } from '@/store/npcStore';
import {
  reconcileEntityAbilities,
  findEntryById,
  getEntryAbilityConfig,
} from '@/utils/statBlockAbilities';
import { buildNpcLibraryPatch } from '@/utils/npcLibrarySync';
import type {
  CampaignNPC,
  Encounter,
  EncounterEntity,
  MonsterStatBlock,
} from '@/types/encounter';

// Sync NPC entity HP/deathSaves back to persistent npcStore
export function syncNPCEntityToStore(
  encounters: Encounter[],
  encounterId: string,
  entityId: string
) {
  const enc = encounters.find(e => e.id === encounterId);
  const entity = enc?.entities.find(e => e.id === entityId);
  if (entity?.npcSourceId && entity.campaignCode) {
    useNPCStore.getState().updateNPC(entity.campaignCode, entity.npcSourceId, {
      currentHp: entity.currentHp,
      tempHp: entity.tempHp,
      // tempAc is intentionally not synced back: the NPC's temp AC is
      // free text (with source annotation) and must not be overwritten by
      // the entity's numeric combat value.
      deathSaves: entity.deathSaves
        ? {
            successes: entity.deathSaves.successes,
            failures: entity.deathSaves.failures,
          }
        : undefined,
    });
  }
}

// Sync a library-linked combatant's stat edits back to its NPC record (AC,
// max HP, initiative/proficiency bonus, and matched stat-block scalars/
// entries). Pure delegation to buildNpcLibraryPatch for the "what changed"
// decision — this just handles the "when" (linked + NPC still exists).
// Returns the patch that was written (null when nothing was written).
export function syncEntityStatsToLibrary(
  before: EncounterEntity | undefined,
  after: EncounterEntity | undefined
): Partial<CampaignNPC> | null {
  if (!before || !after?.npcSourceId || !after.campaignCode) return null;
  const npcStore = useNPCStore.getState();
  const npc = npcStore.getNPC(after.campaignCode, after.npcSourceId);
  if (!npc) return null;
  const patch = buildNpcLibraryPatch(before, after, npc);
  if (patch) npcStore.updateNPC(after.campaignCode, after.npcSourceId, patch);
  return patch;
}

// After a stat-block write-back the NPC's config (and its normalized,
// clamped abilityUsage) may have changed, so the reconcile done inside the
// entity edit (against the pre-write NPC) is stale. Rebuild abilities from
// the FRESH NPC and copy its authoritative usage — never re-apply it.
export function reconcileAbilitiesWithNpc(
  entity: EncounterEntity,
  npc: CampaignNPC
): EncounterEntity['abilities'] {
  if (!entity.monsterStatBlock) return entity.abilities;
  const usage = npc.abilityUsage ?? {};
  return reconcileEntityAbilities(
    entity.monsterStatBlock,
    entity.abilities ?? [],
    id => findEntryById(npc.monsterStatBlock, id)
  ).map(a =>
    a.source === 'npc'
      ? { ...a, usedUses: Math.min(usage[a.id] ?? 0, a.maxUses ?? 0) }
      : a
  );
}

/**
 * True when `id` still resolves to a trackable entry on the linked NPC's
 * stat block — used to decide whether an 'npc'-sourced ability survives a
 * rest. An entry that was deleted, or whose config became untrackable
 * (e.g. its uses/recharge markup was edited away), is not "live".
 */
export function isLiveNpcEntry(
  npcBlock: MonsterStatBlock | undefined,
  id: string
): boolean {
  const entry = findEntryById(npcBlock, id);
  return entry != null && getEntryAbilityConfig(entry) != null;
}

/**
 * Resolves the authoritative NPC for a linked entity. Returns:
 * - { npc } when the entity is NPC-linked and the NPC exists
 * - { npc: null } when the entity is linked but the NPC is gone (entity-only fallback)
 * - null when the entity is not linked at all
 */
export function resolveLinkedNpc(
  entity: EncounterEntity
): { npc: import('@/types/encounter').CampaignNPC | null } | null {
  if (!entity.npcSourceId || !entity.campaignCode) {
    return null;
  }
  const npc =
    useNPCStore.getState().getNPC(entity.campaignCode, entity.npcSourceId) ??
    null;
  return { npc };
}
