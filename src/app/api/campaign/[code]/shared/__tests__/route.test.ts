import { describe, it, expect, beforeEach, vi } from 'vitest';

const { calendarWriteAllowed } = vi.hoisted(() => ({
  calendarWriteAllowed: vi.fn().mockResolvedValue(true),
}));
vi.mock('@/lib/supabase/calendarServer', () => ({
  calendarProjectionWriteAllowed: calendarWriteAllowed,
}));
import {
  resetRedis,
  seedRedis,
  seedRedisHash,
  getRedisStore,
  getRedisHashes,
  withSlowReads,
} from '@/test/mocks/redis';
import {
  createNextRequest,
  createRouteParams,
  createMockCampaignData,
} from '@/test/helpers';
// Note: GET tests use NextRequest directly (requires nextUrl.searchParams).
// POST/DELETE tests use createNextRequest (plain Request with json body).
import { GET, POST, DELETE } from '../route';
import { NextRequest } from 'next/server';
import type {
  SharedCampaignState,
  SharedCalendar,
  DmMessage,
  DmEffect,
  ItemTransfer,
  SharedCustomCounter,
} from '@/types/sharedState';

// Shared key helpers (mirrors the mock)
const campaignSharedKey = (code: string, feature: string) =>
  `campaign:${code}:shared:${feature}`;
const campaignMessagesKey = (code: string, playerId: string) =>
  `campaign:${code}:messages:${playerId}`;
const campaignEffectsKey = (code: string, playerId: string) =>
  `campaign:${code}:effects:${playerId}`;
const campaignTransfersKey = (code: string, playerId: string) =>
  `campaign:${code}:transfers:${playerId}`;
const campaignMessageHashKey = (code: string, playerId: string) =>
  `campaign:${code}:dm-messages:${playerId}`;
const campaignKey = (code: string) => `campaign:${code}`;

/** A player's hash-stored messages, sorted by id (all fixtures share sentAt). */
function storedMessages(playerId: string): DmMessage[] {
  const hash = getRedisHashes().get(campaignMessageHashKey('TEST', playerId));
  return [...(hash?.values() ?? [])]
    .map(value => JSON.parse(value) as DmMessage)
    .sort((a, b) => a.id.localeCompare(b.id));
}

beforeEach(() => {
  calendarWriteAllowed.mockReset();
  calendarWriteAllowed.mockResolvedValue(true);
});

// ---------------------------------------------------------------------------
// Fixture builders
// ---------------------------------------------------------------------------

function makeCalendar(moonCount = 2): SharedCalendar {
  return {
    config: {
      name: 'Harptos',
      monthsPerYear: 12,
      daysPerMonth: 30,
      hoursPerDay: 24,
      minutesPerHour: 60,
      months: [],
      moons: Array.from({ length: moonCount }, (_, i) => ({
        name: `Moon ${i + 1}`,
        color: '#ffffff',
        period: 28,
        phaseOffset: 0,
      })),
    } as unknown as import('@/types/calendar').CalendarConfig,
    currentTime: 0,
    startTime: 0,
    updatedAt: '2025-01-01T00:00:00.000Z',
  };
}

function makeMessage(id = 'msg-1'): DmMessage {
  return {
    id,
    title: 'Test Message',
    content: '<p>Hello player</p>',
    sentAt: '2025-01-01T00:00:00.000Z',
  };
}

function makeEffect(id = 'eff-1'): DmEffect {
  return {
    id,
    name: 'Poisoned',
    action: 'add',
    appliedAt: '2025-01-01T00:00:00.000Z',
  };
}

function makeTransfer(id = 'xfr-1'): ItemTransfer {
  return {
    id,
    item: {
      id: 'item-1',
      name: 'Potion of Healing',
      quantity: 1,
      weight: 0.5,
      description: '',
      equipped: false,
      attunement: false,
      requiresAttunement: false,
    } as unknown as ItemTransfer['item'],
    fromPlayerName: 'Alice',
    fromCharacterName: 'Thorn',
    fromType: 'player',
    sentAt: '2025-01-01T00:00:00.000Z',
  };
}

function makeCounter(playerId: string, value: number): SharedCustomCounter {
  return {
    label: 'Desperation Points',
    counters: { [playerId]: value },
    updatedAt: '2025-01-01T00:00:00.000Z',
  };
}

