import { useState } from 'react';

import { Checkbox } from '@/components/ui/forms/checkbox';
import { MonsterSearch } from '@/components/ui/encounter/combat-screen/AddCombatantDialog/MonsterSearch';
import { buildNpcEntity } from '@/components/ui/encounter/combat-screen/AddCombatantDialog/buildEntity';
import { useMonsterSearch } from '@/hooks/useMonsterSearch';
import { useNPCStore } from '@/store/npcStore';
import { monsterToEncounterEntity } from '@/utils/encounterConverter';

import type { CampaignNPC, EncounterEntity } from '@/types/encounter';

const EMPTY_CREATURES: CampaignNPC[] = [];

export function MapCreaturePicker({
  campaignCode,
  onPlace,
}: {
  campaignCode: string;
  onPlace: (entity: Omit<EncounterEntity, 'id'>, hidden: boolean) => void;
}) {
  const [hidden, setHidden] = useState(true);
  const npcs = useNPCStore(
    s => s.npcsByCampaign[campaignCode] ?? EMPTY_CREATURES
  );
  const search = useMonsterSearch();
  return (
    <div className="space-y-3">
      <Checkbox
        label="Hide from players"
        checked={hidden}
        onCheckedChange={setHidden}
      />
      <MonsterSearch
        query={search.query}
        onQueryChange={search.setQuery}
        results={search.results}
        total={search.total}
        hasMore={search.hasMore}
        loading={search.loading}
        loadingMore={search.loadingMore}
        loadMoreError={search.loadMoreError}
        onRetryLoadMore={search.retryLoadMore}
        error={search.error}
        onRetry={search.retry}
        onSelect={monster => onPlace(monsterToEncounterEntity(monster), hidden)}
        onLoadMore={search.loadMore}
        savedMonsters={{
          creatures: npcs,
          heading: 'Campaign NPCs and monsters',
          searchLabel: 'Search campaign creatures and the bestiary',
          actionLabel: 'Place',
          onAdd: npc =>
            onPlace(
              buildNpcEntity(npc, {
                campaignCode,
                isHidden: false,
                playerDisposition: npc.kind === 'monster' ? 'enemy' : 'neutral',
              }),
              hidden
            ),
        }}
      />
    </div>
  );
}
