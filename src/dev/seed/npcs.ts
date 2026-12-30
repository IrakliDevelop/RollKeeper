import { SEED_CAMPAIGN_CODE, SEED_EPOCH_ISO, SEED_NPC_IDS } from './constants';
import { seedCustomCondition } from './conditions';
import { seedSpell, type SeedSources } from './sources';
import { seedStatBlock } from './statBlocks';
import type { CampaignNPC, NPCInventoryItem } from '@/types/encounter';

const STAMPS = { createdAt: SEED_EPOCH_ISO, updatedAt: SEED_EPOCH_ISO };
const BASE = { campaignCode: SEED_CAMPAIGN_CODE, ...STAMPS };

/** A slot caster with class levels, spells, spent slots and a free cast. */
function ilsabet(sources: SeedSources): CampaignNPC {
  const id = SEED_NPC_IDS.caster;
  const s = (key: string, name: string, opts = {}) =>
    seedSpell(sources, `${id}-spell-${key}`, name, opts);
  return {
    id,
    ...BASE,
    kind: 'npc',
    name: 'Ilsabet Morrow',
    description:
      'Tower archivist who hired the party. Knows more than she says.',
    armorClass: '12 (15 with mage armor)',
    maxHp: 44,
    currentHp: 30,
    tempHp: 0,
    speed: '30 ft.',
    group: 'Saltreed allies',
    tags: ['ally', 'caster'],
    xp: 1100,
    initiativeModifier: 2,
    proficiencyBonus: 3,
    monsterStatBlock: seedStatBlock(id, {
      str: 9,
      dex: 14,
      con: 12,
      int: 18,
      wis: 13,
      cha: 11,
      saves: 'Int +7, Wis +4',
      skills: 'Arcana +7, History +7',
      cr: '4',
      alignment: 'Lawful Neutral',
      languages: 'Common, Elvish, Draconic',
      passivePerception: 11,
      hpFormula: '8d8 + 8',
      actions: [
        {
          name: 'Arcane Burst',
          text: 'Ranged Spell Attack: +7 to hit, range 120 ft. Hit: 2d10 force damage.',
        },
      ],
    }),
    spellcasting: {
      casterLevel: 7,
      ability: 'intelligence',
      slotsUsed: { 1: 2, 3: 1 },
      spells: [
        s('fire-bolt', 'Fire Bolt'),
        s('mage-hand', 'Mage Hand'),
        s('mage-armor', 'Mage Armor', { prepared: true }),
        s('shield', 'Shield', { prepared: true }),
        s('misty-step', 'Misty Step', {
          freeCastMax: 1,
          freeCastsUsed: 0,
          castingSource: 'Tower key',
        }),
        s('hold-person', 'Hold Person', { prepared: true }),
        s('lightning-bolt', 'Lightning Bolt', { prepared: true }),
        s('counterspell', 'Counterspell', { prepared: true }),
        s('ice-storm', 'Ice Storm', { prepared: true }),
      ],
    },
    loreHtml:
      "<p>Keeps the drowned tower's catalogue. Pays in favours, rarely in coin.</p>",
  };
}

/** A non-caster with class-resource pools and a once-per-rest ability. */
function dorran(): CampaignNPC {
  const id = SEED_NPC_IDS.martial;
  const statBlock = seedStatBlock(id, {
    str: 17,
    dex: 12,
    con: 15,
    int: 11,
    wis: 12,
    cha: 14,
    saves: 'Str +5, Con +4',
    skills: 'Athletics +5, Intimidation +4',
    cr: '3',
    alignment: 'Lawful Good',
    passivePerception: 13,
    hpFormula: '10d8 + 20',
    actions: [
      { name: 'Multiattack', text: 'The captain makes two Longsword attacks.' },
      {
        name: 'Longsword',
        text: 'Melee Weapon Attack: +5 to hit, reach 5 ft. Hit: 1d8 + 3 slashing damage.',
      },
      {
        name: 'Leadership (Recharges after a Short or Long Rest)',
        text: 'For 1 minute, allies within 30 ft add 1d4 to attack rolls and saves.',
      },
    ],
    reactions: [
      {
        name: 'Parry',
        text: 'Adds 2 to AC against one melee attack that would hit.',
      },
    ],
  });
  return {
    id,
    ...BASE,
    kind: 'npc',
    name: 'Captain Dorran Hale',
    description: 'Commands the bridge watch. Owes Brakka a favour.',
    armorClass: '17 (splint)',
    maxHp: 65,
    currentHp: 52,
    tempHp: 0,
    speed: '30 ft.',
    group: 'Saltreed allies',
    tags: ['ally', 'martial'],
    xp: 700,
    proficiencyBonus: 2,
    hitDice: { current: 8, max: 10, dieType: 'd8' },
    monsterStatBlock: statBlock,
    abilityUsage: { [statBlock.actions[2].id as string]: 1 },
    resources: [
      {
        id: `${id}-res-second-wind`,
        definitionId: 'second-wind',
        name: 'Second Wind',
        icon: 'heart-handshake',
        color: 'emerald',
        displayStyle: 'pips',
        maxUses: 2,
        usesExpended: 1,
        shortRestReset: 1,
      },
    ],
    inventory: [
      {
        id: `${id}-inv-horn`,
        name: 'Signal horn',
        quantity: 1,
        category: 'misc',
        equipped: true,
      },
      {
        id: `${id}-inv-potion`,
        name: 'Potion of Healing',
        quantity: 1,
        type: 'potion',
        category: 'consumable',
        rarity: 'common',
      },
    ],
  };
}

