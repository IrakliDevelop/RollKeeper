/**
 * Characterization: what every value-returning character-store action
 * returns in a second (follower) tab, next to what it returns in the leader
 * tab for the same call.
 *
 * In a follower tab, withIntentForwarding replaces each CANONICAL action with
 * a wrapper that forwards an intent to the leader and returns undefined. A
 * caller that reads the return value therefore sees `undefined` where the
 * leader tab sees a boolean or a result object. That is a known defect to be
 * fixed later as a deliberate behaviour change; until then it is pinned here.
 * Every `// Characterization:` comment marks a follower return that differs
 * from the leader return.
 *
 * Returning actions in the CharacterStore interface and their class
 * (characterActionClassification.ts):
 *   CANONICAL      applyDmXpAward, consumeInventoryCost, useWeapon
 *   EXTERNAL_APPLY importCharacter
 *   QUERY          exportCharacter, isMulticlassed, getClassDisplayString,
 *                  isConcentratingOn
 *
 * Follower mode reuses the existing mechanism (see
 * characterStore-appliedTransfers.test.ts and characterStore-conditions.test.ts):
 * spy `characterWriterLock.isLeader` and `characterIntentBus.send`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { characterIntentBus, useCharacterStore } from '@/store/characterStore';
import { characterWriterLock } from '@/lib/characterWriterLock';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { CharacterState, InventoryItem, Weapon } from '@/types/character';
import type { DmXpAward } from '@/types/sharedState';
import { APP_VERSION } from '@/utils/constants';

type Store = ReturnType<typeof useCharacterStore.getState>;
type Role = 'leader' | 'follower';

const FIXED_NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
const CHARACTER_ID = 'second-tab-char';

const ARROWS: InventoryItem = {
  id: 'arrows',
  name: 'Arrows',
  category: 'consumable',
  quantity: 5,
  tags: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const LONGBOW = {
  id: 'longbow',
  name: 'Longbow',
  category: 'martial',
  weaponType: ['ranged'],
  damage: [{ dice: '1d8', type: 'piercing', label: 'Weapon Damage' }],
  enhancementBonus: 0,
  properties: [],
  isEquipped: true,
  inventoryCost: { inventoryItemId: 'arrows', quantity: 1 },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as unknown as Weapon;

const XP_AWARD: DmXpAward = {
  id: 'award-1',
  mode: 'add',
  amount: 7500,
  awardedAt: '2026-01-15T11:00:00.000Z',
};

function baseCharacter(overrides: Partial<CharacterState> = {}) {
  return makeCharacter({
    id: CHARACTER_ID,
    inventoryItems: [ARROWS],
    weapons: [LONGBOW],
    ...overrides,
  });
}

interface CallResult {
  returned: unknown;
  /** Whether `state.character` was replaced by the call. */
  characterChanged: boolean;
  before: CharacterState;
  after: CharacterState;
  /** Arguments of every `characterIntentBus.send` call made by the call. */
  sent: unknown[][];
}

/** Loads a fresh character, puts this tab in the given role, makes one call
 * and records what it returned, whether local state changed and what intent
 * was sent. */
