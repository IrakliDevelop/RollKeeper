// @vitest-environment node

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  backUpCampaign,
  lastBackupSlot,
  loadCampaignBackup,
  recoveryKeySlot,
} from './client';
import { restoreCampaignSnapshot } from './snapshot';

class TestStorage implements Storage {
  private readonly entries = new Map<string, string>();
  get length() {
    return this.entries.size;
  }
  clear() {
    this.entries.clear();
  }
  getItem(key: string) {
    return this.entries.get(key) ?? null;
  }
  key(index: number) {
    return [...this.entries.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.entries.delete(key);
  }
  setItem(key: string, value: string) {
    this.entries.set(key, value);
  }
}

const code = 'ABC123';
const dmId = 'dm-fixture';
const savedAt = '2026-12-01T12:00:00.000Z';
const campaign = { code, name: 'Blackwater', createdAt: savedAt };
const s3 = 'https://bucket.example';
const api = '/api/dm-campaign-backup';

function sourceStorage() {
  const source = new TestStorage();
  source.setItem(
    'rollkeeper-dm-data',
    JSON.stringify({ version: 1, state: { dmId, campaigns: [campaign] } })
  );
  source.setItem(
    'rollkeeper-npc-data',
    JSON.stringify({
      version: 4,
      state: { npcsByCampaign: { [code]: [{ id: 'npc1', notes: 'secret' }] } },
    })
  );
  return source;
}

afterEach(() => vi.unstubAllGlobals());

describe('DM campaign backup client', () => {
  it('sends a checksummed snapshot directly to mocked S3 and restores a previous version in a new browser', async () => {
    const versions: Blob[] = [];
    const source = sourceStorage();
    const mock = vi.fn(async (url: string, options: RequestInit) => {
      if (url === api) {
        const request = JSON.parse(String(options.body));
        expect(request.recoveryKey).toMatch(/^rk1\.ABC123\.[0-9a-f]{64}$/);
        if (request.action === 'upload') {
          expect(request.bytes).toBeGreaterThan(0);
          expect(request.sha256).toMatch(/^[A-Za-z0-9+/]{43}=$/);
          expect(request.dmId).toBe(dmId);
          expect(source.getItem(recoveryKeySlot(code))).toBe(
            request.recoveryKey
          );
          return Response.json({
            url: s3,
            headers: { 'x-amz-checksum-sha256': request.sha256 },
          });
        }
        expect(request.dmId).toBeUndefined();
        return Response.json({
          url: `${s3}/${request.previous ? '1' : '0'}`,
          savedAt,
        });
      }
      if (url === s3 && options.method === 'PUT') {
        expect(options.credentials).toBe('omit');
        const upload = options.body as Blob;
        const digest = await crypto.subtle.digest(
          'SHA-256',
          await upload.arrayBuffer()
        );
        expect(
          (options.headers as Record<string, string>)['x-amz-checksum-sha256']
        ).toBe(Buffer.from(digest).toString('base64'));
        versions.unshift(upload);
        return new Response(null, { status: 200 });
      }
      if (url === `${s3}/1`) {
        expect(options.cache).toBe('no-store');
        return new Response(versions[1]);
      }
      throw new Error('Unexpected network request');
    });
    vi.stubGlobal('fetch', mock);

    const first = await backUpCampaign(source, code, dmId);
    const updated = { ...campaign, name: 'Blackwater updated' };
    source.setItem(
      'rollkeeper-dm-data',
      JSON.stringify({ version: 1, state: { dmId, campaigns: [updated] } })
    );
    const second = await backUpCampaign(source, code, dmId);
    expect(second.recoveryKey).toBe(first.recoveryKey);
    expect(versions).toHaveLength(2);

    const { snapshot, recoveryKey } = await loadCampaignBackup(
      first.recoveryKey,
      true
    );
    const fresh = new TestStorage();
    restoreCampaignSnapshot(
      fresh,
      snapshot,
      recoveryKey,
      recoveryKeySlot(code)
    );
    expect(
      JSON.parse(fresh.getItem('rollkeeper-dm-data')!).state.campaigns
    ).toEqual([campaign]);
    expect(fresh.getItem('rollkeeper-npc-data')).toContain('secret');
    expect(fresh.getItem(recoveryKeySlot(code))).toBe(first.recoveryKey);
  });

  it('keeps the recovery key for retry without reporting a failed upload as saved', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === api
          ? Response.json({ url: s3, headers: {} })
          : new Response(null, { status: 412 })
      )
    );
    const source = sourceStorage();
    await expect(backUpCampaign(source, code, dmId)).rejects.toMatchObject({
      reason: 'retry',
    });
    expect(source.getItem(recoveryKeySlot(code))).toMatch(/^rk1\.ABC123\./);
    expect(source.getItem(lastBackupSlot(code))).toBeNull();
  });
});
