import { addTrackerCombatant } from '@/components/ui/campaign/dm-vtt/addTrackerCombatant';
import { beforeEach, describe, expect, it } from 'vitest';

import { useBattleMapStore } from '@/store/battleMapStore';
import { useEncounterStore } from '@/store/encounterStore';
import { createMockEncounter, createMockEncounterEntity } from '@/test/helpers';

import type { BattleMap } from '@/types/battlemap';

const CAMPAIGN = 'MAPTEST';
const MAP = 'crypt';
const player = createMockEncounterEntity({ id: 'player', initiative: 15 });
const enemy = createMockEncounterEntity({ id: 'enemy', initiative: 20 });
const bystander = createMockEncounterEntity({
  id: 'bystander',
  initiative: 12,
});
const battleMap: BattleMap = {
  id: MAP,
  campaignCode: CAMPAIGN,
  name: 'Crypt',
  mapImageUrl: '',
  mapImageSize: { w: 200, h: 200 },
  canvasState: '',
  dmOnlyElements: {},
  gridEnabled: false,
  linkedEncounterIds: [],
  actors: [player, enemy, bystander],
  createdAt: '',
  updatedAt: '',
};

describe('map combat', () => {
  beforeEach(() => {
    useBattleMapStore.setState({ battleMaps: {} });
    useBattleMapStore.getState().addBattleMap(CAMPAIGN, battleMap);
    useEncounterStore.setState({
      encounters: [],
      encounterTombstones: {},
      activeEncounterId: null,
    });
  });

  it('uses encounter rules and returns combatants to the map with their identities and state', () => {
    const map = () => useBattleMapStore.getState().getBattleMap(CAMPAIGN, MAP);
    const store = useEncounterStore.getState();

    expect(store.startMapCombat(CAMPAIGN, MAP, [player, enemy])).toBe(true);
    expect(store.startMapCombat(CAMPAIGN, MAP, [player, enemy])).toBe(false);
    const id = map()!.linkedEncounterIds[0];
    expect(store.getEncounter(id)).toMatchObject({
      isActive: true,
      round: 1,
      currentTurn: 0,
      entities: [{ id: enemy.id }, { id: player.id }],
    });

    store.updateEntity(id, enemy.id, { currentHp: 1 });
    store.nextTurn(id);
    expect(store.getEncounter(id)?.currentTurn).toBe(1);
    store.endCombat(id);

    expect(store.getEncounter(id)).toBeUndefined();
    expect(map()).toMatchObject({
      linkedEncounterIds: [],
      actors: [player, { id: enemy.id, currentHp: 1 }, bystander],
    });
  });

  it('starts an existing linked encounter when all of its participants are chosen', () => {
    const encounter = createMockEncounter({
      campaignCode: CAMPAIGN,
      entities: [player, enemy],
    });
    useEncounterStore.setState({ encounters: [encounter] });
    useBattleMapStore.getState().linkEncounter(CAMPAIGN, MAP, encounter.id);
    const store = useEncounterStore.getState();

    expect(
      store.startMapCombat(CAMPAIGN, MAP, [
        { ...player, initiative: 30 },
        enemy,
      ])
    ).toBe(true);
    expect(store.getEncounter(encounter.id)).toMatchObject({
      isActive: true,
      entities: [{ id: player.id, initiative: 30 }, { id: enemy.id }],
    });
    store.endCombat(encounter.id);
    expect(store.getEncounter(encounter.id)?.isActive).toBe(false);
  });

  it('adds a combatant without changing the current turn or duplicating actors', () => {
    const store = useEncounterStore.getState();
    store.startMapCombat(CAMPAIGN, MAP, [player, enemy]);
    const id = useBattleMapStore.getState().getBattleMap(CAMPAIGN, MAP)!
      .linkedEncounterIds[0];
    store.addMapCombatants(id, [enemy, { ...bystander, initiative: 25 }]);

    expect(store.getEncounter(id)).toMatchObject({
      currentTurn: 1,
      entities: [{ id: bystander.id }, { id: enemy.id }, { id: player.id }],
    });
  });

  it('keeps the current turn when the tracker list is out of initiative order', () => {
    const store = useEncounterStore.getState();
    store.startMapCombat(CAMPAIGN, MAP, [player, enemy]);
    const id = useBattleMapStore.getState().getBattleMap(CAMPAIGN, MAP)!
      .linkedEncounterIds[0];
    // The tracker appends mid-fight without sorting.
    store.addEntity(
      id,
      createMockEncounterEntity({ id: 'late', initiative: 30 })
    );
    store.nextTurn(id);
    expect(store.getEncounter(id)?.entities[1].id).toBe(player.id);

    store.addMapCombatants(id, [bystander]);

    const encounter = store.getEncounter(id)!;
    expect(encounter.entities[encounter.currentTurn].id).toBe(player.id);
  });
});

describe('tracker changes in a map fight', () => {
  it('preserves the current turn on removal and keeps off-map additions after the fight', () => {
    useBattleMapStore.setState({ battleMaps: {} });
    useBattleMapStore.getState().addBattleMap(CAMPAIGN, battleMap);
    useEncounterStore.setState({ encounters: [], activeEncounterId: null });
    const store = useEncounterStore.getState();
    store.startMapCombat(CAMPAIGN, MAP, [enemy, player, bystander]);
    const id = useEncounterStore.getState().activeEncounterId!;
    store.nextTurn(id);
    store.updateEntity(id, enemy.id, { currentHp: 2 });
    store.removeEntity(id, enemy.id);
    expect(
      useBattleMapStore.getState().getBattleMap(CAMPAIGN, MAP)
    ).toMatchObject({
      combatEncounterId: id,
      actors: expect.arrayContaining([
        expect.objectContaining({ id: enemy.id, currentHp: 2 }),
      ]),
    });
    expect(store.getEncounter(id)?.currentTurn).toBe(0);
    addTrackerCombatant(CAMPAIGN, MAP, id, {
      ...enemy,
      name: 'Reinforcement',
      initiative: 24,
    });
    const fight = store.getEncounter(id)!;
    expect(fight.entities[fight.currentTurn].id).toBe(player.id);
    const reinforcement = fight.entities[0];
    expect(reinforcement.name).toBe('Reinforcement');
    store.updateEntity(id, reinforcement.id, { currentHp: 3 });
    store.endCombat(id);
    expect(
      useBattleMapStore.getState().getBattleMap(CAMPAIGN, MAP)?.actors
    ).toContainEqual(
      expect.objectContaining({ id: reinforcement.id, currentHp: 3 })
    );
  });
});
