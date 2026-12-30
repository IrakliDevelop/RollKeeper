'use client';

import React from 'react';
import { SpellSlotList, type SpellSlotListProps } from './SpellSlotList';
import type { MonsterSpellcasting } from '@/types/encounter';

export interface SpellcastingBlockProps
  extends Omit<SpellSlotListProps, 'slots'> {
  spellcasting: MonsterSpellcasting;
}

/**
 * A stat block's spellcasting: ability, DC, at-will and per-day spells, and
 * spell slots. With handlers the DM taps a pip to spend or restore a slot
 * and, in edit mode, changes how many slots each level has.
 */
export function SpellcastingBlock({
  spellcasting: sc,
  ...slotProps
}: SpellcastingBlockProps) {
  const perDayEntries = Object.entries(sc.perDay ?? {});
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
        {perDayEntries.map(([times, spells]) => (
          <p key={times}>
            <span className="text-heading font-semibold">{times}/day:</span>{' '}
            {(spells ?? []).join(', ')}
          </p>
        ))}
        <SpellSlotList slots={sc.slots} {...slotProps} />
      </div>
    </div>
  );
}
