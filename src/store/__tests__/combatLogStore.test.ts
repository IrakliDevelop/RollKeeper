import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  useCombatLogStore,
  migrateCombatLogPersistedState,
  COMBAT_LOG_ARCHIVE_PERSIST_VERSION,
  COMBAT_LOG_ARCHIVE_MAX_RECORD_BYTES,
} from '@/store/combatLogStore';
import type { CombatLogState, DamageEvent } from '@/types/combatLog';

// ── Helpers ────────────────────────────────────────────────────────────────

const ENC_A = 'enc-alpha';
const ENC_B = 'enc-beta';

function resetStore() {
  useCombatLogStore.setState({
    encounters: {},
    combatLogTombstones: {},
    activeArchiveId: null,
  });
}

/**
 * Independent byte oracle for the tests. The store measures canonical JSON
 * (recursively key-sorted) UTF-8 bytes of the campaignCode-stripped *payload* —
 * the same object the manifest, IndexedDB and Postgres measure. Sorting keys is
 * a permutation of the same characters, so the encoded length is identical to
 * plain `JSON.stringify`. Measuring here without importing the store's helper
 * keeps the fixtures from silently tracking a wrong implementation.
 */
function recordBytes(archive: CombatLogState): number {
  const { campaignCode, ...payload } = archive;
  void campaignCode;
  return new TextEncoder().encode(JSON.stringify(payload)).byteLength;
}

/** Minimal damage event payload (no id/timestamp) */
function makeDamagePayload(
  overrides: Partial<Omit<DamageEvent, 'id' | 'timestamp'>> = {}
): Omit<DamageEvent, 'id' | 'timestamp'> {
  return {
    type: 'damage',
    encounterId: ENC_A,
    round: 1,
    turn: 1,
    sourceId: 'src-1',
    sourceName: 'Goblin',
    targetId: 'tgt-1',
    targetName: 'Hero',
    amount: 5,
    damageType: 'slashing',
    ...overrides,
  };
}

