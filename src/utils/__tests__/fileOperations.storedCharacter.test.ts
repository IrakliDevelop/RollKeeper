/**
 * Which stored copy of each character "Export all" writes into the backup
 * file, and that exporting never writes to localStorage.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { exportAllCharactersToFile } from '../fileOperations';
import {
  ENVELOPE_MARK,
  ROSTER_MARK,
  STORED_SCENARIOS,
  arrangeScenario,
  snapshotLocalStorage,
  type StoredScenario,
} from '@/test/storedCharacterFixtures';
import type { CharacterBackup } from '../fileOperations';

const EXPECTED_MARK: Record<StoredScenario, string> = {
  'roster only': ROSTER_MARK,
  'envelope fresher': ENVELOPE_MARK,
  'envelope staler': ROSTER_MARK,
  'legacy slot holds another character': ROSTER_MARK,
};

function exportedBackup(click: { mock: { instances: unknown[] } }) {
  const link = click.mock.instances[0] as HTMLAnchorElement;
  return JSON.parse(
    decodeURIComponent(link.href.split(',')[1]!)
  ) as CharacterBackup;
}

describe('exportAllCharactersToFile stored character', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it.each(STORED_SCENARIOS)('%s', scenario => {
    const entry = arrangeScenario('char-1', scenario);
    const before = snapshotLocalStorage();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    exportAllCharactersToFile([entry]);

    const backup = exportedBackup(click);
    expect(backup.characters).toHaveLength(1);
    const exported = backup.characters[0]!;
    expect(exported.characterData.playerName).toBe(EXPECTED_MARK[scenario]);
    // Everything but the full character is the roster entry as stored.
    expect({ ...exported, characterData: null }).toEqual({
      ...JSON.parse(JSON.stringify(entry)),
      characterData: null,
    });
    expect(setItem).not.toHaveBeenCalled();
    expect(snapshotLocalStorage()).toEqual(before);
  });
});
