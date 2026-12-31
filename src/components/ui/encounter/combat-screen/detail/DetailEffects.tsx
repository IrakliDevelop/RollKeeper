'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Switch } from '@/components/ui/forms/switch';
import { SubTabs, type SubTabDefinition } from '@/components/ui/layout/SubTabs';
import { ActiveEffectChip } from './ActiveEffectChip';
import { CreatureConditionsRow } from './CreatureConditionsRow';
import { CustomEffectInput } from './CustomEffectInput';
import { PaletteEntryRow } from './PaletteEntryRow';
import {
  buildEffectPalette,
  useConditionLibrary,
  useCreatureConditions,
  useEntityCampaignCode,
  type PaletteTab,
} from './DetailEffects.hooks';
import { toAppliedCondition } from '@/utils/customConditions';
import { useOfficialConditions } from '@/hooks/useOfficialConditions';
import { useUiPrefs } from '@/hooks/useUiPrefs';
import { usePaletteSpellEffects } from '@/hooks/usePaletteSpellEffects';
import type { DetailSectionProps } from './DetailHeader';
import type { EffectPaletteEntry } from '../effectPalettes';

export function DetailEffects({ entity, actions }: DetailSectionProps) {
  const tabId = useId();
  const [tab, setTab] = useState<PaletteTab>('conditions');
  const [customInput, setCustomInput] = useState('');
  const pendingPaletteFocus = useRef<string | null>(null);
  const activePaletteRefs = useRef(new Map<string, HTMLSpanElement>());
  const library = useConditionLibrary(entity.id);
  const campaignCode = useEntityCampaignCode(entity.id);
  const { conditions: officialConditions, loading: officialConditionsLoading } =
    useOfficialConditions();
  const { effects: spellEffects, loading: spellEffectsLoading } =
    usePaletteSpellEffects();
  const creatureConditions = useCreatureConditions(entity.id, library);
  const { prefs, setPref } = useUiPrefs();
  const showDescriptions = prefs.effectDescriptions;

  const activeConditions = entity.conditions ?? [];
  const activeNames = new Set(activeConditions.map(c => c.name));
  useEffect(() => {
    const name = pendingPaletteFocus.current;
    if (name && activeNames.has(name)) {
      activePaletteRefs.current.get(name)?.focus();
      pendingPaletteFocus.current = null;
    }
  }, [activeConditions]);
  const palette = buildEffectPalette(
    tab,
    library,
    officialConditions,
    spellEffects
  );

  const handleApplyPalette = (entry: EffectPaletteEntry) => {
    pendingPaletteFocus.current = entry.name;
    actions.onAddCondition(
      entity.id,
      entry.condition
        ? toAppliedCondition(entry.condition)
        : {
            name: entry.name,
            kind: entry.kind,
            source: 'dm',
            ...(entry.origin ? { origin: entry.origin } : {}),
            ...(entry.description ? { description: entry.description } : {}),
            ...(entry.rulesSource ? { rulesSource: entry.rulesSource } : {}),
          }
    );
  };

  const paletteContent = (
    <div className="space-y-3">
      <Switch
        size="sm"
        label="Show descriptions"
        checked={showDescriptions}
        onCheckedChange={checked => setPref('effectDescriptions', checked)}
      />
      <div
        className={showDescriptions ? 'grid gap-2' : 'flex flex-wrap gap-1.5'}
      >
        {palette.map(entry => (
          <PaletteEntryRow
            key={entry.condition?.id ?? entry.name}
            entry={entry}
            active={activeNames.has(entry.name)}
            waiting={
              (entry.origin === 'official' && officialConditionsLoading) ||
              (entry.origin === 'spell' && spellEffectsLoading)
            }
            buff={tab === 'buffs'}
            showDescription={showDescriptions}
            activeRef={node => {
              if (node) activePaletteRefs.current.set(entry.name, node);
              else activePaletteRefs.current.delete(entry.name);
            }}
            onApply={handleApplyPalette}
          />
        ))}
      </div>

      <CustomEffectInput
        campaignCode={campaignCode}
        value={customInput}
        onValueChange={setCustomInput}
        onApply={condition => actions.onAddCondition(entity.id, condition)}
      />
    </div>
  );
  const tabs: SubTabDefinition[] = [
    {
      value: 'conditions',
      id: `${tabId}-combat-effects-conditions`,
      label: 'Conditions',
      content: tab === 'conditions' ? paletteContent : null,
    },
    {
      value: 'buffs',
      id: `${tabId}-combat-effects-buffs`,
      label: 'Buffs',
      content: tab === 'buffs' ? paletteContent : null,
    },
  ];

  return (
    <div className="border-divider space-y-3 border-t p-4">
      <h3 className="type-label-heading text-heading">
        Conditions and effects
      </h3>

      {activeConditions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {activeConditions.map(cond => (
            <ActiveEffectChip
              key={cond.id}
              cond={cond}
              entityId={entity.id}
              actions={actions}
            />
          ))}
        </div>
      )}

      <CreatureConditionsRow
        items={creatureConditions}
        activeNames={activeNames}
        onApply={item =>
          actions.onAddCondition(
            entity.id,
            toAppliedCondition(item.condition, item.sourceName)
          )
        }
      />

      <SubTabs
        tabs={tabs}
        label="Effects to add"
        value={tab}
        onValueChange={value => {
          if (value === 'conditions' || value === 'buffs') setTab(value);
        }}
      />
    </div>
  );
}