/** Writes an unrouted archive straight into state, bypassing `startArchive`. */
function putArchive(
  archiveId: string,
  archive: Partial<CombatLogState> = {}
): string {
  useCombatLogStore.setState(state => ({
    encounters: {
      ...state.encounters,
      [archiveId]: {
        encounterId: ENC_A,
        events: [],
        startedAt: new Date().toISOString(),
        ...archive,
      },
    },
  }));
  return archiveId;
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('combatLogStore', () => {
  beforeEach(resetStore);

  // ── startArchive ─────────────────────────────────────────────────────────

  describe('startArchive', () => {
    it('creates an archive entry stamped with the encounter id', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A)!;
      const state = useCombatLogStore.getState();
      expect(id).toBeTruthy();
      expect(state.encounters[id]).toBeDefined();
      expect(state.encounters[id].encounterId).toBe(ENC_A);
      expect(state.encounters[id].events).toEqual([]);
      expect(state.encounters[id].startedAt).toBeTruthy();
      expect(state.encounters[id].endedAt).toBeUndefined();
    });

    it('records the campaign code when one is supplied', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A, 'SYNTH1')!;
      expect(useCombatLogStore.getState().encounters[id].campaignCode).toBe(
        'SYNTH1'
      );
    });

    it('leaves campaignCode undefined for an unscoped archive', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A)!;
      expect(
        useCombatLogStore.getState().encounters[id].campaignCode
      ).toBeUndefined();
    });

    it('sets activeArchiveId', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A)!;
      expect(useCombatLogStore.getState().activeArchiveId).toBe(id);
    });

    it('prunes old unrouted archives when more than 10 exist', () => {
      for (let i = 0; i < 10; i++) {
        putArchive(`old-archive-${i}`, {
          encounterId: `old-enc-${i}`,
          startedAt: new Date(Date.now() - (11 - i) * 10000).toISOString(),
        });
      }
      const fresh = useCombatLogStore.getState().startArchive('new-enc-11')!;
      const remaining = Object.keys(useCombatLogStore.getState().encounters);
      expect(remaining).toHaveLength(10);
      expect(remaining).toContain(fresh);
    });
  });

  // ── endArchive ───────────────────────────────────────────────────────────

  describe('endArchive', () => {
    it('sets endedAt on an existing archive', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A)!;
      useCombatLogStore.getState().endArchive(id);
      expect(useCombatLogStore.getState().encounters[id].endedAt).toBeTruthy();
    });

    it('is a no-op for a non-existent archive', () => {
      useCombatLogStore.getState().endArchive('ghost-archive');
      expect(
        useCombatLogStore.getState().encounters['ghost-archive']
      ).toBeUndefined();
    });

    it('preserves existing events when ending', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A)!;
      useCombatLogStore.getState().logEvent(id, makeDamagePayload());
      useCombatLogStore.getState().endArchive(id);
      expect(useCombatLogStore.getState().encounters[id].events).toHaveLength(
        1
      );
    });
  });

  // ── setActiveArchive ─────────────────────────────────────────────────────

  describe('setActiveArchive', () => {
    it('updates activeArchiveId', () => {
      useCombatLogStore.getState().setActiveArchive('archive-xyz');
      expect(useCombatLogStore.getState().activeArchiveId).toBe('archive-xyz');
    });

    it('accepts null to clear active', () => {
      useCombatLogStore.getState().startArchive(ENC_A);
      useCombatLogStore.getState().setActiveArchive(null);
      expect(useCombatLogStore.getState().activeArchiveId).toBeNull();
    });
  });

  // ── logEvent ─────────────────────────────────────────────────────────────

  describe('logEvent', () => {
    it('appends event with generated id and timestamp', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A)!;
      useCombatLogStore.getState().logEvent(id, makeDamagePayload());
      const events = useCombatLogStore.getState().encounters[id].events;
      expect(events).toHaveLength(1);
      expect(events[0].id).toMatch(/^log-/);
      expect(events[0].timestamp).toBeTruthy();
    });

    it('appends multiple events in order', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A)!;
      useCombatLogStore
        .getState()
        .logEvent(id, makeDamagePayload({ round: 1 }));
      useCombatLogStore
        .getState()
        .logEvent(id, makeDamagePayload({ round: 2 }));
      const events = useCombatLogStore.getState().encounters[id].events;
      expect(events).toHaveLength(2);
      expect(events[0].round).toBe(1);
      expect(events[1].round).toBe(2);
    });

    it('assigns unique ids to consecutive events', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A)!;
      useCombatLogStore.getState().logEvent(id, makeDamagePayload());
      useCombatLogStore.getState().logEvent(id, makeDamagePayload());
      const events = useCombatLogStore.getState().encounters[id].events;
      expect(events[0].id).not.toBe(events[1].id);
    });

    it('replaces the archive object rather than mutating it in place', () => {
      const id = useCombatLogStore.getState().startArchive(ENC_A)!;
      const before = useCombatLogStore.getState().encounters[id];
      useCombatLogStore.getState().logEvent(id, makeDamagePayload());
      const after = useCombatLogStore.getState().encounters[id];
      expect(after).not.toBe(before);
      expect(before.events).toHaveLength(0);
    });
  });

  // ── getArchivesForEncounter / getLatestArchiveForEncounter ────────────────

  describe('getArchivesForEncounter', () => {
    it('returns every archive for the encounter, oldest first', () => {
      putArchive('archive-old', {
        encounterId: ENC_A,
        startedAt: '2026-01-01T00:00:00.000Z',
      });
      putArchive('archive-new', {
        encounterId: ENC_A,
        startedAt: '2026-01-02T00:00:00.000Z',
      });
      putArchive('archive-other', { encounterId: ENC_B });

      const result = useCombatLogStore
        .getState()
        .getArchivesForEncounter(ENC_A);
      expect(result.map(a => a.archiveId)).toEqual([
        'archive-old',
        'archive-new',
      ]);
    });

    it('returns an empty array for an encounter with no archives', () => {
      expect(
        useCombatLogStore.getState().getArchivesForEncounter('no-such-enc')
      ).toEqual([]);
    });
  });

  describe('getLatestArchiveForEncounter', () => {
    it('returns the newest archive for the encounter', () => {
      putArchive('archive-old', {
        encounterId: ENC_A,
        startedAt: '2026-01-01T00:00:00.000Z',
      });
      putArchive('archive-new', {
        encounterId: ENC_A,
        startedAt: '2026-01-02T00:00:00.000Z',
      });
      expect(
        useCombatLogStore.getState().getLatestArchiveForEncounter(ENC_A)
          ?.archiveId
      ).toBe('archive-new');
    });

    it('returns null when the encounter has no archives', () => {
      expect(
        useCombatLogStore.getState().getLatestArchiveForEncounter('no-such-enc')
      ).toBeNull();
    });
  });

  // ── pruneOldArchives ──────────────────────────────────────────────────────

  describe('pruneOldArchives', () => {
    it('keeps all archives when count is <= 10', () => {
      for (let i = 0; i < 5; i++) {
        useCombatLogStore.getState().startArchive(`enc-${i}`);
      }
      useCombatLogStore.getState().pruneOldArchives();
      expect(Object.keys(useCombatLogStore.getState().encounters)).toHaveLength(
        5
      );
    });

    it('prunes to 10 when there are more than 10', () => {
      for (let i = 0; i < 12; i++) {
        putArchive(`archive-${i}`, {
          encounterId: `enc-${i}`,
          startedAt: new Date(Date.now() - (12 - i) * 1000).toISOString(),
        });
      }
      useCombatLogStore.getState().pruneOldArchives();
      expect(Object.keys(useCombatLogStore.getState().encounters)).toHaveLength(
        10
      );
    });

    it('keeps the newest archives when pruning', () => {
      const now = Date.now();
      for (let i = 0; i < 12; i++) {
        putArchive(`archive-${i}`, {
          encounterId: `enc-${i}`,
          // archive-11 is newest, archive-0 is oldest
          startedAt: new Date(now - (12 - i) * 10000).toISOString(),
        });
      }
      useCombatLogStore.getState().pruneOldArchives();
      const remaining = Object.keys(useCombatLogStore.getState().encounters);
      // Newest 10: archive-2 through archive-11
      expect(remaining).toContain('archive-11');
      expect(remaining).toContain('archive-2');
      expect(remaining).not.toContain('archive-0');
      expect(remaining).not.toContain('archive-1');
    });
  });
});

