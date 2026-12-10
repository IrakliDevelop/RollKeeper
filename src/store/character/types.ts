// The character store's state and action types, moved out of
// characterStore.ts so the store's slices can share them. The action groups
// live in ./actionTypes/ and are merged into CharacterStore here.
import type { IntentWatermark } from '@/lib/characterCanonicalStorage';
import type {
  CharacterState,
  SaveStatus,
  CharacterExport,
} from '@/types/character';
import type {
  CharacterStoreGet,
  CharacterStoreSet,
  Mutate,
} from '@/store/character/mutate';
import type { CharacterStatActions } from '@/store/character/actionTypes/stats';
import type { CharacterClassActions } from '@/store/character/actionTypes/classes';
import type { CharacterFeatureActions } from '@/store/character/actionTypes/features';
import type { CharacterEquipmentActions } from '@/store/character/actionTypes/equipment';

export interface CharacterStore
  extends CharacterStatActions,
    CharacterClassActions,
    CharacterFeatureActions,
    CharacterEquipmentActions {
  // Character data
  character: CharacterState;

  // UI state
  saveStatus: SaveStatus;
  lastSaved: Date | string | null; // Can be string when rehydrated from localStorage
  hasUnsavedChanges: boolean;
  hasHydrated: boolean;
  /** Highest contiguously applied intent seq per sender tab — persisted
   * atomically with the character so failover dedup survives leader death. */
  intentWatermarks: Record<string, IntentWatermark>;
  /** Watermark advance for intents whose action never called set. */
  noteIntentApplied: (tabId: string, seq: number) => void;
  /** Ids of item transfers already merged into inventory, oldest first —
   * persisted alongside the character so a failed/never-sent
   * `acknowledgeTransfers()` DELETE can't cause the transfer to re-apply on
   * the next mount. Capped at `APPLIED_TRANSFER_IDS_MAX`, FIFO eviction. */
  appliedTransferIds: string[];
  /** Records a transfer id as applied. Idempotent — recording an id already
   * present is a no-op (order-preserving, does not re-bump it to "newest").
   * Classified CANONICAL (see characterActionClassification.ts) so a
   * follower tab's call is forwarded to and persisted by the leader,
   * rather than silently dropped by the leader-only persistence gate. */
  recordAppliedTransfer: (transferId: string) => void;
  /** Removes a transfer id from the ledger once its specific
   * `acknowledgeTransfers(id)` call has actually succeeded — it will never
   * reappear in the live transfer queue, so there's nothing left to dedupe
   * against and no reason to keep spending ledger capacity on it. Same
   * CANONICAL classification and rationale as `recordAppliedTransfer`. A
   * no-op if the id is already absent. */
  clearAppliedTransfer: (transferId: string) => void;
  showDeathAnimation: boolean;
  showLevelUpAnimation: boolean;
  levelUpAnimationLevel: number;

  // Persistence actions
  saveCharacter: () => void;
  loadCharacter: (character: CharacterState) => void;
  resetCharacter: () => void;
  exportCharacter: () => CharacterExport;
  importCharacter: (exportData: CharacterExport) => boolean;

  // Auto-save control
  setSaveStatus: (status: SaveStatus) => void;
  markSaved: () => void;
}

// One slice of the store's actions. Slices get the store's wrapped `set`, its
// `get` and `mutate`, and return the actions named in K.
export type CharacterSlice<K extends CharacterActionName> = (
  set: CharacterStoreSet,
  get: CharacterStoreGet,
  mutate: Mutate
) => Pick<CharacterStore, K>;

/** Names of the store's actions: every CharacterStore member that is a
 * function. State fields are excluded. Each one must have an entry in
 * CHARACTER_ACTION_CLASSIFICATION (characterActionClassification.ts). */
export type CharacterActionName = {
  [K in keyof CharacterStore]-?: CharacterStore[K] extends (
    ...args: never[]
  ) => unknown
    ? K
    : never;
}[keyof CharacterStore];
