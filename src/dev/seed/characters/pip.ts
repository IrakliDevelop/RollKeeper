import { SEED_CHARACTER_IDS } from '../constants';
import {
  armor,
  baseCharacter,
  feature,
  inventoryItem,
  languages,
  note,
  savesWith,
  skillsWith,
  tools,
  weapon,
} from '../characterParts';
import type { CharacterState } from '@/types/character';

const ID = SEED_CHARACTER_IDS.novice;

function gear(): Pick<
  CharacterState,
  'weapons' | 'armorItems' | 'inventoryItems' | 'currency'
> {
  return {
    weapons: [
      weapon(`${ID}-weapon-shortsword`, 'Shortsword', {
        category: 'martial',
        weaponType: ['melee', 'finesse', 'light'],
        damage: [{ dice: '1d6', type: 'piercing' }],
        properties: ['Finesse', 'Light', 'Vex'],
        weight: 2,
        value: 1000,
      }),
      weapon(`${ID}-weapon-shortbow`, 'Shortbow', {
        category: 'simple',
        weaponType: ['ranged', 'ammunition'],
        damage: [{ dice: '1d6', type: 'piercing' }],
        properties: ['Ammunition (80/320)', 'Two-handed', 'Vex'],
        range: { normal: 80, long: 320 },
        weight: 2,
        value: 2500,
      }),
    ],
    armorItems: [
      armor(`${ID}-armor-leather`, 'Leather armor', {
        category: 'light',
        type: 'leather',
        baseAC: 11,
        stealthDisadvantage: false,
        enhancementBonus: 0,
        isEquipped: true,
        weight: 10,
        value: 1000,
      }),
    ],
    inventoryItems: [
      inventoryItem(`${ID}-item-tools`, "Thieves' tools", {
        category: 'tool',
        weight: 1,
        value: 2500,
      }),
      inventoryItem(`${ID}-item-caltrops`, 'Caltrops (bag of 20)', {
        category: 'consumable',
        weight: 2,
        value: 100,
      }),
      inventoryItem(`${ID}-item-ball-bearings`, 'Ball bearings (bag)', {
        category: 'consumable',
        weight: 2,
        value: 100,
      }),
      inventoryItem(`${ID}-item-key`, 'Bent brass key', {
        category: 'treasure',
        description: 'Taken from the reed witch. Opens something small.',
        location: 'Boot',
      }),
    ],
    currency: { copper: 23, silver: 4, electrum: 0, gold: 12, platinum: 0 },
  };
}

export function buildPip(): CharacterState {
  const base = baseCharacter(ID, {
    name: 'Pip Tallow',
    playerName: 'Seed player D',
    race: 'Halfling',
    class: { name: 'Rogue', isCustom: false, spellcaster: 'none', hitDie: 8 },
    level: 2,
    experience: 450,
    background: 'Urchin',
    alignment: 'Chaotic Good',
    abilities: {
      strength: 10,
      dexterity: 17,
      constitution: 12,
      intelligence: 12,
      wisdom: 13,
      charisma: 14,
    },
    skills: skillsWith(
      ['acrobatics', 'perception', 'deception'],
      ['stealth', 'sleightOfHand']
    ),
    savingThrows: savesWith(['dexterity', 'intelligence']),
    hitPoints: {
      current: 9,
      max: 15,
      temporary: 0,
      calculationMode: 'manual',
      manualMaxOverride: 15,
    },
    armorClass: 14,
    speed: 30,
    hitDice: '2d8',
    hitDicePools: { d8: { max: 2, used: 1 } },
    heroicInspiration: { count: 2 },
    stackableInspiration: true,
    toolProficiencies: tools(ID, [["Thieves' tools", 'expertise']]),
    languages: languages(ID, ['Common', 'Halfling', "Thieves' Cant"]),
    extendedFeatures: [
      feature(`${ID}-feat-sneak`, 'Sneak Attack (1d6)', {
        sourceType: 'class',
        sourceDetail: 'Rogue 1',
        description:
          'Once per turn, +1d6 damage with advantage or an ally next to the target.',
        displayOrder: 0,
      }),
      feature(`${ID}-feat-cunning`, 'Cunning Action', {
        sourceType: 'class',
        sourceDetail: 'Rogue 2',
        description: 'Bonus action: Dash, Disengage or Hide.',
        displayOrder: 1,
      }),
      feature(`${ID}-feat-luck`, 'Luck', {
        sourceType: 'race',
        sourceDetail: 'Halfling',
        description: 'Reroll a 1 on a d20 test.',
        displayOrder: 0,
      }),
    ],
    notes: [
      note(
        `${ID}-note-1`,
        'Things I took',
        '<ul><li>Brass key (reed witch)</li><li>Two copper buttons (ferryman)</li></ul>'
      ),
    ],
    daysSpent: 9,
  });
  return { ...base, ...gear() };
}