// ── Slice 11F: archive identity (rulings 6 & 7) ─────────────────────────────

describe('combatLogStore archive identity (Slice 11F)', () => {
  beforeEach(resetStore);

  it('does not create an archive when logging to an unknown id', () => {
    const before = JSON.stringify(useCombatLogStore.getState().encounters);
    expect(() =>
      useCombatLogStore
        .getState()
        .logEvent('missing-archive', makeDamagePayload())
    ).not.toThrow();
    const after = useCombatLogStore.getState();
    expect(after.encounters).toEqual(JSON.parse(before));
    expect(after.encounters['missing-archive']).toBeUndefined();
  });

  it('mints a distinct archive on every start for the same encounter', () => {
    const store = useCombatLogStore.getState();
    const first = store.startArchive(ENC_A, 'SYNTH1');
    useCombatLogStore.getState().logEvent(first!, makeDamagePayload());
    const second = useCombatLogStore.getState().startArchive(ENC_A, 'SYNTH1');

    expect(second).not.toBe(first);
    const state = useCombatLogStore.getState();
    expect(state.encounters[first!].events).toHaveLength(1);
    expect(state.encounters[second!].events).toHaveLength(0);
    expect(state.encounters[first!].encounterId).toBe(ENC_A);
    expect(state.encounters[second!].encounterId).toBe(ENC_A);
  });
});

