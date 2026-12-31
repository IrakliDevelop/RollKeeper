'use client';

import { Button } from '@/components/ui/forms/button';
import { Badge } from '@/components/ui/layout/badge';
import { effectSummary } from './effectSummary';
import { getConditionIcon } from '@/utils/conditionIcons';
import type { EffectPaletteEntry } from '../effectPalettes';

interface PaletteEntryRowProps {
  entry: EffectPaletteEntry;
  active: boolean;
  /** Its rules text is still loading, so applying it now would lose them. */
  waiting: boolean;
  buff: boolean;
  /** Show the one-line rules summary beside the name; otherwise only its tooltip. */
  showDescription: boolean;
  /** Receives the active badge so focus can follow an applied effect. */
  activeRef: (node: HTMLSpanElement | null) => void;
  onApply: (entry: EffectPaletteEntry) => void;
}

/** One effect in the Conditions/Buffs palette: apply button or active badge. */
export function PaletteEntryRow({
  entry,
  active,
  waiting,
  buff,
  showDescription,
  activeRef,
  onApply,
}: PaletteEntryRowProps) {
  const Icon = entry.condition
    ? getConditionIcon(entry.name, entry.kind, entry.condition.icon)
    : null;
  const description = effectSummary(
    entry.condition?.description || entry.description || ''
  );
  return (
    <div
      className={
        showDescription
          ? 'border-divider flex flex-wrap items-center gap-x-2 gap-y-1 border-b pb-2 last:border-b-0'
          : 'contents'
      }
    >
      {active ? (
        <span tabIndex={-1} ref={activeRef}>
          <Badge variant={buff ? 'success' : 'warning'} size="sm">
            {entry.name} · Active
          </Badge>
        </span>
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="xs"
          disabled={waiting}
          title={showDescription ? undefined : description}
          onClick={() => onApply(entry)}
        >
          {Icon && <Icon size={12} aria-hidden="true" />}
          {entry.name}
        </Button>
      )}
      {showDescription && description && (
        <span className="text-muted line-clamp-1 min-w-0 flex-1 text-xs">
          {description}
        </span>
      )}
    </div>
  );
}
