import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  campaignFromSnapshot,
  parseCampaignSnapshot,
  preserveLocalMapAssets,
  readCampaignSnapshot,
  restoreCampaignSnapshot,
} from './snapshot';

const campaign = {
  code: 'ABC123',
  name: 'Blackwater',
  createdAt: '2026-12-01',
  fogPresets: [],
};
const other = {
  code: 'DEF456',
  name: 'Other campaign',
  createdAt: '2026-12-02',
};
const key = `rk1.ABC123.${'a'.repeat(64)}`;
const slot = 'rollkeeper:dm-backup-key:ABC123';
const encounter = { id: 'fight', campaignCode: campaign.code };
const npc = { id: 'captain', campaignCode: campaign.code, notes: 'DM secret' };
const map = {
  id: 'harbor',
  campaignCode: campaign.code,
  mapImageUrl: 'data:image/png;base64,AAAA',
  canvasState: '{"fog":{"revealed":[]}}',
};
const activeRoute = 'map-route-v1:["dm:ABC123","harbor"]';

function write(name: string, version: number, state: object) {
  localStorage.setItem(name, JSON.stringify({ version, state }));
}

function seed() {
  write('rollkeeper-dm-data', 1, {
    dmId: 'dm-owner',
    campaigns: [campaign, other],
  });
  write('rollkeeper-npc-data', 4, {
    npcsByCampaign: { ABC123: [npc], DEF456: [{ id: 'other-npc' }] },
    appliedShopSaleIds: { captain: ['sale'], 'other-npc': ['other'] },
  });
  write('rollkeeper-encounter-data', 2, {
    encounters: [
      encounter,
      { id: 'other-encounter', campaignCode: other.code },
    ],
    activeEncounterId: 'fight',
  });
  write('rollkeeper-combat-log', 2, {
    encounters: {
      log: { encounterId: 'fight', events: [{ message: 'Round 1' }] },
      other: { campaignCode: other.code },
    },
    activeArchiveId: 'log',
  });
  write('rollkeeper-calendar-data', 3, {
    calendars: [
      { campaignCode: campaign.code, events: [{ name: 'Festival' }] },
    ],
  });
  write('rollkeeper-dm-magic-item-library', 1, {
    itemsByCampaign: { ABC123: [{ name: 'Compass' }] },
  });
  write('rollkeeper-battlemap-data', 0, {
    battleMaps: { ABC123: { harbor: map } },
  });
  write('rollkeeper-location-data', 0, {
    locations: { ABC123: { harbor: map } },
  });
  localStorage.setItem(activeRoute, '{"points":[]}');
  localStorage.setItem('map-route-v1:["dm:DEF456","harbor"]', '{"points":[]}');
  localStorage.setItem('rollkeeper-player-data', 'unrelated player');
}

beforeEach(() => localStorage.clear());

describe('DM campaign snapshot', () => {
  it('restores a full local campaign into a fresh workspace without capturing unrelated data', () => {
    seed();
    const first = readCampaignSnapshot(localStorage, campaign.code);
    const payload = JSON.stringify(first);
    expect(payload).not.toContain('DEF456');
    expect(payload).not.toContain('other-npc');
    expect(payload).not.toContain('unrelated player');
    expect(payload).toContain('DM secret');
    expect(payload).toContain('Round 1');
    expect(payload).toContain('Festival');
    expect(payload).toContain('Compass');
    expect(payload).toContain(map.mapImageUrl);
    expect(first.routeDrafts).toEqual({ [activeRoute]: '{"points":[]}' });

    const parsed = parseCampaignSnapshot(JSON.parse(payload), campaign.code);
    expect(campaignFromSnapshot(parsed)).toEqual(campaign);
    localStorage.clear();
    localStorage.setItem('rollkeeper-player-data', 'local player');
    restoreCampaignSnapshot(localStorage, parsed, key, slot);
    expect(readCampaignSnapshot(localStorage, campaign.code)).toEqual(first);
    expect(localStorage.getItem(slot)).toBe(key);
    expect(localStorage.getItem('rollkeeper-player-data')).toBe('local player');
  });

  it('preserves other campaigns with a matching DM identity and blocks overwriting an existing campaign', () => {
    seed();
    const snapshot = readCampaignSnapshot(localStorage, campaign.code);
    expect(() =>
      restoreCampaignSnapshot(localStorage, snapshot, key, slot)
    ).toThrow('conflict');
    localStorage.clear();
    write('rollkeeper-dm-data', 1, { dmId: 'dm-owner', campaigns: [other] });
    write('rollkeeper-npc-data', 4, {
      npcsByCampaign: { DEF456: [{ id: 'other-npc' }] },
    });
    restoreCampaignSnapshot(localStorage, snapshot, key, slot);
    expect(readCampaignSnapshot(localStorage, campaign.code)).toEqual(snapshot);
    expect(
      readCampaignSnapshot(localStorage, other.code).stores[
        'rollkeeper-npc-data'
      ].state
    ).toEqual({
      npcsByCampaign: { DEF456: [{ id: 'other-npc' }] },
      appliedShopSaleIds: {},
    });
  });

  it('rejects mixed campaign data and snapshots from a cloud-routed source', () => {
    seed();
    const snapshot = readCampaignSnapshot(localStorage, campaign.code);
    snapshot.stores['rollkeeper-calendar-data'].state.calendars = [
      { campaignCode: other.code },
    ];
    expect(() => parseCampaignSnapshot(snapshot, campaign.code)).toThrow(
      'invalid'
    );
    localStorage.setItem(
      'rollkeeper:npc-authority:ABC123',
      '{"authority":"indexedDB"}'
    );
    expect(() => readCampaignSnapshot(localStorage, campaign.code)).toThrow(
      'authority'
    );
  });

  it('releases any writes if browser storage rejects the restore', () => {
    seed();
    const snapshot = readCampaignSnapshot(localStorage, campaign.code);
    localStorage.clear();
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key === slot) throw new DOMException('Full', 'QuotaExceededError');
        data.set(key, value);
      },
      removeItem: (key: string) => void data.delete(key),
      key: () => null,
      length: 0,
    };

    expect(() => restoreCampaignSnapshot(storage, snapshot, key, slot)).toThrow(
      'local-write'
    );
    expect(data.size).toBe(0);
  });

  it('embeds browser-local map images and canvas assets so the map can reopen elsewhere', async () => {
    seed();
    write('rollkeeper-battlemap-data', 0, {
      battleMaps: {
        ABC123: {
          harbor: {
            ...map,
            mapImageUrl: 'blob:background',
            canvasState: '{"asset":"blob:token"}',
          },
        },
      },
    });
    const fetchAsset = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['image bytes'], { type: 'image/png' }),
    } as Response);
    try {
      const snapshot = readCampaignSnapshot(localStorage, campaign.code);
      await preserveLocalMapAssets(snapshot);
      const data = JSON.stringify(snapshot);
      expect(data).not.toContain('blob:');
      expect(data).toContain('data:image/png;base64,aW1hZ2UgYnl0ZXM=');
      expect(fetchAsset).toHaveBeenCalledTimes(2);
    } finally {
      fetchAsset.mockRestore();
    }
  });
});