// ── Slice 11F: prospective admission gates (ruling 5) and prune (ruling 2) ──

function seedEvent(pad: number, index: number): DamageEvent {
  return {
    ...makeDamagePayload({ weaponOrSpellName: 'x'.repeat(pad) }),
    id: `seed-event-${String(index).padStart(6, '0')}`,
    timestamp: '2026-01-01T00:00:00.000Z',
  };
}

/** Cost of one zero-padding event, plus slack so fills always undershoot. */
const PAD_EVENT_OVERHEAD = (() => {
  const one: CombatLogState = {
    encounterId: ENC_A,
    events: [seedEvent(0, 0)],
    startedAt: '2026-01-01T00:00:00.000Z',
  };
  const two: CombatLogState = {
    ...one,
    events: [seedEvent(0, 0), seedEvent(0, 1)],
  };
  return recordBytes(two) - recordBytes(one) + 64;
})();

/** Appends real (gated) events until the archive is just under `targetBytes`. */
function fillArchiveToBytes(archiveId: string, targetBytes: number) {
  for (let guard = 0; guard < 2_000; guard += 1) {
    const archive = useCombatLogStore.getState().encounters[archiveId];
    if (!archive) return;
    const room = targetBytes - recordBytes(archive);
    if (room <= PAD_EVENT_OVERHEAD) return;
    const pad = Math.min(32_768, room - PAD_EVENT_OVERHEAD);
    useCombatLogStore
      .getState()
      .logEvent(
        archiveId,
        makeDamagePayload({ weaponOrSpellName: 'x'.repeat(pad) })
      );
    // A rejected append leaves the record object identical — stop rather than spin.
    if (useCombatLogStore.getState().encounters[archiveId] === archive) return;
  }
}

describe('combatLogStore admission', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStore();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('leaves an unrouted campaign ungated', () => {
    // no authority marker written
    const id = useCombatLogStore.getState().startArchive(ENC_A, 'SYNTH1')!;
    fillArchiveToBytes(id, COMBAT_LOG_ARCHIVE_MAX_RECORD_BYTES + 4_096);
    expect(
      recordBytes(useCombatLogStore.getState().encounters[id])
    ).toBeGreaterThan(COMBAT_LOG_ARCHIVE_MAX_RECORD_BYTES);
  });

  it('closes an oversized unrouted archive, because gates apply only to routed ones', () => {
    const id = useCombatLogStore.getState().startArchive(ENC_A, 'SYNTH1')!;
    fillArchiveToBytes(id, COMBAT_LOG_ARCHIVE_MAX_RECORD_BYTES + 4_096);
    useCombatLogStore.getState().endArchive(id);

    const after = useCombatLogStore.getState();
    expect(after.encounters[id].endedAt).toBeTruthy();
  });
});

// ── Slice 11F: v1 → v2 persisted-state migration ────────────────────────────

/** A realistic version-1 blob: `encounters` keyed by `encounterId`. */
function legacyPersistedState() {
  return {
    encounters: {
      [ENC_A]: {
        events: [seedEvent(0, 0), seedEvent(0, 1)],
        startedAt: '2026-01-01T00:00:00.000Z',
        endedAt: '2026-01-01T01:00:00.000Z',
      },
      [ENC_B]: {
        events: [],
        startedAt: '2026-01-02T00:00:00.000Z',
      },
    },
    activeEncounterId: ENC_B,
  };
}