function callAs(
  role: Role,
  call: (store: Store) => unknown,
  character: CharacterState = baseCharacter()
): CallResult {
  useCharacterStore.getState().loadCharacterState(character);
  vi.spyOn(characterWriterLock, 'isLeader').mockReturnValue(role === 'leader');
  const send = vi.spyOn(characterIntentBus, 'send');
  send.mockClear();
  const before = useCharacterStore.getState().character;
  const returned = call(useCharacterStore.getState());
  const after = useCharacterStore.getState().character;
  const sent = send.mock.calls.map(args => [...args]);
  vi.restoreAllMocks();
  return { returned, characterChanged: after !== before, before, after, sent };
}

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: FIXED_NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('CANONICAL: consumeInventoryCost', () => {
  const cost = { inventoryItemId: 'arrows', quantity: 2 };

  it('with enough stock: leader returns true, follower returns undefined', () => {
    const leader = callAs('leader', s => s.consumeInventoryCost(cost));
    expect(leader.returned).toBe(true);
    expect(leader.after.inventoryItems[0].quantity).toBe(3);
    expect(leader.sent).toEqual([]);

    const follower = callAs('follower', s => s.consumeInventoryCost(cost));
    // Characterization: follower returns undefined, not true. Callers that
    // test `!consumeInventoryCost(...)` read this as "not enough stock".
    expect(follower.returned).toBeUndefined();
    expect(follower.characterChanged).toBe(false);
    expect(follower.sent).toEqual([
      [CHARACTER_ID, 'consumeInventoryCost', [cost]],
    ]);
  });

  it('with too little stock: leader returns false, follower returns undefined', () => {
    const tooMany = { inventoryItemId: 'arrows', quantity: 9 };
    const leader = callAs('leader', s => s.consumeInventoryCost(tooMany));
    expect(leader.returned).toBe(false);
    expect(leader.characterChanged).toBe(false);
    expect(leader.sent).toEqual([]);

    const follower = callAs('follower', s => s.consumeInventoryCost(tooMany));
    // Characterization: follower returns undefined, not false, and still
    // forwards an intent the leader will reject.
    expect(follower.returned).toBeUndefined();
    expect(follower.characterChanged).toBe(false);
    expect(follower.sent).toEqual([
      [CHARACTER_ID, 'consumeInventoryCost', [tooMany]],
    ]);
  });

  it('with no cost: leader returns true, follower returns undefined and forwards a no-op', () => {
    const leader = callAs('leader', s => s.consumeInventoryCost(undefined));
    expect(leader.returned).toBe(true);
    expect(leader.characterChanged).toBe(false);
    expect(leader.sent).toEqual([]);

    const follower = callAs('follower', s => s.consumeInventoryCost(undefined));
    // Characterization: follower returns undefined, not true, for a call
    // that costs nothing; the intent it forwards does nothing on the leader.
    expect(follower.returned).toBeUndefined();
    expect(follower.characterChanged).toBe(false);
    expect(follower.sent).toEqual([
      [CHARACTER_ID, 'consumeInventoryCost', [undefined]],
    ]);
  });
});

describe('CANONICAL: useWeapon', () => {
  it('weapon with ammunition: leader returns true, follower returns undefined', () => {
    const leader = callAs('leader', s => s.useWeapon('longbow'));
    expect(leader.returned).toBe(true);
    expect(leader.after.inventoryItems[0].quantity).toBe(4);
    expect(leader.sent).toEqual([]);

    const follower = callAs('follower', s => s.useWeapon('longbow'));
    // Characterization: follower returns undefined, not true.
    expect(follower.returned).toBeUndefined();
    expect(follower.characterChanged).toBe(false);
    expect(follower.sent).toEqual([[CHARACTER_ID, 'useWeapon', ['longbow']]]);
  });

  it('unknown weapon: leader returns false, follower returns undefined', () => {
    const leader = callAs('leader', s => s.useWeapon('missing'));
    expect(leader.returned).toBe(false);
    expect(leader.characterChanged).toBe(false);
    expect(leader.sent).toEqual([]);

    const follower = callAs('follower', s => s.useWeapon('missing'));
    // Characterization: follower returns undefined, not false.
    expect(follower.returned).toBeUndefined();
    expect(follower.characterChanged).toBe(false);
    expect(follower.sent).toEqual([[CHARACTER_ID, 'useWeapon', ['missing']]]);
  });
});

describe('CANONICAL: applyDmXpAward', () => {
  it('new award: leader returns the applied result, follower returns undefined', () => {
    const leader = callAs('leader', s => s.applyDmXpAward(XP_AWARD));
    expect(leader.returned).toEqual({ status: 'applied', becamePending: true });
    expect(leader.after.experience).toBe(14000);
    expect(leader.after.appliedDmXpAwardIds).toEqual(['award-1']);
    expect(leader.sent).toEqual([]);

    const follower = callAs('follower', s => s.applyDmXpAward(XP_AWARD));
    // Characterization: follower returns undefined, not a result object;
    // reading `.status` on it throws.
    expect(follower.returned).toBeUndefined();
    expect(follower.characterChanged).toBe(false);
    expect(follower.sent).toEqual([
      [CHARACTER_ID, 'applyDmXpAward', [XP_AWARD]],
    ]);
  });

  it('duplicate award: leader returns duplicate, follower returns undefined', () => {
    const alreadyApplied = baseCharacter({ appliedDmXpAwardIds: ['award-1'] });
    const leader = callAs(
      'leader',
      s => s.applyDmXpAward(XP_AWARD),
      alreadyApplied
    );
    expect(leader.returned).toEqual({
      status: 'duplicate',
      becamePending: false,
    });
    expect(leader.characterChanged).toBe(false);
    expect(leader.sent).toEqual([]);

    const follower = callAs(
      'follower',
      s => s.applyDmXpAward(XP_AWARD),
      alreadyApplied
    );
    // Characterization: follower returns undefined, not the duplicate result.
    expect(follower.returned).toBeUndefined();
    expect(follower.characterChanged).toBe(false);
    expect(follower.sent).toEqual([
      [CHARACTER_ID, 'applyDmXpAward', [XP_AWARD]],
    ]);
  });
});

