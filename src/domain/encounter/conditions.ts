// Conditions on one combatant and their round countdown. The countdown at
// the start of a turn lives in turns.ts (applyTurnStart).
import type {
  Encounter,
  EncounterCondition,
  EncounterEntity,
} from '@/types/encounter';
import type { EncounterRuleEnv } from '@/domain/encounter/env';

/** Appends a condition under the id the caller minted. */
export function addCondition(
  entity: EncounterEntity,
  condition: Omit<EncounterCondition, 'id'>,
  conditionId: string
): EncounterEntity {
  return {
    ...entity,
    conditions: [...entity.conditions, { ...condition, id: conditionId }],
  };
}

export function removeCondition(
  entity: EncounterEntity,
  conditionId: string
): EncounterEntity {
  return {
    ...entity,
    conditions: entity.conditions.filter(c => c.id !== conditionId),
  };
}

export function updateCondition(
  entity: EncounterEntity,
  conditionId: string,
  updates: Partial<EncounterCondition>
): EncounterEntity {
  return {
    ...entity,
    conditions: entity.conditions.map(c =>
      c.id === conditionId ? { ...c, ...updates } : c
    ),
  };
}

interface SetConditionRoundsArgs {
  entityId: string;
  conditionId: string;
  rounds: number | null;
}

// Sets how many rounds a condition has left. Exactly 0 ends it; null clears
// the countdown. The encounter's updatedAt moves even when nothing matched.
export function setConditionRounds(
  encounter: Encounter,
  { entityId, conditionId, rounds }: SetConditionRoundsArgs,
  env: EncounterRuleEnv
): Encounter {
  return {
    ...encounter,
    entities: encounter.entities.map(e =>
      e.id !== entityId
        ? e
        : {
            ...e,
            conditions:
              rounds === 0
                ? e.conditions.filter(c => c.id !== conditionId)
                : e.conditions.map(c =>
                    c.id === conditionId ? { ...c, rounds } : c
                  ),
          }
    ),
    updatedAt: env.now,
  };
}