describe('migrateCombatLogPersistedState (Slice 11F)', () => {
  it('re-keys every archive from encounterId to a fresh archiveId', () => {
    const migrated = migrateCombatLogPersistedState(legacyPersistedState(), 1);

    const archiveIds = Object.keys(migrated.encounters);
    expect(archiveIds).toHaveLength(2);
    // The old encounter ids must no longer be keys...
    expect(archiveIds).not.toContain(ENC_A);
    expect(archiveIds).not.toContain(ENC_B);
    // ...and each minted id must be a distinct UUID.
    expect(new Set(archiveIds).size).toBe(2);
    for (const id of archiveIds) {
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      );
    }
  });

  it('stamps the old key onto the record as encounterId', () => {
    const migrated = migrateCombatLogPersistedState(legacyPersistedState(), 1);
    const encounterIds = Object.values(migrated.encounters).map(
      archive => archive.encounterId
    );
    expect(encounterIds.sort()).toEqual([ENC_A, ENC_B].sort());
  });

  it('preserves events, startedAt and endedAt on each migrated archive', () => {
    const legacy = legacyPersistedState();
    const migrated = migrateCombatLogPersistedState(legacy, 1);

    const a = Object.values(migrated.encounters).find(
      archive => archive.encounterId === ENC_A
    )!;
    expect(a.events).toEqual(legacy.encounters[ENC_A].events);
    expect(a.startedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(a.endedAt).toBe('2026-01-01T01:00:00.000Z');

    const b = Object.values(migrated.encounters).find(
      archive => archive.encounterId === ENC_B
    )!;
    expect(b.events).toEqual([]);
    expect(b.endedAt).toBeUndefined();
  });

  it('leaves campaignCode undefined — a v1 archive was never routed', () => {
    const migrated = migrateCombatLogPersistedState(legacyPersistedState(), 1);
    for (const archive of Object.values(migrated.encounters)) {
      expect(archive.campaignCode).toBeUndefined();
    }
  });

  it('remaps activeEncounterId to the archiveId its encounter was re-keyed to', () => {
    const migrated = migrateCombatLogPersistedState(legacyPersistedState(), 1);

    expect(migrated.activeArchiveId).not.toBeNull();
    expect(migrated.activeArchiveId).not.toBe(ENC_B);
    expect(migrated.encounters[migrated.activeArchiveId!]).toBeDefined();
    expect(migrated.encounters[migrated.activeArchiveId!].encounterId).toBe(
      ENC_B
    );
  });

  it('drops an activeEncounterId that no v1 archive matches', () => {
    const legacy = {
      ...legacyPersistedState(),
      activeEncounterId: 'ghost-enc',
    };
    expect(
      migrateCombatLogPersistedState(legacy, 1).activeArchiveId
    ).toBeNull();
  });

  it('maps a missing activeEncounterId to null', () => {
    const legacy = legacyPersistedState() as Record<string, unknown>;
    delete legacy.activeEncounterId;
    expect(
      migrateCombatLogPersistedState(legacy, 1).activeArchiveId
    ).toBeNull();
  });

  it('seeds an empty tombstone map', () => {
    expect(
      migrateCombatLogPersistedState(legacyPersistedState(), 1)
        .combatLogTombstones
    ).toEqual({});
  });

  it('tolerates an empty or absent v1 payload', () => {
    for (const payload of [undefined, null, {}, { encounters: {} }]) {
      expect(migrateCombatLogPersistedState(payload, 1)).toEqual({
        encounters: {},
        combatLogTombstones: {},
        activeArchiveId: null,
      });
    }
  });

  it('passes a v2 payload through without re-keying it', () => {
    const current = {
      encounters: {
        'archive-uuid': {
          encounterId: ENC_A,
          campaignCode: 'SYNTH1',
          events: [],
          startedAt: '2026-01-01T00:00:00.000Z',
        },
      },
      combatLogTombstones: {
        'archive-gone': {
          legacyId: 'archive-gone',
          beforeImage: {
            encounterId: ENC_B,
            campaignCode: 'SYNTH1',
            events: [],
            startedAt: '2026-01-01T00:00:00.000Z',
          },
          deletedAt: '2026-01-03T00:00:00.000Z',
        },
      },
      activeArchiveId: 'archive-uuid',
    };
    expect(
      migrateCombatLogPersistedState(
        current,
        COMBAT_LOG_ARCHIVE_PERSIST_VERSION
      )
    ).toEqual(current);
  });
});
