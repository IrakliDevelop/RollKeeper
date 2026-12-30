'use client';

import React from 'react';
import type { MonsterSpellcasting } from '@/types/encounter';
import { PerDaySpellList } from './PerDaySpellList';
import { SpellSlotList, type SpellSlotListProps } from './SpellSlotList';

export interface SpellcastingBlockProps
  extends Omit<SpellSlotListProps, 'slots' | 'spellsByLevel'> {
  spellcasting: MonsterSpellcasting;
  /** Undo one per-day cast of a spell. */
  onRestoreSpellUse?: (spellName: string) => void;
}

/**
 * A stat block's spellcasting: ability, DC, at-will and per-day spells, and
 * spell slots with the spells cast from them. With handlers the DM taps a
 * pip to spend or restore a slot, marks a spell cast (spending its slot or
 * daily use) and, in edit mode, changes how many slots each level has.
 */
export function SpellcastingBlock({
  spellcasting: sc,
  onRestoreSpellUse,
  ...slotProps
}: SpellcastingBlockProps) {
  return (
    <div className="space-y-1.5">
      <h5 className="type-label-heading text-heading border-divider border-b pb-1">
        Spellcasting
      </h5>
      <div className="text-body space-y-0.5 text-xs">
        <p>
          <span className="text-heading font-semibold">Ability:</span>{' '}
          {sc.ability}
        </p>
        <p>
          <span className="text-heading font-semibold">Save DC:</span> {sc.dc}
          {' · '}
          <span className="text-heading font-semibold">Attack:</span> +
          {sc.toHit}
        </p>
        {(sc.atWill ?? []).length > 0 && (
          <p>
            <span className="text-heading font-semibold">At will:</span>{' '}
            {(sc.atWill ?? []).join(', ')}
          </p>
        )}
        <PerDaySpellList
          perDay={sc.perDay}
          usedSpells={sc.usedSpells}
          onCastSpell={slotProps.onCastSpell}
          onRestoreSpellUse={onRestoreSpellUse}
        />
        <SpellSlotList
          slots={sc.slots}
          spellsByLevel={sc.spellsByLevel}
          {...slotProps}
        />
      </div>
    </div>
  );
}
