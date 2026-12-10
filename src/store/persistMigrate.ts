/**
 * Pass-through `migrate` for zustand `persist` stores whose saved shape has
 * never changed.
 *
 * Without a `migrate`, zustand ignores saved state whose stamped `version`
 * differs from the store's `version` option, in either direction: the store
 * boots with defaults and its next write replaces the saved data. That covers
 * a later version bump and an older cached bundle reading data a newer build
 * wrote. This keeps the saved state for any stored version, so it reaches the
 * store's `merge` exactly as it would with matching versions.
 *
 * It does not convert anything. A store that changes its saved shape must
 * replace this with a versioned migration of its own (see
 * `migrateNpcPersistedState` in `npcStore.ts`) and bump its `version`.
 */
export function keepPersistedState<S>(persistedState: unknown): S {
  // zustand types the stored value as `unknown`. It is what some build of
  // this store wrote, which is what hydration trusts when versions match.
  return persistedState as S;
}
