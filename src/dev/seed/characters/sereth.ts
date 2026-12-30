import {
  calculateCharacterHitDicePools,
  calculateMulticlassSpellSlots,
} from '@/utils/calculations';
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
  spendSlots,
  STAMPS,
  weapon,
} from '../characterParts';
import { seedSpell, type SeedSources } from '../sources';
import type { CharacterState, MulticlassInfo } from '@/types/character';

const ID = SEED_CHARACTER_IDS.caster;

const CLASSES: MulticlassInfo[] = [
  {
    className: 'Wizard',
    level: 5,
    isCustom: false,
    spellcaster: 'full',
    hitDie: 6,
    subclass: 'Evoker',
    classSource: 'XPHB',
  },
  {
    className: 'Cleric',
    level: 1,
    isCustom: false,
    spellcaster: 'full',
    hitDie: 8,
    subclass: 'Life Domain',
    classSource: 'XPHB',
  },
];

function spells(sources: SeedSources) {
  const s = (key: string, name: string, opts = {}) =>
    seedSpell(sources, `${ID}-spell-${key}`, name, opts);
  return [
    s('fire-bolt', 'Fire Bolt'),
    s('mage-hand', 'Mage Hand'),
    s('sacred-flame', 'Sacred Flame', { castingSource: 'Cleric' }),
    s('guidance', 'Guidance', { castingSource: 'Cleric' }),
    s('shield', 'Shield', { prepared: true }),
    s('magic-missile', 'Magic Missile', { prepared: true }),
    s('detect-magic', 'Detect Magic', { prepared: true }),
    s('bless', 'Bless', { alwaysPrepared: true, castingSource: 'Life Domain' }),
    s('cure-wounds', 'Cure Wounds', {
      alwaysPrepared: true,
      castingSource: 'Life Domain',
    }),
    s('misty-step', 'Misty Step', { prepared: true }),
    s('hold-person', 'Hold Person', { prepared: true }),
    s('fireball', 'Fireball', { prepared: true }),
    s('counterspell', 'Counterspell', { prepared: true }),
    s('lightning-bolt', 'Lightning Bolt'),
  ];
}

function equipment(): Pick<
  CharacterState,
  'weapons' | 'magicItems' | 'inventoryItems' | 'currency' | 'attunementSlots'
> {
  return {
    weapons: [
      weapon(`${ID}-weapon-staff`, 'Quarterstaff', {
        category: 'simple',
        weaponType: ['melee', 'versatile'],
        damage: [{ dice: '1d6', type: 'bludgeoning', versatiledice: '1d8' }],
        properties: ['Versatile (1d8)'],
        weight: 4,
        value: 20,
      }),
    ],
    magicItems: [
      magicItem(`${ID}-magic-wand`, 'Wand of Magic Missiles', {
        category: 'wand',
        rarity: 'uncommon',
        description:
          'Spend 1 or more charges to cast Magic Missile; each extra charge raises the slot level by 1.',
        charges: [
          {
            id: `${ID}-magic-wand-charges`,
            name: 'Cast Magic Missile',
            maxCharges: 7,
            usedCharges: 3,
            restType: 'dawn',
          },
        ],
      }),
    ],
    inventoryItems: [
      inventoryItem(`${ID}-item-spellbook`, 'Spellbook', {
        category: 'tool',
        weight: 3,
        value: 5000,
      }),
      inventoryItem(`${ID}-item-pouch`, 'Component pouch', {
        category: 'tool',
        weight: 2,
        value: 2500,
      }),
      inventoryItem(`${ID}-item-ink`, 'Ink and quill', {
        category: 'misc',
        quantity: 2,
        value: 1000,
      }),
      inventoryItem(`${ID}-item-symbol`, 'Holy symbol of Lathander', {
        category: 'tool',
        location: 'Worn',
        value: 500,
      }),
    ],
    currency: { copper: 12, silver: 30, electrum: 0, gold: 46, platinum: 1 },
    attunementSlots: { used: 0, max: 3 },
  };
}

function features(): Pick<
  CharacterState,
  'extendedFeatures' | 'classResources' | 'notes' | 'characterBackground'
