import { describe, expect, it } from 'vitest';

import {
  captureDeviceBackup,
  restoreRecoveryEntries,
} from '@/lib/deviceRecovery';
import { CHARACTER_CLOUD_LINKS_STORAGE_KEY } from '@/lib/supabase/characterCloudLinks';

import {
  genericRestorePreselectedKeys,
  shouldUseLegacyGenericCharacterRestore,
} from '../playerBackupRecoveryPolicy';

const VALID_STORE = '{"state":{"items":[]},"version":1}';
const VALID_PLAYER = '{"state":{"characters":[]},"version":1}';

describe('playerBackupRecoveryPolicy', () => {
  it('does not preselect denied, identical, colliding, or quarantined keys', () => {
    const current = new Map<string, string>([
      ['rollkeeper-player-data', VALID_PLAYER],
      ['rollkeeper-dm-data', '{"state":{"dmId":"kept"},"version":1}'],
    ]);
    expect(
      genericRestorePreselectedKeys(
        [
          { key: 'rollkeeper-player-data', rawValue: VALID_PLAYER },
          {
            key: 'rollkeeper-dm-data',
            rawValue: '{"state":{"dmId":"file"},"version":1}',
          },
          { key: 'rollkeeper-npc-data', rawValue: VALID_STORE },
          { key: 'rollkeeper-future-feature', rawValue: 'opaque' },
          { key: 'rollkeeper-calendar-data', rawValue: '{broken' },
          {
            key: CHARACTER_CLOUD_LINKS_STORAGE_KEY,
            rawValue: '{"links":{}}',
          },
        ],
        key => current.get(key) ?? null,
        'legacy'
      )
    ).toEqual(['rollkeeper-npc-data']);
  });

  it('preview and restore share the policy so forged managed control keys never write', async () => {
    const bundle = await captureDeviceBackup(
      new Map([['rollkeeper-player-data', VALID_PLAYER]]),
      {
        appVersion: 'test',
        runId: 'policy-parity',
        timestamp: 'now',
      }
    );
    bundle.entries.push({
      key: CHARACTER_CLOUD_LINKS_STORAGE_KEY,
      rawValue: '{"links":{"forged":true}}',
      byteCount: 24,
      sha256: '0'.repeat(64),
      classification: 'managed',
    });
    const values = new Map<string, string>();
    const target = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    };
    const preselected = genericRestorePreselectedKeys(
      bundle.entries,
      key => target.getItem(key),
      'legacy'
    );
    expect(preselected).toEqual(['rollkeeper-player-data']);
    const result = restoreRecoveryEntries(bundle, target, [
      ...preselected,
      CHARACTER_CLOUD_LINKS_STORAGE_KEY,
    ]);
    expect(result.restored).toEqual(['rollkeeper-player-data']);
    expect(values.has(CHARACTER_CLOUD_LINKS_STORAGE_KEY)).toBe(false);
    expect(values.get('rollkeeper-player-data')).toBe(VALID_PLAYER);
  });

  it('uses generic legacy restore for any localStorage profile when local authority mutation is unavailable', () => {
    expect(
      shouldUseLegacyGenericCharacterRestore({
        authority: 'localStorage',
        localAuthorityMutation: false,
      })
    ).toBe(true);
    expect(
      shouldUseLegacyGenericCharacterRestore({
        authority: 'localStorage',
        localAuthorityMutation: true,
      })
    ).toBe(false);
    expect(
      shouldUseLegacyGenericCharacterRestore({
        authority: 'indexedDB',
        localAuthorityMutation: false,
      })
    ).toBe(false);
  });
});
