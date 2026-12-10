/**
 * Characterization of `migrateCharacterData` (src/store/character/migrate.ts)
 * called directly, pinned on unmodified code before the function was split
 * into versioned steps. characterStore-migrate.characterization.test.ts pins
 * the same fixtures through the whole load pipeline; this suite pins the
 * function alone, plus a second run on its own output, so a change in what a
 * real player's save becomes shows up as a snapshot diff in
 * __snapshots__/migrateCharacterData.characterization.test.ts.snap.
 *
 * Time and ids are frozen: `Date` is faked at FIXED_NOW and Math.random is
 * pinned, so `generateId()` always yields the same id.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { migrateCharacterData } from '@/store/character/migrate';
import {
  CHARACTER_SCHEMA_VERSION,
  DEFAULT_CHARACTER_STATE,
} from '@/utils/constants';

import {
  NON_OBJECT_INPUTS,
  OBJECT_FIXTURES,
} from './characterStore-migrate.fixtures';
import { EXTRA_MIGRATE_FIXTURES } from './migrateCharacterData.fixtures';

const FIXED_NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
const DEFAULT_SNAPSHOT = structuredClone(DEFAULT_CHARACTER_STATE);

const ALL_OBJECT_FIXTURES: Record<string, () => unknown> = {
  ...OBJECT_FIXTURES,
  ...EXTRA_MIGRATE_FIXTURES,
};

/** Fixtures whose first run takes the string/absent-class branch and leaves
 * something the object-class branch fills in on the second run
 * (hitPoints.calculationMode, spell `aoe`). The other string/absent-class
 * fixtures get every such field from the DEFAULT_CHARACTER_STATE spread. */
const NOT_IDEMPOTENT = new Set([
  'ancientInitialCommit',
  'ancientWarlockWithSpells',
]);

/** One migration, detached (structuredClone keeps `undefined` keys, so the
 * snapshot shows which keys exist). No fixture carries a schema version, so
 * every output is stamped with the current one. */
function migrateStamped(input: unknown): Record<string, unknown> {
  const output = structuredClone(
    migrateCharacterData(input)
  ) as unknown as Record<string, unknown>;
  expect(output.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
  return output;
}

/** The output without the `schemaVersion` stamp, which is the only thing the
 * versioning refactor added: the outputs pinned before it stay as they were. */
function withoutStamp(
  output: Record<string, unknown>
): Record<string, unknown> {
  const copy = { ...output };
  delete copy.schemaVersion;
  return copy;
}

function migrateOnce(input: unknown): Record<string, unknown> {
  return withoutStamp(migrateStamped(input));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: FIXED_NOW });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('migrateCharacterData — pinned output', () => {
  for (const [name, fixture] of Object.entries(ALL_OBJECT_FIXTURES)) {
    it(`${name}: first run`, () => {
      expect(migrateOnce(fixture())).toMatchSnapshot();
    });
  }

  for (const [name, input] of Object.entries(NON_OBJECT_INPUTS)) {
    it(`non-object input (${name})`, () => {
      expect(migrateOnce(input)).toMatchSnapshot();
    });
  }
});

describe('migrateCharacterData — second run', () => {
  for (const [name, fixture] of Object.entries(ALL_OBJECT_FIXTURES)) {
    if (NOT_IDEMPOTENT.has(name)) {
      it(`${name}: a second run changes the output (pinned)`, () => {
        const once = migrateStamped(fixture());
        const twice = migrateStamped(once);
        expect(twice).not.toStrictEqual(once);
        expect(withoutStamp(twice)).toMatchSnapshot();
      });
    } else {
      it(`${name}: a second run changes nothing`, () => {
        const once = migrateStamped(fixture());
        expect(migrateStamped(once)).toStrictEqual(once);
      });
    }
  }

  for (const [name, input] of Object.entries(NON_OBJECT_INPUTS)) {
    it(`non-object input (${name}): a second run changes nothing`, () => {
      const once = migrateStamped(input);
      expect(migrateStamped(once)).toStrictEqual(once);
    });
  }
});

describe('migrateCharacterData — properties', () => {
  for (const [name, fixture] of Object.entries(ALL_OBJECT_FIXTURES)) {
    it(`${name}: the input object is not mutated`, () => {
      const input = fixture();
      const before = structuredClone(input);
      const output = migrateCharacterData(input);
      expect(input).toStrictEqual(before);
      expect(output).not.toBe(input);
    });
  }

  it('never mutates DEFAULT_CHARACTER_STATE', () => {
    for (const fixture of Object.values(ALL_OBJECT_FIXTURES)) {
      const once = migrateCharacterData(fixture());
      migrateCharacterData(once);
    }
    for (const input of Object.values(NON_OBJECT_INPUTS)) {
      migrateCharacterData(input);
    }
    expect(DEFAULT_CHARACTER_STATE).toStrictEqual(DEFAULT_SNAPSHOT);
  });
});
