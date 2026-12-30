import { SEED_CHARACTER_IDS } from '../constants';
import {
  armor,
  baseCharacter,
  condition,
  feature,
  inventoryItem,
  languages,
  magicItem,
  note,
  savesWith,
  skillsWith,
  STAMPS,
  tools,
  weapon,
} from '../characterParts';
import type { CharacterState } from '@/types/character';

const ID = SEED_CHARACTER_IDS.martial;

function arms(): Pick<CharacterState, 'weapons' | 'armorItems'> {
  return {
    weapons: [
      weapon(`${ID}-weapon-longsword`, 'Longsword +1', {
        category: 'martial',
        weaponType: ['melee', 'versatile'],
        damage: [{ dice: '1d8', type: 'slashing', versatiledice: '1d10' }],
        enhancementBonus: 1,
        properties: ['Versatile (1d10)', 'Sap'],
        weight: 3,
        value: 50000,
      }),
      weapon(`${ID}-weapon-handaxe`, 'Handaxe', {
        category: 'simple',
        weaponType: ['melee', 'light', 'thrown'],
        damage: [{ dice: '1d6', type: 'slashing' }],
        properties: ['Light', 'Thrown (20/60)', 'Vex'],
        range: { normal: 20, long: 60 },
        weight: 2,
        value: 500,
      }),
      weapon(`${ID}-weapon-longbow`, 'Longbow', {
        category: 'martial',
        weaponType: ['ranged', 'heavy', 'ammunition'],
        damage: [{ dice: '1d8', type: 'piercing' }],
        properties: ['Ammunition (150/600)', 'Heavy', 'Two-handed', 'Slow'],
        range: { normal: 150, long: 600 },
        isEquipped: false,
        weight: 2,
        value: 5000,
      }),
    ],
    armorItems: [
      armor(`${ID}-armor-plate`, 'Plate armor', {
        category: 'heavy',
        type: 'plate',
        baseAC: 18,
        maxDexBonus: 0,
        stealthDisadvantage: true,
        strengthRequirement: 15,
        enhancementBonus: 0,
        isEquipped: true,
        weight: 65,
        value: 150000,
      }),
      armor(`${ID}-armor-shield`, 'Shield', {
        category: 'shield',
        type: 'shield',
        baseAC: 2,
        stealthDisadvantage: false,
        enhancementBonus: 0,
        isEquipped: true,
        weight: 6,
        value: 1000,
      }),
    ],
  };
}

function gear(): Pick<
  CharacterState,
  'magicItems' | 'inventoryItems' | 'currency' | 'attunementSlots'
> {
  return {
    magicItems: [
      magicItem(`${ID}-magic-cloak`, 'Cloak of Protection', {
        category: 'wondrous',
        rarity: 'uncommon',
        description: '+1 bonus to AC and saving throws while worn.',
        requiresAttunement: true,
        isAttuned: true,
      }),
      magicItem(`${ID}-magic-boots`, 'Boots of Striding and Springing', {
        category: 'wondrous',
        rarity: 'uncommon',
        description:
          'Speed becomes 30 ft unless higher; jump three times the normal distance.',
        requiresAttunement: true,
        isAttuned: true,
      }),
    ],
    inventoryItems: [
      inventoryItem(`${ID}-item-potion`, 'Potion of Healing', {
        category: 'consumable',
        rarity: 'common',
        type: 'potion',
        quantity: 2,
        weight: 0.5,
        value: 5000,
        description: 'Regain 2d4 + 2 hit points.',
        tags: ['healing'],
      }),
      inventoryItem(`${ID}-item-rations`, 'Rations', {
        category: 'consumable',
        quantity: 8,
        weight: 2,
        value: 50,
      }),
      inventoryItem(`${ID}-item-rope`, 'Hempen rope (50 ft)', {
        weight: 10,
        value: 100,
      }),
      inventoryItem(`${ID}-item-torch`, 'Torch', {
        category: 'consumable',
        quantity: 5,
        weight: 1,
        value: 1,
      }),
      inventoryItem(`${ID}-item-arrows`, 'Arrows', {
        category: 'consumable',
        quantity: 34,
        weight: 0.05,
        value: 5,
        location: 'Quiver',
      }),
      inventoryItem(`${ID}-item-whetstone`, 'Whetstone', {
        weight: 1,
        value: 1,
      }),
    ],
    currency: { copper: 40, silver: 18, electrum: 0, gold: 143, platinum: 2 },
    attunementSlots: { used: 2, max: 3 },
  };
}

