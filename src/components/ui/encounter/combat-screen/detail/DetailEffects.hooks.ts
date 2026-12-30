import { useMemo } from 'react';

import { useDmStore } from '@/store/dmStore';
import { useEncounterStore } from '@/store/encounterStore';
import {
  EMPTY_CUSTOM_CONDITIONS,
  collectInflictableConditions,
  type CreatureCondition,
} from '@/utils/customConditions';

import {
  BUFF_PALETTE,
  DEBUFF_PALETTE,
  type EffectPaletteEntry,
} from '../effectPalettes';

import type { CustomCondition, EncounterEntity } from '@/types/encounter';

export type PaletteTab = 'conditions' | 'buffs';

// Module-level fallbacks: a fresh `[]` from a selector is a new snapshot every
// render and loops useSyncExternalStore.
const EMPTY_ENTITIES: EncounterEntity[] = [];

/**
 * The campaign of the encounter this entity is in, when that campaign is
 * known on this device; undefined otherwise.
 */
export function useEntityCampaignCode(entityId: string): string | undefined {
  const code = useEncounterStore(
    state =>
      state.encounters.find(encounter =>
        encounter.entities.some(e => e.id === entityId)
      )?.campaignCode
  );
  const known = useDmStore(state =>
    code ? state.campaigns.some(c => c.code === code) : false
  );
  return known ? code : undefined;
}

/** Campaign entries first, then device entries whose id and name are new. */
export function mergeConditionLibraries(
  campaign: CustomCondition[],
  device: CustomCondition[]
): CustomCondition[] {
  if (campaign.length === 0) return device;
  if (device.length === 0) return campaign;
  const ids = new Set(campaign.map(c => c.id));
  const names = new Set(campaign.map(c => c.name.toLowerCase()));
  return [
    ...campaign,
    ...device.filter(c => !ids.has(c.id) && !names.has(c.name.toLowerCase())),
  ];
}

/**
 * The DM's conditions for this entity: its campaign's library (when its
 * encounter belongs to a campaign) merged with the device library. Persisted
 * configs from before the device library existed lack the field.
 */
export function useConditionLibrary(entityId: string): CustomCondition[] {
  const device = useEncounterStore(
    state => state.combatConfig.customConditions ?? EMPTY_CUSTOM_CONDITIONS
  );
  const campaignCode = useEntityCampaignCode(entityId);
  const campaign = useDmStore(state =>
    campaignCode
      ? (state.campaigns.find(c => c.code === campaignCode)?.customConditions ??
        EMPTY_CUSTOM_CONDITIONS)
      : EMPTY_CUSTOM_CONDITIONS
  );
  return useMemo(
    () => mergeConditionLibraries(campaign, device),
    [campaign, device]
  );
}

/** Conditions any combatant in this entity's encounter can inflict. */
export function useCreatureConditions(
  entityId: string,
  library: CustomCondition[]
): CreatureCondition[] {
  const entities = useEncounterStore(state => {
    const owner = state.encounters.find(encounter =>
      encounter.entities.some(e => e.id === entityId)
    );
    return owner ? owner.entities : EMPTY_ENTITIES;
  });
  return useMemo(
    () => collectInflictableConditions(entities, library),
    [entities, library]
  );
}

/** Built-in palette for the tab plus the library entries of matching kind. */
export function buildEffectPalette(
  tab: PaletteTab,
  library: CustomCondition[],
  officialConditions: CustomCondition[] = [],
  spellEffects: EffectPaletteEntry[] = []
): EffectPaletteEntry[] {
  const base = tab === 'conditions' ? DEBUFF_PALETTE : BUFF_PALETTE;
  const officialByName = new Map(
    officialConditions.map(condition => [
      condition.name.toLowerCase(),
      condition,
    ])
  );
  const spellByName = new Map(
    spellEffects.map(effect => [effect.name.toLowerCase(), effect])
  );
  const hydratedBase = base.map(entry => {
    const condition = officialByName.get(entry.name.toLowerCase());
    if (condition) return { ...entry, condition };
    const spell = spellByName.get(entry.name.toLowerCase());
    return spell ? { ...entry, ...spell } : entry;
  });
  const taken = new Set(base.map(entry => entry.name.toLowerCase()));
  const extras = library
    .filter(c => (tab === 'buffs' ? c.kind === 'buff' : c.kind !== 'buff'))
    .filter(c => !taken.has(c.name.toLowerCase()))
    .map(c => ({ name: c.name, kind: c.kind, condition: c }));
  return [...hydratedBase, ...extras];
}
