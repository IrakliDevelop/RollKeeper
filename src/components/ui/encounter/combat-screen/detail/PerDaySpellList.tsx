'use client';

import React from 'react';
import { perDayUses, type SpellCast } from '@/domain/encounter/spellSlots';
import type { MonsterSpellcasting } from '@/types/encounter';
import { SpellCastRow } from './SpellCastRow';

interface PerDaySpellListProps {
  perDay: MonsterSpellcasting['perDay'];
  usedSpells: MonsterSpellcasting['usedSpells'];
  onCastSpell?: (cast: SpellCast) => void;
  /** Undo one per-day cast of a spell. */
  onRestoreSpellUse?: (spellName: string) => void;
}

/**
 * Per-day spells grouped by uses. With `onCastSpell` each spell shows its
 * uses left and a cast button; without it each group is one line of text.
 */
export function PerDaySpellList({
  perDay,
  usedSpells,
  onCastSpell,
  onRestoreSpellUse,
}: PerDaySpellListProps) {
  const groups = Object.entries(perDay ?? {});
  if (!onCastSpell) {
    return groups.map(([times, spells]) => (
      <p key={times}>
        <span className="text-heading font-semibold">{times}/day:</span>{' '}
        {(spells ?? []).join(', ')}
      </p>
    ));
  }
  return groups.map(([times, spells]) => {
    const uses = perDayUses(times);
    return (
      <div key={times}>
        <p className="text-heading font-semibold">{times}/day</p>
        <ul aria-label={`${times}/day spells`}>
          {(spells ?? []).map(name => {
            const used = usedSpells?.[name] ?? 0;
            const left = Math.max(0, uses - used);
            return (
              <SpellCastRow
                key={name}
                name={name}
                detail={`${left} left`}
                label="Cast"
                ariaLabel={`Cast ${name}`}
                disabled={left === 0}
                onCast={() => onCastSpell({ kind: 'perDay', spellName: name })}
                onRestore={
                  onRestoreSpellUse && used > 0
                    ? () => onRestoreSpellUse(name)
                    : undefined
                }
                restoreLabel={`Restore a use of ${name}`}
              />
            );
          })}
        </ul>
      </div>
    );
  });
}