function features(): Pick<
  CharacterState,
  'extendedFeatures' | 'classResources' | 'notes' | 'characterBackground'
> {
  return {
    extendedFeatures: [
      feature(`${ID}-feat-superiority`, 'Superiority Dice', {
        sourceType: 'class',
        sourceDetail: 'Fighter 3 (Battle Master)',
        description: 'Four d8s fuel maneuvers; regain all on a short rest.',
        maxUses: 4,
        usedUses: 2,
        restType: 'short',
        displayOrder: 0,
      }),
      feature(`${ID}-feat-riposte`, 'Riposte', {
        sourceType: 'class',
        sourceDetail: 'Maneuver',
        description:
          'When a creature misses you, use your reaction and a superiority die to attack it.',
        displayOrder: 1,
      }),
      feature(`${ID}-feat-stonecunning`, 'Stonecunning', {
        sourceType: 'race',
        sourceDetail: 'Dwarf',
        description: 'Bonus action: gain tremorsense 60 ft for 10 minutes.',
        maxUses: 2,
        usedUses: 0,
        restType: 'long',
        displayOrder: 0,
      }),
    ],
    classResources: {
      'second-wind': { usesExpended: 1 },
      'action-surge': { usesExpended: 1 },
    },
    notes: [
      note(
        `${ID}-note-1`,
        'Debts',
        '<p>Owes the Saltreed smith 30 gp for the shield repair.</p>'
      ),
    ],
    characterBackground: {
      backstory:
        '<p>Former caravan guard from the salt road, discharged after the bridge collapse.</p>',
      personality: '<p>Counts exits in every room.</p>',
      ideals: '<p>A promise to a client is a promise kept.</p>',
      bonds: "<p>The caravan master's daughter, Teska.</p>",
      flaws: '<p>Will not retreat while an ally is down.</p>',
    },
  };
}

export function buildBrakka(): CharacterState {
  const base = baseCharacter(ID, {
    name: 'Brakka Stonejaw',
    playerName: 'Seed player B',
    race: 'Dwarf',
    class: {
      name: 'Fighter',
      isCustom: false,
      spellcaster: 'none',
      hitDie: 10,
    },
    level: 6,
    experience: 15200,
    background: 'Soldier',
    alignment: 'Lawful Neutral',
    abilities: {
      strength: 18,
      dexterity: 12,
      constitution: 16,
      intelligence: 10,
      wisdom: 12,
      charisma: 8,
    },
    skills: skillsWith(['athletics', 'intimidation', 'perception', 'survival']),
    savingThrows: savesWith(['strength', 'constitution']),
    hitPoints: {
      current: 37,
      max: 58,
      temporary: 5,
      calculationMode: 'manual',
      manualMaxOverride: 58,
    },
    armorClass: 20,
    isWearingShield: true,
    speed: 30,
    hitDice: '6d10',
    hitDicePools: { d10: { max: 6, used: 1 } },
    weaponProficiencies: {
      simpleWeapons: true,
      martialWeapons: true,
      specificWeapons: [],
    },
    conditionsAndDiseases: {
      activeConditions: [
        condition(
          `${ID}-cond-poisoned`,
          'Poisoned',
          'Disadvantage on attack rolls and ability checks.',
          { notes: 'Drow crossbow bolt, round 1.' }
        ),
      ],
      activeDiseases: [],
      exhaustionVariant: '2024',
    },
    damageResistances: ['poison'],
    languages: languages(ID, ['Common', 'Dwarvish']),
    toolProficiencies: tools(ID, [["Smith's tools", 'proficient']]),
    senses: [
      { id: `${ID}-sense-dark`, name: 'Darkvision', range: 120, ...STAMPS },
    ],
    daysSpent: 23,
  });
  return { ...base, ...arms(), ...gear(), ...features() };
}
