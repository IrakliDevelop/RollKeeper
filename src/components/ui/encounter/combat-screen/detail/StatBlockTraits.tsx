'use client';

import React from 'react';
import { renderStatBlockEntryText } from '@/utils/statBlockText';
import { StatBlockEntryRow } from './StatBlockEntryRow';
import { SpellcastingBlock } from './SpellcastingBlock';
import type { SpellCast } from '@/domain/encounter/spellSlots';
import type {
  MonsterAbility,
  MonsterStatBlock,
  MonsterSpellcasting,
  NpcResource,
  NPCInventoryItem,
  StatBlockEntry,
} from '@/types/encounter';

interface TraitBlockProps {
  title: string;
  entries: StatBlockEntry[];
  resources?: NpcResource[];
  inventory?: NPCInventoryItem[];
  abilities?: MonsterAbility[];
  onUseEntry?: (entry: StatBlockEntry) => void;
  onUseAbilityEntry?: (entry: StatBlockEntry) => void;
  onRestoreAbilityEntry?: (entry: StatBlockEntry) => void;
}

function TraitBlock({
  title,
  entries,
  resources,
  inventory,
  abilities,
  onUseEntry,
  onUseAbilityEntry,
  onRestoreAbilityEntry,
}: TraitBlockProps) {
  if (!entries || entries.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h5 className="type-label-heading text-heading border-divider border-b pb-1">
        {title}
      </h5>
      {entries.map((entry, i) => (
        <StatBlockEntryRow
          key={entry.id ?? `${entry.name}-${i}`}
          entry={entry}
          ability={
            entry.id ? abilities?.find(a => a.id === entry.id) : undefined
          }
          resources={resources}
          inventory={inventory}
          onUseAbility={onUseAbilityEntry}
          onRestoreAbility={onRestoreAbilityEntry}
          onSpendCost={onUseEntry}
          renderText={renderStatBlockEntryText}
        />
      ))}
    </div>
  );
}

interface StatBlockTraitsProps {
  statBlock: MonsterStatBlock;
  spellcasting?: MonsterSpellcasting;
  resources?: NpcResource[];
  inventory?: NPCInventoryItem[];
  abilities?: MonsterAbility[];
  onUseEntry?: (entry: StatBlockEntry) => void;
  onUseAbilityEntry?: (entry: StatBlockEntry) => void;
  onRestoreAbilityEntry?: (entry: StatBlockEntry) => void;
  /** Spend (delta > 0) or restore (delta < 0) one level's spell slots. */
  onAdjustSpellSlot?: (level: number, delta: number) => void;
  /** Set one level's spell slot total; 0 removes the level. */
  onSetSpellSlotMax?: (level: number, max: number) => void;
  /** Mark a slotted or per-day spell cast. */
  onCastSpell?: (cast: SpellCast) => void;
  /** Undo one per-day cast of a spell. */
  onRestoreSpellUse?: (spellName: string) => void;
  /** The surrounding view's edit mode; undefined lets the block toggle its own. */
  editing?: boolean;
}

export function StatBlockTraits({
  statBlock,
  spellcasting,
  resources,
  inventory,
  abilities,
  onUseEntry,
  onUseAbilityEntry,
  onRestoreAbilityEntry,
  onAdjustSpellSlot,
  onSetSpellSlotMax,
  onCastSpell,
  onRestoreSpellUse,
  editing,
}: StatBlockTraitsProps) {
  const hasSections =
    (statBlock.traits ?? []).length > 0 ||
    (statBlock.actions ?? []).length > 0 ||
    (statBlock.bonusActions ?? []).length > 0 ||
    (statBlock.reactions ?? []).length > 0 ||
    (statBlock.lairActions ?? []).length > 0 ||
    spellcasting != null;

  if (!hasSections) return null;

  return (
    <div className="space-y-3">
      <TraitBlock
        title="Traits"
        entries={statBlock.traits ?? []}
        resources={resources}
        inventory={inventory}
        abilities={abilities}
        onUseEntry={onUseEntry}
        onUseAbilityEntry={onUseAbilityEntry}
        onRestoreAbilityEntry={onRestoreAbilityEntry}
      />
      <TraitBlock
        title="Actions"
        entries={statBlock.actions ?? []}
        resources={resources}
        inventory={inventory}
        abilities={abilities}
        onUseEntry={onUseEntry}
        onUseAbilityEntry={onUseAbilityEntry}
        onRestoreAbilityEntry={onRestoreAbilityEntry}
      />
      <TraitBlock
        title="Bonus actions"
        entries={statBlock.bonusActions ?? []}
        resources={resources}
        inventory={inventory}
        abilities={abilities}
        onUseEntry={onUseEntry}
        onUseAbilityEntry={onUseAbilityEntry}
        onRestoreAbilityEntry={onRestoreAbilityEntry}
      />
      <TraitBlock
        title="Reactions"
        entries={statBlock.reactions ?? []}
        resources={resources}
        inventory={inventory}
        abilities={abilities}
        onUseEntry={onUseEntry}
        onUseAbilityEntry={onUseAbilityEntry}
        onRestoreAbilityEntry={onRestoreAbilityEntry}
      />
      <TraitBlock
        title="Lair actions"
        entries={statBlock.lairActions ?? []}
        resources={resources}
        inventory={inventory}
        abilities={abilities}
        onUseEntry={onUseEntry}
        onUseAbilityEntry={onUseAbilityEntry}
        onRestoreAbilityEntry={onRestoreAbilityEntry}
      />
      {spellcasting && (
        <SpellcastingBlock
          spellcasting={spellcasting}
          onAdjustSlot={onAdjustSpellSlot}
          onSetSlotMax={onSetSpellSlotMax}
          onCastSpell={onCastSpell}
          onRestoreSpellUse={onRestoreSpellUse}
          editing={editing}
        />
      )}
    </div>
  );
}
