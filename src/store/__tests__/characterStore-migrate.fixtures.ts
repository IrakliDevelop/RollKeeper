/**
 * Legacy character saves for the `migrateCharacterData` characterization
 * test (characterStore-migrate.characterization.test.ts).
 *
 * Each fixture is a factory returning a fresh plain JSON-like object, the way
 * a save comes back out of `JSON.parse`. Shapes are taken from the git
 * history of `src/types/character.ts`; fixtures that combine fields which
 * never co-existed in one historical save are marked SYNTHETIC — they exist
 * only to reach a migration branch no real save reaches.
 */
import { makeCharacter } from '@/utils/__tests__/test-utils';

type Json = Record<string, unknown>;

const SKILL_NAMES = [
  'acrobatics',
  'animalHandling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleightOfHand',
  'stealth',
  'survival',
] as const;

function skills(proficient: readonly string[] = []): Json {
  return Object.fromEntries(
    SKILL_NAMES.map(name => [
      name,
      { proficient: proficient.includes(name), expertise: false },
    ])
  );
}

function savingThrows(proficient: readonly string[] = []): Json {
  return Object.fromEntries(
    [
      'strength',
      'dexterity',
      'constitution',
      'intelligence',
      'wisdom',
      'charisma',
    ].map(name => [name, { proficient: proficient.includes(name) }])
  );
}

function spellSlots(used: Record<number, number> = {}): Json {
  return Object.fromEntries(
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map(level => [
      level,
      { max: 0, used: used[level] ?? 0 },
    ])
  );
}

const FIREBALL_DESC =
  'Each creature in a 20-foot-radius sphere centered on that point must make a Dexterity saving throw.';
const CURE_WOUNDS_DESC =
  'A creature you touch regains a number of hit points equal to 1d8 + your spellcasting ability modifier.';

function spell(overrides: Json): Json {
  return {
    id: `spell-${String(overrides.name).toLowerCase().replace(/\s+/g, '-')}`,
    name: 'Unnamed',
    level: 1,
    school: 'Evocation',
    castingTime: '1 action',
    range: '150 feet',
    components: { verbal: true, somatic: true, material: false },
    duration: 'Instantaneous',
    description: '',
    createdAt: '2025-03-01T10:00:00.000Z',
    updatedAt: '2025-03-01T10:00:00.000Z',
    ...overrides,
  };
}

/** Almost nothing: a string-class save (initial-commit era) holding only a
 * name and a lowercase class. */
export function ancientMinimal(): Json {
  return { name: 'Old Pact', class: 'warlock' };
}

/** The full `CharacterState` of the initial commit (72b5eece): string class,
 * numeric initiative, three-field hit points, no id, no spells/features. */
export function ancientInitialCommit(): Json {
  return {
    name: 'Ilsa Brightwater',
    race: 'High Elf',
    class: 'Wizard',
    level: 3,
    experience: 900,
    background: 'Sage',
    alignment: 'Neutral Good',
    playerName: 'Nino',
    abilities: {
      strength: 8,
      dexterity: 14,
      constitution: 13,
      intelligence: 17,
      wisdom: 12,
      charisma: 10,
    },
    skills: skills(['arcana', 'history']),
    hitPoints: { current: 14, max: 17, temporary: 0 },
    armorClass: 12,
    initiative: 2,
    speed: 30,
    hitDice: '3d6',
    savingThrows: savingThrows(['intelligence', 'wisdom']),
  };
}

/** SYNTHETIC: string class unknown to COMMON_CLASSES, carrying every field the
 * string-class branch special-cases (features, traits, characterBackground,
 * weapons in all three damage shapes, weaponProficiencies, jackOfAllTrades).
 * Those fields arrived after the class became an object, so no real save has
 * both; this mirrors the existing persistence test that does the same. */
