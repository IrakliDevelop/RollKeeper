/**
 * The schema version stamp and the versioned step runner around
 * `migrateCharacterData`. What the every-load normalisation does to a save
 * is pinned in migrateCharacterData.characterization.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CHARACTER_MIGRATION_STEPS,
  migrateCharacterData,
  migrateCharacterDataWithSteps,
  type CharacterMigrationStep,
} from '@/store/character/migrate';
import {
  CHARACTER_SCHEMA_VERSION,
  DEFAULT_CHARACTER_STATE,
} from '@/utils/constants';

import {
  ancientMinimal,
  currentShape,
  earlyObjectEra,
  midEraBard,
} from './characterStore-migrate.fixtures';

type Json = Record<string, unknown>;

function migrate(input: unknown): Json {
  return structuredClone(migrateCharacterData(input)) as unknown as Json;
}

function withoutStamp(output: Json): Json {
  const copy = { ...output };
  delete copy.schemaVersion;
  return copy;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 0, 15) });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the real step registry', () => {
  it('ends at CHARACTER_SCHEMA_VERSION, in ascending order', () => {
    const versions = CHARACTER_MIGRATION_STEPS.map(step => step.to);
    expect(versions).toStrictEqual([...versions].sort((a, b) => a - b));
    expect(new Set(versions).size).toBe(versions.length);
    expect(versions.at(-1)).toBe(CHARACTER_SCHEMA_VERSION);
  });

  it('new characters start at the current version', () => {
    expect(DEFAULT_CHARACTER_STATE.schemaVersion).toBe(
      CHARACTER_SCHEMA_VERSION
    );
  });
});

describe('stamping', () => {
  it.each([
    ['missing', undefined],
    ['a string', '1'],
    ['null', null],
    ['NaN', Number.NaN],
    ['0', 0],
  ])('a save whose version is %s is stamped with the current one', (_, v) => {
    const unversioned = midEraBard();
    const input = { ...unversioned, schemaVersion: v };
    const output = migrate(input);
    expect(output.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
    expect(withoutStamp(output)).toStrictEqual(
      withoutStamp(migrate(unversioned))
    );
  });

  it('a non-object save becomes a default character at the current version', () => {
    expect(migrate(null).schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
  });

  it('a current save is unchanged by a second run', () => {
    const once = migrate(currentShape());
    expect(once.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
    expect(migrate(once)).toStrictEqual(once);
  });

  it('a save from a newer build keeps its version and is still normalised', () => {
    const input = { ...earlyObjectEra(), schemaVersion: 999 };
    const output = migrate(input);
    expect(output.schemaVersion).toBe(999);
    expect(withoutStamp(output)).toStrictEqual(
      withoutStamp(migrate(earlyObjectEra()))
    );
    // Normalisation ran: the gaps of this old shape are filled.
    expect(output.revision).toBe(0);
    expect(output.summons).toStrictEqual([]);
    expect(migrate(output)).toStrictEqual(output);
  });

  it('a newer-build save with a string class still takes the legacy branch', () => {
    const input = { ...ancientMinimal(), schemaVersion: 999 };
    const output = migrate(input);
    expect(output.schemaVersion).toBe(999);
    expect(withoutStamp(output)).toStrictEqual(
      withoutStamp(migrate(ancientMinimal()))
    );
  });

  it('does not mutate the input', () => {
    const input = midEraBard();
    const before = structuredClone(input);
    migrate(input);
    expect(input).toStrictEqual(before);
  });
});

describe('the step runner', () => {
  function recordingSteps(log: string[]): CharacterMigrationStep[] {
    return [1, 2, 3].map(to => ({
      to,
      migrate: character => {
        // A step sees the save before normalisation (no `summons` yet).
        log.push(`${to}:${'summons' in character ? 'normalised' : 'raw'}`);
        return { ...character, [`step${to}`]: true };
      },
    }));
  }

  function run(schemaVersion: unknown): { log: string[]; output: Json } {
    const log: string[] = [];
    const input = { ...earlyObjectEra(), schemaVersion };
    const output = migrateCharacterDataWithSteps(
      input,
      recordingSteps(log)
    ) as unknown as Json;
    return { log, output };
  }

  it('runs every step in order for an unversioned save', () => {
    const { log, output } = run(undefined);
    expect(log).toStrictEqual(['1:raw', '2:raw', '3:raw']);
    expect(output).toMatchObject({ step1: true, step2: true, step3: true });
    expect(output.schemaVersion).toBe(3);
  });

  it('runs only the steps above the stamped version', () => {
    const { log, output } = run(1);
    expect(log).toStrictEqual(['2:raw', '3:raw']);
    expect(output.step1).toBeUndefined();
    expect(output.schemaVersion).toBe(3);
  });

  it('runs no step for a save at the last version', () => {
    const { log, output } = run(3);
    expect(log).toStrictEqual([]);
    expect(output.schemaVersion).toBe(3);
  });

  it('runs no step and keeps the version for a save from a newer build', () => {
    const { log, output } = run(5);
    expect(log).toStrictEqual([]);
    expect(output.schemaVersion).toBe(5);
  });

  it('normalises after the steps', () => {
    const { output } = run(undefined);
    expect(output.summons).toStrictEqual([]);
  });

  it('stamps a non-object save with the last version', () => {
    const log: string[] = [];
    const output = migrateCharacterDataWithSteps(null, recordingSteps(log));
    expect(log).toStrictEqual([]);
    expect(output.schemaVersion).toBe(3);
  });

  it('hands the steps a copy, never the caller’s object', () => {
    const input = { ...earlyObjectEra(), schemaVersion: 0 };
    const before = structuredClone(input);
    migrateCharacterDataWithSteps(input, [
      {
        to: 1,
        migrate: character => {
          character.name = 'changed by step';
          return character;
        },
      },
    ]);
    expect(input).toStrictEqual(before);
  });
});
