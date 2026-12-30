'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/forms/button';
import type { EncounterEntity } from '@/types/encounter';

interface HpNeedsSettingNoticeProps {
  entity: EncounterEntity;
  /** Opens the max HP editor. Omit where max HP can't be edited. */
  onSetMaxHp?: () => void;
}

/**
 * Shown while a creature sits on the 1 HP placeholder it got because its
 * stat block has no fixed HP (`entity.hpNeedsSetting`).
 */
export function HpNeedsSettingNotice({
  entity,
  onSetMaxHp,
}: HpNeedsSettingNoticeProps) {
  if (!entity.hpNeedsSetting || entity.type === 'player') return null;
  const special = entity.monsterStatBlock?.hpSpecial;

  return (
    <div
      role="note"
      aria-label="Max HP not set"
      className="border-ember-border bg-ember-bg flex flex-wrap items-start gap-3 rounded-sm border p-3"
    >
      <AlertTriangle
        size={16}
        className="text-ember-text mt-0.5 shrink-0"
        aria-hidden
      />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="type-small text-heading font-medium">
          Set this creature&apos;s max HP
        </p>
        <p className="type-small text-body">
          {special
            ? `Its stat block lists HP as “${special}”. It has 1 HP until you set it.`
            : 'Its stat block has no HP. It has 1 HP until you set it.'}
        </p>
      </div>
      {onSetMaxHp && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onSetMaxHp}
          className="pointer-coarse:min-h-11"
        >
          Set max HP
        </Button>
      )}
    </div>
  );
}