export function ancientCustomClassSynthetic(): Json {
  return {
    id: 'ancient-custom',
    name: 'Vess',
    class: 'Mystic',
    level: 4,
    features: [
      {
        id: 'feat-1',
        title: 'Psionic Talent',
        content: '<p>Once per rest.</p>',
        category: 'feature',
        createdAt: '2024-01-02T00:00:00.000Z',
        updatedAt: '2024-01-02T00:00:00.000Z',
      },
    ],
    traits: { legacy: true },
    characterBackground: {
      backstory: '<p>Left the monastery.</p>',
      personality: '',
      ideals: '',
      bonds: '',
      flaws: '',
    },
    weapons: [
      {
        id: 'w-old',
        name: 'Longsword',
        category: 'martial',
        weaponType: ['melee'],
        damage: { dice: '1d8', type: 'slashing', versatiledice: '1d10' },
        enhancementBonus: 0,
        properties: ['versatile'],
        isEquipped: true,
        createdAt: '2024-01-02T00:00:00.000Z',
        updatedAt: '2024-01-02T00:00:00.000Z',
      },
      {
        id: 'w-new',
        name: 'Dagger',
        category: 'simple',
        weaponType: ['melee', 'thrown'],
        damage: [{ dice: '1d4', type: 'piercing', label: 'Weapon Damage' }],
        enhancementBonus: 0,
        properties: ['finesse'],
        isEquipped: false,
        createdAt: '2024-01-02T00:00:00.000Z',
        updatedAt: '2024-01-02T00:00:00.000Z',
      },
      {
        id: 'w-broken',
        name: 'Club',
        category: 'simple',
        weaponType: ['melee'],
        damage: { dice: 4 },
        enhancementBonus: 0,
        properties: [],
        isEquipped: false,
        createdAt: '2024-01-02T00:00:00.000Z',
        updatedAt: '2024-01-02T00:00:00.000Z',
      },
    ],
    weaponProficiencies: {
      simpleWeapons: true,
      martialWeapons: false,
      specificWeapons: ['Longsword'],
    },
    jackOfAllTrades: true,
  };
}

/** SYNTHETIC/malformed string-class save: known class with a non-number
 * level, and every string-branch field in a wrong type. */
export function ancientMalformedStringBranch(): Json {
  return {
    id: 'ancient-malformed',
    name: 'Brother Aldo',
    class: 'Cleric',
    level: '5',
    features: 'none',
    traits: null,
    characterBackground: 'Raised in a temple.',
    weapons: { mace: true },
    weaponProficiencies: null,
    jackOfAllTrades: 'yes',
  };
}

/** Second commit (034c6cb0) shape: class became an object but without
 * `hitDie`, still no id, hit points without `calculationMode`, spell slots
 * and optional pact magic, nothing else. */
export function earlyObjectEra(): Json {
  return {
    name: 'Corin Ash',
    race: 'Tiefling',
    class: { name: 'Warlock', isCustom: false, spellcaster: 'warlock' },
    level: 3,
    experience: 900,
    background: 'Charlatan',
    alignment: 'Chaotic Neutral',
    playerName: 'Dato',
    abilities: {
      strength: 8,
      dexterity: 14,
      constitution: 14,
      intelligence: 10,
      wisdom: 12,
      charisma: 17,
    },
    skills: skills(['deception', 'arcana']),
    hitPoints: { current: 20, max: 24, temporary: 3 },
    armorClass: 13,
    initiative: { value: 2, isOverridden: false },
    speed: 30,
    hitDice: '3d8',
    savingThrows: savingThrows(['wisdom', 'charisma']),
    spellSlots: spellSlots(),
    pactMagic: { slots: { max: 2, used: 1 }, level: 2 },
  };
}

/** Mid-era bard (around 48c99dbd, before revisions, stackable inspiration,
 * class resources and the AoE field): object class without hitDie, legacy
 * `bardicInspiration`, heroic inspiration above 1, temp AC without the
 * active flag, spells without `aoe`, a weapon still in the old object damage
 * shape, and none of the later inventory/condition/defense fields. */
export function midEraBard(): Json {
  return {
    id: 'mid-bard',
    name: 'Lirien Vale',
    race: 'Half-Elf',
    class: { name: 'Bard', isCustom: false, spellcaster: 'full' },
    level: 5,
    experience: 6500,
    background: 'Entertainer',
    alignment: 'Chaotic Good',
    playerName: 'Ana',
    abilities: {
      strength: 8,
      dexterity: 14,
      constitution: 12,
      intelligence: 10,
      wisdom: 12,
      charisma: 18,
    },
    skills: skills(['performance', 'persuasion', 'deception']),
    savingThrows: savingThrows(['dexterity', 'charisma']),
    hitPoints: { current: 30, max: 38, temporary: 0 },
    armorClass: 14,
    tempArmorClass: 2,
    initiative: { value: 2, isOverridden: false },
    reaction: { hasUsedReaction: true },
    speed: 30,
    hitDice: '5d8',
    spellSlots: spellSlots({ 1: 2, 3: 1 }),
    heroicInspiration: { count: 3, maxCount: 3 },
    bardicInspiration: { usesExpended: 2 },
    trackableTraits: [],
    extendedFeatures: [],
    features: [],
    traits: [],
    notes: [],
    characterBackground: {
      backstory: '<p>A wandering minstrel.</p>',
      personality: '',
      ideals: '',
      bonds: '',
      flaws: '',
    },
    weapons: [
      {
        id: 'rapier',
        name: 'Rapier',
        category: 'martial',
        weaponType: ['melee'],
        damage: { dice: '1d8', type: 'piercing' },
        enhancementBonus: 0,
        properties: ['finesse'],
        isEquipped: true,
        createdAt: '2025-02-01T00:00:00.000Z',
        updatedAt: '2025-02-01T00:00:00.000Z',
      },
    ],
    weaponProficiencies: {
      simpleWeapons: true,
      martialWeapons: false,
      specificWeapons: ['Rapier'],
    },
    spells: [
      spell({ name: 'Fireball', level: 3, description: FIREBALL_DESC }),
      spell({
        name: 'Cure Wounds',
        range: 'Touch',
        description: CURE_WOUNDS_DESC,
      }),
    ],
    spellcastingStats: {
      spellcastingAbility: 'charisma',
      isAbilityOverridden: false,
    },
    jackOfAllTrades: true,
  };
}