function shopItem(
  id: string,
  name: string,
  priceCopper: number,
  extra: Partial<NPCInventoryItem> = {}
): NPCInventoryItem {
  return { id, name, quantity: 3, forSale: true, priceCopper, ...extra };
}

/** A merchant with stock for sale; the shop starts closed. */
function mabel(): CampaignNPC {
  const id = SEED_NPC_IDS.shopkeeper;
  return {
    id,
    ...BASE,
    kind: 'npc',
    name: 'Mabel Thistlewood',
    description: 'Runs the ferry-landing store. Buys anything dry.',
    armorClass: '10',
    maxHp: 9,
    speed: '30 ft.',
    group: 'Saltreed townsfolk',
    tags: ['merchant'],
    xp: 10,
    inventory: [
      shopItem(`${id}-inv-potion`, 'Potion of Healing', 5000, {
        type: 'potion',
        category: 'consumable',
        rarity: 'common',
      }),
      shopItem(`${id}-inv-rope`, 'Hempen rope (50 ft)', 100, {
        category: 'misc',
      }),
      shopItem(`${id}-inv-lantern`, 'Hooded lantern', 500, {
        category: 'misc',
        quantity: 1,
      }),
      { id: `${id}-inv-ledger`, name: 'Ledger', quantity: 1, forSale: false },
    ],
    currency: { copper: 120, silver: 40, electrum: 0, gold: 35, platinum: 0 },
    shop: {
      open: false,
      updatedAt: SEED_EPOCH_ISO,
      description: 'Ferry-landing provisions',
    },
  };
}

/** A DM-authored monster with a recharge attack and an inflicted condition. */
function bogLurker(): CampaignNPC {
  const id = SEED_NPC_IDS.monster;
  return {
    id,
    ...BASE,
    kind: 'monster',
    name: 'Bog Lurker',
    description: 'Ambush predator of the Saltreed shallows.',
    armorClass: '13 (natural armor)',
    maxHp: 45,
    speed: '20 ft., swim 40 ft.',
    group: 'Marsh creatures',
    tags: ['custom'],
    xp: 450,
    initiativeModifier: 1,
    proficiencyBonus: 2,
    monsterStatBlock: seedStatBlock(id, {
      str: 16,
      dex: 12,
      con: 15,
      int: 3,
      wis: 12,
      cha: 5,
      speed: '20 ft., swim 40 ft.',
      skills: 'Stealth +5',
      senses: 'darkvision 60 ft.',
      cr: '2',
      type: 'monstrosity',
      size: 'L',
      languages: '—',
      alignment: 'Unaligned',
      passivePerception: 11,
      hpFormula: '6d10 + 12',
      traits: [
        {
          name: 'Swamp Camouflage',
          text: 'Advantage on Stealth checks made in marsh terrain.',
        },
      ],
      actions: [
        {
          name: 'Bite',
          text: 'Melee Weapon Attack: +5 to hit, reach 5 ft. Hit: 2d8 + 3 piercing damage.',
        },
        {
          name: 'Mire Breath (Recharge 5–6)',
          text: 'Each creature in a 15-ft cone makes a DC 12 Strength save or is Mired.',
        },
      ],
      inflictableConditions: [seedCustomCondition('seed-cond-mired')],
    }),
  };
}

export function buildSeedNpcs(sources: SeedSources): CampaignNPC[] {
  return [ilsabet(sources), dorran(), mabel(), bogLurker()];
}
