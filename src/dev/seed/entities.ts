import {
  buildNpcEntity,
  buildPlayerEntity,
  GROUP_COLORS,
} from '@/components/ui/encounter/combat-screen/AddCombatantDialog/buildEntity';
import { addCondition } from '@/domain/encounter/conditions';
import {
  buildMonsterStatBlock,
  monsterToEncounterEntity,
} from '@/utils/encounterConverter';
import { toAppliedCondition } from '@/utils/customConditions';
import { SEED_CAMPAIGN_CODE } from './constants';
import { seedCustomCondition } from './conditions';
import { findMonster, type SeedSources } from './sources';
import { withFixedEntryIds } from './statBlocks';
import type { CharacterState } from '@/types/character';
import type {
  CampaignNPC,
  EncounterCondition,
  EncounterEntity,
  PlayerDisposition,
} from '@/types/encounter';

/** A party member as the DM's "Add player" tab adds them. */
export function playerEntity(
  id: string,
  character: CharacterState,
  initiative: number | null
): EncounterEntity {
  return {
    ...buildPlayerEntity(
      {
        id: character.id,
        name: character.name,
        class: character.class.name,
        level: character.totalLevel ?? character.level,
        armorClass: character.armorClass,
        currentHp: character.hitPoints.current,
        maxHp: character.hitPoints.max,
        dexterity: character.abilities.dexterity,
      },
      SEED_CAMPAIGN_CODE
    ),
    id,
    initiative,
    tempHp: character.hitPoints.temporary,
    ...(character.concentration.isConcentrating
      ? { concentrationSpell: character.concentration.spellName }
      : {}),
  };
}

export interface MonsterPick {
  id: string;
  name: string;
  source: string;
  initiative: number | null;
  nameOverride?: string;
  colorIdx?: number;
  disposition?: PlayerDisposition;
}

/**
 * A bestiary creature as the "Add monster" tab adds it
 * (`monsterToEncounterEntity`), with its stat block entries and legendary
 * actions re-keyed to fixed ids.
 */
export function monsterEntity(
  sources: SeedSources,
  pick: MonsterPick
): EncounterEntity {
  const monster = findMonster(sources, pick.name, pick.source);
  const statBlock = withFixedEntryIds(pick.id, buildMonsterStatBlock(monster));
  const entity = monsterToEncounterEntity(monster, {
    nameOverride: pick.nameOverride,
    color: GROUP_COLORS[(pick.colorIdx ?? 0) % GROUP_COLORS.length],
    statBlockOverride: statBlock,
  });
  const legendary = entity.legendaryActions;
  return {
    ...entity,
    id: pick.id,
    initiative: pick.initiative,
    playerDisposition: pick.disposition ?? 'enemy',
    ...(legendary
      ? {
          legendaryActions: {
            ...legendary,
            actions: legendary.actions.map((action, i) => ({
              ...action,
              id: `${pick.id}-legendary-${i}`,
            })),
          },
        }
      : {}),
  };
}

/** A library NPC or custom monster as the "Add NPC" tab adds it. */
export function npcEntity(
  id: string,
  npc: CampaignNPC,
  initiative: number | null,
  disposition: PlayerDisposition
): EncounterEntity {
  return {
    ...buildNpcEntity(npc, {
      isHidden: false,
      playerDisposition: disposition,
      campaignCode: SEED_CAMPAIGN_CODE,
    }),
    id,
    initiative,
  };
}

/** An official 5e condition as the effects palette applies it. */
export function withOfficialCondition(
  entity: EncounterEntity,
  conditionId: string,
  name: string,
  details: Partial<EncounterCondition> = {}
): EncounterEntity {
  return addCondition(
    entity,
    {
      name,
      kind: 'debuff',
      source: 'dm',
      origin: 'official',
      rulesSource: 'XPHB',
      ...details,
    },
    conditionId
  );
}

/** A campaign custom condition as the effects palette applies it. */
export function withCustomCondition(
  entity: EncounterEntity,
  conditionId: string,
  libraryId: string,
  sourceEntity?: string
): EncounterEntity {
  return addCondition(
    entity,
    toAppliedCondition(seedCustomCondition(libraryId), sourceEntity),
    conditionId
  );
}
