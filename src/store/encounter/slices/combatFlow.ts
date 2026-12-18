// Starting and ending combat and moving through turns. The rules live in
// @/domain/encounter/turns.
import {
  advanceTurn,
  endCombat,
  rewindTurn,
  startCombat,
} from '@/domain/encounter/turns';
import { useBattleMapStore } from '@/store/battleMapStore';
import { generateEncounterId } from '@/store/encounter/ids';
import { updateEncounterById } from '@/store/encounter/entities';
import { createEncounterRuleEnv } from '@/store/encounter/ruleEnv';
import type { EncounterSlice } from '@/store/encounter/types';
import type { Encounter, EncounterEntity } from '@/types/encounter';

export function preserveMapCombatants(
  encounter: Encounter,
  changedEntities: ReadonlyMap<string, EncounterEntity>,
  ending = true
) {
  const sourceEncounters = new Set<string>();
  const maps = useBattleMapStore.getState();
  const campaignCode = encounter.campaignCode;
  let generatedForMap = false;

  if (!encounter.isActive || !campaignCode) {
    return { sourceEncounters, generatedForMap };
  }

  for (const map of maps.getBattleMaps(campaignCode)) {
    if (!map.linkedEncounterIds.includes(encounter.id)) continue;
    const generated = map.combatEncounterId === encounter.id;
    const sourceIds = map.linkedEncounterIds.filter(id => id !== encounter.id);
    if (generated) {
      generatedForMap = true;
      sourceIds.forEach(id => sourceEncounters.add(id));
    }
    if (generated || map.actors?.some(actor => changedEntities.has(actor.id))) {
      maps.updateBattleMap(campaignCode, map.id, {
        ...(map.actors && {
          actors: map.actors.map(
            actor => changedEntities.get(actor.id) ?? actor
          ),
        }),
        updatedAt: new Date().toISOString(),
        ...(generated &&
          ending && {
            combatEncounterId: undefined,
            linkedEncounterIds: sourceIds,
          }),
      });
    }
  }

  return { sourceEncounters, generatedForMap };
}

export const createCombatFlowSlice: EncounterSlice<
  'startCombat' | 'startMapCombat' | 'endCombat' | 'nextTurn' | 'prevTurn'
> = (set, get) => ({
  startCombat: encounterId => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        startCombat(enc, env)
      ),
    }));
  },

  startMapCombat: (campaignCode, battleMapId, entities) => {
    const maps = useBattleMapStore.getState();
    const map = maps.getBattleMap(campaignCode, battleMapId);
    if (!map || !entities.length) return false;

    const linked = get().encounters.filter(encounter =>
      map.linkedEncounterIds.includes(encounter.id)
    );
    // Initiative is shared campaign-wide, so a second fight would replace it.
    if (
      get().encounters.some(
        encounter =>
          encounter.isActive &&
          (encounter.campaignCode === campaignCode ||
            linked.includes(encounter))
      )
    )
      return false;

    const ids = new Set(entities.map(entity => entity.id));
    const existing = linked.find(
      encounter =>
        encounter.entities.length === ids.size &&
        encounter.entities.every(entity => ids.has(entity.id))
    );
    const env = createEncounterRuleEnv();
    const encounter = startCombat(
      {
        id: generateEncounterId(),
        name: map.name,
        currentTurn: 0,
        round: 0,
        isActive: false,
        sortOrder: 'initiative',
        createdAt: env.now,
        updatedAt: env.now,
        ...existing,
        entities,
        campaignCode,
      },
      env
    );

    if (!existing) {
      maps.updateBattleMap(campaignCode, battleMapId, {
        combatEncounterId: encounter.id,
        linkedEncounterIds: [...map.linkedEncounterIds, encounter.id],
      });
    }
    set(state => ({
      encounters: existing
        ? updateEncounterById(state.encounters, existing.id, () => encounter)
        : [...state.encounters, encounter],
      activeEncounterId: encounter.id,
    }));
    return true;
  },

  endCombat: encounterId => {
    const encounter = get().getEncounter(encounterId);
    if (!encounter) return;
    const env = createEncounterRuleEnv();
    const changedEntities = new Map(
      encounter.entities.map(entity => [entity.id, entity])
    );
    const { sourceEncounters, generatedForMap } = preserveMapCombatants(
      encounter,
      changedEntities
    );

    set(state => ({
      encounters: state.encounters.map(current => {
        if (current.id === encounterId) return endCombat(current, env);
        if (current.isActive || !sourceEncounters.has(current.id))
          return current;
        if (!current.entities.some(entity => changedEntities.has(entity.id)))
          return current;
        return {
          ...current,
          entities: current.entities.map(
            entity => changedEntities.get(entity.id) ?? entity
          ),
          updatedAt: env.now,
        };
      }),
    }));
    if (generatedForMap) get().deleteEncounter(encounterId);
  },

  nextTurn: encounterId => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        advanceTurn(enc, env)
      ),
    }));
  },

  prevTurn: encounterId => {
    const env = createEncounterRuleEnv();
    set(state => ({
      encounters: updateEncounterById(state.encounters, encounterId, enc =>
        rewindTurn(enc, env)
      ),
    }));
  },
});
