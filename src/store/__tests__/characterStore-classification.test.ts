import { describe, it, expect, expectTypeOf } from 'vitest';

import { useCharacterStore } from '@/store/characterStore';
import {
  CANONICAL_ACTION_NAMES,
  CHARACTER_ACTION_CLASSIFICATION,
  isCharacterActionName,
  type ActionClass,
  type CanonicalActionName,
} from '@/store/characterActionClassification';
import type {
  CharacterActionName,
  CharacterStore,
} from '@/store/character/types';

type Table = Record<CharacterActionName, ActionClass>;

function storeFunctionNames(): string[] {
  const state = useCharacterStore.getState() as unknown as Record<
    string,
    unknown
  >;
  return Object.entries(state)
    .filter(([, value]) => typeof value === 'function')
    .map(([name]) => name);
}

describe('character action classification', () => {
  it('every store function is classified — new actions must be added to the table', () => {
    const unclassified = storeFunctionNames().filter(
      name => !(name in CHARACTER_ACTION_CLASSIFICATION)
    );
    expect(unclassified).toEqual([]);
  });

  it('every table entry names a store function — removed actions must leave the table', () => {
    const functions = new Set(storeFunctionNames());
    const stale = Object.keys(CHARACTER_ACTION_CLASSIFICATION).filter(
      name => !functions.has(name)
    );
    expect(stale).toEqual([]);
  });

  it('lists the CANONICAL actions in table order', () => {
    expect(CANONICAL_ACTION_NAMES).toEqual(
      Object.entries(CHARACTER_ACTION_CLASSIFICATION)
        .filter(([, klass]) => klass === 'CANONICAL')
        .map(([name]) => name)
    );
  });

  it('accepts only own table names as action names', () => {
    expect(isCharacterActionName('addBuff')).toBe(true);
    expect(isCharacterActionName('notAnAction')).toBe(false);
    expect(isCharacterActionName('character')).toBe(false);
    expect(isCharacterActionName('toString')).toBe(false);
    expect(isCharacterActionName('constructor')).toBe(false);
    expect(isCharacterActionName('__proto__')).toBe(false);
  });

  it('types the table on the store actions: a missing or an extra name does not compile', () => {
    // Action names are the store's function members, not its state fields.
    expectTypeOf<'addBuff'>().toExtend<CharacterActionName>();
    expectTypeOf<'resetHalfHitDice'>().toExtend<CharacterActionName>();
    expectTypeOf<'character'>().not.toExtend<CharacterActionName>();
    expectTypeOf<'intentWatermarks'>().not.toExtend<CharacterActionName>();
    expectTypeOf<
      Exclude<keyof CharacterStore, CharacterActionName>
    >().toEqualTypeOf<
      | 'character'
      | 'saveStatus'
      | 'lastSaved'
      | 'hasUnsavedChanges'
      | 'hasHydrated'
      | 'intentWatermarks'
      | 'appliedTransferIds'
      | 'showDeathAnimation'
      | 'showLevelUpAnimation'
      | 'levelUpAnimationLevel'
    >();

    // A table missing an action is not a Table.
    expectTypeOf<
      Omit<typeof CHARACTER_ACTION_CLASSIFICATION, 'addBuff'>
    >().not.toExtend<Table>();

    // A table literal with a name that is not an action does not compile.
    const withExtra = {
      ...CHARACTER_ACTION_CLASSIFICATION,
      // @ts-expect-error notAnAction is not a store action
      notAnAction: 'QUERY',
    } satisfies Table;
    expect(withExtra.addBuff).toBe('CANONICAL');

    // Only CANONICAL actions are CanonicalActionName.
    expectTypeOf<'addBuff'>().toExtend<CanonicalActionName>();
    expectTypeOf<'loadCharacter'>().not.toExtend<CanonicalActionName>();
    expectTypeOf<'saveCharacter'>().not.toExtend<CanonicalActionName>();
  });
});
