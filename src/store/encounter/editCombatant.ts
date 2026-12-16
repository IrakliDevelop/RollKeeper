import {
  ensureStatBlockEntryIds,
  reconcileEntityAbilities,
  findEntryById,
} from '@/utils/statBlockAbilities';
import { useNPCStore } from '../npcStore';
import type { EncounterEntity } from '@/types/encounter';

export function editCombatant(
  e: EncounterEntity,
  updates: Partial<EncounterEntity>
): EncounterEntity {
  if (!updates.monsterStatBlock) return { ...e, ...updates };
  // Stat-block edits: normalize ids, then rebuild abilities
  // preserving usedUses (NPC config wins for linked entries).
  const normalized = ensureStatBlockEntryIds(updates.monsterStatBlock);
  const linkedNpc =
    e.npcSourceId && e.campaignCode
      ? useNPCStore.getState().getNPC(e.campaignCode, e.npcSourceId)
      : undefined;
  const abilities = reconcileEntityAbilities(
    normalized,
    e.abilities ?? [],
    linkedNpc ? id => findEntryById(linkedNpc.monsterStatBlock, id) : undefined
  );
  return {
    ...e,
    ...updates,
    monsterStatBlock: normalized,
    abilities,
  };
}