> {
  return {
    extendedFeatures: [
      feature(`${ID}-feat-sculpt`, 'Sculpt Spells', {
        sourceType: 'class',
        sourceDetail: 'Wizard 3 (Evoker)',
        description:
          "Choose creatures in an evocation spell's area; they succeed on the save and take no damage.",
        displayOrder: 0,
      }),
      feature(`${ID}-feat-disciple`, 'Disciple of Life', {
        sourceType: 'class',
        sourceDetail: 'Cleric 1 (Life Domain)',
        description:
          'Healing spells of 1st level or higher restore 2 + the slot level extra hit points.',
        displayOrder: 1,
      }),
      feature(`${ID}-feat-ancestry`, 'Fey Ancestry', {
        sourceType: 'race',
        sourceDetail: 'Elf',
        description: 'Advantage on saves against being charmed.',
        displayOrder: 0,
      }),
      feature(`${ID}-feat-lucky`, 'Lucky', {
        sourceType: 'feat',
        description: 'Spend a luck point to gain advantage on a d20 test.',
        maxUses: 3,
        usedUses: 1,
        restType: 'long',
        displayOrder: 0,
      }),
    ],
    classResources: {
      'arcane-recovery': { usesExpended: 1 },
      'channel-divinity-cleric': { usesExpended: 0 },
    },
    notes: [
      note(
        `${ID}-note-1`,
        'Session 4',
        '<p>The ferryman owes us a crossing. The reed witch wants the brass key back before the new moon.</p>',
        0
      ),
      note(
        `${ID}-note-2`,
        'Spell research',
        '<p>Copy <strong>Lightning Bolt</strong> from the drowned tower scroll (2 hours, 50 gp).</p>',
        1
      ),
    ],
    characterBackground: {
      backstory:
        '<p>Apprenticed to a lighthouse keeper who studied storms, Sereth left after the light went dark.</p>',
      personality: '<p>Takes notes on everything, including insults.</p>',
      ideals: '<p>Knowledge kept hidden is knowledge wasted.</p>',
      bonds: "<p>The keeper's logbook, half burned.</p>",
      flaws: '<p>Cannot leave a locked door alone.</p>',
    },
  };
}

export function buildSereth(sources: SeedSources): CharacterState {
  const base = baseCharacter(ID, {
    name: 'Sereth Vael',
    playerName: 'Seed player A',
    race: 'Elf',
    classes: CLASSES,
    totalLevel: 6,
    class: { name: 'Wizard', isCustom: false, spellcaster: 'full', hitDie: 6 },
    level: 6,
    experience: 14500,
    background: 'Sage',
    alignment: 'Neutral Good',
    abilities: {
      strength: 8,
      dexterity: 14,
      constitution: 14,
      intelligence: 18,
      wisdom: 13,
      charisma: 10,
    },
    skills: skillsWith(['arcana', 'history', 'investigation', 'insight']),
    savingThrows: savesWith(['intelligence', 'wisdom']),
    hitPoints: {
      current: 24,
      max: 39,
      temporary: 0,
      calculationMode: 'manual',
      manualMaxOverride: 39,
    },
    armorClass: 12,
    speed: 30,
    hitDice: '5d6+1d8',
    spellSlots: spendSlots(calculateMulticlassSpellSlots(CLASSES), {
      1: 2,
      2: 1,
      3: 1,
    }),
    spellcastingStats: {
      spellcastingAbility: 'intelligence',
      isAbilityOverridden: false,
    },
    concentration: {
      isConcentrating: true,
      spellName: 'Hold Person',
      spellId: `${ID}-spell-hold-person`,
      castAt: 2,
      startedAt: SEED_EPOCH_ISO,
    },
    heroicInspiration: { count: 1 },
    languages: languages(ID, ['Common', 'Elvish', 'Draconic', 'Celestial']),
    senses: [
      { id: `${ID}-sense-dark`, name: 'Darkvision', range: 60, ...STAMPS },
    ],
    daysSpent: 23,
  });
  const character: CharacterState = {
    ...base,
    spells: spells(sources),
    ...equipment(),
    ...features(),
  };
  character.hitDicePools = calculateCharacterHitDicePools(character);
  character.hitDicePools.d6.used = 2;
  return character;
}
