/**
 * Guard: a roster entry's full character is read through
 * `readStoredCharacter` (src/lib/storedCharacter.ts), not through
 * `entry.characterData`, which can lag the per-character envelope.
 *
 * This scans the app source for `.characterData` member reads and
 * `{ characterData } =` destructuring. The word is also the name of the
 * campaign-sync payload field (`CampaignPlayerData.characterData`), so files
 * that only ever see campaign payloads are exempt as a whole, and the files
 * that legitimately touch the roster blob have a fixed count. Any other file,
 * or a higher count, fails. If you are adding a campaign-payload read, add
 * the file to CAMPAIGN_PAYLOAD_FILES; if you are reading a roster entry's
 * character, use `readStoredCharacter` instead.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');

/** Files that read `characterData` only on campaign-sync payloads (DM views,
 * API routes, Redis CAS) or test fixtures — never on a roster entry. */
const CAMPAIGN_PAYLOAD_FILES = new Set([
  'app/api/campaign/[code]/join/route.ts',
  'app/api/campaign/[code]/party-hp/route.ts',
  'app/api/campaign/[code]/players/route.ts',
  'app/api/campaign/[code]/sync/route.ts',
  'app/api/campaign/membership-readiness/route.ts',
  'components/ui/campaign/dm-vtt/mapCastPlacement.ts',
  'components/ui/campaign/PlayerDetailDialog/index.tsx',
  'components/ui/campaign/PlayerRosterRow.tsx',
  'components/ui/campaign/PlayerSummaryCard.tsx',
  'components/ui/encounter/mapCampaignPlayer.ts',
  'hooks/usePlayerSync.ts',
  'lib/campaignPlayerCas.ts',
  'lib/guestPlayerProjection.ts',
  'test/mocks/redis.ts',
  'utils/encounterSync.ts',
]);

/** Files allowed to touch the roster blob itself, with how many matches
 * (matches in comments count too). */
const ROSTER_BLOB_READS: Record<string, number> = {
  // Import of a parsed file (not a roster entry): name lookup.
  'app/player/page.tsx': 2,
  // Sheet load: the loaded character's id, and the blob handed to the reader.
  'hooks/useCharacterRosterSync.ts': 2,
  // Envelope backfill: checks the blob is usable before seeding from it.
  'lib/characterEnvelopeBackfill.ts': 1,
  // Compares what each tab's roster holds, by its own blob revision.
  'lib/crossTabRosterSync.ts': 2,
  // Validates the stored roster shape before migration.
  'lib/indexeddb/migrationValidation.ts': 3,
  // The reader (one is its doc comment).
  'lib/storedCharacter.ts': 2,
  // The roster store: id repair (2), revision gate, import of a roster
  // entry, and the new-entry builder's `...characterData` spread.
  'store/playerStore.ts': 5,
  // Test fixture that builds roster entries (doc comment).
  'test/storedCharacterFixtures.ts': 1,
};

const READ_PATTERN =
  /\??\.characterData\b|\{[^{}]*\bcharacterData\b[^{}]*\}\s*=/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === '__tests__' ? [] : sourceFiles(path);
    }
    if (!/\.tsx?$/.test(entry.name)) return [];
    if (/\.(test|stories)\.tsx?$/.test(entry.name)) return [];
    return [path];
  });
}

describe('roster character reads', () => {
  it('go through readStoredCharacter outside the allow-listed files', () => {
    const counts: Record<string, number> = {};
    for (const file of sourceFiles(SRC)) {
      const name = relative(SRC, file).split(sep).join('/');
      if (CAMPAIGN_PAYLOAD_FILES.has(name)) continue;
      const reads = readFileSync(file, 'utf8').match(READ_PATTERN)?.length;
      if (reads) counts[name] = reads;
    }
    expect(counts).toEqual(ROSTER_BLOB_READS);
  });
});
