/**
 * Characterization: what `migrateCharacterData` (characterStore.ts) turns old
 * saves into, pinned before the function is moved into its own module and a
 * persist `version` is added. A change in these snapshots changes what a real
 * player's old save loads as — review every diff in
 * __snapshots__/characterStore-migrate.characterization.test.ts.snap.
 *
 * `migrateCharacterData` is module-private, so it is driven through its only
 * caller, `loadCharacterState`. The snapshot is therefore the full load
 * pipeline: migrateCharacterData → migrateToMulticlass → spell-slot / pact
 * magic recalculation for casters. The load runs under withExternalApply, so
 * no revision bump or lastMutatedAt/By stamp is added.
 *
 * Time and ids are frozen: `Date` is faked at FIXED_NOW and Math.random is
 * pinned, so `generateId()` always yields the same id.
 *
 * Coverage — which fixture reaches which branch of migrateCharacterData:
 *
 * Guard (non-object input → DEFAULT_CHARACTER_STATE + generated id):
 *   null, undefined, number, string, boolean.
 *
 * String/absent-class branch (class is not an object):
 *   - id generated when the save has none ......... ancientMinimal, ancientInitialCommit, emptyObject, arrayInput
 *   - id kept when present ........................ ancientCustomClassSynthetic, ancientMalformedStringBranch
 *   - known class, case-insensitive match ......... ancientMinimal ('warlock'), ancientInitialCommit ('Wizard')
 *   - level missing / non-number → slots at lvl 1 . ancientMinimal (missing), ancientMalformedStringBranch ('5')
 *   - warlock → pactMagic ......................... ancientMinimal
 *   - unknown class → isCustom ..................... ancientCustomClassSynthetic ('Mystic')
 *   - class absent → empty non-custom class ........ emptyObject, arrayInput
 *   - features/traits array kept vs defaulted ...... ancientCustomClassSynthetic (features kept, traits defaulted),
 *                                                    ancientMalformedStringBranch (both defaulted)
 *   - characterBackground kept vs defaulted ........ ancientCustomClassSynthetic / ancientMalformedStringBranch
 *   - weapons: old object damage → array + legacyDamage, array damage kept,
 *     unusable damage → [] ......................... ancientCustomClassSynthetic
 *   - weapons non-array → default ................. ancientMalformedStringBranch
 *   - weaponProficiencies kept vs defaulted ........ ancientCustomClassSynthetic / ancientMalformedStringBranch
 *   - jackOfAllTrades true kept vs non-boolean ..... ancientCustomClassSynthetic / ancientMalformedStringBranch
 *
 * Object-class branch (each "ensure X" default):
 *   - every default when the field is missing ..... earlyObjectEra, midEraBard
 *   - every default when the field has a wrong type midEraMalformed (arrays
 *     pass the object checks and are kept — pinned below)
 *   - spellSlots missing .......................... midEraMalformed
 *   - revision not a number → 0 ................... earlyObjectEra (missing), midEraMalformed ('7')
 *   - class.hitDie missing → 8 .................... earlyObjectEra, midEraBard
 *   - hitPoints.calculationMode missing → 'auto' .. earlyObjectEra, midEraBard; hitPoints null skipped: midEraMalformed
 *   - spell aoe undefined → detected (shape / null) midEraBard (Fireball → circle, Cure Wounds → null)
 *   - spell aoe null or set → untouched ........... lateEraEdgeCases
 *   - heroicInspiration missing → default copy .... earlyObjectEra; null → midEraMalformed
 *   - count clamped to 1 when not stackable ....... midEraBard (3 → 1)
 *   - count kept when stackable ................... lateEraEdgeCases (3)
 *   - legacy bardicInspiration → classResources ... midEraBard
 *   - legacy bardicInspiration dropped when the
 *     resource already exists ...................... lateEraEdgeCases
 *   - isTempACActive from tempArmorClass > 0 ...... midEraBard (true), lateEraEdgeCases (false)
 *   - sheetFavorites non-array → deleted .......... midEraMalformed, lateEraEdgeCases; array kept: currentShape
 *   - id missing stays missing .................... earlyObjectEra (see the Characterization note below)
 *   - already-current save → no-op ................ currentShape
 *
 * Not reached by any fixture: none of the branches above. Note that the
 * object-class branch has NO weapon-damage migration: a save with an object
 * class and old object-shaped weapon damage (midEraBard) keeps the object
 * shape. That is pinned by the midEraBard snapshot, not a coverage gap.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { useCharacterStore } from '@/store/characterStore';
import {
  CHARACTER_SCHEMA_VERSION,
  DEFAULT_CHARACTER_STATE,
} from '@/utils/constants';
import type { CharacterState } from '@/types/character';

import {
  NON_OBJECT_INPUTS,
  OBJECT_FIXTURES,
  ancientInitialCommit,
  currentShape,
  earlyObjectEra,
} from './characterStore-migrate.fixtures';

const FIXED_NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
const DEFAULT_SNAPSHOT = structuredClone(DEFAULT_CHARACTER_STATE);

/** Loads `input` the way a stored save is loaded and returns a detached copy
 * of the resulting character (structuredClone keeps `undefined` keys, so the
 * snapshot shows which keys exist). */
