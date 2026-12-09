// Short and long rests for a combatant, mirrored from the linked NPC. The
// rules live in @/domain/encounter/rest; the NPC rest calls stay here.
import { useNPCStore } from '@/store/npcStore';
import {
  applyEntityLongRest,
  applyEntityShortRest,
  longRestMirror,
  shortRestMirror,
  type LongRestMirror,
  type ShortRestMirror,
} from '@/domain/encounter/rest';
import { updateEntityInEncounter } from '@/store/encounter/entities';
import { resolveLinkedNpc } from '@/store/encounter/npcLink';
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
    let mirror: ShortRestMirror | null = null;
    const linked = resolveLinkedNpc(entity);
    if (linked?.npc) {
      const npc = linked.npc;
      useNPCStore.getState().shortRestNPC(npc.campaignCode, npc.id);
      const fresh = useNPCStore.getState().getNPC(npc.campaignCode, npc.id);
      mirror = shortRestMirror(fresh);
    }

    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => applyEntityShortRest(e, mirror)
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
    let mirror: LongRestMirror | null = null;
    const linked = resolveLinkedNpc(entityBefore);
    if (linked?.npc) {
      const npc = linked.npc;
      useNPCStore.getState().longRestNPC(npc.campaignCode, npc.id);
      const fresh = useNPCStore.getState().getNPC(npc.campaignCode, npc.id);
      mirror = longRestMirror(fresh);
    }

    set(state => ({
      encounters: updateEntityInEncounter(
        state.encounters,
        encounterId,
        entityId,
        e => applyEntityLongRest(e, mirror)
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