describe('EXTERNAL_APPLY: importCharacter', () => {
  const exportData = {
    version: '0.0.0-old',
    exportDate: '2026-01-01T00:00:00.000Z',
    character: makeCharacter({
      id: CHARACTER_ID,
      name: 'Imported',
      revision: 4,
    }),
  };

  it('runs locally in both roles and returns the same value', () => {
    const leader = callAs('leader', s => s.importCharacter(exportData));
    const follower = callAs('follower', s => s.importCharacter(exportData));

    for (const result of [leader, follower]) {
      expect(result.returned).toBe(true);
      expect(result.characterChanged).toBe(true);
      expect(result.after.name).toBe('Imported');
      // Not wrapped in withExternalApply, but the imported revision (4)
      // differs from the loaded one (0), so withCanonicalMutation adopts it
      // as-is: no revision bump, no mutation stamps.
      expect(result.before.revision).toBe(0);
      expect(result.after.revision).toBe(4);
      expect(result.after.lastMutatedAt).toBeUndefined();
      expect(result.sent).toEqual([]);
    }
  });

  it('invalid data returns false in both roles', () => {
    const bad = { ...exportData, character: null } as never;
    const leader = callAs('leader', s => s.importCharacter(bad));
    const follower = callAs('follower', s => s.importCharacter(bad));
    for (const result of [leader, follower]) {
      expect(result.returned).toBe(false);
      expect(result.characterChanged).toBe(false);
      expect(result.sent).toEqual([]);
    }
  });
});

describe('QUERY actions return the same value in both roles', () => {
  const multiclass = baseCharacter({
    classes: [
      {
        className: 'Fighter',
        level: 3,
        isCustom: false,
        spellcaster: 'none',
        hitDie: 10,
      },
      {
        className: 'Wizard',
        level: 2,
        isCustom: false,
        spellcaster: 'full',
        hitDie: 6,
      },
    ],
    totalLevel: 5,
    concentration: { isConcentrating: true, spellName: 'Bless' },
  });

  const cases: Array<[string, (s: Store) => unknown, unknown]> = [
    ['isMulticlassed', s => s.isMulticlassed(), true],
    [
      'getClassDisplayString',
      s => s.getClassDisplayString(),
      'Fighter 3 / Wizard 2 (Level 5)',
    ],
    ['isConcentratingOn', s => s.isConcentratingOn('Bless'), true],
  ];

  for (const [name, call, expected] of cases) {
    it(name, () => {
      const leader = callAs('leader', call, multiclass);
      const follower = callAs('follower', call, multiclass);
      expect(leader.returned).toEqual(expected);
      expect(follower.returned).toEqual(expected);
      expect(leader.characterChanged || follower.characterChanged).toBe(false);
      expect([...leader.sent, ...follower.sent]).toEqual([]);
    });
  }

  it('exportCharacter', () => {
    const leader = callAs('leader', s => s.exportCharacter());
    const follower = callAs('follower', s => s.exportCharacter());
    for (const result of [leader, follower]) {
      expect(result.returned).toEqual({
        version: APP_VERSION,
        exportDate: new Date(FIXED_NOW).toISOString(),
        character: result.before,
      });
      expect(result.characterChanged).toBe(false);
      expect(result.sent).toEqual([]);
    }
    expect(follower.returned).toEqual(leader.returned);
  });
});