function migrate(input: unknown): CharacterState {
  useCharacterStore.getState().loadCharacterState(input as CharacterState);
  const loaded = structuredClone(useCharacterStore.getState().character);
  // The load stamps the schema version, the only change the versioning
  // refactor made to these outputs. Stripped so the snapshots pinned before
  // it stay as they were; no fixture carries a version of its own.
  expect(loaded.schemaVersion).toBe(CHARACTER_SCHEMA_VERSION);
  const unstamped: Partial<CharacterState> = loaded;
  delete unstamped.schemaVersion;
  return loaded;
}

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: FIXED_NOW });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('migrateCharacterData characterization — snapshots', () => {
  for (const [name, fixture] of Object.entries(OBJECT_FIXTURES)) {
    it(`${name} migrates to the pinned shape`, () => {
      expect(migrate(fixture())).toMatchSnapshot();
    });
  }

  it('non-object input (null) becomes the default character with a generated id', () => {
    expect(migrate(null)).toMatchSnapshot();
  });

  for (const [name, input] of Object.entries(NON_OBJECT_INPUTS)) {
    it(`non-object input (${name}) migrates exactly like null`, () => {
      const fromNull = migrate(null);
      expect(migrate(input)).toStrictEqual(fromNull);
    });
  }

  it('a current-shape save is unchanged apart from an explicit pactMagic: undefined key', () => {
    const input = currentShape();
    // loadCharacterState writes `pactMagic` for every character; for a
    // non-caster it is undefined. No revision bump, no mutation stamps.
    expect(migrate(input)).toStrictEqual({ ...input, pactMagic: undefined });
  });

  it('never mutates DEFAULT_CHARACTER_STATE', () => {
    for (const fixture of Object.values(OBJECT_FIXTURES)) migrate(fixture());
    for (const input of Object.values(NON_OBJECT_INPUTS)) migrate(input);
    expect(DEFAULT_CHARACTER_STATE).toStrictEqual(DEFAULT_SNAPSHOT);
  });
});

describe('migrateCharacterData characterization — properties', () => {
  for (const [name, fixture] of Object.entries(OBJECT_FIXTURES)) {
    it(`${name}: the input object is not mutated`, () => {
      const input = fixture();
      const before = structuredClone(input);
      migrate(input);
      expect(input).toStrictEqual(before);
    });

    if (name === 'ancientInitialCommit') continue;
    it(`${name}: migrating twice equals migrating once`, () => {
      const once = migrate(fixture());
      expect(migrate(structuredClone(once))).toStrictEqual(once);
    });
  }

  for (const [name, input] of Object.entries(NON_OBJECT_INPUTS)) {
    it(`non-object input (${name}): migrating twice equals migrating once`, () => {
      const once = migrate(input);
      expect(migrate(structuredClone(once))).toStrictEqual(once);
    });
  }

  it('ancientInitialCommit: a second migration adds hitPoints.calculationMode', () => {
    const once = migrate(ancientInitialCommit());
    const twice = migrate(structuredClone(once));
    // Characterization: NOT idempotent. The string-class branch keeps the
    // save's own three-field hitPoints and never adds calculationMode; the
    // second load takes the object-class branch, which does. The numeric
    // `initiative: 2` of this era is left as a number by both passes.
    expect(once.hitPoints).toStrictEqual({
      current: 14,
      max: 17,
      temporary: 0,
    });
    expect(twice.hitPoints).toStrictEqual({
      current: 14,
      max: 17,
      temporary: 0,
      calculationMode: 'auto',
    });
    expect(once.initiative).toBe(2);
    expect(twice.initiative).toBe(2);
    expect(twice).toStrictEqual({
      ...once,
      hitPoints: { ...once.hitPoints, calculationMode: 'auto' },
    });
  });

  it('midEraMalformed: arrays and null pass the object-shaped checks', () => {
    const migrated = migrate(
      OBJECT_FIXTURES.midEraMalformed()
    ) as unknown as Record<string, unknown>;
    // Characterization: the "ensure X is an object" checks use
    // `typeof === 'object'`, so an array is kept where an object is expected,
    // and the hitPoints check skips null instead of defaulting it.
    expect(migrated.classResources).toStrictEqual([]);
    expect(migrated.conditionsAndDiseases).toStrictEqual([]);
    expect(migrated.hitPoints).toBeNull();
  });

  it('earlyObjectEra: a save without an id loads with no id', () => {
    // Characterization: the object-class branch never generates an id, so a
    // pre-id save (commit 034c6cb0 shape) loads with `id` absent and the
    // store's character has no id to persist or lock under.
    const migrated = migrate(earlyObjectEra());
    expect('id' in migrated).toBe(false);
  });
});
