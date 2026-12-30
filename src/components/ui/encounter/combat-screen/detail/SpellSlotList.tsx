'use client';

import React, { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/forms/button';
import { SlotPipsButtons } from '@/components/ui/game/SlotPipsButtons';
import {
  MAX_SLOTS_PER_LEVEL,
  nextOpenSlotLevel,
} from '@/domain/encounter/spellSlots';
import type { MonsterSpellcasting } from '@/types/encounter';

export interface SpellSlotListProps {
  slots: MonsterSpellcasting['slots'];
  /** Spend (delta > 0) or restore (delta < 0) one level's slots. */
  onAdjustSlot?: (level: number, delta: number) => void;
  /** Set one level's slot total; 0 removes the level. */
  onSetSlotMax?: (level: number, max: number) => void;
  /**
   * Edit mode from the surrounding view. Left undefined, the list shows its
   * own "Edit slots" toggle when `onSetSlotMax` is given.
   */
  editing?: boolean;
}

interface SlotRowProps {
  level: number;
  max: number;
  used: number;
  editing: boolean;
  onAdjustSlot?: (level: number, delta: number) => void;
  onSetSlotMax?: (level: number, max: number) => void;
}

function SlotRow({
  level,
  max,
  used,
  editing,
  onAdjustSlot,
  onSetSlotMax,
}: SlotRowProps) {
  const available = Math.max(0, max - used);
  return (
    <div className="border-divider flex flex-wrap items-center gap-x-3 border-b py-1 last:border-b-0 pointer-coarse:min-h-11">
      <span className="text-heading min-w-14 font-semibold">Level {level}</span>
      <SlotPipsButtons
        total={max}
        available={available}
        level={level}
        onSpend={onAdjustSlot ? () => onAdjustSlot(level, 1) : undefined}
        onRestore={onAdjustSlot ? () => onAdjustSlot(level, -1) : undefined}
      />
      <span aria-hidden="true" className="text-muted tabular-nums">
        {available}/{max}
      </span>
      {editing && onSetSlotMax && (
        <span className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            className="w-11 px-0 pointer-coarse:min-h-11"
            onClick={() => onSetSlotMax(level, max - 1)}
            aria-label={`Remove a level ${level} slot`}
          >
            <Minus size={14} aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="sm"
            className="w-11 px-0 pointer-coarse:min-h-11"
            onClick={() => onSetSlotMax(level, max + 1)}
            disabled={max >= MAX_SLOTS_PER_LEVEL}
            aria-label={`Add a level ${level} slot`}
          >
            <Plus size={14} aria-hidden="true" />
          </Button>
        </span>
      )}
    </div>
  );
}

/** A creature's spell slots by level: tap pips in play, change totals in edit mode. */
export function SpellSlotList({
  slots,
  onAdjustSlot,
  onSetSlotMax,
  editing: editingProp,
}: SpellSlotListProps) {
  const [localEditing, setLocalEditing] = useState(false);
  const ownToggle = editingProp === undefined && onSetSlotMax != null;
  const editing = (editingProp ?? localEditing) && onSetSlotMax != null;
  const levels = Object.entries(slots ?? {})
    .map(([level, slot]) => ({ level: Number(level), ...slot }))
    .filter(slot => Number.isInteger(slot.level) && slot.max > 0)
    .sort((a, b) => a.level - b.level);
  const openLevel = editing ? nextOpenSlotLevel(slots) : null;

  if (levels.length === 0 && !editing && !ownToggle) return null;

  return (
    <div className="pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-heading font-semibold">Spell slots</span>
        {ownToggle && (
          <Button
            type="button"
            size="xs"
            selected={localEditing}
            onClick={() => setLocalEditing(on => !on)}
          >
            {localEditing ? 'Done' : 'Edit slots'}
          </Button>
        )}
      </div>
      {levels.map(slot => (
        <SlotRow
          key={slot.level}
          level={slot.level}
          max={slot.max}
          used={slot.used}
          editing={editing}
          onAdjustSlot={onAdjustSlot}
          onSetSlotMax={onSetSlotMax}
        />
      ))}
      {openLevel != null && onSetSlotMax && (
        <Button
          type="button"
          size="xs"
          className="mt-2"
          onClick={() => onSetSlotMax(openLevel, 1)}
        >
          <Plus size={12} aria-hidden="true" />
          Add level {openLevel} slot
        </Button>
      )}
    </div>
  );
}
