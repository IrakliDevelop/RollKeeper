'use client';

import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/forms/button';
import { Input } from '@/components/ui/forms/input';
import { useDmStore } from '@/store/dmStore';
import {
  createCustomCondition,
  toAppliedCondition,
} from '@/utils/customConditions';
import type { EncounterCondition } from '@/types/encounter';

export interface CustomEffectInputProps {
  /** The entity's campaign; when set, the effect can also be saved to it. */
  campaignCode?: string;
  /** Kept by the parent so the draft survives switching palette tabs. */
  value: string;
  onValueChange: (value: string) => void;
  onApply: (condition: Omit<EncounterCondition, 'id'>) => void;
}

/** A free-form effect name, applied once or also kept in the campaign. */
export function CustomEffectInput({
  campaignCode,
  value,
  onValueChange: setValue,
  onApply,
}: CustomEffectInputProps) {
  const addCampaignCustomCondition = useDmStore(
    state => state.addCampaignCustomCondition
  );
  const name = value.trim();

  const handleAdd = () => {
    if (!name) return;
    onApply({ name, kind: 'neutral', source: 'dm' });
    setValue('');
  };

  const handleAddAndSave = () => {
    if (!name || !campaignCode) return;
    const saved = addCampaignCustomCondition(
      campaignCode,
      createCustomCondition(name, { kind: 'neutral' })
    );
    if (!saved) return handleAdd();
    onApply(toAppliedCondition(saved));
    setValue('');
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') handleAdd();
        }}
        placeholder="Custom effect…"
        aria-label="Custom effect name"
        size="sm"
        wrapperClassName="min-w-0 flex-1"
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={handleAdd}
        disabled={!name}
      >
        <Plus size={12} aria-hidden="true" />
        Add effect
      </Button>
      {campaignCode && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={handleAddAndSave}
          disabled={!name}
        >
          Add and save to campaign
        </Button>
      )}
    </div>
  );
}
