// Short and long rests for a combatant, mirrored from the linked NPC.
import { useNPCStore } from '@/store/npcStore';
import { applyShortRest, applyLongRest } from '@/utils/npcResources';
import { updateEntityInEncounter } from '@/store/encounter/entities';
import { isLiveNpcEntry, resolveLinkedNpc } from '@/store/encounter/npcLink';
import type { MonsterStatBlock, NpcResource } from '@/types/encounter';
import type { EncounterSlice } from '@/store/encounter/types';

const createShortRestAction: EncounterSlice<'shortRestEntity'> = (
  set,
  get
) => ({
  shortRestEntity: (encounterId, entityId) => {
    const enc = get().encounters.find(e => e.id === encounterId);
    const entity = enc?.entities.find(e => e.id === entityId);
    if (!entity) return;

    // Single-calculation rule: when linked, npcStore.shortRestNPC is the
    // one place the resource math runs; the entity copies the results.
    let npcResources: NpcResource[] | null = null;
    let npcUsage: Record<string, number> | null = null;
    let npcBlock: MonsterStatBlock | undefined;
    const linked = resolveLinkedNpc(entity);
    if (linked?.npc) {
      const npc = linked.npc;
      useNPCStore.getState().shortRestNPC(npc.campaignCode, npc.id);
      const fresh = useNPCStore.getState().getNPC(npc.campaignCode, npc.id);
      npcResources = fresh?.resources ?? [];
      npcUsage = fresh?.abilityUsage ?? {};
      npcBlock = fresh?.monsterStatBlock;
    }

    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          ...(e.resources
            ? {
                resources:
                  npcResources !== null
                    ? // Copy authoritative results; deletion is authoritative,
                      // so ids missing on the NPC are dropped, not rested.
                      e.resources
                        .filter(r => npcResources!.some(nr => nr.id === r.id))
                        .map(r => {
                          const nr = npcResources!.find(n => n.id === r.id)!;
                          return { ...r, usesExpended: nr.usesExpended };
                        })
                    : applyShortRest(e.resources),
              }
            : {}),
          ...(e.abilities
            ? {
                abilities:
                  npcUsage !== null
                    ? e.abilities
                        // Provenance decides: an 'npc'-sourced ability whose
                        // entry vanished from the NPC was deleted → dropped.
                        // 'entity'-sourced (combat-added) abilities survive.
                        .filter(
                          a =>
                            a.source !== 'npc' || isLiveNpcEntry(npcBlock, a.id)
                        )
                        .map(a => {
                          if (
                            a.source === 'npc' &&
                            isLiveNpcEntry(npcBlock, a.id)
                          ) {
                            return { ...a, usedUses: npcUsage![a.id] ?? 0 };
                          }
                          return a.restType === 'short'
                            ? { ...a, usedUses: 0 }
                            : a;
                        })
                    : e.abilities.map(a =>
                        a.restType === 'short' ? { ...a, usedUses: 0 } : a
                      ),
              }
            : {}),
        })
      ),
    }));
  },
});

const createLongRestAction: EncounterSlice<'longRestEntity'> = (set, get) => ({
  longRestEntity: (encounterId, entityId) => {
    const encBefore = get().encounters.find(e => e.id === encounterId);
    const entityBefore = encBefore?.entities.find(e => e.id === entityId);
    if (!entityBefore) return;

    // Mirror first — longRestNPC is where NPC-side math (incl. resources) runs.
    let npcResources: NpcResource[] | null = null;
    let npcBlockForLongRest: MonsterStatBlock | undefined;
    const linked = resolveLinkedNpc(entityBefore);
    if (linked?.npc) {
      const npc = linked.npc;
      useNPCStore.getState().longRestNPC(npc.campaignCode, npc.id);
      const fresh = useNPCStore.getState().getNPC(npc.campaignCode, npc.id);
      npcResources = fresh?.resources ?? [];
      npcBlockForLongRest = fresh?.monsterStatBlock;
    }

    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => ({
          ...e,
          currentHp: e.maxHp,
          tempHp: 0,
          deathSaves: undefined,
          hasUsedReaction: false,
          concentrationSpell: undefined,
          ...(e.spellcasting
            ? {
                spellcasting: {
                  ...e.spellcasting,
                  slots: e.spellcasting.slots
                    ? Object.fromEntries(
                        Object.entries(e.spellcasting.slots).map(
                          ([level, slot]) => [level, { ...slot, used: 0 }]
                        )
                      )
                    : undefined,
                  usedSpells: {},
                },
              }
            : {}),
          ...(e.hitDice
            ? { hitDice: { ...e.hitDice, current: e.hitDice.max } }
            : {}),
          ...(e.abilities
            ? {
                abilities: (npcBlockForLongRest !== undefined
                  ? e.abilities.filter(
                      a =>
                        a.source !== 'npc' ||
                        isLiveNpcEntry(npcBlockForLongRest, a.id)
                    )
                  : e.abilities
                ).map(a => ({ ...a, usedUses: 0 })),
              }
            : {}),
          ...(e.legendaryActions
            ? {
                legendaryActions: {
                  ...e.legendaryActions,
                  usedActions: 0,
                },
              }
            : {}),
          ...(e.resources
            ? {
                resources:
                  npcResources !== null
                    ? e.resources
                        .filter(r => npcResources!.some(nr => nr.id === r.id))
                        .map(r => {
                          const nr = npcResources!.find(n => n.id === r.id)!;
                          return { ...r, usesExpended: nr.usesExpended };
                        })
                    : applyLongRest(e.resources),
              }
            : {}),
        })
      ),
    }));
  },
});

export const createRestSlice: EncounterSlice<
  'shortRestEntity' | 'longRestEntity'
> = (set, get) => ({
  ...createShortRestAction(set, get),
  ...createLongRestAction(set, get),
});
