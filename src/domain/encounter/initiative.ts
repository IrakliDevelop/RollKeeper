// Setting and rolling initiative.
import type { Encounter, EncounterEntity } from '@/types/encounter';
import type { EncounterRuleEnv } from '@/domain/encounter/env';
import { getSortedEntities } from '@/domain/encounter/order';

interface SetInitiativeArgs {
  entityId: string;
  value: number;
}

// Sets one entity's initiative. While combat runs in initiative order the
// entities are re-sorted and the current turn follows whoever had it.
export function setEntityInitiative(
  encounter: Encounter,
  { entityId, value }: SetInitiativeArgs,
  env: EncounterRuleEnv
): Encounter {
  const updated = encounter.entities.map(e =>
    e.id === entityId ? { ...e, initiative: value } : e
  );

  if (!encounter.isActive || encounter.sortOrder === 'manual') {
    return { ...encounter, entities: updated, updatedAt: env.now };
  }

  const currentEntityId = encounter.entities[encounter.currentTurn]?.id;
  const sorted = getSortedEntities(updated);
  const newTurnIndex = currentEntityId
    ? sorted.findIndex(e => e.id === currentEntityId)
    : encounter.currentTurn;

  return {
    ...encounter,
    entities: sorted,
    currentTurn: newTurnIndex >= 0 ? newTurnIndex : encounter.currentTurn,
    updatedAt: env.now,
  };
}

// One d20 plus the entity's modifier. The die is rolled even when the entity
// is missing (modifier 0).
export function rollEntityInitiative(
  entity: EncounterEntity | undefined,
  env: EncounterRuleEnv
): number {
  const roll = env.rollD20();
  return roll + (entity?.initiativeModifier ?? 0);
}

// Rolls for every monster and NPC, one d20 each in entity order. Lair actions
// go to 20; players (the DM enters theirs) and summons (they follow their
// owner) keep what they have.
export function rollAllInitiatives(
  encounter: Encounter,
  env: EncounterRuleEnv
): Encounter {
  return {
    ...encounter,
    entities: encounter.entities.map(e => {
      if (e.type === 'lair') return { ...e, initiative: 20 };
      if (e.type === 'player') return e;
      if (e.summonOwnerId) return e;
      const roll = env.rollD20();
      return { ...e, initiative: roll + e.initiativeModifier };
    }),
    updatedAt: env.now,
  };
}
