import type { CampaignNPC } from '@/types/encounter';

export function matchesSavedCreatureQuery(
  creature: CampaignNPC,
  normalizedQuery: string
): boolean {
  return Boolean(
    creature.name.toLocaleLowerCase().includes(normalizedQuery) ||
      creature.group?.toLocaleLowerCase().includes(normalizedQuery) ||
      creature.tags?.some(tag =>
        tag.toLocaleLowerCase().includes(normalizedQuery)
      )
  );
}
