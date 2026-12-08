/**
 * Flows that read a CANONICAL action's return value, run in a second
 * (follower) tab of the same character.
 *
 * Follower mode reuses the mechanism of the other cross-tab store tests: spy
 * `characterWriterLock.isLeader` and `characterIntentBus.send`. The intents
 * the follower sends are then replayed with this tab as the leader, the way
 * the leader's intent bus runs them, so the final state is what both tabs
 * converge on. Each flow is also run in a single (leader) tab from the same
 * start, and the two end states must match.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';

import { SpellManagement } from '../SpellManagement';
import { useCastSpell } from '@/hooks/useCastSpell';
import { useDmXpAwardProcessor } from '@/hooks/useDmXpAwardProcessor';
import { characterWriterLock } from '@/lib/characterWriterLock';
import { characterIntentBus, useCharacterStore } from '@/store/characterStore';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { CharacterState, InventoryItem, Spell } from '@/types/character';
import type { DmXpAward, DmXpAwardEnvelope } from '@/types/sharedState';

type Role = 'leader' | 'follower';
type SentIntent = [characterId: string, actionName: string, args: unknown[]];

const FIXED_NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
const CHARACTER_ID = 'second-tab-results-char';

const DIAMOND: InventoryItem = {
  id: 'diamond',
  name: 'Diamond',
  category: 'consumable',
  quantity: 2,
  tags: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const CHROMATIC_ORB: Spell = {
  id: 'chromatic-orb',
  name: 'Chromatic Orb',
  level: 1,
  school: 'Evocation',
  castingTime: '1 action',
  range: '90 feet',
  components: { verbal: true, somatic: true, material: true },
  duration: 'Instantaneous',
  description: 'A synthetic spell with a material cost.',
  isPrepared: true,
  aoe: null,
  inventoryCost: { inventoryItemId: 'diamond', quantity: 1 },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function startCharacter(overrides: Partial<CharacterState> = {}) {
  const base = makeCharacter({ id: CHARACTER_ID });
  return makeCharacter({
    id: CHARACTER_ID,
    inventoryItems: [DIAMOND],
    spells: [CHROMATIC_ORB],
    spellSlots: { ...base.spellSlots, 1: { max: 2, used: 0 } },
    ...overrides,
  });
}

const getChar = () => useCharacterStore.getState().character;

/** Puts this tab in a role. A follower's intents are captured, not posted. */
function becomeTab(role: Role): SentIntent[] {
  vi.restoreAllMocks();
  vi.spyOn(characterWriterLock, 'isLeader').mockReturnValue(role === 'leader');
  const sent: SentIntent[] = [];
  vi.spyOn(characterIntentBus, 'send').mockImplementation(
    (characterId, actionName, args) => {
      sent.push([characterId, actionName, structuredClone(args)]);
    }
  );
  return sent;
}

/** Runs the follower's intents in order with this tab as the leader. */
function replayOnLeader(sent: SentIntent[]) {
  becomeTab('leader');
  for (const [, actionName, args] of sent) {
    const action = (
      useCharacterStore.getState() as unknown as Record<string, unknown>
    )[actionName] as (...a: unknown[]) => unknown;
    action(...args);
  }
}

/** The parts of a character the flows here change. */
function outcome(character: CharacterState) {
  return {
    diamonds: character.inventoryItems.find(i => i.id === 'diamond')?.quantity,
    slot1Used: character.spellSlots[1].used,
    experience: character.experience,
    appliedDmXpAwardIds: character.appliedDmXpAwardIds,
  };
}

/** Runs `flow` in a single tab and in a follower tab from the same start;
 * returns both end states (the follower's after the leader ran its
 * intents) and what the follower sent. */
