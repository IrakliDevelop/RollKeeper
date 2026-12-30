import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { buildSeedBundle, type SeedBundle } from '../bundle';
import {
  SEED_BATTLE_MAP_ID,
  SEED_CAMPAIGN_CODE,
  SEED_DM_ID,
  SEED_ENCOUNTER_IDS,
  SEED_STORE_KEYS,
  SEED_STORE_VERSIONS,
} from '../constants';
import { loadSeedSources } from '../server/loadSources';
import { migrateCharacterData } from '@/store/character/migrate';
import type { SeedSources } from '../sources';
import type { BattleMap } from '@/types/battlemap';
import type { CampaignNPC, Encounter } from '@/types/encounter';
import type { PlayerCharacter } from '@/types/player';

let sources: SeedSources;
let bundle: SeedBundle;

beforeAll(async () => {
  sources = await loadSeedSources();
  bundle = buildSeedBundle(sources);
}, 60_000);

function stateOf<T>(key: string): T {
  return (JSON.parse(bundle.entries[key]) as { state: T }).state;
}

function roster(): PlayerCharacter[] {
  return stateOf<{ characters: PlayerCharacter[] }>(SEED_STORE_KEYS.player)
    .characters;
}

function encounters(): Encounter[] {
  return stateOf<{ encounters: Encounter[] }>(SEED_STORE_KEYS.encounter)
    .encounters;
}

function battleMap(): BattleMap {
  return stateOf<{ battleMaps: Record<string, Record<string, BattleMap>> }>(
    SEED_STORE_KEYS.battleMap
  ).battleMaps[SEED_CAMPAIGN_CODE][SEED_BATTLE_MAP_ID];
}

function npcs(): CampaignNPC[] {
  return stateOf<{ npcsByCampaign: Record<string, CampaignNPC[]> }>(
    SEED_STORE_KEYS.npc
  ).npcsByCampaign[SEED_CAMPAIGN_CODE];
}

function expectUnique(ids: string[]) {
  expect(new Set(ids).size).toBe(ids.length);
}

describe('seed bundle determinism', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('builds byte-identical entries regardless of clock and randomness', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2031-07-04T12:00:00.000Z'));
    vi.spyOn(Math, 'random').mockReturnValue(0.987654321);
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(
      '00000000-0000-4000-8000-000000000000'
    );
    const again = buildSeedBundle(sources);
    expect(again.entries).toEqual(bundle.entries);
    expect(again.redis).toEqual(bundle.redis);
  });

  it('writes every store at its persisted key and version', () => {
    expect(Object.keys(bundle.entries).sort()).toEqual(
      Object.values(SEED_STORE_KEYS).sort()
    );
    for (const [store, key] of Object.entries(SEED_STORE_KEYS)) {
      const parsed = JSON.parse(bundle.entries[key]) as { version: number };
      expect(parsed.version).toBe(
        SEED_STORE_VERSIONS[store as keyof typeof SEED_STORE_KEYS]
      );
    }
  });
});

describe('seed contents', () => {
  it('has four characters already at the current character schema', () => {
    const characters = roster().map(entry => entry.characterData);
    expect(characters).toHaveLength(4);
    for (const character of characters) {
      expect(migrateCharacterData(character)).toEqual(character);
    }
  });

  it('links every roster character to the seed campaign', () => {
    for (const entry of roster()) {
      expect(entry.id).toBe(entry.characterData.id);
      expect(entry.campaignCode).toBe(SEED_CAMPAIGN_CODE);
      expect(entry.syncEnabled).toBe(true);
    }
    expect(bundle.redis.players.map(p => p.playerId)).toEqual(
      roster().map(entry => entry.id)
    );
  });

  it('uses one DM identity for the dm store and the Redis campaign', () => {
    const dm = stateOf<{ dmId: string; campaigns: Array<{ code: string }> }>(
      SEED_STORE_KEYS.dm
    );
    expect(dm.dmId).toBe(SEED_DM_ID);
    expect(bundle.redis.campaign.dmId).toBe(SEED_DM_ID);
    expect(dm.campaigns.map(c => c.code)).toEqual([SEED_CAMPAIGN_CODE]);
  });

  it('keeps record ids unique', () => {
    expectUnique(npcs().map(n => n.id));
    expectUnique(encounters().map(e => e.id));
    const entities = encounters().flatMap(e => e.entities);
    expectUnique(entities.map(e => e.id));
    expectUnique(
      entities.flatMap(e => e.conditions.map(c => c.id)).filter(Boolean)
    );
    for (const block of [
      ...entities.map(e => e.monsterStatBlock),
      ...npcs().map(n => n.monsterStatBlock),
    ]) {
      if (!block) continue;
      const ids = [
        ...block.traits,
        ...block.actions,
        ...block.reactions,
        ...block.bonusActions,
        ...block.lairActions,
      ].map(entry => entry.id);
      expect(ids.every(Boolean)).toBe(true);
      expectUnique(ids as string[]);
    }
    for (const character of roster().map(r => r.characterData)) {
      expectUnique(character.spells.map(s => s.id));
    }
  });

  it('has one active encounter mid-round and one planned encounter', () => {
    const [active, planned] = encounters();
    expect(active.id).toBe(SEED_ENCOUNTER_IDS.active);
    expect(active.isActive).toBe(true);
    expect(active.round).toBe(2);
    expect(active.currentTurn).toBeGreaterThan(0);
    expect(planned.isActive).toBe(false);
    const types = new Set(active.entities.map(e => e.type));
    expect([...types].sort()).toEqual(['monster', 'npc', 'player']);
    const mage = active.entities.find(e => e.name === 'Mage');
    expect(mage?.spellcasting?.slots?.['1'].used).toBeGreaterThan(0);
    const drow = active.entities.find(e => e.name === 'Drow');
    expect(drow?.spellcasting?.perDay).toBeDefined();
    const spirit = active.entities.find(e => e.name === 'Bestial Spirit');
    expect(spirit?.hpNeedsSetting).toBe(true);
  });

  it('places a token for every active combatant and nothing dangling', () => {
    const map = battleMap();
    const active = encounters().find(e => e.id === SEED_ENCOUNTER_IDS.active);
    expect(map.linkedEncounterIds).toEqual([SEED_ENCOUNTER_IDS.active]);
    const canvas = JSON.parse(map.canvasState) as {
      elements: Array<Record<string, unknown> & { id: string }>;
    };
    expectUnique(canvas.elements.map(e => e.id));
    const tokenEntityIds = canvas.elements
      .filter(e => e.tokenKind === 'combatant')
      .map(e => e.entityId);
    expect([...tokenEntityIds].sort()).toEqual(
      active!.entities.map(e => e.id).sort()
    );
    const refs = canvas.elements
      .filter(e => e.htmlType === 'rk-marker')
      .map(e => (e.data as { ref: string }).ref);
    expect(refs.sort()).toEqual((map.markers ?? []).map(m => m.id).sort());
    const elementIds = new Set(canvas.elements.map(e => e.id));
    for (const id of Object.keys(map.dmOnlyElements)) {
      expect(elementIds.has(id)).toBe(true);
    }
  });

  it('only gives NPC entities ids of library NPCs', () => {
    const npcIds = new Set(npcs().map(n => n.id));
    for (const entity of encounters().flatMap(e => e.entities)) {
      if (entity.npcSourceId) expect(npcIds.has(entity.npcSourceId)).toBe(true);
    }
  });
});
