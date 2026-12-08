import { useCallback, useRef } from 'react';
import { isConditionIconName } from '@/utils/conditionIconRegistry';
import type { EncounterEntity } from '@/types/encounter';
import type { DmEffect } from '@/types/sharedState';

interface UseDmEffectsSyncOptions {
  campaignCode: string;
  dmId: string;
}

/** The most recent effects list pushed for one player. */
interface EffectsIntent {
  campaignCode: string;
  effects: DmEffect[];
  status: 'sending' | 'failed';
}

/**
 * DM condition overrides for one player entity:
 * - `add`: DM-source conditions the player should gain (with the DM's
 *   description and, for custom conditions, the registry icon)
 * - `remove`: player-source conditions the DM explicitly removed (suppressed)
 */
export function buildDmEffects(
  entity: EncounterEntity,
  now: string
): DmEffect[] {
  const effects: DmEffect[] = [];

  for (const c of entity.conditions) {
    if (c.source !== 'dm') continue;
    effects.push({
      id: c.id,
      name: c.name,
      action: 'add',
      description: c.description,
      ...(isConditionIconName(c.icon) ? { icon: c.icon } : {}),
      ...(c.kind ? { kind: c.kind } : {}),
      ...(c.origin ? { origin: c.origin } : {}),
      ...(c.rulesSource ? { rulesSource: c.rulesSource } : {}),
      sourceSpell: c.sourceSpell,
      appliedAt: now,
    });
  }

  for (const name of entity.suppressedConditions ?? []) {
    effects.push({
      id: `remove-${name.toLowerCase().replace(/\s+/g, '-')}`,
      name,
      action: 'remove',
      appliedAt: now,
    });
  }

  return effects;
}

/**
 * Computes DM condition overrides for a player entity and pushes them to Redis.
 *
 * Overrides include:
 * - `add`: DM-source conditions the player should gain
 * - `remove`: player-source conditions the DM explicitly removed (suppressed)
 */
export function useDmEffectsSync({
  campaignCode,
  dmId,
}: UseDmEffectsSyncOptions) {
  const pendingRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  // Latest push per player that is not yet delivered. Same rule as
  // useDmSettingsSync: only a 2xx reply counts as delivered, and a reply that
  // lands after a newer push for that player only updates its own intent.
  const undeliveredRef = useRef<Map<string, EffectsIntent>>(new Map());

  const pushEffects = useCallback(
    async (playerId: string, effects: DmEffect[]) => {
      const intent: EffectsIntent = {
        campaignCode,
        effects,
        status: 'sending',
      };
      undeliveredRef.current.set(playerId, intent);
      let ok = false;
      try {
        const res = await fetch(`/api/campaign/${campaignCode}/shared`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            feature: 'effects',
            data: { playerId, effects },
            dmId,
          }),
        });
        ok = res.ok;
      } catch (err) {
        console.warn('Failed to sync DM effects to player:', err);
      }
      if (!ok) intent.status = 'failed';
      else if (undeliveredRef.current.get(playerId) === intent) {
        undeliveredRef.current.delete(playerId);
      }
      return ok;
    },
    [campaignCode, dmId]
  );

  const syncPlayerEffects = useCallback(
    (playerId: string, entity: EncounterEntity) => {
      const existing = pendingRef.current.get(playerId);
      if (existing) clearTimeout(existing);

      pendingRef.current.set(
        playerId,
        setTimeout(() => {
          pendingRef.current.delete(playerId);
          pushEffects(
            playerId,
            buildDmEffects(entity, new Date().toISOString())
          );
        }, 500)
      );
    },
    [pushEffects]
  );

  /**
   * Re-sends each player's latest effects whose push failed. Callers invoke
   * it from an existing refresh (the player poll), so retries never run
   * faster than that cadence. A player with a newer sync still waiting out
   * its debounce is skipped: that push will carry the current effects.
   */
  const retryFailedEffects = useCallback(() => {
    for (const [playerId, intent] of undeliveredRef.current) {
      if (intent.status !== 'failed') continue;
      if (intent.campaignCode !== campaignCode) continue;
      if (pendingRef.current.has(playerId)) continue;
      void pushEffects(playerId, intent.effects);
    }
  }, [campaignCode, pushEffects]);

  return { syncPlayerEffects, retryFailedEffects };
}