// ---------------------------------------------------------------------------
// GET tests
// ---------------------------------------------------------------------------

describe('GET /api/campaign/[code]/shared', () => {
  beforeEach(() => {
    resetRedis();
  });

  it('returns empty state for a new campaign (no playerId)', async () => {
    const req = new NextRequest('http://localhost/api/campaign/TEST/shared');
    const res = await GET(req, createRouteParams({ code: 'TEST' }));

    expect(res.status).toBe(200);
    const data: SharedCampaignState = await res.json();
    expect(data.calendar).toBeNull();
    expect(data.messages).toEqual([]);
    expect(data.dmEffects).toEqual([]);
    expect(data.customCounter).toBeNull();
    expect(data.transfers).toEqual([]);
  });

  it('returns empty state for a new campaign with playerId', async () => {
    const req = new NextRequest(
      'http://localhost/api/campaign/TEST/shared?playerId=player-1'
    );
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    expect(data.messages).toEqual([]);
    expect(data.dmEffects).toEqual([]);
    expect(data.customCounter).toBeNull();
    expect(data.transfers).toEqual([]);
  });

  it('returns calendar with moons stripped for player role', async () => {
    seedRedis(campaignSharedKey('TEST', 'calendar'), makeCalendar(2));

    const req = new NextRequest(
      'http://localhost/api/campaign/TEST/shared?role=player&playerId=player-1'
    );
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    expect(data.calendar).not.toBeNull();
    expect(data.calendar!.config.moons).toEqual([]);
  });

  it('returns only the server-allowlisted calendar projection to players and guests', async () => {
    seedRedis(campaignSharedKey('TEST', 'calendar'), {
      ...makeCalendar(1),
      codecVersion: 1,
      events: [
        {
          id: 'public',
          title: 'Festival',
          description: 'Known',
          year: 1,
          month: 0,
          day: 1,
          visibility: 'public',
        },
      ],
    });

    const req = new NextRequest(
      'http://localhost/api/campaign/TEST/shared?role=player&playerId=player-1'
    );
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    expect(data.calendar?.codecVersion).toBe(1);
    expect(data.calendar?.config.moons).toHaveLength(1);
    expect(data.calendar?.events).toEqual([
      expect.objectContaining({ id: 'public', visibility: 'public' }),
    ]);
    expect(JSON.stringify(data.calendar)).not.toContain('createdAt');
    expect(JSON.stringify(data.calendar)).not.toContain('private');
  });

  it('returns full calendar (with moons) for DM role', async () => {
    seedRedis(campaignSharedKey('TEST', 'calendar'), makeCalendar(2));

    const req = new NextRequest(
      'http://localhost/api/campaign/TEST/shared?role=dm'
    );
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    expect(data.calendar).not.toBeNull();
    expect(data.calendar!.config.moons).toHaveLength(2);
  });

  it('returns messages for a player', async () => {
    const msg = makeMessage('msg-1');
    seedRedis(campaignMessagesKey('TEST', 'player-1'), [msg]);

    const req = new NextRequest(
      'http://localhost/api/campaign/TEST/shared?playerId=player-1'
    );
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    expect(data.messages).toHaveLength(1);
    expect(data.messages[0].id).toBe('msg-1');
  });

  it('returns DM effects for a player', async () => {
    const effect = makeEffect('eff-1');
    seedRedis(campaignEffectsKey('TEST', 'player-1'), [effect]);

    const req = new NextRequest(
      'http://localhost/api/campaign/TEST/shared?playerId=player-1'
    );
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    expect(data.dmEffects).toHaveLength(1);
    expect(data.dmEffects[0].id).toBe('eff-1');
  });

  it('returns item transfers for a player', async () => {
    const transfer = makeTransfer('xfr-1');
    seedRedis(campaignTransfersKey('TEST', 'player-1'), [transfer]);

    const req = new NextRequest(
      'http://localhost/api/campaign/TEST/shared?playerId=player-1'
    );
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    expect(data.transfers).toHaveLength(1);
    expect(data.transfers[0].id).toBe('xfr-1');
  });

  it('returns custom counter value for a player', async () => {
    seedRedis(
      campaignSharedKey('TEST', 'counters'),
      makeCounter('player-1', 3)
    );

    const req = new NextRequest(
      'http://localhost/api/campaign/TEST/shared?playerId=player-1'
    );
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    expect(data.customCounter).not.toBeNull();
    expect(data.customCounter!.label).toBe('Desperation Points');
    expect(data.customCounter!.value).toBe(3);
  });

  it('returns customCounter with value 0 when counter has no entry for the player but label exists', async () => {
    // The route returns customCounter when label is present, even if player's value defaults to 0
    seedRedis(
      campaignSharedKey('TEST', 'counters'),
      makeCounter('player-2', 5)
    );

    const req = new NextRequest(
      'http://localhost/api/campaign/TEST/shared?playerId=player-1'
    );
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    // counter exists with label but player-1 has no entry → value defaults to 0, customCounter still returned
    expect(data.customCounter).not.toBeNull();
    expect(data.customCounter!.value).toBe(0);
    expect(data.customCounter!.label).toBe('Desperation Points');
  });

  it('returns empty messages/effects/transfers when playerId is missing', async () => {
    seedRedis(campaignMessagesKey('TEST', 'player-1'), [makeMessage()]);
    seedRedis(campaignEffectsKey('TEST', 'player-1'), [makeEffect()]);

    const req = new NextRequest('http://localhost/api/campaign/TEST/shared');
    const res = await GET(req, createRouteParams({ code: 'TEST' }));
    const data: SharedCampaignState = await res.json();

    // No playerId → player-scoped data not fetched
    expect(data.messages).toEqual([]);
    expect(data.dmEffects).toEqual([]);
    expect(data.transfers).toEqual([]);
  });

  it('returns the stored initiative state', async () => {
    seedRedis(campaignSharedKey('ABC123', 'initiative'), {
      encounterId: 'enc-1',
      isActive: true,
      round: 3,
      currentEntityId: 'a',
      turnOrder: [{ entityId: 'a', displayName: 'Aragorn', type: 'player' }],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const req = new NextRequest(
      'http://localhost/api/campaign/ABC123/shared?role=player&playerId=char-a'
    );
    const res = await GET(req, createRouteParams({ code: 'ABC123' }));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.initiative).not.toBeNull();
    expect(data.initiative.round).toBe(3);
    expect(data.initiative.currentEntityId).toBe('a');
  });

  it('returns null initiative when none is stored', async () => {
    const req = new NextRequest(
      'http://localhost/api/campaign/ABC123/shared?role=player&playerId=char-a'
    );
    const res = await GET(req, createRouteParams({ code: 'ABC123' }));
    const data = await res.json();
    expect(data.initiative).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// POST tests
// ---------------------------------------------------------------------------

describe('POST /api/campaign/[code]/shared', () => {
  beforeEach(() => {
    resetRedis();
  });

  it('returns 400 when feature is missing', async () => {
    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: { data: {}, dmId: 'dm-1' },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );
    expect(res.status).toBe(400);
  });

  it('returns 400 when data is missing', async () => {
    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: { feature: 'calendar', dmId: 'dm-1' },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );
    expect(res.status).toBe(400);
  });

  it('returns 400 when dmId is missing for non-transfer features', async () => {
    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: { feature: 'calendar', data: makeCalendar() },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );
    expect(res.status).toBe(400);
  });

  it('stores calendar under shared:calendar key', async () => {
    seedRedis(campaignKey('TEST'), createMockCampaignData());
    const calendar = makeCalendar(1);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: { feature: 'calendar', data: calendar, dmId: 'dm-test-123' },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    const stored = getRedisStore().get(campaignSharedKey('TEST', 'calendar'));
    expect(stored).toBeDefined();
    const parsed = JSON.parse(stored!);
    expect(parsed.config.moons).toHaveLength(1);
  });

  it('rejects browser calendar projection writes after cloud authority activation', async () => {
    seedRedis(campaignKey('TEST'), createMockCampaignData());
    calendarWriteAllowed.mockResolvedValueOnce(false);
    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'calendar',
        data: makeCalendar(),
        dmId: 'dm-test-123',
      },
    });

    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(409);
    expect(getRedisStore().has(campaignSharedKey('TEST', 'calendar'))).toBe(
      false
    );
  });

  it('sends a DM message to multiple players', async () => {
    seedRedis(campaignKey('TEST'), createMockCampaignData());
    const message = makeMessage('msg-broadcast');

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'message',
        data: { message, playerIds: ['player-1', 'player-2'] },
        dmId: 'dm-test-123',
      },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(200);

    const p1Messages = storedMessages('player-1');
    const p2Messages = storedMessages('player-2');
    expect(p1Messages[0].id).toBe('msg-broadcast');
    expect(p2Messages[0].id).toBe('msg-broadcast');
  });

  it('appends message to existing queue', async () => {
    seedRedis(campaignKey('TEST'), createMockCampaignData());
    seedRedisHash(campaignMessageHashKey('TEST', 'player-1'), {
      'msg-existing': JSON.stringify(makeMessage('msg-existing')),
    });

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'message',
        data: { message: makeMessage('msg-new'), playerIds: ['player-1'] },
        dmId: 'dm-test-123',
      },
    });
    await POST(req as NextRequest, createRouteParams({ code: 'TEST' }));

    const messages = storedMessages('player-1');
    expect(messages).toHaveLength(2);
    expect(messages[0].id).toBe('msg-existing');
    expect(messages[1].id).toBe('msg-new');
  });

  it('returns 400 for message feature when playerIds is empty', async () => {
    seedRedis(campaignKey('TEST'), createMockCampaignData());

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'message',
        data: { message: makeMessage(), playerIds: [] },
        dmId: 'dm-test-123',
      },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );
    expect(res.status).toBe(400);
  });

  it('sends DM effects to a player', async () => {
    seedRedis(campaignKey('TEST'), createMockCampaignData());
    const effects = [makeEffect('eff-1'), makeEffect('eff-2')];

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'effects',
        data: { playerId: 'player-1', effects },
        dmId: 'dm-test-123',
      },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(200);

    const raw = getRedisStore().get(campaignEffectsKey('TEST', 'player-1'))!;
    const stored: DmEffect[] = JSON.parse(raw);
    expect(stored).toHaveLength(2);
    expect(stored[0].id).toBe('eff-1');
  });

  it('deletes effects key when effects array is empty', async () => {
    seedRedis(campaignKey('TEST'), createMockCampaignData());
    seedRedis(campaignEffectsKey('TEST', 'player-1'), [makeEffect()]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'effects',
        data: { playerId: 'player-1', effects: [] },
        dmId: 'dm-test-123',
      },
    });
    await POST(req as NextRequest, createRouteParams({ code: 'TEST' }));

    expect(getRedisStore().has(campaignEffectsKey('TEST', 'player-1'))).toBe(
      false
    );
  });

  it('returns 400 for effects feature when playerId is missing', async () => {
    seedRedis(campaignKey('TEST'), createMockCampaignData());

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'effects',
        data: { effects: [makeEffect()] },
        dmId: 'dm-test-123',
      },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );
    expect(res.status).toBe(400);
  });

  it('sends an item transfer to a player', async () => {
    const transfer = makeTransfer('xfr-1');

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'item_transfer',
        data: { transfer, playerId: 'player-1' },
        // item_transfer does not require dmId
      },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(200);

    const raw = getRedisStore().get(campaignTransfersKey('TEST', 'player-1'))!;
    const stored: ItemTransfer[] = JSON.parse(raw);
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toBe('xfr-1');
  });

  it('appends item transfer to existing queue', async () => {
    seedRedis(campaignTransfersKey('TEST', 'player-1'), [
      makeTransfer('xfr-old'),
    ]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'item_transfer',
        data: { transfer: makeTransfer('xfr-new'), playerId: 'player-1' },
      },
    });
    await POST(req as NextRequest, createRouteParams({ code: 'TEST' }));

    const raw = getRedisStore().get(campaignTransfersKey('TEST', 'player-1'))!;
    const stored: ItemTransfer[] = JSON.parse(raw);
    expect(stored).toHaveLength(2);
    expect(stored[1].id).toBe('xfr-new');
  });

  it('returns 400 for item_transfer when transfer is missing', async () => {
    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'item_transfer',
        data: { playerId: 'player-1' },
      },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );
    expect(res.status).toBe(400);
  });

  it('returns 403 and does not update dmId when dmId does not match campaign owner', async () => {
    const originalCampaign = createMockCampaignData({ dmId: 'old-dm-id' });
    seedRedis(campaignKey('TEST'), originalCampaign);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'calendar',
        data: makeCalendar(),
        dmId: 'new-dm-id',
      },
    });
    const res = await POST(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(403);

    const raw = getRedisStore().get(campaignKey('TEST'))!;
    const updated = JSON.parse(raw);
    expect(updated.dmId).toBe('old-dm-id');
  });

  it('does not modify campaign record when dmId matches', async () => {
    seedRedis(
      campaignKey('TEST'),
      createMockCampaignData({ dmId: 'dm-test-123' })
    );

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'POST',
      body: {
        feature: 'calendar',
        data: makeCalendar(),
        dmId: 'dm-test-123',
      },
    });
    await POST(req as NextRequest, createRouteParams({ code: 'TEST' }));

    const raw = getRedisStore().get(campaignKey('TEST'))!;
    const campaign = JSON.parse(raw);
    expect(campaign.dmId).toBe('dm-test-123');
  });
});

