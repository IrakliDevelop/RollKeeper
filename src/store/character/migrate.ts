// Data migration for saved characters, moved out of characterStore.ts.
import type {
  CharacterState,
  Weapon,
  WeaponDamage,
  DamageType,
} from '@/types/character';
import { DEFAULT_CHARACTER_STATE, COMMON_CLASSES } from '@/utils/constants';
import { calculateSpellSlots, calculatePactMagic } from '@/utils/calculations';
import { detectSpellAoe } from '@/utils/spellAoeDetection';

// Utility function to generate unique IDs
export const generateId = () =>
  Date.now().toString(36) + Math.random().toString(36).substr(2);

// Function to migrate weapon damage from old format to new array format
function migrateWeaponDamage(weapon: Record<string, unknown>): Weapon {
  // If the weapon already has the new damage array format, return as-is
  if (Array.isArray(weapon.damage)) {
    return weapon as unknown as Weapon;
  }

  // If the weapon has the old damage object format, convert it
  const damage = weapon.damage as Record<string, unknown>;
  if (
    damage &&
    typeof damage === 'object' &&
    typeof damage.dice === 'string' &&
    typeof damage.type === 'string'
  ) {
    const newDamage: WeaponDamage = {
      dice: damage.dice,
      type: damage.type as DamageType,
      versatiledice: damage.versatiledice as string | undefined,
      label: 'Weapon Damage', // Default label for migrated weapons
    };

    return {
      ...weapon,
      damage: [newDamage],
      legacyDamage: damage, // Keep the old format for reference
    } as unknown as Weapon;
  }

  // If no damage is defined, create a default empty array
  return {
    ...weapon,
    damage: [],
  } as unknown as Weapon;
}

type CharacterRecord = Record<string, unknown>;

/** One versioned change to the saved character shape. */
export interface CharacterMigrationStep {
  /** The schema version a character has after this step. */
  to: number;
  migrate: (character: CharacterRecord) => CharacterRecord;
}

/**
 * Versioned steps, in ascending `to` order; the last `to` must equal
 * CHARACTER_SCHEMA_VERSION. A step runs once for a character whose stamped
 * version is below its `to`. A future shape change adds one step here and
 * raises CHARACTER_SCHEMA_VERSION.
 *
 * 0 → 1 only introduces the stamp. Every repair written before versions
 * existed stays in normaliseCharacter, which runs on every load, because
 * none of them can be shown to fix data only once: partial imports, sync
 * payloads, other tabs and older builds can hand a stamped character any of
 * the gaps they repair.
 */
export const CHARACTER_MIGRATION_STEPS: readonly CharacterMigrationStep[] = [
  { to: 1, migrate: character => character },
];

/** The stamped schema version; missing or not a finite number reads as 0. */
function readSchemaVersion(character: CharacterRecord): number {
  const version = character.schemaVersion;
  return typeof version === 'number' && Number.isFinite(version) ? version : 0;
}

/**
 * Runs `steps` above the character's stamped version, then the every-load
 * normalisation, then stamps the version: the last step's `to`, or the
 * character's own version when that is higher (a save from a newer build is
 * loaded as it is and never stamped lower).
 */
export function migrateCharacterDataWithSteps(
  character: unknown,
  steps: readonly CharacterMigrationStep[]
): CharacterState {
  const targetVersion = steps[steps.length - 1]?.to ?? 0;
  // Type guard to check if character is an object
  if (!character || typeof character !== 'object') {
    return {
      ...DEFAULT_CHARACTER_STATE,
      id: generateId(),
      schemaVersion: targetVersion,
    };
  }

  const fromVersion = readSchemaVersion(character as CharacterRecord);
  let migrated = structuredClone(character) as CharacterRecord;
  for (const step of steps) {
    if (step.to > fromVersion) migrated = step.migrate(migrated);
  }
  const result = normaliseCharacter(migrated);
  result.schemaVersion = Math.max(fromVersion, targetVersion);
  return result;
}

