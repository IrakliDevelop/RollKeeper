import { calculatePactMagic } from '@/utils/calculations';
import { SEED_CHARACTER_IDS, SEED_EPOCH_ISO } from '../constants';
import {
  baseCharacter,
  feature,
  inventoryItem,
  languages,
  magicItem,
  note,
  savesWith,
  skillsWith,
  STAMPS,
  weapon,
} from '../characterParts';
import { seedSpell, type SeedSources } from '../sources';
import type { CharacterState, PactMagic } from '@/types/character';

const ID = SEED_CHARACTER_IDS.warlock;

function spells(sources: SeedSources) {
  const s = (key: string, name: string, opts = {}) =>
    seedSpell(sources, `${ID}-spell-${key}`, name, opts);
  return [
    s('eldritch-blast', 'Eldritch Blast'),
    s('minor-illusion', 'Minor Illusion'),
    s('thaumaturgy', 'Thaumaturgy', {
      freeCastMax: 0,
      castingSource: 'Fiendish Legacy',
    }),
    s('hellish-rebuke', 'Hellish Rebuke', {
      freeCastMax: 1,
      freeCastsUsed: 1,
      castingSource: 'Fiendish Legacy',
    }),
    s('hex', 'Hex', { prepared: true }),
    s('armor-of-agathys', 'Armor of Agathys', { prepared: true }),
    s('misty-step', 'Misty Step', { prepared: true }),
    s('hold-person', 'Hold Person', { prepared: true }),
    s('hunger-of-hadar', 'Hunger of Hadar', { prepared: true }),
    s('counterspell', 'Counterspell', { prepared: true }),
  ];
}

function gear(): Pick<
  CharacterState,
  'weapons' | 'magicItems' | 'inventoryItems' | 'currency' | 'attunementSlots'
> {
  return {
    weapons: [
      weapon(`${ID}-weapon-dagger`, 'Dagger', {
        category: 'simple',
        weaponType: ['melee', 'finesse', 'light', 'thrown'],
        damage: [{ dice: '1d4', type: 'piercing' }],
        properties: ['Finesse', 'Light', 'Thrown (20/60)', 'Nick'],
        range: { normal: 20, long: 60 },
        weight: 1,
        value: 200,
      }),
    ],
    magicItems: [
      magicItem(`${ID}-magic-rod`, 'Rod of the Pact Keeper, +1', {
        category: 'rod',
        rarity: 'uncommon',
        description:
          '+1 to spell attack rolls and save DCs. Once per long rest, regain one pact slot.',
        requiresAttunement: true,
        isAttuned: true,
        bonusSpellAttack: 1,
        bonusSpellSaveDc: 1,
        charges: [
          {
            id: `${ID}-magic-rod-recover`,
            name: 'Regain a pact slot',
            maxCharges: 1,
            usedCharges: 0,
            restType: 'long',
          },
        ],
      }),
    ],
    inventoryItems: [
      inventoryItem(`${ID}-item-tome`, 'Unlabeled black tome', {
        description: 'Pages rearrange themselves when nobody watches.',
        weight: 3,
      }),
      inventoryItem(`${ID}-item-candles`, 'Candles', {
        category: 'consumable',
        quantity: 6,
        value: 1,
      }),
    ],
    currency: { copper: 0, silver: 7, electrum: 2, gold: 61, platinum: 0 },
    attunementSlots: { used: 1, max: 3 },
  };
}

function features(): Pick<
  CharacterState,
  'extendedFeatures' | 'notes' | 'characterBackground' | 'temporaryBuffs'
> {
  return {
    extendedFeatures: [
      feature(`${ID}-feat-agonizing`, 'Agonizing Blast', {
        sourceType: 'class',
        sourceDetail: 'Eldritch Invocation',
        description: 'Add your Charisma modifier to Eldritch Blast damage.',
        displayOrder: 0,
      }),
      feature(`${ID}-feat-dark-one`, "Dark One's Blessing", {
        sourceType: 'class',
        sourceDetail: 'Warlock 3 (Fiend Patron)',
        description:
          'Reduce an enemy to 0 HP: gain temporary hit points equal to Charisma modifier + warlock level.',
        displayOrder: 1,
      }),
      feature(`${ID}-feat-magical-cunning`, 'Magical Cunning', {
        sourceType: 'class',
        sourceDetail: 'Warlock 2',
        description: 'Rite of 1 minute: regain half your pact slots.',
        maxUses: 1,
        usedUses: 1,
        restType: 'long',
        displayOrder: 2,
      }),
    ],
    temporaryBuffs: [
      {
        id: `${ID}-buff-agathys`,
        name: 'Armor of Agathys',
        source: 'Spell',
        effects: [
          {
            id: `${ID}-buff-agathys-thp`,
            targetStat: 'tempHp',
            mode: 'grant',
            value: 5,
            description: 'Cold damage to melee attackers while it lasts.',
          },
        ],
        isActive: true,
        ...STAMPS,
      },
    ],
    notes: [
      note(
        `${ID}-note-1`,
        'Patron',
        '<p>The voice in the tome calls itself <em>the Tallyman</em>. It wants a name written in salt.</p>'
      ),
    ],
    characterBackground: {
      backstory:
        '<p>Grew up in a toll house on the marsh road; found the tome in the toll chest.</p>',
      personality: '<p>Polite to everyone, trusts nobody.</p>',
      ideals: '<p>Every bargain can be renegotiated.</p>',
      bonds: '<p>A younger brother still working the toll house.</p>',
      flaws: '<p>Reads contracts, then signs them anyway.</p>',
    },
  };
}

export function buildWren(sources: SeedSources): CharacterState {
  const pact = calculatePactMagic(5) as PactMagic;
  const base = baseCharacter(ID, {
    name: 'Wren Ashgrove',
    playerName: 'Seed player C',
    race: 'Tiefling',
    class: {
      name: 'Warlock',
      isCustom: false,
      spellcaster: 'warlock',
      hitDie: 8,
    },
    level: 5,
    experience: 7100,
    background: 'Charlatan',
    alignment: 'Chaotic Neutral',
    abilities: {
      strength: 8,
      dexterity: 14,
      constitution: 14,
      intelligence: 12,
      wisdom: 10,
      charisma: 18,
    },
    skills: skillsWith(['deception', 'sleightOfHand', 'arcana', 'persuasion']),
    savingThrows: savesWith(['wisdom', 'charisma']),
    hitPoints: {
      current: 31,
      max: 38,
      temporary: 5,
      calculationMode: 'manual',
      manualMaxOverride: 38,
    },
    armorClass: 13,
    speed: 30,
    hitDice: '5d8',
    hitDicePools: { d8: { max: 5, used: 0 } },
    pactMagic: { ...pact, slots: { ...pact.slots, used: 1 } },
    spellcastingStats: {
      spellcastingAbility: 'charisma',
      isAbilityOverridden: false,
    },
    concentration: {
      isConcentrating: true,
      spellName: 'Hex',
      spellId: `${ID}-spell-hex`,
      castAt: 3,
      startedAt: SEED_EPOCH_ISO,
    },
    damageResistances: ['fire'],
    languages: languages(ID, ['Common', 'Infernal']),
    senses: [
      { id: `${ID}-sense-dark`, name: 'Darkvision', range: 60, ...STAMPS },
    ],
    daysSpent: 23,
  });
  return { ...base, spells: spells(sources), ...gear(), ...features() };
}
