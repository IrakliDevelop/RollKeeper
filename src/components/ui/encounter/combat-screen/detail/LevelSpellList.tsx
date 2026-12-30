'use client';

import React from 'react';
import {
  castingSlotLevel,
  type SpellCast,
} from '@/domain/encounter/spellSlots';
import type { MonsterSpellcasting } from '@/types/encounter';
import { SpellCastRow } from './SpellCastRow';

interface LevelSpellListProps {
  level: number;
  spells: string[];
  slots: MonsterSpellcasting['slots'];
  onCastSpell?: (cast: SpellCast) => void;
}

/**
 * The spells a creature casts with one level's slots. With `onCastSpell`
 * each spell gets a cast button that spends the lowest slot left at or
 * above the level; without it the names are plain text.
 */
export function LevelSpellList({
  level,
  spells,
  slots,
  onCastSpell,
}: LevelSpellListProps) {
  if (spells.length === 0) return null;
  if (!onCastSpell) {
    return <p className="text-body pb-1">{spells.join(', ')}</p>;
  }
  const castAt = castingSlotLevel(slots, level);
  const upcast = castAt != null && castAt > level;
  return (
    <ul aria-label={`Level ${level} spells`} className="pb-1">
      {spells.map(name => (
        <SpellCastRow
          key={name}
          name={name}
          label={upcast ? `Cast at level ${castAt}` : 'Cast'}
          ariaLabel={
            upcast ? `Cast ${name} at level ${castAt}` : `Cast ${name}`
          }
          disabled={castAt == null}
          onCast={() => onCastSpell({ kind: 'slot', spellName: name, level })}
        />
      ))}
    </ul>
  );
}
