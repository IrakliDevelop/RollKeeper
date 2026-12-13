import type { CampaignInfo } from '@/types/campaign';
import {
  COMBAT_LOG_STORAGE_KEY,
  ENCOUNTER_STORAGE_KEY,
} from '@/utils/constants';

const DM_STORE = 'rollkeeper-dm-data';
const NPC_STORE = 'rollkeeper-npc-data';
const MAP_STORES = ['rollkeeper-location-data', 'rollkeeper-battlemap-data'];
const ROUTE_PREFIX = 'map-route-v1:';
const AUTHORITY_FAMILIES = [
  'campaign-settings-projection',
  'calendar-projection',
  'npc',
  'magic-item',
  'encounter',
  'combat-log-archive',
];

type RecordValue = Record<string, unknown>;
type Envelope = { state: RecordValue; version: number };
type Fields = Record<string, (value: unknown, scope: Scope) => unknown>;
type StoreDefinition = { version: number; fields: Fields };
type Scope = { code: string; encounterIds: Set<unknown>; npcIds: Set<unknown> };
type LocalStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'
>;

export type CampaignSnapshot = {
  format: 'rollkeeper-dm-campaign';
  version: 1;
  campaignCode: string;
  stores: Record<string, Envelope>;
  routeDrafts: Record<string, string>;
};

export class CampaignSnapshotError extends Error {
  constructor(
    readonly reason: 'authority' | 'conflict' | 'invalid' | 'local-write'
  ) {
    super(reason);
  }
}

function invalid(): never {
  throw new CampaignSnapshotError('invalid');
}

function asRecord(value: unknown): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as RecordValue;
}

function readArray(value: unknown): RecordValue[] {
  if (!Array.isArray(value)) invalid();
  return value.map(asRecord);
}

function parseEnvelope(value: unknown, maxVersion: number): Envelope {
  const record = asRecord(value);
  const version = record.version;
  if (
    typeof version !== 'number' ||
    !Number.isInteger(version) ||
    version < 0 ||
    version > maxVersion
  )
    invalid();
  return { state: asRecord(record.state), version };
}

function readStore(
  storage: LocalStorage,
  key: string,
  maxVersion: number
): Envelope | null {
  const raw = storage.getItem(key);
  return raw === null ? null : parseEnvelope(JSON.parse(raw), maxVersion);
}

function campaignPartition(value: unknown, { code }: Scope) {
  const partition = asRecord(value);
  return Object.hasOwn(partition, code) ? { [code]: partition[code] } : {};
}

function scopedRecords(
  value: unknown,
  predicate: (item: RecordValue, id: string) => boolean
) {
  return Object.fromEntries(
    Object.entries(asRecord(value)).filter(([id, item]) =>
      predicate(asRecord(item), id)
    )
  );
}

function scopedTombstones(value: unknown, { code }: Scope) {
  return scopedRecords(
    value,
    item => asRecord(item.beforeImage).campaignCode === code
  );
}

function listForCampaign(value: unknown, { code }: Pick<Scope, 'code'>) {
  return readArray(value).filter(item => item.campaignCode === code);
}

function npcHistory(value: unknown, { npcIds }: Scope) {
  return Object.fromEntries(
    Object.entries(asRecord(value)).filter(([id]) => npcIds.has(id))
  );
}

const stores: Record<string, StoreDefinition> = {
  [DM_STORE]: {
    version: 1,
    fields: {
      campaigns: (value, { code }) =>
        readArray(value).filter(item => item.code === code),
      dmId: value =>
        typeof value === 'string' && value.startsWith('dm-')
          ? value
          : invalid(),
    },
  },
  [NPC_STORE]: {
    version: 4,
    fields: {
      npcsByCampaign: campaignPartition,
      appliedShopSaleIds: npcHistory,
      shopSalesLogByNpc: npcHistory,
    },
  },
  [ENCOUNTER_STORAGE_KEY]: {
    version: 2,
    fields: {
      encounters: listForCampaign,
      encounterTombstones: scopedTombstones,
      activeEncounterId: (id, scope) =>
        scope.encounterIds.has(id) ? id : null,
    },
  },
  [COMBAT_LOG_STORAGE_KEY]: {
    version: 2,
    fields: {
      encounters: (value, scope) =>
        scopedRecords(
          value,
          item =>
            item.campaignCode === scope.code ||
            (!item.campaignCode && scope.encounterIds.has(item.encounterId))
        ),
      combatLogTombstones: scopedTombstones,
      activeArchiveId: id => (typeof id === 'string' ? id : null),
    },
  },
  'rollkeeper-calendar-data': {
    version: 3,
    fields: { calendars: listForCampaign },
  },
  'rollkeeper-dm-magic-item-library': {
    version: 1,
    fields: { itemsByCampaign: campaignPartition },
  },
  'rollkeeper-location-data': {
    version: 0,
    fields: { locations: campaignPartition },
  },
  'rollkeeper-battlemap-data': {
    version: 0,
    fields: { battleMaps: campaignPartition },
  },
};

