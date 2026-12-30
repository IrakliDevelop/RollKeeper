import type { EncounterEntity, EncounterCondition } from '@/types/encounter';
import type { SpellCast } from '@/domain/encounter/spellSlots';

export interface EntityActions {
  onUpdate: (entityId: string, updates: Partial<EncounterEntity>) => void;
  onRemove: (entityId: string) => void;
  onDamage: (entityId: string, amount: number) => void;
  onHeal: (entityId: string, amount: number) => void;
  onAddTempHp: (entityId: string, amount: number) => void;
  onSetMaxHp: (entityId: string, max: number) => void;
  onAddCondition: (
    entityId: string,
    condition: Omit<EncounterCondition, 'id'>
  ) => void;
  onRemoveCondition: (entityId: string, conditionId: string) => void;
  onSetConditionRounds: (
    entityId: string,
    conditionId: string,
    rounds: number | null
  ) => void;
  onUseAbility: (entityId: string, abilityId: string) => void;
  onUseInventoryEntry?: (entityId: string, entryId: string) => boolean;
  onRestoreAbility: (entityId: string, abilityId: string) => void;
  /** Atomic resource spend; false = rejected (insufficient/deleted). */
  onSpendResource: (
    entityId: string,
    resourceId: string,
    amount: number
  ) => boolean;
  onRestoreResource: (
    entityId: string,
    resourceId: string,
    amount: number
  ) => void;
  onUseLegendaryAction: (entityId: string, actionId: string) => void;
  onResetLegendaryActions: (entityId: string) => void;
  /** Spend (delta > 0) or restore (delta < 0) spell slots at one level. */
  onAdjustSpellSlot?: (entityId: string, level: number, delta: number) => void;
  /** Set one level's slot total; 0 removes the level. */
  onSetSpellSlotMax?: (entityId: string, level: number, max: number) => void;
  /** Mark a slotted or per-day spell cast, spending its slot or use. */
  onCastSpell?: (entityId: string, cast: SpellCast) => void;
  /** Undo one per-day cast of a spell. */
  onRestoreSpellUse?: (entityId: string, spellName: string) => void;
  onSetConcentration: (entityId: string, spellName: string | null) => void;
  onUseLairAction: (entityId: string, actionId: string) => void;
  onSetInitiative: (entityId: string, value: number) => void;
  onLongRest: (entityId: string) => void;
  onShortRest: (entityId: string) => void;
  onViewPlayer?: (playerCharacterId: string) => void;
  onViewNPC?: (npcSourceId: string, entityId: string) => void;
  onChangePlayerColor?: (
    playerCharacterId: string,
    color: string | undefined
  ) => void;
  onAdjustCounter?: (playerId: string, delta: number) => void;
}
