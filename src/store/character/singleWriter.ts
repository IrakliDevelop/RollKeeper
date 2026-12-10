// Cross-tab single-writer wiring for the character store, moved out of characterStore.ts.
import {
  mergeAppliedTransferIds,
  mergeWatermarks,
  readCharacterEnvelope,
} from '@/lib/characterCanonicalStorage';
import { withIntentContext } from '@/store/characterIntentContext';
import {
  CharacterIntentBus,
  type CharacterIntent,
} from '@/lib/characterIntentBus';
import { characterWriterLock } from '@/lib/characterWriterLock';
import { isStrictlyFresher } from '@/lib/characterFreshness';
import { useCharacterStore } from '@/store/characterStore';
import { isCharacterActionName } from '@/store/characterActionClassification';

function applyForwardedIntent(intent: CharacterIntent): void {
  const state = useCharacterStore.getState();
  // The name comes from another tab: only a classified action name is run;
  // anything else is ignored, and the watermark still advances below.
  const action = isCharacterActionName(intent.actionName)
    ? state[intent.actionName]
    : undefined;
  try {
    if (typeof action === 'function') {
      withIntentContext({ tabId: intent.tabId, seq: intent.seq }, () => {
        // The arguments are not checked against the action's signature.
        (action as (...a: unknown[]) => void)(...intent.args);
      });
    }
  } finally {
    // Actions that never called set (early return before set, or a throw)
    // still need the watermark advanced so the sender's retry is dedupable
    // after failover and its later intents are not held back.
    if (
      (useCharacterStore.getState().intentWatermarks[intent.tabId]?.seq ?? 0) <
      intent.seq
    ) {
      useCharacterStore.getState().noteIntentApplied(intent.tabId, intent.seq);
    }
  }
}

export const characterIntentBus = new CharacterIntentBus({
  isLeader: characterId => characterWriterLock.isLeader(characterId),
  getLoadedCharacterId: () => useCharacterStore.getState().character.id,
  getWatermark: (_characterId, tabId) =>
    useCharacterStore.getState().intentWatermarks[tabId]?.seq ?? 0,
  applyIntent: applyForwardedIntent,
});

// Exported for direct unit testing: `characterWriterLock.switchTo`'s
// `onPromoted` callback is only ever invoked when the Web Locks API is
// available, which jsdom does not implement — so a test can't reach this
// function through the real module-load wiring below. Not intended to be
// called from outside characterStore.ts/tests otherwise.
export function onPromotedToLeader(characterId: string): void {
  // Hydration barrier (spec): adopt the canonical envelope BEFORE serving
  // intents or announcing — lock acquisition must not race ahead of the
  // previous leader's queued storage event.
  const envelope = readCharacterEnvelope(characterId);
  const state = useCharacterStore.getState();
  if (envelope && envelope.character.id === state.character.id) {
    if (isStrictlyFresher(envelope.character, state.character)) {
      state.loadCharacterState(envelope.character);
    }
    useCharacterStore.setState(current => ({
      intentWatermarks: mergeWatermarks(
        envelope.intentWatermarks,
        current.intentWatermarks
      ),
      appliedTransferIds: mergeAppliedTransferIds(
        envelope.appliedTransferIds,
        current.appliedTransferIds
      ),
    }));
  }
  characterIntentBus.reconcileOwnPending(characterId);
  characterIntentBus.announceLeadership(characterId);
}
