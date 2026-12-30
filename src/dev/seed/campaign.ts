import { dateToTime } from '@/utils/calendarCalculations';
import { createHarptosCalendar } from '@/utils/calendarPresets';
import {
  SEED_CAMPAIGN_CODE,
  SEED_CAMPAIGN_NAME,
  SEED_CHARACTER_IDS,
  SEED_ENCOUNTER_IDS,
  SEED_EPOCH_ISO,
  SEED_EPOCH_MS,
  SEED_LOCATION_ID,
  seedTime,
} from './constants';
import { SEED_CUSTOM_CONDITIONS } from './conditions';
import type { CampaignCalendar } from '@/types/calendar';
import type { CampaignInfo } from '@/types/campaign';
import type { CombatLogState } from '@/types/combatLog';
import type { CustomMagicItem } from '@/types/magicItemLibrary';

export function buildSeedCampaign(): CampaignInfo {
  return {
    code: SEED_CAMPAIGN_CODE,
    name: SEED_CAMPAIGN_NAME,
    createdAt: SEED_EPOCH_ISO,
    customCounterLabel: 'Ferry tokens',
    playerCounters: {
      [SEED_CHARACTER_IDS.caster]: 2,
      [SEED_CHARACTER_IDS.martial]: 0,
      [SEED_CHARACTER_IDS.warlock]: 1,
      [SEED_CHARACTER_IDS.novice]: 3,
    },
    stackableInspiration: true,
    customConditions: SEED_CUSTOM_CONDITIONS,
    dmDashboardUi: {
      playersSectionOpen: true,
      npcSectionOpen: true,
      monsterSectionOpen: true,
      npcSeparateSpellSlotTracker: true,
    },
  };
}

export function buildSeedCalendar(): CampaignCalendar {
  const config = createHarptosCalendar();
  const at = (month: number, dayOfMonth: number, hour = 0) =>
    dateToTime(
      { year: 1492, month, dayOfMonth, hour, minute: 0, second: 0 },
      config
    );
  return {
    campaignCode: SEED_CAMPAIGN_CODE,
    config,
    startTime: at(3, 0, 8),
    currentTime: at(3, 22, 17),
    weather: 'fog',
    events: [
      {
        id: 'evt-seed-ambush',
        title: 'Ambush at Saltreed Bridge',
        description: '<p>Drow scouts and an ogre hold the toll bridge.</p>',
        year: 1492,
        month: 3,
        day: 22,
        createdAt: SEED_EPOCH_MS,
        emoji: '⚔️',
        visibility: 'private',
        references: [
          {
            family: 'encounter_definition',
            legacyId: SEED_ENCOUNTER_IDS.active,
          },
        ],
      },
      {
        id: 'evt-seed-market',
        title: 'Ferry-landing market',
        description: '<p>Mabel restocks potions.</p>',
        year: 1492,
        month: 3,
        day: 25,
        createdAt: SEED_EPOCH_MS + 1,
        color: '#2f6fd0',
        visibility: 'public',
        references: [{ family: 'location', legacyId: SEED_LOCATION_ID }],
      },
    ],
  };
}

/** The fields every combat log event shares. */
function meta(n: number, round: number, turn: number) {
  return {
    id: `log-seed-${n}`,
    timestamp: seedTime(n),
    round,
    turn,
    encounterId: SEED_ENCOUNTER_IDS.active,
  };
}

/** The open combat log of the active encounter (rounds 1–2 so far). */
export function buildSeedCombatLog(): CombatLogState {
  return {
    encounterId: SEED_ENCOUNTER_IDS.active,
    campaignCode: SEED_CAMPAIGN_CODE,
    startedAt: seedTime(0),
    events: [
      {
        ...meta(1, 1, 0),
        type: 'combat_start',
        participantNames: ['Brakka Stonejaw', 'Sereth Vael', 'Ogre', 'Mage'],
      },
      {
        ...meta(2, 1, 1),
        type: 'damage',
        sourceId: 'ent-seed-drow',
        sourceName: 'Drow',
        targetId: 'ent-seed-brakka',
        targetName: 'Brakka Stonejaw',
        amount: 6,
        damageType: 'piercing',
        weaponOrSpellName: 'Hand Crossbow',
      },
      {
        ...meta(3, 1, 2),
        type: 'spell_cast',
        casterId: 'ent-seed-sereth',
        casterName: 'Sereth Vael',
        spellName: 'Hold Person',
        spellLevel: 2,
        slotUsed: 2,
        isConcentration: true,
      },
      {
        ...meta(4, 1, 2),
        type: 'condition_applied',
        sourceId: 'ent-seed-sereth',
        sourceName: 'Sereth Vael',
        targetId: 'ent-seed-ogre',
        targetName: 'Ogre',
        conditionName: 'Paralyzed',
        sourceSpell: 'Hold Person',
      },
      {
        ...meta(5, 2, 0),
        type: 'round_start',
        roundNumber: 2,
      },
      {
        ...meta(6, 2, 0),
        type: 'damage',
        sourceId: 'ent-seed-brakka',
        sourceName: 'Brakka Stonejaw',
        targetId: 'ent-seed-ogre',
        targetName: 'Ogre',
        amount: 27,
        damageType: 'slashing',
        isCritical: true,
        weaponOrSpellName: 'Longsword +1',
      },
    ],
  };
}

export function buildSeedMagicItems(): CustomMagicItem[] {
  return [
    {
      id: 'magic-seed-brass-key',
      campaignCode: SEED_CAMPAIGN_CODE,
      name: "Reed Witch's Brass Key",
      category: 'wondrous',
      rarity: 'uncommon',
      description: 'Opens any lock made of reed, rope or wicker.',
      properties: ['Opens woven locks'],
      requiresAttunement: false,
      isAttuned: false,
      tags: ['quest'],
      group: 'Saltreed hoard',
      createdAt: SEED_EPOCH_ISO,
      updatedAt: SEED_EPOCH_ISO,
    },
    {
      id: 'magic-seed-salt-ring',
      campaignCode: SEED_CAMPAIGN_CODE,
      name: 'Ring of Salt',
      category: 'ring',
      rarity: 'rare',
      description: 'Resistance to necrotic damage while worn.',
      properties: ['Necrotic resistance'],
      requiresAttunement: true,
      isAttuned: false,
      tags: ['reward'],
      group: 'Saltreed hoard',
      createdAt: SEED_EPOCH_ISO,
      updatedAt: SEED_EPOCH_ISO,
    },
  ];
}
