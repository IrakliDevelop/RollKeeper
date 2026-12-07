'use client';

import { useMemo } from 'react';

import { buildEntityActions } from '@/components/ui/encounter/combat-screen/buildEntityActions';
import { useDmEffectsSync } from '@/hooks/useDmEffectsSync';
import { useEncounterStore } from '@/store/encounterStore';

import type { EntityActions } from '@/components/ui/encounter/combat-screen/types';
import type { Encounter } from '@/types/encounter';

interface UseDmVttActionsOptions {
  campaignCode: string;
  dmId: string;
  encounter: Encounter | null;
  onViewNPC?: (npcSourceId: string, entityId: string) => void;
}

interface UseDmVttActionsResult {
  actions: EntityActions | null;
  /** Re-sends condition pushes to players that the server refused. */
  retryFailedEffects: () => void;
}

/**
 * `EntityActions` for the followed encounter (brief item 4) — mirrors
 * `EncounterView.tsx:177-249`, with `syncPlayerEffects` from
 * `useDmEffectsSync`. `onViewNPC` is passed through as-is from
 * `DmVttScreen.hooks`, which owns the NPC-dialog state — this hook only
 * builds the actions object (plus `retryFailedEffects`, which the screen
 * calls on each players refresh). Recomputes whenever the followed encounter,
 * `syncPlayerEffects`, or `onViewNPC` identity changes. Sibling extraction
 * from `DmVttScreen.hooks.ts` to stay under the 150-line file cap.
 */
export function useDmVttActions({
  campaignCode,
  dmId,
  encounter,
  onViewNPC,
}: UseDmVttActionsOptions): UseDmVttActionsResult {
  const { syncPlayerEffects, retryFailedEffects } = useDmEffectsSync({
    campaignCode,
    dmId,
  });

  const actions = useMemo<EntityActions | null>(
    () =>
      encounter
        ? buildEntityActions({
            encounterId: encounter.id,
            encounter,
            store: useEncounterStore.getState(),
            syncPlayerEffects,
            onViewNPC,
          })
        : null,
    [encounter, syncPlayerEffects, onViewNPC]
  );
  return { actions, retryFailedEffects };
}