async function runInBothTabs(
  start: CharacterState,
  flow: () => Promise<void> | void
) {
  useCharacterStore.getState().loadCharacterState(start);
  becomeTab('leader');
  await flow();
  const single = outcome(getChar());
  cleanup();

  useCharacterStore.getState().loadCharacterState(start);
  const sent = becomeTab('follower');
  await flow();
  const followerBeforeReplay = getChar();
  replayOnLeader(sent);
  const converged = outcome(getChar());
  cleanup();
  return { single, converged, sent, followerBeforeReplay };
}

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: FIXED_NOW });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('second tab: casting a spell with a material cost', () => {
  it('useCastSpell casts in a follower tab and ends like a single tab', async () => {
    let castResult: boolean | undefined;
    const flow = () => {
      const { result } = renderHook(() => useCastSpell());
      act(() => {
        castResult = result.current.castSpell(CHROMATIC_ORB, { level: 1 });
      });
    };

    const { single, converged, sent } = await runInBothTabs(
      startCharacter(),
      flow
    );

    expect(single).toMatchObject({ diamonds: 1, slot1Used: 1 });
    expect(castResult).toBe(true);
    expect(sent.map(([, name]) => name)).toEqual([
      'consumeInventoryCost',
      'spendSpellSlot',
    ]);
    expect(converged).toEqual(single);
  });

  it('SpellManagement casts in a follower tab and ends like a single tab', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );
    const flow = () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify([]), {
          headers: { 'Content-Type': 'application/json' },
        })
      );
      render(<SpellManagement />);
      fireEvent.click(screen.getByRole('button', { name: 'Cast spell' }));
      fireEvent.click(
        screen.getByRole('button', { name: 'Cast Chromatic Orb' })
      );
    };

    const { single, converged, sent } = await runInBothTabs(
      startCharacter(),
      flow
    );

    expect(single).toMatchObject({ diamonds: 1, slot1Used: 1 });
    expect(sent.map(([, name]) => name)).toEqual([
      'consumeInventoryCost',
      'spendSpellSlot',
    ]);
    expect(converged).toEqual(single);
  });

  it('a follower with too few items aborts the cast and sends nothing', async () => {
    let castResult: boolean | undefined;
    const flow = () => {
      const { result } = renderHook(() => useCastSpell());
      act(() => {
        castResult = result.current.castSpell(CHROMATIC_ORB, { level: 1 });
      });
    };

    const { single, converged, sent } = await runInBothTabs(
      startCharacter({ inventoryItems: [{ ...DIAMOND, quantity: 0 }] }),
      flow
    );

    expect(castResult).toBe(false);
    expect(single).toMatchObject({ diamonds: 0, slot1Used: 0 });
    expect(sent).toEqual([]);
    expect(converged).toEqual(single);
  });
});

describe('second tab: processing a DM XP award', () => {
  const award: DmXpAward = {
    id: 'award-1',
    mode: 'add',
    amount: 7500,
    awardedAt: '2026-01-15T11:00:00.000Z',
  };
  const envelope: DmXpAwardEnvelope = {
    award,
    receipt: JSON.stringify(award),
  };

  it('applies, notifies and acknowledges once in a follower tab, like a single tab', async () => {
    const runs: Array<{
      acks: string[];
      applied: Array<[string, boolean]>;
      errors: number;
    }> = [];
    const flow = async () => {
      const acks: string[] = [];
      const applied: Array<[string, boolean]> = [];
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const acknowledgeXpAward = vi.fn(async (receipt: string) => {
        acks.push(receipt);
      });
      const onApplied = vi.fn((a: DmXpAward, becamePending: boolean) => {
        applied.push([a.id, becamePending]);
      });
      const applyDmXpAward = useCharacterStore.getState().applyDmXpAward;
      renderHook(() =>
        useDmXpAwardProcessor({
          xpAwards: [envelope],
          applyDmXpAward,
          acknowledgeXpAward,
          onApplied,
        })
      );
      await waitFor(() =>
        expect(acks.length + errorSpy.mock.calls.length).toBeGreaterThan(0)
      );
      runs.push({ acks, applied, errors: errorSpy.mock.calls.length });
    };

    const { single, converged, sent } = await runInBothTabs(
      startCharacter(),
      flow
    );
    const [singleRun, followerRun] = runs;

    expect(singleRun).toEqual({
      acks: [envelope.receipt],
      applied: [['award-1', true]],
      errors: 0,
    });
    expect(followerRun).toEqual(singleRun);
    expect(sent).toEqual([[CHARACTER_ID, 'applyDmXpAward', [award]]]);
    expect(single).toMatchObject({
      experience: 14000,
      appliedDmXpAwardIds: ['award-1'],
    });
    expect(converged).toEqual(single);
  });

  it('a follower that already shows the award as applied acks it without notifying or sending', async () => {
    const acks: string[] = [];
    const onApplied = vi.fn();
    useCharacterStore
      .getState()
      .loadCharacterState(startCharacter({ appliedDmXpAwardIds: ['award-1'] }));
    const sent = becomeTab('follower');
    renderHook(() =>
      useDmXpAwardProcessor({
        xpAwards: [envelope],
        applyDmXpAward: useCharacterStore.getState().applyDmXpAward,
        acknowledgeXpAward: async receipt => {
          acks.push(receipt);
        },
        onApplied,
      })
    );
    await waitFor(() => expect(acks).toEqual([envelope.receipt]));
    expect(onApplied).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });
});
