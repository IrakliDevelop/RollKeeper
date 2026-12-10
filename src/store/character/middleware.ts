// Mutation plumbing for the character store, moved out of characterStore.ts.
import type { StateCreator } from 'zustand';
import { TAB_ID } from '@/lib/tabIdentity';
import type { IntentWatermark } from '@/lib/characterCanonicalStorage';
import { getApplyingIntent } from '@/store/characterIntentContext';
import type { CharacterState } from '@/types/character';
import { isApplyingExternal } from '@/lib/characterRevision';
import {
  canPayInventoryCost,
  planDmXpAward,
} from '@/store/characterActionResults';
import type { CharacterStore } from '@/store/character/types';
import type { CanonicalActionName } from '@/store/characterActionClassification';

export type CharacterStoreCreator = StateCreator<
  CharacterStore,
  [],
  [],
  CharacterStore
>;

const WATERMARK_MAX_TABS = 10;
const WATERMARK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function advanceWatermark(
  current: Record<string, IntentWatermark>,
  mark: { tabId: string; seq: number }
): Record<string, IntentWatermark> {
  const now = Date.now();
  const next: Record<string, IntentWatermark> = {
    ...current,
    [mark.tabId]: { seq: mark.seq, lastSeen: now },
  };
  const entries = Object.entries(next).filter(
    ([, wm]) => now - wm.lastSeen <= WATERMARK_MAX_AGE_MS
  );
  // The just-advanced mark must always survive GC — equal lastSeen values
  // (same-ms inserts) would otherwise let the slice evict it.
  entries.sort((a, b) =>
    a[0] === mark.tabId
      ? -1
      : b[0] === mark.tabId
        ? 1
        : b[1].lastSeen - a[1].lastSeen
  );
  return Object.fromEntries(entries.slice(0, WATERMARK_MAX_TABS));
}

// Wraps the creator's `set` so every local mutation that changes
// `state.character` gets, in ONE rawSet (and therefore one persist write):
// revision bump by exactly 1, lastMutatedAt/lastMutatedBy stamps, and —
// when executing a forwarded intent — the sender's watermark advance.
// External applies (loadCharacterState, cross-tab) run under
// withExternalApply and adopt the incoming values instead.
export function withCanonicalMutation(
  creator: CharacterStoreCreator
): CharacterStoreCreator {
  return (rawSet, get, store) => {
    const set = ((partial: unknown, replace?: boolean) => {
      if (isApplyingExternal()) {
        rawSet(
          partial as Parameters<typeof rawSet>[0],
          replace as Parameters<typeof rawSet>[1]
        );
        return;
      }
      rawSet(state => {
        const patch =
          typeof partial === 'function'
            ? (partial as (s: CharacterStore) => Partial<CharacterStore>)(state)
            : (partial as Partial<CharacterStore>);
        const intentMark = getApplyingIntent();
        const watermarkPatch = intentMark
          ? {
              intentWatermarks: advanceWatermark(
                state.intentWatermarks,
                intentMark
              ),
            }
          : null;
        const nextCharacter = patch.character;
        const characterChanged =
          !!nextCharacter &&
          nextCharacter !== state.character &&
          nextCharacter.revision === state.character.revision;
        if (!characterChanged) {
          return watermarkPatch ? { ...patch, ...watermarkPatch } : patch;
        }
        return {
          ...patch,
          ...(watermarkPatch ?? {}),
          character: {
            ...nextCharacter,
            revision: (state.character.revision ?? 0) + 1,
            lastMutatedAt: Date.now(),
            lastMutatedBy: TAB_ID,
          },
        };
      });
    }) as typeof rawSet;
    return creator(set, get, store);
  };
}

export interface FollowerResult<R> {
  result: R;
  /** False when the leader would change nothing: no intent is sent. */
  forward: boolean;
}
export type FollowerResults = {
  [K in CanonicalActionName]?: CharacterStore[K] extends (
    ...args: infer A
  ) => infer R
    ? (character: CharacterState, ...args: A) => FollowerResult<R>
    : never;
};

// A follower can't wait for the leader, so the CANONICAL actions whose
// return value callers read compute it from the follower's own state, with
// the same pure checks the leader's action runs. Every other CANONICAL
// action returns void.
export const FOLLOWER_RESULTS: FollowerResults = {
  consumeInventoryCost: (character, cost) => {
    const paid = canPayInventoryCost(character, cost);
    return { result: paid, forward: paid && !!cost };
  },
  useWeapon: (character, weaponId) => {
    const weapon = character.weapons.find(w => w.id === weaponId);
    if (!weapon) return { result: false, forward: false };
    const paid = canPayInventoryCost(character, weapon.inventoryCost);
    return { result: paid, forward: paid && !!weapon.inventoryCost };
  },
  applyDmXpAward: (character, award) => {
    const { status, becamePending } = planDmXpAward(character, award);
    return {
      result: { status, becamePending },
      forward: status === 'applied',
    };
  },
};
