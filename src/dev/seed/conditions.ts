import { createCustomCondition } from '@/utils/customConditions';
import type { CustomCondition } from '@/types/encounter';

/**
 * The campaign's custom condition library (`CampaignInfo.customConditions`),
 * built with the editor's own factory and given fixed ids.
 */
export const SEED_CUSTOM_CONDITIONS: CustomCondition[] = [
  {
    ...createCustomCondition('Mired', {
      kind: 'debuff',
      icon: 'footprints',
      description:
        'Speed halved. Ends when the creature spends a full turn out of the bog.',
    }),
    id: 'seed-cond-mired',
  },
  {
    ...createCustomCondition("Reed witch's favour", {
      kind: 'buff',
      icon: 'leaf',
      description: 'Add 1d4 to one saving throw before the next long rest.',
    }),
    id: 'seed-cond-favour',
  },
  {
    ...createCustomCondition('Marked by the Tallyman', {
      kind: 'neutral',
      icon: 'eye',
      description: 'The Tallyman knows where this creature is.',
    }),
    id: 'seed-cond-marked',
  },
];

export function seedCustomCondition(id: string): CustomCondition {
  const found = SEED_CUSTOM_CONDITIONS.find(c => c.id === id);
  if (!found) throw new Error(`Unknown seed condition ${id}`);
  return found;
}
