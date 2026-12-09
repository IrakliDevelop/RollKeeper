// Turn flow: starting and ending combat and moving through turns.
import type { Encounter, EncounterEntity } from '@/types/encounter';
import type { EncounterRuleEnv } from '@/domain/encounter/env';
import { getSortedEntities } from '@/domain/encounter/order';

// Turn-start effects on the entity whose turn begins: its reaction and
// legendary actions come back, and conditions with a round count tick down
// (those reaching 0 end). Other entities keep their reference.
export function applyTurnStart(
  entities: EncounterEntity[],
  incomingTurn: number
): EncounterEntity[] {
  return entities.map((e, i) => {
    if (i !== incomingTurn) return e;
    let next = e;
    if (next.hasUsedReaction) next = { ...next, hasUsedReaction: false };
    if (next.legendaryActions && next.legendaryActions.usedActions > 0) {
      next = {
        ...next,
        legendaryActions: { ...next.legendaryActions, usedActions: 0 },
      };
    }
    if (next.conditions.some(c => typeof c.rounds === 'number')) {
      next = {
        ...next,
        conditions: next.conditions
          .map(c =>
            typeof c.rounds === 'number' ? { ...c, rounds: c.rounds - 1 } : c
          )
          .filter(c => !(typeof c.rounds === 'number' && c.rounds <= 0)),
      };
    }
    return next;
  });
}

export function startCombat(
  encounter: Encounter,
  env: EncounterRuleEnv
): Encounter {
  return {
    ...encounter,
    entities: getSortedEntities(encounter.entities),
    isActive: true,
    round: 1,
    currentTurn: 0,
    updatedAt: env.now,
  };
}

export function endCombat(
  encounter: Encounter,
  env: EncounterRuleEnv
): Encounter {
  return { ...encounter, isActive: false, updatedAt: env.now };
}

// Lair actions come back at the start of each round.
function resetLairActions(entities: EncounterEntity[]): EncounterEntity[] {
  return entities.map(e => {
    if (e.type === 'lair' && e.lairActions) {
      return {
        ...e,
        lairActions: e.lairActions.map(la => ({ ...la, usedThisRound: false })),
      };
    }
    return e;
  });
}

// Next turn. Past the last entity a new round starts at the top. An inactive
// or empty encounter is returned as is.
export function advanceTurn(
  encounter: Encounter,
  env: EncounterRuleEnv
): Encounter {
  if (!encounter.isActive || encounter.entities.length === 0) return encounter;
  const nextTurn = encounter.currentTurn + 1;
  const isNewRound = nextTurn >= encounter.entities.length;
  const incomingTurn = isNewRound ? 0 : nextTurn;
  const entities = applyTurnStart(
    isNewRound ? resetLairActions(encounter.entities) : encounter.entities,
    incomingTurn
  );
  return {
    ...encounter,
    entities,
    currentTurn: incomingTurn,
    round: isNewRound ? encounter.round + 1 : encounter.round,
    updatedAt: env.now,
  };
}

// Previous turn. Before the first entity it wraps to the last one of the
// round before (never below round 1). Only the incoming entity's reaction
// comes back; nothing else advanceTurn did is undone. An inactive or empty
// encounter is returned as is.
export function rewindTurn(
  encounter: Encounter,
  env: EncounterRuleEnv
): Encounter {
  if (!encounter.isActive || encounter.entities.length === 0) return encounter;
  const isFirstTurn = encounter.currentTurn === 0;
  const incomingTurn = isFirstTurn
    ? encounter.entities.length - 1
    : encounter.currentTurn - 1;

  let entities = encounter.entities;
  if (entities[incomingTurn]?.hasUsedReaction) {
    entities = entities.map((e, i) =>
      i === incomingTurn ? { ...e, hasUsedReaction: false } : e
    );
  }

  return {
    ...encounter,
    entities,
    currentTurn: incomingTurn,
    round: isFirstTurn ? Math.max(1, encounter.round - 1) : encounter.round,
    updatedAt: env.now,
  };
}