function scopeFromEntries(
  entries: Record<string, Envelope>,
  code: string
): Scope {
  const npcs = entries[NPC_STORE]?.state.npcsByCampaign;
  const campaignNpcs = npcs === undefined ? [] : (asRecord(npcs)[code] ?? []);
  return {
    code,
    npcIds: new Set(readArray(campaignNpcs).map(item => item.id)),
    encounterIds: new Set(
      listForCampaign(entries[ENCOUNTER_STORAGE_KEY]?.state.encounters ?? [], {
        code,
      }).map(item => item.id)
    ),
  };
}

function project(entries: Record<string, Envelope>, code: string) {
  const scope = scopeFromEntries(entries, code);
  return Object.fromEntries(
    Object.entries(entries).map(([key, envelope]) => {
      const { fields } = stores[key];
      const state = Object.fromEntries(
        Object.entries(fields).flatMap(([name, select]) =>
          Object.hasOwn(envelope.state, name)
            ? [[name, select(envelope.state[name], scope)]]
            : []
        )
      );
      if (
        key === COMBAT_LOG_STORAGE_KEY &&
        state.activeArchiveId &&
        !Object.hasOwn(
          asRecord(state.encounters ?? {}),
          String(state.activeArchiveId)
        )
      ) {
        state.activeArchiveId = null;
      }
      return [key, { state, version: envelope.version }];
    })
  );
}

function assertLocalAuthority(storage: LocalStorage, code: string) {
  for (const family of AUTHORITY_FAMILIES) {
    const raw = storage.getItem(`rollkeeper:${family}-authority:${code}`);
    if (
      raw !== null &&
      asRecord(JSON.parse(raw)).authority !== 'legacy_restored'
    ) {
      // The legacy envelope may be empty or stale for a device that cut over.
      throw new CampaignSnapshotError('authority');
    }
  }
}

function isRouteDraft(key: string, code: string) {
  return key.startsWith(
    ROUTE_PREFIX + JSON.stringify([`dm:${code}`]).slice(0, -1) + ','
  );
}

export function readCampaignSnapshot(
  storage: LocalStorage,
  code: string
): CampaignSnapshot {
  assertLocalAuthority(storage, code);
  const entries = Object.fromEntries(
    Object.entries(stores).flatMap(([key, definition]) => {
      const envelope = readStore(storage, key, definition.version);
      return envelope ? [[key, envelope]] : [];
    })
  );
  const routeDrafts = Object.fromEntries(
    Array.from({ length: storage.length }, (_, index) => storage.key(index))
      .filter((key): key is string => key !== null && isRouteDraft(key, code))
      .flatMap(key => {
        const draft = storage.getItem(key);
        if (draft === null) return [];
        asRecord(JSON.parse(draft));
        return [[key, draft]];
      })
  );
  const snapshot: CampaignSnapshot = {
    format: 'rollkeeper-dm-campaign',
    version: 1,
    campaignCode: code,
    stores: project(entries, code),
    routeDrafts,
  };
  campaignFromSnapshot(snapshot);
  return snapshot;
}

export function campaignFromSnapshot(snapshot: CampaignSnapshot): CampaignInfo {
  const dm = snapshot.stores[DM_STORE]?.state;
  if (!dm || typeof dm.dmId !== 'string') invalid();
  const [campaign, ...others] = readArray(dm.campaigns);
  if (
    !campaign ||
    others.length ||
    campaign.code !== snapshot.campaignCode ||
    typeof campaign.name !== 'string' ||
    typeof campaign.createdAt !== 'string'
  )
    invalid();
  return campaign as unknown as CampaignInfo;
}

export function parseCampaignSnapshot(
  value: unknown,
  code: string
): CampaignSnapshot {
  const raw = asRecord(value);
  if (
    raw.format !== 'rollkeeper-dm-campaign' ||
    raw.version !== 1 ||
    raw.campaignCode !== code
  )
    invalid();
  const entries = Object.fromEntries(
    Object.entries(asRecord(raw.stores)).map(([key, entry]) => {
      if (!Object.hasOwn(stores, key)) invalid();
      return [key, parseEnvelope(entry, stores[key].version)];
    })
  );
  const routeDrafts = Object.fromEntries(
    Object.entries(asRecord(raw.routeDrafts)).map(([key, entry]) => {
      if (!isRouteDraft(key, code) || typeof entry !== 'string') invalid();
      asRecord(JSON.parse(entry));
      return [key, entry];
    })
  );
  const scoped = project(entries, code);
  if (JSON.stringify(entries) !== JSON.stringify(scoped)) invalid();

  const snapshot: CampaignSnapshot = {
    format: 'rollkeeper-dm-campaign',
    version: 1,
    campaignCode: code,
    stores: scoped,
    routeDrafts,
  };
  campaignFromSnapshot(snapshot);
  return snapshot;
}

