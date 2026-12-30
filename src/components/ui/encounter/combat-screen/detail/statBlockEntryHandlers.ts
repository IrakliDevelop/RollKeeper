import type { EncounterEntity, StatBlockEntry } from '@/types/encounter';
import type { SpellCast } from '@/domain/encounter/spellSlots';
import type { EntityActions } from '../types';

export interface StatBlockEntryHandlers {
  onUseEntry: (entry: StatBlockEntry) => void;
  onUseAbilityEntry: (entry: StatBlockEntry) => void;
  onRestoreAbilityEntry: (entry: StatBlockEntry) => void;
  onAdjustSpellSlot?: (level: number, delta: number) => void;
  onSetSpellSlotMax?: (level: number, max: number) => void;
  onCastSpell?: (cast: SpellCast) => void;
  onRestoreSpellUse?: (spellName: string) => void;
}

/**
 * `StatBlockTraits`' entry-use and spell slot callbacks, wired to an entity's
 * `EntityActions`. Extracted from `DetailActions` so the drawer's
 * `ActionsTab` can reuse the exact same wiring.
 */
export function statBlockEntryHandlers(
  entity: EncounterEntity,
  actions: EntityActions
): StatBlockEntryHandlers {
  return {
    onUseEntry: (entry: StatBlockEntry) => {
      if (entry.inventoryCost && entry.id) {
        actions.onUseInventoryEntry?.(entity.id, entry.id);
      } else if (entry.resourceCost) {
        actions.onSpendResource(
          entity.id,
          entry.resourceCost.resourceId,
          entry.resourceCost.amount
        );
      }
    },
    onUseAbilityEntry: (entry: StatBlockEntry) => {
      if (entry.id) actions.onUseAbility(entity.id, entry.id);
    },
    onRestoreAbilityEntry: (entry: StatBlockEntry) => {
      if (entry.id) actions.onRestoreAbility(entity.id, entry.id);
    },
    onAdjustSpellSlot: actions.onAdjustSpellSlot
      ? (level, delta) => actions.onAdjustSpellSlot?.(entity.id, level, delta)
      : undefined,
    onSetSpellSlotMax: actions.onSetSpellSlotMax
      ? (level, max) => actions.onSetSpellSlotMax?.(entity.id, level, max)
      : undefined,
    onCastSpell: actions.onCastSpell
      ? cast => actions.onCastSpell?.(entity.id, cast)
      : undefined,
    onRestoreSpellUse: actions.onRestoreSpellUse
      ? spellName => actions.onRestoreSpellUse?.(entity.id, spellName)
      : undefined,
  };
}