/** SYNTHETIC/malformed object-class save: hits the object-branch defaults a
 * real save only reaches through corruption (wrong types, null objects). */
export function midEraMalformed(): Json {
  return {
    id: 'mid-malformed',
    name: 'Sera',
    revision: '7',
    class: { name: 'Rogue', isCustom: false, spellcaster: 'none', hitDie: 8 },
    level: 2,
    hitPoints: null,
    features: { a: 1 },
    traits: 'brave',
    notes: null,
    characterBackground: { personality: 'Quiet' },
    weapons: null,
    weaponProficiencies: 'all',
    spells: 'none',
    spellcastingStats: null,
    reaction: false,
    heroicInspiration: null,
    stackableInspiration: 'no',
    classResources: [],
    tempArmorClass: '3',
    isWearingShield: 'yes',
    shieldBonus: '2',
    magicItems: {},
    attunementSlots: 3,
    armorItems: {},
    inventoryItems: {},
    currency: 10,
    spellbook: null,
    concentration: true,
    conditionsAndDiseases: [],
    daysSpent: '4',
    summons: {},
    favoriteFeatureIds: 'f1',
    sheetFavorites: { weapon: ['w1'] },
    damageImmunities: 'fire',
    damageResistances: null,
    conditionImmunities: {},
    senses: 'darkvision',
    temporaryBuffs: null,
  };
}

/** Object-class save that already has the newer fields set: legacy bardic
 * inspiration alongside an existing class resource, stackable inspiration
 * above 1, spells whose `aoe` was already decided, and a non-array
 * `sheetFavorites` sitting next to otherwise valid data. */
export function lateEraEdgeCases(): Json {
  const character = JSON.parse(
    JSON.stringify(
      makeCharacter({
        id: 'late-edge',
        name: 'Tamsin',
        class: {
          name: 'Bard',
          isCustom: false,
          spellcaster: 'full',
          hitDie: 8,
        },
        level: 4,
        totalLevel: 4,
        revision: 3,
        heroicInspiration: { count: 3, maxCount: 5 },
        stackableInspiration: true,
        classResources: { 'bardic-inspiration': { usesExpended: 1 } },
        tempArmorClass: 0,
        spells: [
          spell({
            name: 'Fireball',
            level: 3,
            description: FIREBALL_DESC,
            aoe: null,
          }),
          spell({
            name: 'Thunderwave',
            description: 'A wave of thunderous force.',
            aoe: { shape: 'square', sizeFeet: 15 },
          }),
        ],
      } as never)
    )
  ) as Json;
  character.bardicInspiration = { usesExpended: 3 };
  character.sheetFavorites = { weapon: ['w1'] };
  delete character.isTempACActive;
  return character;
}

/** A save in today's shape: every field the migration checks is present
 * and valid, multiclass data already exists, the revision stamps are set. */
export function currentShape(): Json {
  return JSON.parse(
    JSON.stringify(
      makeCharacter({
        id: 'current-1',
        revision: 12,
        lastMutatedAt: 1_760_000_000_000,
        lastMutatedBy: 'tab-current',
        stackableInspiration: false,
        classResources: {},
        classes: [
          {
            className: 'Fighter',
            level: 5,
            isCustom: false,
            spellcaster: 'none',
            hitDie: 10,
          },
        ],
        hitDicePools: { d10: { max: 5, used: 1 } },
        sheetFavorites: [{ kind: 'weapon', id: 'w1' }],
      } as never)
    )
  ) as Json;
}

export function emptyObject(): Json {
  return {};
}

/** Every fixture whose migrated output is snapshotted, by name. */
export const OBJECT_FIXTURES: Record<string, () => unknown> = {
  ancientMinimal,
  ancientInitialCommit,
  ancientCustomClassSynthetic,
  ancientMalformedStringBranch,
  earlyObjectEra,
  midEraBard,
  midEraMalformed,
  lateEraEdgeCases,
  currentShape,
  emptyObject,
  arrayInput: () => [],
};

/** Inputs the guard rejects outright (`!character || typeof !== 'object'`). */
export const NON_OBJECT_INPUTS: Record<string, unknown> = {
  null: null,
  undefined: undefined,
  number: 42,
  string: 'Gandalf',
  boolean: true,
};
