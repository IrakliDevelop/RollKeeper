'use client';

import React from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/forms/button';

interface SpellCastRowProps {
  name: string;
  /** Short state after the name, such as "1 left". */
  detail?: string;
  /** Button text: "Cast" or "Cast at level N". */
  label: string;
  /** Accessible name for the button, naming the spell. */
  ariaLabel: string;
  disabled: boolean;
  onCast: () => void;
  /** Undo one cast; the button shows only when given. */
  onRestore?: () => void;
  /** Accessible name for the undo button. */
  restoreLabel?: string;
}

/** One spell the DM can mark cast: its name, a short state, and a cast button. */
export function SpellCastRow({
  name,
  detail,
  label,
  ariaLabel,
  disabled,
  onCast,
  onRestore,
  restoreLabel,
}: SpellCastRowProps) {
  return (
    <li className="flex items-center gap-2 py-0.5 pointer-coarse:min-h-11">
      <span className="text-body min-w-0 flex-1 truncate">{name}</span>
      {detail && (
        <span className="text-muted shrink-0 tabular-nums">{detail}</span>
      )}
      {onRestore && (
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="w-7 shrink-0 px-0 pointer-coarse:min-h-11 pointer-coarse:w-11"
          onClick={onRestore}
          aria-label={restoreLabel}
        >
          <RotateCcw size={14} aria-hidden="true" />
        </Button>
      )}
      <Button
        type="button"
        size="xs"
        className="shrink-0 pointer-coarse:min-h-11"
        onClick={onCast}
        disabled={disabled}
        aria-label={ariaLabel}
      >
        {label}
      </Button>
    </li>
  );
}