// ---------------------------------------------------------------------------
// DELETE tests
// ---------------------------------------------------------------------------

describe('DELETE /api/campaign/[code]/shared', () => {
  beforeEach(() => {
    resetRedis();
  });

  it('returns 400 when playerId is missing', async () => {
    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { messageId: 'msg-1' },
    });
    const res = await DELETE(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );
    expect(res.status).toBe(400);
  });

  it('returns 400 when messageId is missing for default (message) type', async () => {
    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { playerId: 'player-1' },
    });
    const res = await DELETE(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );
    expect(res.status).toBe(400);
  });

  it('acknowledges (removes) a specific message by id', async () => {
    seedRedis(campaignMessagesKey('TEST', 'player-1'), [
      makeMessage('msg-1'),
      makeMessage('msg-2'),
    ]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { playerId: 'player-1', messageId: 'msg-1' },
    });
    const res = await DELETE(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(200);
    const raw = getRedisStore().get(campaignMessagesKey('TEST', 'player-1'))!;
    const remaining: DmMessage[] = JSON.parse(raw);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('msg-2');
  });

  it('deletes messages key when last message is acknowledged', async () => {
    seedRedis(campaignMessagesKey('TEST', 'player-1'), [makeMessage('msg-1')]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { playerId: 'player-1', messageId: 'msg-1' },
    });
    await DELETE(req as NextRequest, createRouteParams({ code: 'TEST' }));

    expect(getRedisStore().has(campaignMessagesKey('TEST', 'player-1'))).toBe(
      false
    );
  });

  it('succeeds gracefully when messages key does not exist', async () => {
    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { playerId: 'player-1', messageId: 'msg-ghost' },
    });
    const res = await DELETE(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );
    expect(res.status).toBe(200);
  });

  it('clears all DM effects for a player (type=effects)', async () => {
    seedRedis(campaignEffectsKey('TEST', 'player-1'), [makeEffect()]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { playerId: 'player-1', type: 'effects' },
    });
    const res = await DELETE(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(200);
    expect(getRedisStore().has(campaignEffectsKey('TEST', 'player-1'))).toBe(
      false
    );
  });

  it('clears all transfers for a player when no transferId provided (type=transfers)', async () => {
    seedRedis(campaignTransfersKey('TEST', 'player-1'), [
      makeTransfer('xfr-1'),
      makeTransfer('xfr-2'),
    ]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { playerId: 'player-1', type: 'transfers' },
    });
    const res = await DELETE(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(200);
    expect(getRedisStore().has(campaignTransfersKey('TEST', 'player-1'))).toBe(
      false
    );
  });

  it('removes a specific transfer by transferId (type=transfers)', async () => {
    seedRedis(campaignTransfersKey('TEST', 'player-1'), [
      makeTransfer('xfr-1'),
      makeTransfer('xfr-2'),
    ]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { playerId: 'player-1', type: 'transfers', transferId: 'xfr-1' },
    });
    const res = await DELETE(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(200);
    const raw = getRedisStore().get(campaignTransfersKey('TEST', 'player-1'))!;
    const remaining: ItemTransfer[] = JSON.parse(raw);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('xfr-2');
  });

  it('deletes transfers key when last transfer is removed', async () => {
    seedRedis(campaignTransfersKey('TEST', 'player-1'), [
      makeTransfer('xfr-1'),
    ]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { playerId: 'player-1', type: 'transfers', transferId: 'xfr-1' },
    });
    await DELETE(req as NextRequest, createRouteParams({ code: 'TEST' }));

    expect(getRedisStore().has(campaignTransfersKey('TEST', 'player-1'))).toBe(
      false
    );
  });

  it('removes every id in one batch request (type=transfers, transferIds)', async () => {
    seedRedis(campaignTransfersKey('TEST', 'player-1'), [
      makeTransfer('xfr-1'),
      makeTransfer('xfr-2'),
      makeTransfer('xfr-3'),
    ]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: {
        playerId: 'player-1',
        type: 'transfers',
        transferIds: ['xfr-1', 'xfr-3'],
      },
    });
    const res = await DELETE(
      req as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

    expect(res.status).toBe(200);
    const raw = getRedisStore().get(campaignTransfersKey('TEST', 'player-1'))!;
    const remaining: ItemTransfer[] = JSON.parse(raw);
    expect(remaining.map(t => t.id)).toEqual(['xfr-2']);
  });

  it('deletes the transfers key when a batch removes every remaining transfer', async () => {
    seedRedis(campaignTransfersKey('TEST', 'player-1'), [
      makeTransfer('xfr-1'),
      makeTransfer('xfr-2'),
    ]);

    const req = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: {
        playerId: 'player-1',
        type: 'transfers',
        transferIds: ['xfr-1', 'xfr-2'],
      },
    });
    await DELETE(req as NextRequest, createRouteParams({ code: 'TEST' }));

    expect(getRedisStore().has(campaignTransfersKey('TEST', 'player-1'))).toBe(
      false
    );
  });

  it(
    'does not clear the whole queue when transferIds is present but empty ' +
      '(type=transfers, transferIds: [])',
    async () => {
      seedRedis(campaignTransfersKey('TEST', 'player-1'), [
        makeTransfer('xfr-1'),
        makeTransfer('xfr-2'),
      ]);

      const req = createNextRequest('/api/campaign/TEST/shared', {
        method: 'DELETE',
        body: { playerId: 'player-1', type: 'transfers', transferIds: [] },
      });
      const res = await DELETE(
        req as NextRequest,
        createRouteParams({ code: 'TEST' })
      );

      expect(res.status).toBe(200);
      const raw = getRedisStore().get(
        campaignTransfersKey('TEST', 'player-1')
      )!;
      const remaining: ItemTransfer[] = JSON.parse(raw);
      expect(remaining.map(t => t.id)).toEqual(['xfr-1', 'xfr-2']);
    }
  );

  it(
    'does not clear the whole queue when transferIds is present but every ' +
      'entry is the wrong type (type=transfers)',
    async () => {
      seedRedis(campaignTransfersKey('TEST', 'player-1'), [
        makeTransfer('xfr-1'),
        makeTransfer('xfr-2'),
      ]);

      const req = createNextRequest('/api/campaign/TEST/shared', {
        method: 'DELETE',
        body: {
          playerId: 'player-1',
          type: 'transfers',
          transferIds: [123, null, {}],
        },
      });
      const res = await DELETE(
        req as NextRequest,
        createRouteParams({ code: 'TEST' })
      );

      expect(res.status).toBe(200);
      const raw = getRedisStore().get(
        campaignTransfersKey('TEST', 'player-1')
      )!;
      const remaining: ItemTransfer[] = JSON.parse(raw);
      expect(remaining.map(t => t.id)).toEqual(['xfr-1', 'xfr-2']);
    }
  );

  it('a batch ack of a 25-entry purchase never loses an entry, in one request', async () => {
    // Reproduces the exact shape of a full-size shop purchase batch: 25
    // transfers, one shared queue.
    const ids = Array.from({ length: 25 }, (_, i) => `wand-${i}`);
    seedRedis(
      campaignTransfersKey('TEST', 'player-1'),
      ids.map(id => makeTransfer(id))
    );

    const batchReq = createNextRequest('/api/campaign/TEST/shared', {
      method: 'DELETE',
      body: { playerId: 'player-1', type: 'transfers', transferIds: ids },
    });
    await DELETE(batchReq as NextRequest, createRouteParams({ code: 'TEST' }));

    expect(getRedisStore().has(campaignTransfersKey('TEST', 'player-1'))).toBe(
      false
    );
  });

  it(
    'Slice 3 final review, Important finding: N concurrent single-id acks ' +
      'no longer race each other either, now that each ack is its own ' +
      'atomic Lua EVAL (ACK_ITEM_TRANSFER_SCRIPT) rather than a plain ' +
      'GET -> filter -> SET/DEL against the route handler',
    async () => {
      // This used to be a NEGATIVE control: N concurrent single-id acks
      // raced the route's old get -> filter -> set and lost all but the
      // last writer's removal, because each request read the list BEFORE
      // any of the others had written back (exactly why the batch form
      // above existed as the only safe way to remove more than one id at
      // once). Moving the ack itself into an atomic EVAL closes that
      // window regardless of how many separate requests call it
      // concurrently — this now asserts the queue ends up EXACTLY empty,
      // the opposite of what this same setup used to prove.
      const ids = Array.from({ length: 25 }, (_, i) => `wand-${i}`);
      seedRedis(
        campaignTransfersKey('TEST', 'player-1'),
        ids.map(id => makeTransfer(id))
      );

      const concurrentRequests = ids.map(id =>
        DELETE(
          createNextRequest('/api/campaign/TEST/shared', {
            method: 'DELETE',
            body: { playerId: 'player-1', type: 'transfers', transferId: id },
          }) as NextRequest,
          createRouteParams({ code: 'TEST' })
        )
      );
      await Promise.all(concurrentRequests);

      expect(
        getRedisStore().has(campaignTransfersKey('TEST', 'player-1'))
      ).toBe(false);
    }
  );

  it(
    'Slice 3 final review, Important finding: an enqueue racing a concurrent ' +
      'ack never resurrects the acknowledged transfer',
    async () => {
      // The exact race the finding describes: `T` is already applied and
      // about to be acknowledged, while a DM gift/loot grant
      // (`item_transfer`) enqueues concurrently. Before the fix, an
      // enqueue's stale GET (read before the ack's SET/DEL landed) could
      // overwrite the ack's write and resurrect `T` alongside the gift.
      seedRedis(campaignTransfersKey('TEST', 'player-1'), [
        makeTransfer('transfer-shop-already-applied'),
      ]);

      const ackReq = createNextRequest('/api/campaign/TEST/shared', {
        method: 'DELETE',
        body: {
          playerId: 'player-1',
          type: 'transfers',
          transferIds: ['transfer-shop-already-applied'],
        },
      });
      const enqueueReq = createNextRequest('/api/campaign/TEST/shared', {
        method: 'POST',
        body: {
          feature: 'item_transfer',
          data: {
            transfer: makeTransfer('transfer-gift-1'),
            playerId: 'player-1',
          },
        },
      });

      await Promise.all([
        DELETE(ackReq as NextRequest, createRouteParams({ code: 'TEST' })),
        POST(enqueueReq as NextRequest, createRouteParams({ code: 'TEST' })),
      ]);

      const raw = getRedisStore().get(campaignTransfersKey('TEST', 'player-1'));
      const remaining: ItemTransfer[] = raw ? JSON.parse(raw) : [];
      expect(remaining.map(t => t.id)).toEqual(['transfer-gift-1']);
    }
  );
});