/** Migrates a saved character of any age to the current shape. Runs on
 * every load. */
export function migrateCharacterData(character: unknown): CharacterState {
  return migrateCharacterDataWithSteps(character, CHARACTER_MIGRATION_STEPS);
}

/**
 * Load-time repairs from before schema versions, unchanged: guesses the
 * save's age from its shape and fills or fixes what is missing. Runs on
 * every load, after the versioned steps. `characterObj` is already a copy.
 */
function normaliseCharacter(characterObj: CharacterRecord): CharacterState {
  // If it's already a new character with class object, return as-is
  if (characterObj.class && typeof characterObj.class === 'object') {
    const result = characterObj as unknown as CharacterState;
    // Ensure spellSlots exist
    if (!result.spellSlots) {
      result.spellSlots = DEFAULT_CHARACTER_STATE.spellSlots;
    }
    // Ensure revision exists (pre-revision saves)
    if (typeof result.revision !== 'number') {
      result.revision = 0;
    }
    // Ensure features and traits are arrays
    if (!Array.isArray(result.features)) {
      result.features = DEFAULT_CHARACTER_STATE.features;
    }
    if (!Array.isArray(result.traits)) {
      result.traits = DEFAULT_CHARACTER_STATE.traits;
    }
    if (!Array.isArray(result.notes)) {
      result.notes = DEFAULT_CHARACTER_STATE.notes;
    }
    // Ensure characterBackground exists
    if (
      !result.characterBackground ||
      typeof result.characterBackground !== 'object' ||
      !('backstory' in result.characterBackground)
    ) {
      result.characterBackground = DEFAULT_CHARACTER_STATE.characterBackground;
    }
    // Ensure weapons array exists
    if (!Array.isArray(result.weapons)) {
      result.weapons = DEFAULT_CHARACTER_STATE.weapons;
    }
    // Ensure weapon proficiencies exist
    if (
      !result.weaponProficiencies ||
      typeof result.weaponProficiencies !== 'object'
    ) {
      result.weaponProficiencies = DEFAULT_CHARACTER_STATE.weaponProficiencies;
    }
    // Ensure spells array exists
    if (!Array.isArray(result.spells)) {
      result.spells = DEFAULT_CHARACTER_STATE.spells;
    }
    // Back-fill AoE template metadata for spells saved before the aoe field
    // existed. undefined = never detected → run detection once; null or a
    // value = already decided (by detection or the user) → never touch.
    for (const spell of result.spells) {
      if (spell.aoe === undefined) {
        spell.aoe = detectSpellAoe(spell.description, spell.range);
      }
    }
    // Ensure spellcasting stats exist
    if (
      !result.spellcastingStats ||
      typeof result.spellcastingStats !== 'object'
    ) {
      result.spellcastingStats = DEFAULT_CHARACTER_STATE.spellcastingStats;
    }
    // Ensure class has hitDie
    if (
      result.class &&
      typeof result.class === 'object' &&
      !('hitDie' in result.class)
    ) {
      (result.class as Record<string, unknown>).hitDie = 8; // Default to d8
    }
    // Ensure hitPoints has new properties
    if (result.hitPoints && typeof result.hitPoints === 'object') {
      if (!('calculationMode' in result.hitPoints)) {
        (result.hitPoints as Record<string, unknown>).calculationMode = 'auto';
      }
    }
    // Ensure reaction tracking exists
    if (!result.reaction || typeof result.reaction !== 'object') {
      result.reaction = DEFAULT_CHARACTER_STATE.reaction;
    }
    // Ensure heroic inspiration exists
    if (
      !result.heroicInspiration ||
      typeof result.heroicInspiration !== 'object'
    ) {
      // Copy, so the clamp below never mutates the shared default object.
      result.heroicInspiration = {
        ...DEFAULT_CHARACTER_STATE.heroicInspiration,
      };
    }
    // House-rule: stackable inspiration defaults to off (classic rules).
    if (typeof result.stackableInspiration !== 'boolean') {
      result.stackableInspiration = false;
    }
    // Clamping here (rather than in loadCharacterState) also covers the
    // persist-rehydration path, which never goes through loadCharacterState.
    if (
      !result.stackableInspiration &&
      typeof result.heroicInspiration?.count === 'number'
    ) {
      result.heroicInspiration.count = Math.min(
        result.heroicInspiration.count,
        1
      );
    }
    // Ensure classResources exists; migrate legacy bardicInspiration into it
    if (!result.classResources || typeof result.classResources !== 'object') {
      result.classResources = {};
    }
    const legacyBardic = (
      result as { bardicInspiration?: { usesExpended?: number } }
    ).bardicInspiration;
    if (
      legacyBardic &&
      typeof legacyBardic.usesExpended === 'number' &&
      result.classResources['bardic-inspiration'] === undefined
    ) {
      result.classResources['bardic-inspiration'] = {
        usesExpended: legacyBardic.usesExpended,
      };
    }
    delete (result as { bardicInspiration?: unknown }).bardicInspiration;
    // Ensure temporary AC field exists
    if (typeof result.tempArmorClass !== 'number') {
      result.tempArmorClass = DEFAULT_CHARACTER_STATE.tempArmorClass;
    }
    if (typeof result.isTempACActive !== 'boolean') {
      result.isTempACActive = result.tempArmorClass > 0;
    }
    // Ensure shield status exists
    if (typeof result.isWearingShield !== 'boolean') {
      result.isWearingShield = DEFAULT_CHARACTER_STATE.isWearingShield;
    }
    // Ensure shield bonus exists
    if (typeof result.shieldBonus !== 'number') {
      result.shieldBonus = DEFAULT_CHARACTER_STATE.shieldBonus;
    }
    // Ensure magic items exist
    if (!Array.isArray(result.magicItems)) {
      result.magicItems = DEFAULT_CHARACTER_STATE.magicItems;
    }
    // Ensure attunement slots exist
    if (!result.attunementSlots || typeof result.attunementSlots !== 'object') {
      result.attunementSlots = DEFAULT_CHARACTER_STATE.attunementSlots;
    }
    // Ensure armor items exist
    if (!Array.isArray(result.armorItems)) {
      result.armorItems = DEFAULT_CHARACTER_STATE.armorItems;
    }
    // Ensure inventory items exist
    if (!Array.isArray(result.inventoryItems)) {
      result.inventoryItems = DEFAULT_CHARACTER_STATE.inventoryItems;
    }
    // Ensure currency exists
    if (!result.currency || typeof result.currency !== 'object') {
      result.currency = DEFAULT_CHARACTER_STATE.currency;
    }
    // Ensure spellbook exists
    if (!result.spellbook || typeof result.spellbook !== 'object') {
      result.spellbook = DEFAULT_CHARACTER_STATE.spellbook;
    }
    // Ensure concentration tracking exists
    if (!result.concentration || typeof result.concentration !== 'object') {
      result.concentration = DEFAULT_CHARACTER_STATE.concentration;
    }
    // Ensure conditions and diseases tracking exists
    if (
      !result.conditionsAndDiseases ||
      typeof result.conditionsAndDiseases !== 'object'
    ) {
      result.conditionsAndDiseases =
        DEFAULT_CHARACTER_STATE.conditionsAndDiseases;
    }
    // Ensure daysSpent tracking exists
    if (typeof result.daysSpent !== 'number') {
      result.daysSpent = DEFAULT_CHARACTER_STATE.daysSpent;
    }
    // Ensure summons array exists
    if (!Array.isArray(result.summons)) {
      result.summons = [];
    }
    if (!Array.isArray(result.favoriteFeatureIds)) {
      result.favoriteFeatureIds = [];
    }
    if (
      result.sheetFavorites !== undefined &&
      !Array.isArray(result.sheetFavorites)
    ) {
      delete result.sheetFavorites;
    }
    // Ensure defenses arrays exist
    if (!Array.isArray(result.damageImmunities)) {
      result.damageImmunities = [];
    }
    if (!Array.isArray(result.damageResistances)) {
      result.damageResistances = [];
    }
    if (!Array.isArray(result.conditionImmunities)) {
      result.conditionImmunities = [];
    }
    // Ensure senses array exists
    if (!Array.isArray(result.senses)) {
      result.senses = [];
    }
    // Ensure temporary buffs array exists
    if (!Array.isArray(result.temporaryBuffs)) {
      result.temporaryBuffs = [];
    }
    return result;
  }

  // Migrate old character with string class to new format
  const migratedCharacter: CharacterState = {
    id: generateId(),
    ...DEFAULT_CHARACTER_STATE,
    ...(characterObj as Partial<CharacterState>),
    class: {
      name:
        characterObj.class && typeof characterObj.class === 'string'
          ? characterObj.class
          : '',
      isCustom: false,
      spellcaster: 'none' as const,
      hitDie: 8, // Default to d8
    },
    spellSlots: DEFAULT_CHARACTER_STATE.spellSlots,
    pactMagic: undefined,
    features: Array.isArray(characterObj.features)
      ? characterObj.features
      : DEFAULT_CHARACTER_STATE.features,
    traits: Array.isArray(characterObj.traits)
      ? characterObj.traits
      : DEFAULT_CHARACTER_STATE.traits,
    characterBackground:
      characterObj.characterBackground &&
      typeof characterObj.characterBackground === 'object' &&
      'backstory' in characterObj.characterBackground
        ? (characterObj.characterBackground as CharacterState['characterBackground'])
        : DEFAULT_CHARACTER_STATE.characterBackground,
    weapons: Array.isArray(characterObj.weapons)
      ? (characterObj.weapons as Record<string, unknown>[]).map(
          migrateWeaponDamage
        )
      : DEFAULT_CHARACTER_STATE.weapons,
    weaponProficiencies:
      characterObj.weaponProficiencies &&
      typeof characterObj.weaponProficiencies === 'object'
        ? (characterObj.weaponProficiencies as CharacterState['weaponProficiencies'])
        : DEFAULT_CHARACTER_STATE.weaponProficiencies,
    jackOfAllTrades:
      characterObj.jackOfAllTrades &&
      typeof characterObj.jackOfAllTrades === 'boolean'
        ? characterObj.jackOfAllTrades
        : DEFAULT_CHARACTER_STATE.jackOfAllTrades,
  };

  // Try to detect spellcaster type from class name
  if (characterObj.class && typeof characterObj.class === 'string') {
    const className = characterObj.class;
    const matchingClass = COMMON_CLASSES.find(
      c => c.name.toLowerCase() === className.toLowerCase()
    );
    if (matchingClass) {
      migratedCharacter.class = {
        name: matchingClass.name,
        isCustom: false,
        spellcaster: matchingClass.spellcaster,
        hitDie: matchingClass.hitDie,
      };

      // Calculate initial spell slots
      const level =
        characterObj.level && typeof characterObj.level === 'number'
          ? characterObj.level
          : 1;
      migratedCharacter.spellSlots = calculateSpellSlots(
        migratedCharacter.class,
        level
      );

      // Add pact magic for warlocks
      if (matchingClass.spellcaster === 'warlock') {
        migratedCharacter.pactMagic = calculatePactMagic(level);
      }
    } else {
      // Unknown class, mark as custom
      migratedCharacter.class = {
        name: typeof characterObj.class === 'string' ? characterObj.class : '',
        isCustom: true,
        spellcaster: 'none',
        hitDie: 8, // Default to d8 for custom classes
      };
    }
  }

  return migratedCharacter;
}
