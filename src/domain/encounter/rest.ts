// Short and long rests for one combatant. When it is linked, the NPC store
// rests the NPC first (single-calculation rule) and these rules copy the
// fresh NPC results instead of resting the entity's snapshot again.
import type {
  CampaignNPC,
  EncounterEntity,
  MonsterAbility,
  MonsterStatBlock,
  NpcResource,
} from '@/types/encounter';
import { applyLongRest, applyShortRest } from '@/utils/npcResources';
import {
  findEntryById,
  getEntryAbilityConfig,
} from '@/utils/statBlockAbilities';

/** The fresh NPC results a linked entity copies after a short rest. */
export interface ShortRestMirror {
  resources: NpcResource[];
  usage: Record<string, number>;
  block: MonsterStatBlock | undefined;
}

/** The fresh NPC results a linked entity copies after a long rest. */
export interface LongRestMirror {
  resources: NpcResource[];
  block: MonsterStatBlock | undefined;
}

export function shortRestMirror(
  fresh: CampaignNPC | undefined
): ShortRestMirror {
  return {
    resources: fresh?.resources ?? [],
    usage: fresh?.abilityUsage ?? {},
    block: fresh?.monsterStatBlock,
  };
}

export function longRestMirror(fresh: CampaignNPC | undefined): LongRestMirror {
  return {
    resources: fresh?.resources ?? [],
    block: fresh?.monsterStatBlock,
  };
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

// Copy authoritative results; deletion is authoritative, so ids missing on
// the NPC are dropped, not rested.
function copyNpcResources(
  resources: NpcResource[],
  npcResources: NpcResource[]
): NpcResource[] {
  return resources
    .filter(r => npcResources.some(nr => nr.id === r.id))
    .map(r => {
      const nr = npcResources.find(n => n.id === r.id)!;
      return { ...r, usesExpended: nr.usesExpended };
    });
}

function resetShortRestAbility(a: MonsterAbility): MonsterAbility {
  return a.restType === 'short' ? { ...a, usedUses: 0 } : a;
}

function shortRestAbilities(
  abilities: MonsterAbility[],
  mirror: ShortRestMirror | null
): MonsterAbility[] {
  if (mirror === null) return abilities.map(resetShortRestAbility);
  return (
    abilities
      // Provenance decides: an 'npc'-sourced ability whose entry vanished
      // from the NPC was deleted → dropped. 'entity'-sourced (combat-added)
      // abilities survive.
      .filter(a => a.source !== 'npc' || isLiveNpcEntry(mirror.block, a.id))
      .map(a => {
        if (a.source === 'npc' && isLiveNpcEntry(mirror.block, a.id)) {
          return { ...a, usedUses: mirror.usage[a.id] ?? 0 };
        }
        return resetShortRestAbility(a);
      })
  );
}

/** Short rest. `mirror` is null when the entity is not backed by an NPC. */
export function applyEntityShortRest(
  entity: EncounterEntity,
  mirror: ShortRestMirror | null
): EncounterEntity {
  return {
    ...entity,
    ...(entity.resources
      ? {
          resources:
            mirror !== null
              ? copyNpcResources(entity.resources, mirror.resources)
              : applyShortRest(entity.resources),
        }
      : {}),
    ...(entity.abilities
      ? { abilities: shortRestAbilities(entity.abilities, mirror) }
      : {}),
  };
}

function resetSpellcasting(
  spellcasting: NonNullable<EncounterEntity['spellcasting']>
) {
  return {
    ...spellcasting,
    slots: spellcasting.slots
      ? Object.fromEntries(
          Object.entries(spellcasting.slots).map(([level, slot]) => [
            level,
            { ...slot, used: 0 },
          ])
        )
      : undefined,
    usedSpells: {},
  };
}

// Only filtered when the fresh NPC has a stat block; a linked NPC without
// one keeps every ability (unlike the short rest).
function longRestAbilities(
  abilities: MonsterAbility[],
  block: MonsterStatBlock | undefined
): MonsterAbility[] {
  return (
    block !== undefined
      ? abilities.filter(a => a.source !== 'npc' || isLiveNpcEntry(block, a.id))
      : abilities
  ).map(a => ({ ...a, usedUses: 0 }));
}

/** Long rest. `mirror` is null when the entity is not backed by an NPC. */
export function applyEntityLongRest(
  entity: EncounterEntity,
  mirror: LongRestMirror | null
): EncounterEntity {
  return {
    ...entity,
    currentHp: entity.maxHp,
    tempHp: 0,
    deathSaves: undefined,
    hasUsedReaction: false,
    concentrationSpell: undefined,
    ...(entity.spellcasting
      ? { spellcasting: resetSpellcasting(entity.spellcasting) }
      : {}),
    ...(entity.hitDice
      ? { hitDice: { ...entity.hitDice, current: entity.hitDice.max } }
      : {}),
    ...(entity.abilities
      ? { abilities: longRestAbilities(entity.abilities, mirror?.block) }
      : {}),
    ...(entity.legendaryActions
      ? { legendaryActions: { ...entity.legendaryActions, usedActions: 0 } }
      : {}),
    ...(entity.resources
      ? {
          resources:
            mirror !== null
              ? copyNpcResources(entity.resources, mirror.resources)
              : applyLongRest(entity.resources),
        }
      : {}),
  };
}