describe('DM message queue', () => {
  beforeEach(() => {
    resetRedis();
    seedRedis(campaignKey('TEST'), createMockCampaignData());
  });

  const sendMessage = (message: DmMessage, playerIds: string[]) =>
    POST(
      createNextRequest('/api/campaign/TEST/shared', {
        method: 'POST',
        body: {
          feature: 'message',
          data: { message, playerIds },
          dmId: 'dm-test-123',
        },
      }) as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

  const ackMessage = (messageId: string) =>
    DELETE(
      createNextRequest('/api/campaign/TEST/shared', {
        method: 'DELETE',
        body: { playerId: 'player-1', messageId },
      }) as NextRequest,
      createRouteParams({ code: 'TEST' })
    );

  const readMessages = async (playerId: string): Promise<DmMessage[]> => {
    const res = await GET(
      new NextRequest(
        `http://localhost/api/campaign/TEST/shared?playerId=${playerId}`
      ),
      createRouteParams({ code: 'TEST' })
    );
    const data: SharedCampaignState = await res.json();
    return data.messages;
  };

  const readIds = async (playerId: string) =>
    (await readMessages(playerId)).map(m => m.id);

  it('keeps every message when several are sent to one player at once', async () => {
    const ids = Array.from({ length: 5 }, (_, i) => `msg-${i + 1}`);
    const responses = await Promise.all(
      ids.map(id => sendMessage(makeMessage(id), ['player-1', 'player-2']))
    );
    expect(responses.map(res => res.status)).toEqual(ids.map(() => 200));

    expect((await readIds('player-1')).sort()).toEqual([...ids].sort());
    expect((await readIds('player-2')).sort()).toEqual([...ids].sort());
  });

  it('an ack racing an enqueue neither resurrects the acked message nor drops the new one', async () => {
    await sendMessage(makeMessage('msg-read'), ['player-1']);

    await withSlowReads(
      () =>
        Promise.all([
          ackMessage('msg-read'),
          sendMessage(makeMessage('msg-new'), ['player-1']),
        ]),
      ':messages:'
    );

    expect(await readIds('player-1')).toEqual(['msg-new']);
  });

  it('concurrent acks of different messages remove both', async () => {
    for (const id of ['msg-1', 'msg-2', 'msg-3']) {
      await sendMessage(makeMessage(id), ['player-1']);
    }

    await Promise.all([ackMessage('msg-1'), ackMessage('msg-3')]);

    expect(await readIds('player-1')).toEqual(['msg-2']);
  });

  it('returns messages in send order, ties by id, legacy queue first', async () => {
    seedRedis(campaignMessagesKey('TEST', 'player-1'), [
      makeMessage('legacy-b'),
      makeMessage('legacy-a'),
    ]);
    const sentAt = (id: string, at: string) => ({
      ...makeMessage(id),
      sentAt: at,
    });
    await sendMessage(sentAt('msg-late', '2025-01-03T00:00:00.000Z'), [
      'player-1',
    ]);
    await sendMessage(sentAt('msg-tie-b', '2025-01-02T00:00:00.000Z'), [
      'player-1',
    ]);
    await sendMessage(sentAt('msg-early', '2025-01-01T00:00:00.000Z'), [
      'player-1',
    ]);
    await sendMessage(sentAt('msg-tie-a', '2025-01-02T00:00:00.000Z'), [
      'player-1',
    ]);

    expect(await readIds('player-1')).toEqual([
      'legacy-b',
      'legacy-a',
      'msg-early',
      'msg-tie-a',
      'msg-tie-b',
      'msg-late',
    ]);
  });

  it('delivers and acks messages left in the legacy queue', async () => {
    seedRedis(campaignMessagesKey('TEST', 'player-1'), [
      makeMessage('legacy-1'),
      makeMessage('legacy-2'),
    ]);
    await sendMessage(makeMessage('msg-new'), ['player-1']);

    expect(await readIds('player-1')).toEqual([
      'legacy-1',
      'legacy-2',
      'msg-new',
    ]);

    await ackMessage('legacy-1');
    expect(await readIds('player-1')).toEqual(['legacy-2', 'msg-new']);

    await ackMessage('legacy-2');
    expect(getRedisStore().has(campaignMessagesKey('TEST', 'player-1'))).toBe(
      false
    );
    expect(await readIds('player-1')).toEqual(['msg-new']);
  });

  it('acking the last message removes the hash', async () => {
    await sendMessage(makeMessage('msg-1'), ['player-1']);
    await ackMessage('msg-1');

    expect(
      getRedisHashes().has(campaignMessageHashKey('TEST', 'player-1'))
    ).toBe(false);
    expect(await readIds('player-1')).toEqual([]);
  });

  it('rejects a message without a non-empty string id', async () => {
    for (const id of [undefined, '', 42]) {
      const res = await sendMessage(
        { ...makeMessage(), id } as unknown as DmMessage,
        ['player-1']
      );
      expect(res.status).toBe(400);
    }
    expect(await readIds('player-1')).toEqual([]);
  });
});
