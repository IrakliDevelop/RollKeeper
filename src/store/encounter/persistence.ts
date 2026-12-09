// The encounter store's persisted-state migrate and hydration merge.
import {
  ensureStatBlockEntryIds,
  buildAbilitiesFromNormalizedBlock,
} from '@/utils/statBlockAbilities';
import { parseRechargeFromName } from '@/utils/encounterConverter';
import { normalizeCombatConfig } from '@/utils/customConditions';
import { upgradeLegacyDefaultHpBands } from '@/utils/hpStateBands';
import type {
  Encounter,
  CombatConfig,
  MonsterAbility,
} from '@/types/encounter';
import type { EncounterDeletionTombstone } from '@/store/encounter/types';

interface PersistedEncounterState {
  encounters: Encounter[];
  activeEncounterId: string | null;
  encounterTombstones?: Record<string, EncounterDeletionTombstone>;
}

export function migrateEncounterPersistedState(
  persisted: unknown,
  version: number
): PersistedEncounterState {
  const state = structuredClone(
    persisted ?? {
      encounters: [],
      activeEncounterId: null,
    }
  ) as PersistedEncounterState;
  state.encounterTombstones ??= {};

  if (version < 2) {
    for (const enc of state.encounters ?? []) {
      enc.entities = enc.entities.map(entity => {
        if (!entity.monsterStatBlock) return entity;
        const statBlock = ensureStatBlockEntryIds(entity.monsterStatBlock);
        const rebuilt = buildAbilitiesFromNormalizedBlock(statBlock); // source 'entity'
        const old = entity.abilities ?? [];
        // Preserve usedUses on an unambiguous clean-name match (exactly one
        // old and one new ability with that name); otherwise reset to 0.
        const oldByName = new Map<string, MonsterAbility[]>();
        for (const a of old) {
          const key = parseRechargeFromName(a.name).cleanName;
          oldByName.set(key, [...(oldByName.get(key) ?? []), a]);
        }
        const newNameCounts = new Map<string, number>();
        for (const a of rebuilt) {
          newNameCounts.set(a.name, (newNameCounts.get(a.name) ?? 0) + 1);
        }
        const abilities = rebuilt.map(a => {
          const candidates = oldByName.get(a.name) ?? [];
          if (candidates.length === 1 && newNameCounts.get(a.name) === 1) {
            return {
              ...a,
              usedUses: Math.min(candidates[0].usedUses, a.maxUses ?? 1),
            };
          }
          return a;
        });
        return { ...entity, monsterStatBlock: statBlock, abilities };
      });
    }
  }

  return state;
}

/**
 * Hydration merge. The legacy custom-status → customConditions migration and
 * the old-default HP band upgrade live here and NOT in `migrate`: bumping the
 * persist version would change the stored format that
 * `dmPersistedFormat.test.ts` pins, and the encounter codec in
 * src/lib/durableDm/encounterFamily.ts expects ENCOUNTER_PERSIST_VERSION = 2.
 * Everything else is the default shallow merge.
 */
export function mergeEncounterPersistedState<
  S extends { combatConfig: CombatConfig },
>(persisted: unknown, current: S): S {
  const incoming = (persisted ?? {}) as Partial<S>;
  return {
    ...current,
    ...incoming,
    combatConfig: normalizeCombatConfig(
      upgradeLegacyDefaultHpBands(incoming.combatConfig ?? current.combatConfig)
    ),
  };
}