export function restoreCampaignSnapshot(
  storage: LocalStorage,
  snapshot: CampaignSnapshot,
  recoveryKey: string,
  keySlot: string
) {
  const campaign = campaignFromSnapshot(snapshot);
  assertLocalAuthority(storage, campaign.code);
  const savedDm = readStore(storage, DM_STORE, stores[DM_STORE].version);
  const existing = readArray(savedDm?.state.campaigns ?? []);
  const backupDm = snapshot.stores[DM_STORE];
  if (
    existing.some(item => item.code === campaign.code) ||
    (existing.length && savedDm?.state.dmId !== backupDm.state.dmId)
  ) {
    throw new CampaignSnapshotError('conflict');
  }

  const writes = Object.entries(snapshot.stores)
    .filter(([key]) => key !== DM_STORE)
    .map(([key, incoming]) => {
      const current = readStore(storage, key, stores[key].version);
      if (!current) return [key, JSON.stringify(incoming)] as const;
      if (current.version !== incoming.version)
        throw new CampaignSnapshotError('conflict');
      const state = { ...current.state };
      for (const [field, value] of Object.entries(incoming.state)) {
        const old = state[field];
        if (Array.isArray(value) && old !== undefined) {
          const existing = readArray(old);
          if (
            existing.some(
              item =>
                item.campaignCode === campaign.code ||
                value.some(
                  entry => entry.id !== undefined && item.id === entry.id
                )
            )
          ) {
            throw new CampaignSnapshotError('conflict');
          }
          state[field] = [...existing, ...value];
        } else if (
          value !== null &&
          typeof value === 'object' &&
          old !== undefined
        ) {
          const existing = asRecord(old);
          if (Object.keys(value).some(id => Object.hasOwn(existing, id))) {
            throw new CampaignSnapshotError('conflict');
          }
          state[field] = { ...existing, ...value };
        } else {
          state[field] = old ?? value;
        }
      }
      return [
        key,
        JSON.stringify({ state, version: current.version }),
      ] as const;
    });

  for (const [key, draft] of Object.entries(snapshot.routeDrafts)) {
    if (storage.getItem(key) !== null)
      throw new CampaignSnapshotError('conflict');
    writes.push([key, draft]);
  }
  writes.push([keySlot, recoveryKey]);
  // Register the campaign last. A failed write leaves no visible half-restore.
  writes.push([
    DM_STORE,
    JSON.stringify({
      version: backupDm.version,
      state: {
        ...savedDm?.state,
        dmId: backupDm.state.dmId,
        campaigns: [...existing, campaign],
      },
    }),
  ]);

  const rollback: Array<readonly [string, string | null]> = [];
  try {
    for (const [key, value] of writes) {
      const previous = storage.getItem(key);
      storage.setItem(key, value);
      rollback.push([key, previous]);
    }
  } catch {
    for (const [key, previous] of rollback.reverse()) {
      if (previous === null) storage.removeItem(key);
      else storage.setItem(key, previous);
    }
    throw new CampaignSnapshotError('local-write');
  }
}

export async function preserveLocalMapAssets(snapshot: CampaignSnapshot) {
  const replacements = new Map<string, Promise<string>>();
  async function materialize(value: unknown): Promise<unknown> {
    if (typeof value === 'string' && value.startsWith('blob:')) {
      let pending = replacements.get(value);
      if (!pending) {
        pending = fetch(value).then(async response => {
          if (!response.ok) invalid();
          const blob = await response.blob();
          return new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
        });
        replacements.set(value, pending);
      }
      return pending;
    }
    if (Array.isArray(value)) return Promise.all(value.map(materialize));
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        await Promise.all(
          Object.entries(value).map(async ([key, item]) => [
            key,
            key === 'canvasState' &&
            typeof item === 'string' &&
            item.includes('blob:')
              ? JSON.stringify(await materialize(JSON.parse(item)))
              : await materialize(item),
          ])
        )
      );
    }
    return value;
  }

  for (const key of MAP_STORES) {
    const envelope = snapshot.stores[key];
    if (envelope) envelope.state = asRecord(await materialize(envelope.state));
  }
}
