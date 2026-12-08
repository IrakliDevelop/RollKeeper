import { create, StateCreator } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { isBrowserCharacterCutoverParticipant } from '@/lib/indexeddb/characterCutoverSelection';
import { TAB_ID } from '@/lib/tabIdentity';
import {
  armCanonicalPersistence,
  capAppliedTransferIds,
  createPerCharacterStorage,
  mergeAppliedTransferIds,
  mergeWatermarks,
  type IntentWatermark,
} from '@/lib/characterCanonicalStorage';
import { getApplyingIntent } from '@/store/characterIntentContext';
import {
  CharacterState,
  SaveStatus,
  CharacterExport,
  ClassInfo,
  SpellSlots,
  RichTextContent,
  CharacterBackground,
  Weapon,
  TrackableTrait,
  ExtendedFeature,
  HeroicInspiration,
  MagicItem,
  ArmorItem,
  InventoryItem,
  ActiveCondition,
  ActiveDisease,
  ExhaustionVariant,
  WeaponDamage,
  DamageType,
  ToolProficiency,
  Language,
  AbilityName,
  TemporaryBuff,
  SheetFavoriteKind,
} from '@/types/character';
import type { DmXpAward } from '@/types/sharedState';
import { ProcessedSpell } from '@/types/spells';
import {
  DEFAULT_CHARACTER_STATE,
  STORAGE_KEY,
  APP_VERSION,
  COMMON_CLASSES,
} from '@/utils/constants';
import {
  calculateSpellSlots,
  calculatePactMagic,
  calculateCharacterSpellSlots,
  calculateCharacterPactMagic,
  getCharacterTotalLevel,
  hasSpellcasting,
  updateSpellSlotsPreservingUsed,
  calculateModifier,
  getXPForLevel,
  calculateTraitMaxUses,
  calculateWeaponChargeMax,
  calculateMagicItemChargeMax,
} from '@/utils/calculations';
import { migrateToMulticlass, calculateHitDicePools } from '@/utils/multiclass';
import {
  getDeathSavesAfterDamage,
  applyDamage,
  applyHealing,
  addTemporaryHP,
  makeDeathSave,
  resetDeathSaves,
  calculateMaxHP,
  getClassHitDie,
} from '@/utils/hpCalculations';
import { detectSpellAoe } from '@/utils/spellAoeDetection';
import { getActiveClassResources } from '@/utils/classResources';
import { isConditionIconName } from '@/utils/conditionIconRegistry';
import { resolveSheetFavorites } from '@/utils/sheetFavorites';
import { isApplyingExternal, withExternalApply } from '@/lib/characterRevision';
import { initCrossTabCharacterSync } from '@/lib/crossTabCharacterSync';
import { exposeStoreForE2E } from '@/lib/e2eStoreHandles';
import { CHARACTER_ACTION_CLASSIFICATION } from '@/store/characterActionClassification';
import {
  canPayInventoryCost,
  planDmXpAward,
} from '@/store/characterActionResults';
import { withIntentContext } from '@/store/characterIntentContext';
import {
  CharacterIntentBus,
  type CharacterIntent,
} from '@/lib/characterIntentBus';
import { characterWriterLock } from '@/lib/characterWriterLock';
import { readCharacterEnvelope } from '@/lib/characterCanonicalStorage';
import { isStrictlyFresher } from '@/lib/characterFreshness';

function reorderEquipmentById<T extends { id: string; updatedAt?: string }>(
  items: T[],
  sourceId: string,
  destinationId: string
): T[] | null {
  if (sourceId === destinationId) return null;
  const sourceIndex = items.findIndex(item => item.id === sourceId);
  const destinationIndex = items.findIndex(item => item.id === destinationId);
  if (sourceIndex < 0 || destinationIndex < 0) return null;

  const reordered = [...items];
  const [moved] = reordered.splice(sourceIndex, 1);
  reordered.splice(destinationIndex, 0, moved);
  const updatedAt = new Date().toISOString();
  return reordered.map(item => ({ ...item, updatedAt }));
}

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

// Migration function to handle old character data
function migrateCharacterData(character: unknown): CharacterState {
  // Type guard to check if character is an object
  if (!character || typeof character !== 'object') {
    return {
      ...DEFAULT_CHARACTER_STATE,
      id: generateId(),
    };
  }

  const characterObj = structuredClone(character) as Record<string, unknown>;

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

interface CharacterStore {
  // Character data
  character: CharacterState;

  // UI state
  saveStatus: SaveStatus;
  lastSaved: Date | string | null; // Can be string when rehydrated from localStorage
  hasUnsavedChanges: boolean;
  hasHydrated: boolean;
  /** Highest contiguously applied intent seq per sender tab — persisted
   * atomically with the character so failover dedup survives leader death. */
  intentWatermarks: Record<string, IntentWatermark>;
  /** Watermark advance for intents whose action never called set. */
  noteIntentApplied: (tabId: string, seq: number) => void;
  /** Ids of item transfers already merged into inventory, oldest first —
   * persisted alongside the character so a failed/never-sent
   * `acknowledgeTransfers()` DELETE can't cause the transfer to re-apply on
   * the next mount. Capped at `APPLIED_TRANSFER_IDS_MAX`, FIFO eviction. */
  appliedTransferIds: string[];
  /** Records a transfer id as applied. Idempotent — recording an id already
   * present is a no-op (order-preserving, does not re-bump it to "newest").
   * Classified CANONICAL (see characterActionClassification.ts) so a
   * follower tab's call is forwarded to and persisted by the leader,
   * rather than silently dropped by the leader-only persistence gate. */
  recordAppliedTransfer: (transferId: string) => void;
  /** Removes a transfer id from the ledger once its specific
   * `acknowledgeTransfers(id)` call has actually succeeded — it will never
   * reappear in the live transfer queue, so there's nothing left to dedupe
   * against and no reason to keep spending ledger capacity on it. Same
   * CANONICAL classification and rationale as `recordAppliedTransfer`. A
   * no-op if the id is already absent. */
  clearAppliedTransfer: (transferId: string) => void;
  showDeathAnimation: boolean;
  showLevelUpAnimation: boolean;
  levelUpAnimationLevel: number;

  // Actions
  updateCharacter: (updates: Partial<CharacterState>) => void;
  loadCharacterState: (characterState: CharacterState) => void;
  updateAbilityScore: (
    ability: keyof CharacterState['abilities'],
    value: number
  ) => void;
  updateSkillProficiency: (
    skill: keyof CharacterState['skills'],
    proficient: boolean
  ) => void;
  updateSkillExpertise: (
    skill: keyof CharacterState['skills'],
    expertise: boolean
  ) => void;
  toggleSkillBonusAbility: (
    skill: keyof CharacterState['skills'],
    ability: AbilityName
  ) => void;
  updateSavingThrowProficiency: (
    ability: keyof CharacterState['savingThrows'],
    proficient: boolean
  ) => void;
  setCurrentHitPoints: (value: number) => void;
  updateHitPoints: (updates: Partial<CharacterState['hitPoints']>) => void;
  updateInitiative: (value: number, isOverride: boolean) => void;
  resetInitiativeToDefault: () => void;

  // Reaction management
  toggleReaction: () => void;
  resetReaction: () => void;

  // Class Features
  toggleJackOfAllTrades: () => void;

  // Heroic inspiration management
  updateHeroicInspiration: (updates: Partial<HeroicInspiration>) => void;
  addHeroicInspiration: (amount?: number) => void;
  useHeroicInspiration: () => void;
  resetHeroicInspiration: () => void;
  setStackableInspiration: (enabled: boolean) => void;

  // Generic class resource management
  useClassResource: (id: string, amount?: number) => void;
  restoreClassResource: (id: string, amount?: number) => void;
  resetClassResource: (id: string) => void;
  backfillCantripScaling: (
    entries: Array<{ spellId: string; scaling: Record<number, string> }>
  ) => void;

  // Armor Class management
  updateTempArmorClass: (tempAC: number) => void;
  toggleTempAC: () => void;
  toggleShield: () => void;
  /** Idempotent target-state forms — forwarded-intent safe. */
  setShieldEquipped: (equipped: boolean) => void;
  setTempACActive: (active: boolean) => void;
  resetTempArmorClass: () => void;
  updateShieldBonus: (bonus: number) => void;

  // HP management actions
  applyDamageToCharacter: (damage: number) => void;
  applyHealingToCharacter: (healing: number) => void;
  addTemporaryHPToCharacter: (tempHP: number) => void;
  makeDeathSavingThrow: (isSuccess: boolean, isCritical?: boolean) => void;
  resetDeathSavingThrows: () => void;
  toggleHPCalculationMode: () => void;
  recalculateMaxHP: () => void;
  clearDeathAnimation: () => void;
  clearLevelUpAnimation: () => void;
  triggerDeathAnimation: () => void;
  triggerLevelUpAnimation: (level: number) => void;

  // Class and spell management
  updateClass: (classInfo: ClassInfo) => void;
  updateLevel: (level: number) => void;
  updateSpellSlot: (level: keyof SpellSlots, used: number) => void;
  updatePactMagicSlot: (used: number) => void;
  /** Delta forms — REQUIRED for forwarded intents (spec delta rule):
   * concurrent casts from two tabs must both land. */
  spendSpellSlot: (level: keyof SpellSlots, amount?: number) => void;
  restoreSpellSlot: (level: keyof SpellSlots, amount?: number) => void;
  spendPactMagicSlot: (amount?: number) => void;
  restorePactMagicSlot: (amount?: number) => void;
  resetSpellSlots: () => void;
  resetPactMagicSlots: () => void;

  // Multiclass management
  addClassLevel: (
    className: string,
    isCustom?: boolean,
    spellcaster?: 'full' | 'half' | 'third' | 'warlock' | 'none',
    hitDie?: number,
    subclass?: string
  ) => void;
  removeClassLevel: (className: string) => void;
  updateClassLevel: (className: string, newLevel: number) => void;
  isMulticlassed: () => boolean;
  getClassDisplayString: () => string;

  // Hit dice management
  useHitDie: (dieType: string, count?: number) => void;
  restoreHitDice: (dieType: string, count?: number) => void;
  resetAllHitDice: () => void;

  // Concentration management
  startConcentration: (
    spellName: string,
    spellId?: string,
    castAt?: number
  ) => void;
  stopConcentration: () => void;
  isConcentratingOn: (spellName: string) => boolean;

  // Conditions and diseases management
  addCondition: (
    conditionName: string,
    source: string,
    description: string,
    count?: number,
    notes?: string,
    icon?: string,
    kind?: ActiveCondition['kind']
  ) => void;
  updateCondition: (
    conditionId: string,
    updates: Partial<Pick<ActiveCondition, 'count' | 'notes'>>
  ) => void;
  removeCondition: (conditionId: string) => void;
  addDisease: (
    diseaseName: string,
    source: string,
    description: string,
    onsetTime?: string,
    notes?: string
  ) => void;
  updateDisease: (
    diseaseId: string,
    updates: Partial<Pick<ActiveDisease, 'onsetTime' | 'notes'>>
  ) => void;
  removeDisease: (diseaseId: string) => void;
  setExhaustionVariant: (variant: ExhaustionVariant) => void;
  clearAllConditions: () => void;
  clearNonBuffConditions: () => void;
  clearAllDiseases: () => void;

  // XP management
  addExperience: (xpToAdd: number) => void;
  setExperience: (newXP: number) => void;
  applyDmXpAward: (award: DmXpAward) => {
    status: 'applied' | 'duplicate';
    becamePending: boolean;
  };

  // Rich text content management
  addFeature: (
    feature: Omit<RichTextContent, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateFeature: (id: string, updates: Partial<RichTextContent>) => void;
  deleteFeature: (id: string) => void;
  addTrait: (
    trait: Omit<RichTextContent, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateTrait: (id: string, updates: Partial<RichTextContent>) => void;
  deleteTrait: (id: string) => void;
  addNote: (
    note: Omit<RichTextContent, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateNote: (id: string, updates: Partial<RichTextContent>) => void;
  deleteNote: (id: string) => void;
  reorderNotes: (sourceIndex: number, destinationIndex: number) => void;

  // Trackable trait management
  addTrackableTrait: (
    trait: Omit<TrackableTrait, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateTrackableTrait: (id: string, updates: Partial<TrackableTrait>) => void;
  deleteTrackableTrait: (id: string) => void;
  useTrackableTrait: (id: string) => void;
  resetTrackableTraits: (restType: 'short' | 'long') => void;

  // Extended feature management
  addExtendedFeature: (
    feature: Omit<ExtendedFeature, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateExtendedFeature: (
    id: string,
    updates: Partial<ExtendedFeature>
  ) => void;
  deleteExtendedFeature: (id: string) => void;
  useExtendedFeature: (id: string) => void;
  resetExtendedFeatures: (restType: 'short' | 'long') => void;
  reorderExtendedFeatures: (sourceId: string, targetId: string) => void;
  toggleFavoriteFeature: (id: string) => void;
  setSheetFavorite: (
    kind: SheetFavoriteKind,
    id: string,
    pinned: boolean
  ) => void;
  migrateTraitsToExtendedFeatures: () => void;

  // Language management
  addLanguage: (
    language: Omit<Language, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  deleteLanguage: (id: string) => void;

  // Tool proficiency management
  addToolProficiency: (
    tool: Omit<ToolProficiency, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateToolProficiency: (
    id: string,
    updates: Partial<ToolProficiency>
  ) => void;
  deleteToolProficiency: (id: string) => void;

  // Damage immunities / resistances / condition immunities
  addDamageImmunity: (type: string) => void;
  removeDamageImmunity: (type: string) => void;
  addDamageResistance: (type: string) => void;
  removeDamageResistance: (type: string) => void;
  addConditionImmunity: (condition: string) => void;
  removeConditionImmunity: (condition: string) => void;

  // Senses
  addSense: (
    sense: Omit<
      import('@/types/character').CharacterSense,
      'id' | 'createdAt' | 'updatedAt'
    >
  ) => void;
  updateSense: (
    id: string,
    updates: Partial<import('@/types/character').CharacterSense>
  ) => void;
  removeSense: (id: string) => void;

  // Temporary buffs management
  addBuff: (
    buff: Omit<TemporaryBuff, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateBuff: (id: string, updates: Partial<TemporaryBuff>) => void;
  deleteBuff: (id: string) => void;
  toggleBuff: (id: string) => void;
  clearAllBuffs: () => void;

  // Rest management (centralized)
  takeShortRest: () => void; // Resets all short rest abilities, pact magic, reaction
  takeLongRest: () => void; // Resets everything: all abilities, all spell slots, hit dice, HP, etc.

  // Campaign tracking
  updateDaysSpent: (days: number) => void; // Set days spent directly
  incrementDaysSpent: (amount?: number) => void; // Add days (default: 1)
  toggleShareHpWithParty: () => void; // Toggle HP sharing with party members
  setSharePartyView: (enabled: boolean) => void; // Set whether party members can open the read-only sheet view

  updateCharacterBackground: (updates: Partial<CharacterBackground>) => void;

  // Weapon management
  addWeapon: (weapon: Omit<Weapon, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateWeapon: (id: string, updates: Partial<Weapon>) => void;
  deleteWeapon: (id: string) => void;
  equipWeapon: (id: string, equipped: boolean) => void;
  reorderWeapons: (sourceId: string, destinationId: string) => void;
  expendWeaponCharge: (weaponId: string, chargeId: string) => void;
  restoreWeaponCharge: (weaponId: string, chargeId: string) => void;
  setWeaponChargeUsed: (
    weaponId: string,
    chargeId: string,
    usedCount: number
  ) => void;
  expendWeaponChargePoolAbility: (weaponId: string, abilityId: string) => void;
  restoreWeaponChargePool: (weaponId: string, amount: number) => void;
  setWeaponChargePoolUsed: (weaponId: string, usedCount: number) => void;

  // Magic item management
  addMagicItem: (
    item: Omit<MagicItem, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateMagicItem: (id: string, updates: Partial<MagicItem>) => void;
  deleteMagicItem: (id: string) => void;
  attuneMagicItem: (id: string, attuned: boolean) => void;
  updateAttunementSlots: (max: number) => void;
  reorderMagicItems: (sourceId: string, destinationId: string) => void;
  expendMagicItemCharge: (itemId: string, chargeId: string) => void;
  restoreMagicItemCharge: (itemId: string, chargeId: string) => void;
  setMagicItemChargeUsed: (
    itemId: string,
    chargeId: string,
    usedCount: number
  ) => void;
  expendChargePoolAbility: (itemId: string, abilityId: string) => void;
  restoreChargePool: (itemId: string, amount: number) => void;
  setChargePoolUsed: (itemId: string, usedCount: number) => void;

  // Armor management
  addArmorItem: (
    item: Omit<ArmorItem, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateArmorItem: (id: string, updates: Partial<ArmorItem>) => void;
  deleteArmorItem: (id: string) => void;
  equipArmorItem: (id: string, equipped: boolean) => void;
  reorderArmorItems: (sourceId: string, destinationId: string) => void;

  // Inventory management
  addInventoryItem: (
    item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>
  ) => void;
  updateInventoryItem: (id: string, updates: Partial<InventoryItem>) => void;
  deleteInventoryItem: (id: string) => void;
  updateItemQuantity: (id: string, quantity: number) => void;
  adjustItemQuantity: (id: string, delta: number) => void;
  consumeInventoryCost: (
    cost?: import('@/types/character').InventoryCost
  ) => boolean;
  useWeapon: (weaponId: string) => boolean;
  reorderInventoryItems: (
    sourceIndex: number,
    destinationIndex: number
  ) => void;

  // Currency management
  updateCurrency: (
    updates: Partial<typeof DEFAULT_CHARACTER_STATE.currency>
  ) => void;
  addCurrency: (
    type: keyof typeof DEFAULT_CHARACTER_STATE.currency,
    amount: number
  ) => void;
  subtractCurrency: (
    type: keyof typeof DEFAULT_CHARACTER_STATE.currency,
    amount: number
  ) => void;

  // Spellbook management
  addSpellToSpellbook: (spellId: string) => void;
  removeSpellFromSpellbook: (spellId: string) => void;
  toggleSpellFavorite: (spellId: string) => void;
  prepareSpell: (spellId: string) => void;
  unprepareSpell: (spellId: string) => void;
  updateSpellbookSettings: (
    settings: Partial<
      typeof DEFAULT_CHARACTER_STATE.spellbook.spellbookSettings
    >
  ) => void;
  addCustomSpell: (spell: ProcessedSpell) => void; // We'll type this properly later
  removeCustomSpell: (spellId: string) => void;
  reorderPreparedSpells: (
    sourceIndex: number,
    destinationIndex: number
  ) => void;
  reorderSpells: (sourceIndex: number, destinationIndex: number) => void;

  // Summon management
  addSummon: (summon: import('@/types/summon').Summon) => void;
  removeSummon: (summonId: string) => void;
  updateSummonEntity: (
    summonId: string,
    updates: Partial<import('@/types/encounter').EncounterEntity>
  ) => void;
  damageSummon: (summonId: string, amount: number) => void;
  healSummon: (summonId: string, amount: number) => void;
  addSummonTempHp: (summonId: string, amount: number) => void;
  addSummonCondition: (
    summonId: string,
    condition: import('@/types/encounter').EncounterCondition
  ) => void;
  removeSummonCondition: (summonId: string, conditionId: string) => void;
  removeConcentrationSummons: () => void;
  dismissFamiliar: () => void;

  // Saved creature templates
  addSavedCreature: (creature: import('@/types/summon').SavedCreature) => void;
  updateSavedCreature: (
    creatureId: string,
    updates: Partial<import('@/types/summon').SavedCreature>
  ) => void;
  removeSavedCreature: (creatureId: string) => void;

  // Persistence actions
  saveCharacter: () => void;
  loadCharacter: (character: CharacterState) => void;
  resetCharacter: () => void;
  exportCharacter: () => CharacterExport;
  importCharacter: (exportData: CharacterExport) => boolean;

  // Auto-save control
  setSaveStatus: (status: SaveStatus) => void;
  markSaved: () => void;
  markUnsaved: () => void;
}

// Utility function to generate unique IDs
const generateId = () =>
  Date.now().toString(36) + Math.random().toString(36).substr(2);

type CharacterStoreCreator = StateCreator<
  CharacterStore,
  [],
  [],
  CharacterStore
>;

const WATERMARK_MAX_TABS = 10;
const WATERMARK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function advanceWatermark(
  current: Record<string, IntentWatermark>,
  mark: { tabId: string; seq: number }
): Record<string, IntentWatermark> {
  const now = Date.now();
  const next: Record<string, IntentWatermark> = {
    ...current,
    [mark.tabId]: { seq: mark.seq, lastSeen: now },
  };
  const entries = Object.entries(next).filter(
    ([, wm]) => now - wm.lastSeen <= WATERMARK_MAX_AGE_MS
  );
  // The just-advanced mark must always survive GC — equal lastSeen values
  // (same-ms inserts) would otherwise let the slice evict it.
  entries.sort((a, b) =>
    a[0] === mark.tabId
      ? -1
      : b[0] === mark.tabId
        ? 1
        : b[1].lastSeen - a[1].lastSeen
  );
  return Object.fromEntries(entries.slice(0, WATERMARK_MAX_TABS));
}

// Wraps the creator's `set` so every local mutation that changes
// `state.character` gets, in ONE rawSet (and therefore one persist write):
// revision bump by exactly 1, lastMutatedAt/lastMutatedBy stamps, and —
// when executing a forwarded intent — the sender's watermark advance.
// External applies (loadCharacterState, cross-tab) run under
// withExternalApply and adopt the incoming values instead.
function withCanonicalMutation(
  creator: CharacterStoreCreator
): CharacterStoreCreator {
  return (rawSet, get, store) => {
    const set = ((partial: unknown, replace?: boolean) => {
      if (isApplyingExternal()) {
        rawSet(
          partial as Parameters<typeof rawSet>[0],
          replace as Parameters<typeof rawSet>[1]
        );
        return;
      }
      rawSet(state => {
        const patch =
          typeof partial === 'function'
            ? (partial as (s: CharacterStore) => Partial<CharacterStore>)(state)
            : (partial as Partial<CharacterStore>);
        const intentMark = getApplyingIntent();
        const watermarkPatch = intentMark
          ? {
              intentWatermarks: advanceWatermark(
                state.intentWatermarks,
                intentMark
              ),
            }
          : null;
        const nextCharacter = patch.character;
        const characterChanged =
          !!nextCharacter &&
          nextCharacter !== state.character &&
          nextCharacter.revision === state.character.revision;
        if (!characterChanged) {
          return watermarkPatch ? { ...patch, ...watermarkPatch } : patch;
        }
        return {
          ...patch,
          ...(watermarkPatch ?? {}),
          character: {
            ...nextCharacter,
            revision: (state.character.revision ?? 0) + 1,
            lastMutatedAt: Date.now(),
            lastMutatedBy: TAB_ID,
          },
        };
      });
    }) as typeof rawSet;
    return creator(set, get, store);
  };
}

interface FollowerResult<R> {
  result: R;
  /** False when the leader would change nothing: no intent is sent. */
  forward: boolean;
}
type FollowerResults = {
  [K in keyof CharacterStore]?: CharacterStore[K] extends (
    ...args: infer A
  ) => infer R
    ? (character: CharacterState, ...args: A) => FollowerResult<R>
    : never;
};

// A follower can't wait for the leader, so the CANONICAL actions whose
// return value callers read compute it from the follower's own state, with
// the same pure checks the leader's action runs. Every other CANONICAL
// action returns void.
const FOLLOWER_RESULTS: FollowerResults = {
  consumeInventoryCost: (character, cost) => {
    const paid = canPayInventoryCost(character, cost);
    return { result: paid, forward: paid && !!cost };
  },
  useWeapon: (character, weaponId) => {
    const weapon = character.weapons.find(w => w.id === weaponId);
    if (!weapon) return { result: false, forward: false };
    const paid = canPayInventoryCost(character, weapon.inventoryCost);
    return { result: paid, forward: paid && !!weapon.inventoryCost };
  },
  applyDmXpAward: (character, award) => {
    const { status, becamePending } = planDmXpAward(character, award);
    return {
      result: { status, becamePending },
      forward: status === 'applied',
    };
  },
};

// Follower tabs forward CANONICAL actions to the leader as intents instead
// of executing them. Leader (and the no-Web-Locks fallback, where every tab
// reports leader) executes directly — solo-tab behavior is unchanged.
function withIntentForwarding(
  creator: CharacterStoreCreator
): CharacterStoreCreator {
  return (set, get, store) => {
    const actions = creator(set, get, store);
    const wrapped: Record<string, unknown> = {
      ...(actions as unknown as Record<string, unknown>),
    };
    for (const [name, klass] of Object.entries(
      CHARACTER_ACTION_CLASSIFICATION
    )) {
      if (klass !== 'CANONICAL') continue;
      const original = wrapped[name];
      if (typeof original !== 'function') continue;
      wrapped[name] = (...args: unknown[]) => {
        const characterId = get().character.id;
        if (characterWriterLock.isLeader(characterId)) {
          return (original as (...a: unknown[]) => unknown)(...args);
        }
        const followerResult = FOLLOWER_RESULTS[
          name as keyof FollowerResults
        ] as
          | ((c: CharacterState, ...a: unknown[]) => FollowerResult<unknown>)
          | undefined;
        if (!followerResult) {
          characterIntentBus.send(characterId, name, args);
          return undefined;
        }
        const { result, forward } = followerResult(get().character, ...args);
        if (forward) characterIntentBus.send(characterId, name, args);
        return result;
      };
    }
    return wrapped as unknown as CharacterStore;
  };
}

export const useCharacterStore = create<CharacterStore>()(
  persist(
    withIntentForwarding(
      withCanonicalMutation((set, get) => ({
        // Initial state
        character: {
          ...DEFAULT_CHARACTER_STATE,
          id: generateId(),
        },
        saveStatus: 'saved',
        lastSaved: null,
        hasUnsavedChanges: false,
        hasHydrated: false,
        intentWatermarks: {},
        appliedTransferIds: [],
        showDeathAnimation: false,
        showLevelUpAnimation: false,
        levelUpAnimationLevel: 1,

        // Character update actions
        updateCharacter: updates => {
          set(state => ({
            character: { ...state.character, ...updates },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        loadCharacterState: characterState => {
          const migratedCharacter = migrateCharacterData(characterState);
          armCanonicalPersistence(migratedCharacter.id);
          const multiclassCharacter = migrateToMulticlass(migratedCharacter);

          // Spell slots and pact magic are derived from class + level, but they are
          // only computed on class/level changes. Recalculate them on load so that
          // freshly-created casters (and any characters saved before this ran) get
          // correct slots without having to toggle their level. Only recalculate
          // for actual spellcasters: for non-casters the calculation yields empty
          // slots / undefined pact magic, which would clobber slots that were set
          // explicitly and stored on the character (e.g. a cross-tab spell-slot
          // spend being adopted through this same load path).
          let recalculatedSpellSlots = multiclassCharacter.spellSlots;
          let recalculatedPactMagic = multiclassCharacter.pactMagic;

          if (hasSpellcasting(multiclassCharacter)) {
            recalculatedSpellSlots = updateSpellSlotsPreservingUsed(
              calculateCharacterSpellSlots(multiclassCharacter),
              multiclassCharacter.spellSlots
            );

            recalculatedPactMagic =
              calculateCharacterPactMagic(multiclassCharacter);
            if (multiclassCharacter.pactMagic && recalculatedPactMagic) {
              recalculatedPactMagic.slots.used = Math.min(
                multiclassCharacter.pactMagic.slots.used,
                recalculatedPactMagic.slots.max
              );
            }
          }

          withExternalApply(() =>
            set({
              character: {
                ...multiclassCharacter,
                spellSlots: recalculatedSpellSlots,
                pactMagic: recalculatedPactMagic,
              },
              hasUnsavedChanges: false,
              saveStatus: 'saved',
              lastSaved: new Date(),
            })
          );
        },

        updateAbilityScore: (ability, value) => {
          set(state => {
            const newAbilities = {
              ...state.character.abilities,
              [ability]: Math.max(1, Math.min(30, value)),
            };

            // Auto-update initiative if it's not overridden and dexterity changed
            let initiative = state.character.initiative;
            if (ability === 'dexterity' && !initiative.isOverridden) {
              initiative = {
                ...initiative,
                value: calculateModifier(newAbilities.dexterity),
              };
            }

            return {
              character: {
                ...state.character,
                abilities: newAbilities,
                initiative,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateSkillProficiency: (skill, proficient) => {
          set(state => ({
            character: {
              ...state.character,
              skills: {
                ...state.character.skills,
                [skill]: {
                  ...state.character.skills[skill],
                  proficient,
                },
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        updateSkillExpertise: (skill, expertise) => {
          set(state => ({
            character: {
              ...state.character,
              skills: {
                ...state.character.skills,
                [skill]: {
                  ...state.character.skills[skill],
                  expertise,
                },
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        toggleSkillBonusAbility: (skill, ability) => {
          set(state => {
            const current = state.character.skills[skill].bonusAbilities || [];
            const exists = current.includes(ability);
            const bonusAbilities = exists
              ? current.filter(a => a !== ability)
              : [...current, ability];
            return {
              character: {
                ...state.character,
                skills: {
                  ...state.character.skills,
                  [skill]: {
                    ...state.character.skills[skill],
                    bonusAbilities:
                      bonusAbilities.length > 0 ? bonusAbilities : undefined,
                  },
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as SaveStatus,
            };
          });
        },

        updateSavingThrowProficiency: (ability, proficient) => {
          set(state => ({
            character: {
              ...state.character,
              savingThrows: {
                ...state.character.savingThrows,
                [ability]: {
                  ...state.character.savingThrows[ability],
                  proficient,
                },
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        setCurrentHitPoints: value => {
          if (!Number.isFinite(value)) return;
          set(state => {
            const hp = state.character.hitPoints;
            const current = Math.max(0, Math.min(hp.max, value));
            if (current === hp.current) return state;
            const deathSaves =
              current < hp.current
                ? getDeathSavesAfterDamage(
                    hp.deathSaves,
                    hp.current,
                    hp.current - current,
                    hp.max
                  )
                : hp.current === 0
                  ? undefined
                  : hp.deathSaves;
            return {
              character: {
                ...state.character,
                hitPoints: { ...hp, current, deathSaves },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateHitPoints: updates => {
          set(state => ({
            character: {
              ...state.character,
              hitPoints: {
                ...state.character.hitPoints,
                ...updates,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        updateInitiative: (value, isOverride) => {
          set(state => ({
            character: {
              ...state.character,
              initiative: {
                value,
                isOverridden: isOverride,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        resetInitiativeToDefault: () => {
          set(state => ({
            character: {
              ...state.character,
              initiative: {
                value: calculateModifier(state.character.abilities.dexterity),
                isOverridden: false,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // Reaction management actions
        toggleReaction: () => {
          set(state => ({
            character: {
              ...state.character,
              reaction: {
                hasUsedReaction: !state.character.reaction.hasUsedReaction,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        resetReaction: () => {
          set(state => ({
            character: {
              ...state.character,
              reaction: {
                hasUsedReaction: false,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // Class Features actions
        toggleJackOfAllTrades: () => {
          set(state => ({
            character: {
              ...state.character,
              jackOfAllTrades: !state.character.jackOfAllTrades,
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // Heroic inspiration management actions
        updateHeroicInspiration: updates => {
          set(state => {
            const merged = {
              ...state.character.heroicInspiration,
              ...updates,
            };
            const stackable = state.character.stackableInspiration ?? false;
            if (!stackable) {
              merged.count = Math.min(merged.count, 1);
            }
            return {
              character: { ...state.character, heroicInspiration: merged },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        addHeroicInspiration: (amount = 1) => {
          set(state => {
            const current = state.character.heroicInspiration.count;
            const stackable = state.character.stackableInspiration ?? false;
            const userMax = state.character.heroicInspiration.maxCount;
            // Classic rules cap at 1; stacking respects the optional user max.
            const hardMax = stackable ? userMax : 1;
            const target = current + amount;
            const newCount =
              hardMax != null ? Math.min(target, hardMax) : target;

            return {
              character: {
                ...state.character,
                heroicInspiration: {
                  ...state.character.heroicInspiration,
                  count: Math.max(0, newCount),
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        setStackableInspiration: enabled => {
          set(state => {
            const insp = state.character.heroicInspiration;
            const count = enabled ? insp.count : Math.min(insp.count, 1);
            return {
              character: {
                ...state.character,
                stackableInspiration: enabled,
                heroicInspiration: { ...insp, count },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        useHeroicInspiration: () => {
          set(state => ({
            character: {
              ...state.character,
              heroicInspiration: {
                ...state.character.heroicInspiration,
                count: Math.max(0, state.character.heroicInspiration.count - 1),
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        resetHeroicInspiration: () => {
          set(state => ({
            character: {
              ...state.character,
              heroicInspiration: {
                ...state.character.heroicInspiration,
                count: 0,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // Generic class resource management
        useClassResource: (id, amount = 1) => {
          set(state => {
            const active = getActiveClassResources(state.character).find(
              r => r.definition.id === id
            );
            if (!active) return state;
            const current =
              state.character.classResources?.[id]?.usesExpended ?? 0;
            const next = Math.min(active.maxUses, current + amount);
            if (next === current) return state;
            return {
              character: {
                ...state.character,
                classResources: {
                  ...state.character.classResources,
                  [id]: {
                    ...state.character.classResources?.[id],
                    usesExpended: next,
                  },
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        restoreClassResource: (id, amount = 1) => {
          set(state => {
            const current =
              state.character.classResources?.[id]?.usesExpended ?? 0;
            const next = Math.max(0, current - amount);
            if (next === current) return state;
            return {
              character: {
                ...state.character,
                classResources: {
                  ...state.character.classResources,
                  [id]: {
                    ...state.character.classResources?.[id],
                    usesExpended: next,
                  },
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        resetClassResource: id => {
          set(state => ({
            character: {
              ...state.character,
              classResources: {
                ...state.character.classResources,
                [id]: {
                  ...state.character.classResources?.[id],
                  usesExpended: 0,
                },
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        backfillCantripScaling: entries => {
          set(state => {
            const tableById = new Map(entries.map(e => [e.spellId, e.scaling]));
            let changed = false;
            const spells = state.character.spells.map(spell => {
              const scaling = tableById.get(spell.id);
              if (
                !scaling ||
                spell.level !== 0 ||
                spell.damageScaling !== undefined
              ) {
                return spell;
              }
              changed = true;
              return { ...spell, damageScaling: scaling };
            });
            if (!changed) return state;
            return {
              character: { ...state.character, spells },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          });
        },

        // Armor Class management
        updateTempArmorClass: tempAC => {
          set(state => ({
            character: {
              ...state.character,
              tempArmorClass: tempAC,
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        toggleTempAC: () => {
          set(state => ({
            character: {
              ...state.character,
              isTempACActive: !state.character.isTempACActive,
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        toggleShield: () => {
          set(state => ({
            character: {
              ...state.character,
              isWearingShield: !state.character.isWearingShield,
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        setShieldEquipped: equipped =>
          set(state => {
            if (state.character.isWearingShield === equipped) return state;
            return {
              character: { ...state.character, isWearingShield: equipped },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          }),

        setTempACActive: active =>
          set(state => {
            if (state.character.isTempACActive === active) return state;
            return {
              character: { ...state.character, isTempACActive: active },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          }),

        resetTempArmorClass: () => {
          set(state => ({
            character: {
              ...state.character,
              tempArmorClass: 0,
              isTempACActive: false,
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        updateShieldBonus: bonus => {
          set(state => ({
            character: {
              ...state.character,
              shieldBonus: bonus,
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // HP management actions
        applyDamageToCharacter: damage => {
          const state = get();
          const newHitPoints = applyDamage(state.character.hitPoints, damage);

          set({
            character: {
              ...state.character,
              hitPoints: newHitPoints,
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          });
        },

        applyHealingToCharacter: healing => {
          set(state => ({
            character: {
              ...state.character,
              hitPoints: applyHealing(state.character.hitPoints, healing),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        addTemporaryHPToCharacter: tempHP => {
          set(state => ({
            character: {
              ...state.character,
              hitPoints: addTemporaryHP(state.character.hitPoints, tempHP),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        makeDeathSavingThrow: (isSuccess, isCritical = false) => {
          const state = get();
          const newHitPoints = makeDeathSave(
            state.character.hitPoints,
            isSuccess,
            isCritical
          );

          set({
            character: {
              ...state.character,
              hitPoints: newHitPoints,
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          });
        },

        resetDeathSavingThrows: () => {
          set(state => ({
            character: {
              ...state.character,
              hitPoints: resetDeathSaves(state.character.hitPoints),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        clearDeathAnimation: () => {
          set({ showDeathAnimation: false });
        },

        clearLevelUpAnimation: () => {
          set({ showLevelUpAnimation: false });
        },

        triggerDeathAnimation: () => {
          set({ showDeathAnimation: true });
          setTimeout(() => {
            set({ showDeathAnimation: false });
          }, 8500);
        },

        triggerLevelUpAnimation: level => {
          set({ showLevelUpAnimation: true, levelUpAnimationLevel: level });
          setTimeout(() => {
            set({ showLevelUpAnimation: false });
          }, 6000);
        },

        toggleHPCalculationMode: () => {
          set(state => {
            const newMode =
              state.character.hitPoints.calculationMode === 'auto'
                ? 'manual'
                : 'auto';
            let newMaxHP = state.character.hitPoints.max;

            // If switching to auto mode, recalculate max HP
            if (newMode === 'auto') {
              const hitDie = getClassHitDie(
                state.character.class.name,
                state.character.class.hitDie
              );
              newMaxHP = calculateMaxHP(
                { ...state.character.class, hitDie },
                state.character.level,
                state.character.abilities.constitution
              );
            }

            return {
              character: {
                ...state.character,
                hitPoints: {
                  ...state.character.hitPoints,
                  calculationMode: newMode,
                  max: newMaxHP,
                  manualMaxOverride:
                    newMode === 'manual'
                      ? state.character.hitPoints.max
                      : undefined,
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        recalculateMaxHP: () => {
          set(state => {
            if (state.character.hitPoints.calculationMode === 'manual') {
              return state; // Don't recalculate in manual mode
            }

            const hitDie = getClassHitDie(
              state.character.class.name,
              state.character.class.hitDie
            );
            const newMaxHP = calculateMaxHP(
              { ...state.character.class, hitDie },
              state.character.level,
              state.character.abilities.constitution
            );

            // No-op guard: recalculation runs unconditionally on every
            // sheet mount, so when the recalculated max matches the current
            // max, return the untouched state. Otherwise `withCanonicalMutation`
            // sees a fresh (but content-identical) character object on every
            // mount and mints a revision bump with zero real change, which
            // degrades every revision-comparison site (roster merge,
            // cross-tab apply, server 409 gate).
            if (newMaxHP === state.character.hitPoints.max) {
              return state;
            }

            return {
              character: {
                ...state.character,
                hitPoints: {
                  ...state.character.hitPoints,
                  max: newMaxHP,
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Class and spell management
        updateClass: classInfo => {
          set(state => {
            // Ensure character has multiclass structure
            const migratedCharacter = migrateToMulticlass(state.character);

            // Update the primary class (first class or create new one)
            const updatedClasses = [...(migratedCharacter.classes || [])];
            if (updatedClasses.length === 0) {
              updatedClasses.push({
                className: classInfo.name,
                level: migratedCharacter.level || 1,
                isCustom: classInfo.isCustom,
                spellcaster: classInfo.spellcaster,
                hitDie: classInfo.hitDie,
              });
            } else {
              // Update the first (primary) class
              updatedClasses[0] = {
                ...updatedClasses[0],
                className: classInfo.name,
                isCustom: classInfo.isCustom,
                spellcaster: classInfo.spellcaster,
                hitDie: classInfo.hitDie,
              };
            }

            const updatedCharacter = {
              ...migratedCharacter,
              classes: updatedClasses,
              class: classInfo, // Keep for backwards compatibility
            };

            // Recalculate spell slots and pact magic using multiclass-aware functions
            const newSpellSlots =
              calculateCharacterSpellSlots(updatedCharacter);
            const preservedSpellSlots = updateSpellSlotsPreservingUsed(
              newSpellSlots,
              state.character.spellSlots
            );

            const pactMagic = calculateCharacterPactMagic(updatedCharacter);
            // Preserve existing pact magic used slots if possible
            if (state.character.pactMagic && pactMagic) {
              pactMagic.slots.used = Math.min(
                state.character.pactMagic.slots.used,
                pactMagic.slots.max
              );
            }

            return {
              character: {
                ...updatedCharacter,
                spellSlots: preservedSpellSlots,
                pactMagic,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateLevel: level => {
          const clampedLevel = Math.max(1, Math.min(20, level));

          set(state => {
            // Ensure character has multiclass structure
            const migratedCharacter = migrateToMulticlass(state.character);

            // For single class characters, update the primary class level
            // For multiclass characters, this updates the total level by adjusting the primary class
            const updatedClasses = [...(migratedCharacter.classes || [])];
            if (updatedClasses.length === 1) {
              // Single class: update the class level directly
              updatedClasses[0] = {
                ...updatedClasses[0],
                level: clampedLevel,
              };
            } else if (updatedClasses.length > 1) {
              // Multiclass: adjust the primary (highest level) class to reach the target total level
              const currentTotal = updatedClasses.reduce(
                (sum, cls) => sum + cls.level,
                0
              );
              const levelDifference = clampedLevel - currentTotal;

              if (levelDifference !== 0) {
                // Find the primary class (highest level)
                const primaryIndex = updatedClasses.reduce(
                  (maxIndex, cls, index) =>
                    cls.level > updatedClasses[maxIndex].level
                      ? index
                      : maxIndex,
                  0
                );

                const newPrimaryLevel = Math.max(
                  1,
                  updatedClasses[primaryIndex].level + levelDifference
                );
                updatedClasses[primaryIndex] = {
                  ...updatedClasses[primaryIndex],
                  level: newPrimaryLevel,
                };
              }
            }

            // Recalculate hit dice pools
            const hitDicePools = calculateHitDicePools(
              updatedClasses,
              migratedCharacter.hitDicePools
            );

            const updatedCharacter = {
              ...migratedCharacter,
              classes: updatedClasses,
              totalLevel: clampedLevel,
              level: clampedLevel, // Keep for backwards compatibility
              hitDicePools,
            };

            // Recalculate spell slots and pact magic using multiclass-aware functions
            const newSpellSlots =
              calculateCharacterSpellSlots(updatedCharacter);
            const preservedSpellSlots = updateSpellSlotsPreservingUsed(
              newSpellSlots,
              state.character.spellSlots
            );

            const pactMagic = calculateCharacterPactMagic(updatedCharacter);
            // Preserve existing pact magic used slots if possible
            if (state.character.pactMagic && pactMagic) {
              pactMagic.slots.used = Math.min(
                state.character.pactMagic.slots.used,
                pactMagic.slots.max
              );
            }

            // Update XP to minimum for the new level (only if current XP is less than required)
            const minXPForLevel = getXPForLevel(clampedLevel);
            const currentXP = state.character.experience || 0;
            const newXP = currentXP < minXPForLevel ? minXPForLevel : currentXP;

            return {
              character: {
                ...updatedCharacter,
                experience: newXP,
                spellSlots: preservedSpellSlots,
                pactMagic,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateSpellSlot: (level, used) => {
          set(state => ({
            character: {
              ...state.character,
              spellSlots: {
                ...state.character.spellSlots,
                [level]: {
                  ...state.character.spellSlots[level],
                  used: Math.max(
                    0,
                    Math.min(used, state.character.spellSlots[level].max)
                  ),
                },
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        updatePactMagicSlot: used => {
          set(state => {
            if (!state.character.pactMagic) return state;

            return {
              character: {
                ...state.character,
                pactMagic: {
                  ...state.character.pactMagic,
                  slots: {
                    ...state.character.pactMagic.slots,
                    used: Math.max(
                      0,
                      Math.min(used, state.character.pactMagic.slots.max)
                    ),
                  },
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        spendSpellSlot: (level, amount = 1) =>
          set(state => {
            const slot = state.character.spellSlots[level];
            if (!slot) return state;
            const used = Math.max(0, Math.min(slot.used + amount, slot.max));
            if (used === slot.used) return state;
            return {
              character: {
                ...state.character,
                spellSlots: {
                  ...state.character.spellSlots,
                  [level]: { ...slot, used },
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          }),

        restoreSpellSlot: (level, amount = 1) =>
          set(state => {
            const slot = state.character.spellSlots[level];
            if (!slot) return state;
            const used = Math.max(0, Math.min(slot.used - amount, slot.max));
            if (used === slot.used) return state;
            return {
              character: {
                ...state.character,
                spellSlots: {
                  ...state.character.spellSlots,
                  [level]: { ...slot, used },
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          }),

        spendPactMagicSlot: (amount = 1) =>
          set(state => {
            const pact = state.character.pactMagic;
            if (!pact) return state;
            const used = Math.max(
              0,
              Math.min(pact.slots.used + amount, pact.slots.max)
            );
            if (used === pact.slots.used) return state;
            return {
              character: {
                ...state.character,
                pactMagic: { ...pact, slots: { ...pact.slots, used } },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          }),

        restorePactMagicSlot: (amount = 1) =>
          set(state => {
            const pact = state.character.pactMagic;
            if (!pact) return state;
            const used = Math.max(
              0,
              Math.min(pact.slots.used - amount, pact.slots.max)
            );
            if (used === pact.slots.used) return state;
            return {
              character: {
                ...state.character,
                pactMagic: { ...pact, slots: { ...pact.slots, used } },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          }),

        resetSpellSlots: () => {
          set(state => {
            const resetSlots: SpellSlots = {
              1: { ...state.character.spellSlots[1], used: 0 },
              2: { ...state.character.spellSlots[2], used: 0 },
              3: { ...state.character.spellSlots[3], used: 0 },
              4: { ...state.character.spellSlots[4], used: 0 },
              5: { ...state.character.spellSlots[5], used: 0 },
              6: { ...state.character.spellSlots[6], used: 0 },
              7: { ...state.character.spellSlots[7], used: 0 },
              8: { ...state.character.spellSlots[8], used: 0 },
              9: { ...state.character.spellSlots[9], used: 0 },
            };

            return {
              character: {
                ...state.character,
                spellSlots: resetSlots,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        resetPactMagicSlots: () => {
          set(state => {
            if (!state.character.pactMagic) return state;

            return {
              character: {
                ...state.character,
                pactMagic: {
                  ...state.character.pactMagic,
                  slots: {
                    ...state.character.pactMagic.slots,
                    used: 0,
                  },
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Multiclass management
        addClassLevel: (
          className,
          isCustom = false,
          spellcaster = 'none',
          hitDie = 8,
          subclass
        ) => {
          set(state => {
            // Ensure character has multiclass structure
            const migratedCharacter = migrateToMulticlass(state.character);
            const classes = [...(migratedCharacter.classes || [])];

            // Find existing class or create new one
            const existingClassIndex = classes.findIndex(
              cls => cls.className === className
            );

            if (existingClassIndex >= 0) {
              // Level up existing class
              classes[existingClassIndex] = {
                ...classes[existingClassIndex],
                level: classes[existingClassIndex].level + 1,
                subclass: subclass || classes[existingClassIndex].subclass,
              };
            } else {
              // Add new class
              classes.push({
                className,
                level: 1,
                isCustom,
                spellcaster,
                hitDie,
                subclass,
              });
            }

            const totalLevel = classes.reduce((sum, cls) => sum + cls.level, 0);

            // Update backwards compatibility fields
            const primaryClass = classes.reduce((primary, current) =>
              current.level > primary.level ? current : primary
            );

            const compatibilityClass: ClassInfo = {
              name: primaryClass.className,
              isCustom: primaryClass.isCustom,
              spellcaster: primaryClass.spellcaster,
              hitDie: primaryClass.hitDie,
            };

            // Recalculate hit dice pools
            const hitDicePools = calculateHitDicePools(
              classes,
              migratedCharacter.hitDicePools
            );

            const updatedCharacter = {
              ...migratedCharacter,
              classes,
              totalLevel,
              hitDicePools,
              class: compatibilityClass,
              level: totalLevel,
            };

            // Recalculate spell slots and pact magic
            const newSpellSlots =
              calculateCharacterSpellSlots(updatedCharacter);
            const preservedSpellSlots = updateSpellSlotsPreservingUsed(
              newSpellSlots,
              state.character.spellSlots
            );

            const pactMagic = calculateCharacterPactMagic(updatedCharacter);
            if (state.character.pactMagic && pactMagic) {
              pactMagic.slots.used = Math.min(
                state.character.pactMagic.slots.used,
                pactMagic.slots.max
              );
            }

            return {
              character: {
                ...updatedCharacter,
                spellSlots: preservedSpellSlots,
                pactMagic,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        removeClassLevel: className => {
          set(state => {
            const migratedCharacter = migrateToMulticlass(state.character);
            const classes = [...(migratedCharacter.classes || [])];

            const classIndex = classes.findIndex(
              cls => cls.className === className
            );
            if (classIndex === -1) {
              return state; // Class not found
            }

            if (classes[classIndex].level > 1) {
              // Reduce level by 1
              classes[classIndex] = {
                ...classes[classIndex],
                level: classes[classIndex].level - 1,
              };
            } else {
              // Remove class entirely
              classes.splice(classIndex, 1);
            }

            // If no classes left, this shouldn't happen but handle gracefully
            if (classes.length === 0) {
              return state;
            }

            const totalLevel = classes.reduce((sum, cls) => sum + cls.level, 0);

            // Update backwards compatibility fields
            const primaryClass = classes.reduce((primary, current) =>
              current.level > primary.level ? current : primary
            );

            const compatibilityClass: ClassInfo = {
              name: primaryClass.className,
              isCustom: primaryClass.isCustom,
              spellcaster: primaryClass.spellcaster,
              hitDie: primaryClass.hitDie,
            };

            // Recalculate hit dice pools
            const hitDicePools = calculateHitDicePools(
              classes,
              migratedCharacter.hitDicePools
            );

            const updatedCharacter = {
              ...migratedCharacter,
              classes,
              totalLevel,
              hitDicePools,
              class: compatibilityClass,
              level: totalLevel,
            };

            // Recalculate spell slots and pact magic
            const newSpellSlots =
              calculateCharacterSpellSlots(updatedCharacter);
            const preservedSpellSlots = updateSpellSlotsPreservingUsed(
              newSpellSlots,
              state.character.spellSlots
            );

            const pactMagic = calculateCharacterPactMagic(updatedCharacter);

            return {
              character: {
                ...updatedCharacter,
                spellSlots: preservedSpellSlots,
                pactMagic,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateClassLevel: (className, newLevel) => {
          set(state => {
            const migratedCharacter = migrateToMulticlass(state.character);
            const classes = [...(migratedCharacter.classes || [])];

            const classIndex = classes.findIndex(
              cls => cls.className === className
            );
            if (classIndex === -1) {
              return state; // Class not found
            }

            const clampedLevel = Math.max(1, Math.min(20, newLevel));
            classes[classIndex] = {
              ...classes[classIndex],
              level: clampedLevel,
            };

            const totalLevel = classes.reduce((sum, cls) => sum + cls.level, 0);

            // Update backwards compatibility fields
            const primaryClass = classes.reduce((primary, current) =>
              current.level > primary.level ? current : primary
            );

            const compatibilityClass: ClassInfo = {
              name: primaryClass.className,
              isCustom: primaryClass.isCustom,
              spellcaster: primaryClass.spellcaster,
              hitDie: primaryClass.hitDie,
            };

            // Recalculate hit dice pools
            const hitDicePools = calculateHitDicePools(
              classes,
              migratedCharacter.hitDicePools
            );

            const updatedCharacter = {
              ...migratedCharacter,
              classes,
              totalLevel,
              hitDicePools,
              class: compatibilityClass,
              level: totalLevel,
            };

            // Recalculate spell slots and pact magic
            const newSpellSlots =
              calculateCharacterSpellSlots(updatedCharacter);
            const preservedSpellSlots = updateSpellSlotsPreservingUsed(
              newSpellSlots,
              state.character.spellSlots
            );

            const pactMagic = calculateCharacterPactMagic(updatedCharacter);
            if (state.character.pactMagic && pactMagic) {
              pactMagic.slots.used = Math.min(
                state.character.pactMagic.slots.used,
                pactMagic.slots.max
              );
            }

            return {
              character: {
                ...updatedCharacter,
                spellSlots: preservedSpellSlots,
                pactMagic,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        isMulticlassed: () => {
          const { character } = get();
          return (character.classes?.length || 0) > 1;
        },

        getClassDisplayString: () => {
          const { character } = get();

          if (!character.classes || character.classes.length === 0) {
            // Fallback to single class format
            return `${character.class?.name || 'Unknown'} ${character.level || 1}`;
          }

          if (character.classes.length === 1) {
            const cls = character.classes[0];
            return `${cls.className} ${cls.level}`;
          }

          // Sort classes by level (descending) for display
          const sortedClasses = [...character.classes].sort(
            (a, b) => b.level - a.level
          );
          const classStrings = sortedClasses.map(
            cls => `${cls.className} ${cls.level}`
          );
          const totalLevel = getCharacterTotalLevel(character);

          return `${classStrings.join(' / ')} (Level ${totalLevel})`;
        },

        // Hit dice management
        useHitDie: (dieType, count = 1) => {
          set(state => {
            const hitDicePools = { ...state.character.hitDicePools };

            if (hitDicePools[dieType]) {
              const pool = hitDicePools[dieType];
              const actualCount = Math.min(count, pool.max - pool.used);

              if (actualCount > 0) {
                hitDicePools[dieType] = {
                  ...pool,
                  used: pool.used + actualCount,
                };
              }
            }

            return {
              character: {
                ...state.character,
                hitDicePools,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        restoreHitDice: (dieType, count = 1) => {
          set(state => {
            const hitDicePools = { ...state.character.hitDicePools };

            if (hitDicePools[dieType]) {
              const pool = hitDicePools[dieType];
              const actualCount = Math.min(count, pool.used);

              if (actualCount > 0) {
                hitDicePools[dieType] = {
                  ...pool,
                  used: pool.used - actualCount,
                };
              }
            }

            return {
              character: {
                ...state.character,
                hitDicePools,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        resetAllHitDice: () => {
          set(state => {
            const hitDicePools = { ...state.character.hitDicePools };

            // Reset all hit dice pools to 0 used
            Object.keys(hitDicePools).forEach(dieType => {
              hitDicePools[dieType] = {
                ...hitDicePools[dieType],
                used: 0,
              };
            });

            return {
              character: {
                ...state.character,
                hitDicePools,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        resetHalfHitDice: () => {
          set(state => {
            const hitDicePools = { ...state.character.hitDicePools };

            // Restore half of used hit dice (rounded down)
            Object.keys(hitDicePools).forEach(dieType => {
              const pool = hitDicePools[dieType];
              const restoreCount = Math.floor(pool.used / 2);

              hitDicePools[dieType] = {
                ...pool,
                used: pool.used - restoreCount,
              };
            });

            return {
              character: {
                ...state.character,
                hitDicePools,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Concentration management
        startConcentration: (spellName, spellId, castAt) => {
          set(state => ({
            character: {
              ...state.character,
              concentration: {
                isConcentrating: true,
                spellName,
                spellId,
                castAt,
                startedAt: new Date().toISOString(),
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        stopConcentration: () => {
          set(state => ({
            character: {
              ...state.character,
              concentration: {
                isConcentrating: false,
                spellName: undefined,
                spellId: undefined,
                castAt: undefined,
                startedAt: undefined,
              },
              // Auto-dismiss concentration summons
              summons: (state.character.summons || []).filter(
                s => !s.requiresConcentration
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        isConcentratingOn: spellName => {
          const state = get();
          return (
            state.character.concentration.isConcentrating &&
            state.character.concentration.spellName === spellName
          );
        },

        // Conditions and diseases management
        addCondition: (
          conditionName,
          source,
          description,
          count = 1,
          notes,
          icon,
          kind
        ) => {
          set(state => {
            const newCondition: ActiveCondition = {
              id: `${conditionName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`,
              name: conditionName,
              source,
              description,
              stackable: conditionName.toLowerCase() === 'exhaustion',
              count,
              appliedAt: new Date().toISOString(),
              notes,
              ...(isConditionIconName(icon) ? { icon } : {}),
              ...(kind ? { kind } : {}),
            };

            return {
              character: {
                ...state.character,
                conditionsAndDiseases: {
                  ...state.character.conditionsAndDiseases,
                  activeConditions: [
                    ...state.character.conditionsAndDiseases.activeConditions,
                    newCondition,
                  ],
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateCondition: (conditionId, updates) => {
          set(state => {
            const updatedConditions =
              state.character.conditionsAndDiseases.activeConditions.map(
                condition =>
                  condition.id === conditionId
                    ? { ...condition, ...updates }
                    : condition
              );

            return {
              character: {
                ...state.character,
                conditionsAndDiseases: {
                  ...state.character.conditionsAndDiseases,
                  activeConditions: updatedConditions,
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        removeCondition: conditionId => {
          set(state => {
            const filteredConditions =
              state.character.conditionsAndDiseases.activeConditions.filter(
                condition => condition.id !== conditionId
              );

            return {
              character: {
                ...state.character,
                conditionsAndDiseases: {
                  ...state.character.conditionsAndDiseases,
                  activeConditions: filteredConditions,
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        addDisease: (diseaseName, source, description, onsetTime, notes) => {
          set(state => {
            const newDisease: ActiveDisease = {
              id: `${diseaseName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`,
              name: diseaseName,
              source,
              description,
              onsetTime,
              appliedAt: new Date().toISOString(),
              notes,
            };

            return {
              character: {
                ...state.character,
                conditionsAndDiseases: {
                  ...state.character.conditionsAndDiseases,
                  activeDiseases: [
                    ...state.character.conditionsAndDiseases.activeDiseases,
                    newDisease,
                  ],
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateDisease: (diseaseId, updates) => {
          set(state => {
            const updatedDiseases =
              state.character.conditionsAndDiseases.activeDiseases.map(
                disease =>
                  disease.id === diseaseId
                    ? { ...disease, ...updates }
                    : disease
              );

            return {
              character: {
                ...state.character,
                conditionsAndDiseases: {
                  ...state.character.conditionsAndDiseases,
                  activeDiseases: updatedDiseases,
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        removeDisease: diseaseId => {
          set(state => {
            const filteredDiseases =
              state.character.conditionsAndDiseases.activeDiseases.filter(
                disease => disease.id !== diseaseId
              );

            return {
              character: {
                ...state.character,
                conditionsAndDiseases: {
                  ...state.character.conditionsAndDiseases,
                  activeDiseases: filteredDiseases,
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        setExhaustionVariant: variant => {
          set(state => ({
            character: {
              ...state.character,
              conditionsAndDiseases: {
                ...state.character.conditionsAndDiseases,
                exhaustionVariant: variant,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        clearAllConditions: () => {
          set(state => {
            if (
              state.character.conditionsAndDiseases.activeConditions.length ===
              0
            )
              return {};
            return {
              character: {
                ...state.character,
                conditionsAndDiseases: {
                  ...state.character.conditionsAndDiseases,
                  activeConditions: [],
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        clearNonBuffConditions: () => {
          set(state => {
            const activeConditions =
              state.character.conditionsAndDiseases.activeConditions;
            if (!activeConditions.some(condition => condition.kind !== 'buff'))
              return {};
            return {
              character: {
                ...state.character,
                conditionsAndDiseases: {
                  ...state.character.conditionsAndDiseases,
                  activeConditions: activeConditions.filter(
                    condition => condition.kind === 'buff'
                  ),
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        clearAllDiseases: () => {
          set(state => {
            if (
              state.character.conditionsAndDiseases.activeDiseases.length === 0
            )
              return {};
            return {
              character: {
                ...state.character,
                conditionsAndDiseases: {
                  ...state.character.conditionsAndDiseases,
                  activeDiseases: [],
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // XP management
        addExperience: xpToAdd => {
          set(state => ({
            character: {
              ...state.character,
              experience: Math.max(0, state.character.experience + xpToAdd),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        setExperience: newXP => {
          set(state => ({
            character: {
              ...state.character,
              experience: Math.max(0, newXP),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        applyDmXpAward: award => {
          const { character } = get();
          const plan = planDmXpAward(character, award);
          if (plan.status === 'duplicate') {
            return { status: 'duplicate' as const, becamePending: false };
          }
          const applied = character.appliedDmXpAwardIds ?? [];
          set(state => ({
            character: {
              ...state.character,
              experience: plan.newXP,
              appliedDmXpAwardIds: [...applied, award.id].slice(-150),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
          return {
            status: 'applied' as const,
            becamePending: plan.becamePending,
          };
        },

        // Rich text content management
        addFeature: feature => {
          set(state => {
            const newFeature: RichTextContent = {
              ...feature,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            return {
              character: {
                ...state.character,
                features: [...state.character.features, newFeature],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateFeature: (id, updates) => {
          set(state => ({
            character: {
              ...state.character,
              features: state.character.features.map(feature =>
                feature.id === id
                  ? {
                      ...feature,
                      ...updates,
                      updatedAt: new Date().toISOString(),
                    }
                  : feature
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        deleteFeature: id => {
          set(state => ({
            character: {
              ...state.character,
              features: state.character.features.filter(
                feature => feature.id !== id
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        addTrait: trait => {
          set(state => {
            const newTrait: RichTextContent = {
              ...trait,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            return {
              character: {
                ...state.character,
                traits: [...state.character.traits, newTrait],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateTrait: (id, updates) => {
          set(state => ({
            character: {
              ...state.character,
              traits: state.character.traits.map(trait =>
                trait.id === id
                  ? {
                      ...trait,
                      ...updates,
                      updatedAt: new Date().toISOString(),
                    }
                  : trait
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        deleteTrait: id => {
          set(state => ({
            character: {
              ...state.character,
              traits: state.character.traits.filter(trait => trait.id !== id),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        addNote: (
          note: Omit<RichTextContent, 'id' | 'createdAt' | 'updatedAt'>
        ) => {
          set(state => {
            const newNote: RichTextContent = {
              ...note,
              id: generateId(),
              order: state.character.notes.length, // Set order to the end
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            return {
              character: {
                ...state.character,
                notes: [...state.character.notes, newNote],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateNote: (id: string, updates: Partial<RichTextContent>) => {
          set(state => ({
            character: {
              ...state.character,
              notes: state.character.notes.map(note =>
                note.id === id
                  ? { ...note, ...updates, updatedAt: new Date().toISOString() }
                  : note
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        deleteNote: (id: string) => {
          set(state => ({
            character: {
              ...state.character,
              notes: state.character.notes.filter(note => note.id !== id),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        reorderNotes: (sourceIndex: number, destinationIndex: number) => {
          set(state => {
            const notes = [...state.character.notes];
            const [removed] = notes.splice(sourceIndex, 1);
            notes.splice(destinationIndex, 0, removed);

            // Update order property
            const updatedNotes = notes.map((note, index) => ({
              ...note,
              order: index,
              updatedAt: new Date().toISOString(),
            }));

            return {
              character: {
                ...state.character,
                notes: updatedNotes,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Trackable trait management
        addTrackableTrait: trait => {
          set(state => {
            const newTrait: TrackableTrait = {
              ...trait,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            // Also add as extended feature
            const newExtendedFeature: ExtendedFeature = {
              ...newTrait,
              sourceType: 'other' as const,
              sourceDetail: newTrait.source || undefined,
              displayOrder: (state.character.extendedFeatures || []).length,
              isPassive: newTrait.maxUses === 0,
            };

            return {
              character: {
                ...state.character,
                trackableTraits: [
                  ...(state.character.trackableTraits || []),
                  newTrait,
                ],
                extendedFeatures: [
                  ...(state.character.extendedFeatures || []),
                  newExtendedFeature,
                ],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateTrackableTrait: (id, updates) => {
          set(state => {
            const updatedTraits = (state.character.trackableTraits || []).map(
              trait =>
                trait.id === id
                  ? {
                      ...trait,
                      ...updates,
                      updatedAt: new Date().toISOString(),
                    }
                  : trait
            );

            // Also update corresponding extended feature
            const updatedExtendedFeatures = (
              state.character.extendedFeatures || []
            ).map(feature =>
              feature.id === id
                ? {
                    ...feature,
                    ...updates,
                    sourceDetail: updates.source || feature.sourceDetail,
                    isPassive:
                      (updates.maxUses !== undefined
                        ? updates.maxUses
                        : feature.maxUses) === 0,
                    updatedAt: new Date().toISOString(),
                  }
                : feature
            );

            return {
              character: {
                ...state.character,
                trackableTraits: updatedTraits,
                extendedFeatures: updatedExtendedFeatures,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        deleteTrackableTrait: id => {
          set(state => ({
            character: {
              ...state.character,
              trackableTraits: (state.character.trackableTraits || []).filter(
                trait => trait.id !== id
              ),
              extendedFeatures: (state.character.extendedFeatures || []).filter(
                feature => feature.id !== id
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        useTrackableTrait: id => {
          set(state => {
            const updatedTraits = (state.character.trackableTraits || []).map(
              trait =>
                trait.id === id
                  ? {
                      ...trait,
                      usedUses: Math.min(
                        trait.usedUses + 1,
                        calculateTraitMaxUses(trait, state.character.level)
                      ),
                      updatedAt: new Date().toISOString(),
                    }
                  : trait
            );

            // Also update corresponding extended feature
            const updatedExtendedFeatures = (
              state.character.extendedFeatures || []
            ).map(feature =>
              feature.id === id
                ? {
                    ...feature,
                    usedUses: Math.min(
                      feature.usedUses + 1,
                      calculateTraitMaxUses(feature, state.character.level)
                    ),
                    updatedAt: new Date().toISOString(),
                  }
                : feature
            );

            return {
              character: {
                ...state.character,
                trackableTraits: updatedTraits,
                extendedFeatures: updatedExtendedFeatures,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        resetTrackableTraits: restType => {
          set(state => {
            const updatedTraits = (state.character.trackableTraits || []).map(
              trait =>
                trait.restType === restType || restType === 'long'
                  ? {
                      ...trait,
                      usedUses: 0,
                      updatedAt: new Date().toISOString(),
                    }
                  : trait
            );

            // Also update corresponding extended features
            const updatedExtendedFeatures = (
              state.character.extendedFeatures || []
            ).map(feature =>
              feature.restType === restType || restType === 'long'
                ? {
                    ...feature,
                    usedUses: 0,
                    updatedAt: new Date().toISOString(),
                  }
                : feature
            );

            return {
              character: {
                ...state.character,
                trackableTraits: updatedTraits,
                extendedFeatures: updatedExtendedFeatures,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Extended feature management actions
        addExtendedFeature: feature => {
          set(state => {
            const newFeature: ExtendedFeature = {
              ...feature,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            // Also add as trackable trait
            const newTrackableTrait: TrackableTrait = {
              id: newFeature.id,
              name: newFeature.name,
              description: newFeature.description,
              maxUses: newFeature.maxUses,
              usedUses: newFeature.usedUses,
              restType: newFeature.restType,
              source: newFeature.sourceDetail || newFeature.source,
              scaleWithProficiency: newFeature.scaleWithProficiency,
              proficiencyMultiplier: newFeature.proficiencyMultiplier,
              createdAt: newFeature.createdAt,
              updatedAt: newFeature.updatedAt,
            };

            return {
              character: {
                ...state.character,
                extendedFeatures: [
                  ...(state.character.extendedFeatures || []),
                  newFeature,
                ],
                trackableTraits: [
                  ...(state.character.trackableTraits || []),
                  newTrackableTrait,
                ],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateExtendedFeature: (id, updates) => {
          set(state => {
            const updatedFeatures = (
              state.character.extendedFeatures || []
            ).map(feature =>
              feature.id === id
                ? {
                    ...feature,
                    ...updates,
                    updatedAt: new Date().toISOString(),
                  }
                : feature
            );

            // Also update corresponding trackable trait
            const updatedTraits = (state.character.trackableTraits || []).map(
              trait =>
                trait.id === id
                  ? {
                      ...trait,
                      ...updates,
                      source:
                        updates.sourceDetail || updates.source || trait.source,
                      updatedAt: new Date().toISOString(),
                    }
                  : trait
            );

            return {
              character: {
                ...state.character,
                extendedFeatures: updatedFeatures,
                trackableTraits: updatedTraits,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        deleteExtendedFeature: id => {
          set(state => ({
            character: {
              ...state.character,
              extendedFeatures: (state.character.extendedFeatures || []).filter(
                feature => feature.id !== id
              ),
              trackableTraits: (state.character.trackableTraits || []).filter(
                trait => trait.id !== id
              ),
              favoriteFeatureIds: (
                state.character.favoriteFeatureIds || []
              ).filter(fid => fid !== id),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        useExtendedFeature: id => {
          set(state => {
            const updatedFeatures = (
              state.character.extendedFeatures || []
            ).map(feature =>
              feature.id === id
                ? {
                    ...feature,
                    usedUses: Math.min(
                      feature.usedUses + 1,
                      calculateTraitMaxUses(feature, state.character.level)
                    ),
                    updatedAt: new Date().toISOString(),
                  }
                : feature
            );

            // Also update corresponding trackable trait
            const updatedTraits = (state.character.trackableTraits || []).map(
              trait =>
                trait.id === id
                  ? {
                      ...trait,
                      usedUses: Math.min(
                        trait.usedUses + 1,
                        calculateTraitMaxUses(trait, state.character.level)
                      ),
                      updatedAt: new Date().toISOString(),
                    }
                  : trait
            );

            return {
              character: {
                ...state.character,
                extendedFeatures: updatedFeatures,
                trackableTraits: updatedTraits,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        resetExtendedFeatures: restType => {
          set(state => {
            const updatedFeatures = (
              state.character.extendedFeatures || []
            ).map(feature =>
              feature.restType === restType || restType === 'long'
                ? {
                    ...feature,
                    usedUses: 0,
                    updatedAt: new Date().toISOString(),
                  }
                : feature
            );

            // Also update corresponding trackable traits
            const updatedTraits = (state.character.trackableTraits || []).map(
              trait =>
                trait.restType === restType || restType === 'long'
                  ? {
                      ...trait,
                      usedUses: 0,
                      updatedAt: new Date().toISOString(),
                    }
                  : trait
            );

            return {
              character: {
                ...state.character,
                extendedFeatures: updatedFeatures,
                trackableTraits: updatedTraits,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        reorderExtendedFeatures: (sourceId, targetId) => {
          set(state => {
            const current = state.character.extendedFeatures || [];
            const sourceIndex = current.findIndex(f => f.id === sourceId);
            const targetIndex = current.findIndex(f => f.id === targetId);
            if (
              sourceIndex < 0 ||
              targetIndex < 0 ||
              sourceIndex === targetIndex
            )
              return state;

            const reordered = [...current];
            const [movedFeature] = reordered.splice(sourceIndex, 1);
            reordered.splice(targetIndex, 0, movedFeature);
            const updatedAt = new Date().toISOString();
            const features = reordered.map((feature, index) =>
              feature.displayOrder === index
                ? feature
                : { ...feature, displayOrder: index, updatedAt }
            );

            return {
              character: { ...state.character, extendedFeatures: features },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        toggleFavoriteFeature: id => {
          set(state => {
            const favorites = state.character.favoriteFeatureIds || [];
            const isFavorite = favorites.includes(id);
            return {
              character: {
                ...state.character,
                favoriteFeatureIds: isFavorite
                  ? favorites.filter(fid => fid !== id)
                  : [...favorites, id],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        setSheetFavorite: (kind, id, pinned) => {
          set(state => {
            const current = resolveSheetFavorites(state.character);
            const has = current.some(f => f.kind === kind && f.id === id);
            if (pinned === has) return state;
            const toggle = (ids: string[]) =>
              pinned ? [...ids, id] : ids.filter(existing => existing !== id);
            const next = pinned
              ? [...current, { kind, id }]
              : current.filter(f => !(f.kind === kind && f.id === id));
            const favoriteFeatureIds = state.character.favoriteFeatureIds ?? [];
            const favoriteSpells =
              state.character.spellbook?.favoriteSpells ?? [];
            return {
              character: {
                ...state.character,
                sheetFavorites: next,
                ...(kind === 'feature'
                  ? { favoriteFeatureIds: toggle(favoriteFeatureIds) }
                  : {}),
                ...(kind === 'spell'
                  ? {
                      spellbook: {
                        ...state.character.spellbook,
                        favoriteSpells: toggle(favoriteSpells),
                      },
                    }
                  : {}),
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        migrateTraitsToExtendedFeatures: () => {
          set(state => {
            const existingTraits = state.character.trackableTraits || [];
            const existingExtended = state.character.extendedFeatures || [];

            // Only migrate if there are traits and no extended features yet
            if (existingTraits.length === 0 || existingExtended.length > 0) {
              return state;
            }

            const migratedFeatures: ExtendedFeature[] = existingTraits.map(
              (trait, index) => ({
                ...trait,
                sourceType: 'other' as const,
                sourceDetail: trait.source || undefined,
                displayOrder: index,
                isPassive: trait.maxUses === 0,
              })
            );

            return {
              character: {
                ...state.character,
                extendedFeatures: migratedFeatures,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Language management
        addLanguage: (
          language: Omit<Language, 'id' | 'createdAt' | 'updatedAt'>
        ) => {
          set(state => {
            const newLanguage: Language = {
              ...language,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            return {
              character: {
                ...state.character,
                languages: [...(state.character.languages || []), newLanguage],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        deleteLanguage: (id: string) => {
          set(state => ({
            character: {
              ...state.character,
              languages: (state.character.languages || []).filter(
                lang => lang.id !== id
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // Tool proficiency management
        addToolProficiency: (
          tool: Omit<ToolProficiency, 'id' | 'createdAt' | 'updatedAt'>
        ) => {
          set(state => {
            const newTool: ToolProficiency = {
              ...tool,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            return {
              character: {
                ...state.character,
                toolProficiencies: [
                  ...(state.character.toolProficiencies || []),
                  newTool,
                ],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateToolProficiency: (
          id: string,
          updates: Partial<ToolProficiency>
        ) => {
          set(state => ({
            character: {
              ...state.character,
              toolProficiencies: (state.character.toolProficiencies || []).map(
                tool =>
                  tool.id === id
                    ? {
                        ...tool,
                        ...updates,
                        updatedAt: new Date().toISOString(),
                      }
                    : tool
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        deleteToolProficiency: (id: string) => {
          set(state => ({
            character: {
              ...state.character,
              toolProficiencies: (
                state.character.toolProficiencies || []
              ).filter(tool => tool.id !== id),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // Damage immunities
        addDamageImmunity: (type: string) => {
          set(state => {
            const current = state.character.damageImmunities || [];
            if (current.includes(type)) return state;
            return {
              character: {
                ...state.character,
                damageImmunities: [...current, type],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          });
        },
        removeDamageImmunity: (type: string) => {
          set(state => ({
            character: {
              ...state.character,
              damageImmunities: (state.character.damageImmunities || []).filter(
                t => t !== type
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as const,
          }));
        },

        // Damage resistances
        addDamageResistance: (type: string) => {
          set(state => {
            const current = state.character.damageResistances || [];
            if (current.includes(type)) return state;
            return {
              character: {
                ...state.character,
                damageResistances: [...current, type],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          });
        },
        removeDamageResistance: (type: string) => {
          set(state => ({
            character: {
              ...state.character,
              damageResistances: (
                state.character.damageResistances || []
              ).filter(t => t !== type),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as const,
          }));
        },

        // Condition immunities
        addConditionImmunity: (condition: string) => {
          set(state => {
            const current = state.character.conditionImmunities || [];
            if (current.includes(condition)) return state;
            return {
              character: {
                ...state.character,
                conditionImmunities: [...current, condition],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          });
        },
        removeConditionImmunity: (condition: string) => {
          set(state => ({
            character: {
              ...state.character,
              conditionImmunities: (
                state.character.conditionImmunities || []
              ).filter(c => c !== condition),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as const,
          }));
        },

        // Senses management
        addSense: (
          sense: Omit<
            import('@/types/character').CharacterSense,
            'id' | 'createdAt' | 'updatedAt'
          >
        ) => {
          set(state => {
            const newSense: import('@/types/character').CharacterSense = {
              ...sense,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            return {
              character: {
                ...state.character,
                senses: [...(state.character.senses || []), newSense],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          });
        },
        updateSense: (
          id: string,
          updates: Partial<import('@/types/character').CharacterSense>
        ) => {
          set(state => ({
            character: {
              ...state.character,
              senses: (state.character.senses || []).map(s =>
                s.id === id
                  ? { ...s, ...updates, updatedAt: new Date().toISOString() }
                  : s
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as const,
          }));
        },
        removeSense: (id: string) => {
          set(state => ({
            character: {
              ...state.character,
              senses: (state.character.senses || []).filter(s => s.id !== id),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as const,
          }));
        },

        // Temporary buffs management
        addBuff: buff => {
          const now = new Date().toISOString();
          const newBuff: TemporaryBuff = {
            ...buff,
            id: `buff-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            createdAt: now,
            updatedAt: now,
          };
          set(state => ({
            character: {
              ...state.character,
              temporaryBuffs: [
                ...(state.character.temporaryBuffs || []),
                newBuff,
              ],
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as const,
          }));
        },

        updateBuff: (id, updates) => {
          set(state => ({
            character: {
              ...state.character,
              temporaryBuffs: (state.character.temporaryBuffs || []).map(b =>
                b.id === id
                  ? { ...b, ...updates, updatedAt: new Date().toISOString() }
                  : b
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as const,
          }));
        },

        deleteBuff: id => {
          set(state => ({
            character: {
              ...state.character,
              temporaryBuffs: (state.character.temporaryBuffs || []).filter(
                b => b.id !== id
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as const,
          }));
        },

        toggleBuff: id => {
          set(state => {
            const buffs = state.character.temporaryBuffs || [];
            const buff = buffs.find(b => b.id === id);
            if (!buff) return state;

            const nowActive = !buff.isActive;
            const updatedBuffs = buffs.map(b =>
              b.id === id
                ? {
                    ...b,
                    isActive: nowActive,
                    updatedAt: new Date().toISOString(),
                  }
                : b
            );

            // Handle side effects of toggling
            let hitPoints = { ...state.character.hitPoints };
            let damageResistances = [
              ...(state.character.damageResistances || []),
            ];
            let damageImmunities = [
              ...(state.character.damageImmunities || []),
            ];
            let conditionImmunities = [
              ...(state.character.conditionImmunities || []),
            ];

            for (const effect of buff.effects) {
              if (effect.targetStat === 'tempHp' && effect.mode === 'grant') {
                if (nowActive) {
                  hitPoints = {
                    ...hitPoints,
                    temporary: Math.max(hitPoints.temporary, effect.value),
                  };
                } else {
                  hitPoints = {
                    ...hitPoints,
                    temporary: Math.max(0, hitPoints.temporary - effect.value),
                  };
                }
              }

              if (
                effect.targetStat === 'damageResistance' &&
                effect.targetDamageType
              ) {
                if (nowActive) {
                  if (!damageResistances.includes(effect.targetDamageType)) {
                    damageResistances.push(effect.targetDamageType);
                  }
                } else {
                  damageResistances = damageResistances.filter(
                    r => r !== effect.targetDamageType
                  );
                }
              }

              if (
                effect.targetStat === 'damageImmunity' &&
                effect.targetDamageType
              ) {
                if (nowActive) {
                  if (!damageImmunities.includes(effect.targetDamageType)) {
                    damageImmunities.push(effect.targetDamageType);
                  }
                } else {
                  damageImmunities = damageImmunities.filter(
                    r => r !== effect.targetDamageType
                  );
                }
              }

              if (
                effect.targetStat === 'conditionImmunity' &&
                effect.targetCondition
              ) {
                if (nowActive) {
                  if (!conditionImmunities.includes(effect.targetCondition)) {
                    conditionImmunities.push(effect.targetCondition);
                  }
                } else {
                  conditionImmunities = conditionImmunities.filter(
                    c => c !== effect.targetCondition
                  );
                }
              }
            }

            return {
              character: {
                ...state.character,
                temporaryBuffs: updatedBuffs,
                hitPoints,
                damageResistances,
                damageImmunities,
                conditionImmunities,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          });
        },

        clearAllBuffs: () => {
          set(state => ({
            character: {
              ...state.character,
              temporaryBuffs: [],
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as const,
          }));
        },

        // Rest management (centralized)
        takeShortRest: () => {
          set(state => {
            const { character } = state;

            // Reset short rest abilities (trackableTraits and extendedFeatures)
            const resetTrackableTraits = character.trackableTraits.map(trait =>
              trait.restType === 'short' ? { ...trait, usedUses: 0 } : trait
            );

            const resetExtendedFeatures = character.extendedFeatures.map(
              feature =>
                feature.restType === 'short' && !feature.isPassive
                  ? { ...feature, usedUses: 0 }
                  : feature
            );

            // Reset short rest weapon charges
            const resetWeapons = character.weapons.map(weapon => {
              if (!weapon.charges || weapon.charges.length === 0) return weapon;

              const resetCharges = weapon.charges.map(charge =>
                charge.restType === 'short'
                  ? { ...charge, usedCharges: 0 }
                  : charge
              );

              // Only update weapon if any charges were reset
              const hasResetCharges = weapon.charges.some(
                c => c.restType === 'short'
              );
              if (!hasResetCharges) return weapon;

              return {
                ...weapon,
                charges: resetCharges,
                updatedAt: new Date().toISOString(),
              };
            });

            // Reset short rest magic item charges
            const resetMagicItems = character.magicItems.map(item => {
              if (!item.charges || item.charges.length === 0) return item;

              const resetCharges = item.charges.map(charge =>
                charge.restType === 'short'
                  ? { ...charge, usedCharges: 0 }
                  : charge
              );

              // Only update item if any charges were reset
              const hasResetCharges = item.charges.some(
                c => c.restType === 'short'
              );
              if (!hasResetCharges) return item;

              return {
                ...item,
                charges: resetCharges,
                updatedAt: new Date().toISOString(),
              };
            });

            // Reset Pact Magic slots (if Warlock)
            let resetPactMagic = character.pactMagic;
            if (resetPactMagic) {
              resetPactMagic = {
                ...resetPactMagic,
                slots: {
                  ...resetPactMagic.slots,
                  used: 0,
                },
              };
            }

            // Reset reaction
            const resetReaction = {
              hasUsedReaction: false,
            };

            // Reset class resources per each resource's short-rest rule
            const resetClassResources = {
              ...(character.classResources ?? {}),
            };
            for (const active of getActiveClassResources(character)) {
              const rule = active.definition.getShortRestReset(
                active.classLevel
              );
              if (rule === 0) continue;
              const current =
                resetClassResources[active.definition.id]?.usesExpended ?? 0;
              resetClassResources[active.definition.id] = {
                ...resetClassResources[active.definition.id],
                usesExpended: rule === 'all' ? 0 : Math.max(0, current - 1),
              };
            }

            return {
              character: {
                ...character,
                trackableTraits: resetTrackableTraits,
                extendedFeatures: resetExtendedFeatures,
                weapons: resetWeapons,
                magicItems: resetMagicItems,
                pactMagic: resetPactMagic,
                reaction: resetReaction,
                classResources: resetClassResources,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        takeLongRest: () => {
          set(state => {
            const { character } = state;

            // Reset ALL abilities (both short and long rest)
            const resetTrackableTraits = character.trackableTraits.map(
              trait => ({
                ...trait,
                usedUses: 0,
              })
            );

            const resetExtendedFeatures = character.extendedFeatures.map(
              feature =>
                feature.isPassive ? feature : { ...feature, usedUses: 0 }
            );

            // Reset ALL weapon charges (both short and long rest)
            const resetWeapons = character.weapons.map(weapon => {
              if (!weapon.charges || weapon.charges.length === 0) return weapon;

              return {
                ...weapon,
                charges: weapon.charges.map(charge => ({
                  ...charge,
                  usedCharges: 0,
                })),
                updatedAt: new Date().toISOString(),
              };
            });

            // Reset ALL magic item charges (short, long, and dawn rest types)
            const resetMagicItems = character.magicItems.map(item => {
              if (!item.charges || item.charges.length === 0) return item;

              return {
                ...item,
                charges: item.charges.map(charge => ({
                  ...charge,
                  usedCharges: 0,
                })),
                updatedAt: new Date().toISOString(),
              };
            });

            // Reset free casts on all spells (innate / at-will tracking)
            const resetSpells = character.spells.map(spell =>
              spell.freeCastsUsed ? { ...spell, freeCastsUsed: 0 } : spell
            );

            // Reset ALL spell slots
            const resetSpellSlots = { ...character.spellSlots };
            for (let level = 1; level <= 9; level++) {
              const slot = character.spellSlots[level as keyof SpellSlots];
              if (slot) {
                resetSpellSlots[level as keyof SpellSlots] = {
                  ...slot,
                  used: 0,
                };
              }
            }

            // Reset Pact Magic slots (if Warlock)
            let resetPactMagic = character.pactMagic;
            if (resetPactMagic) {
              resetPactMagic = {
                ...resetPactMagic,
                slots: {
                  ...resetPactMagic.slots,
                  used: 0,
                },
              };
            }

            // Reset ALL hit dice
            const resetHitDicePools = { ...character.hitDicePools };
            Object.keys(resetHitDicePools).forEach(dieType => {
              resetHitDicePools[dieType] = {
                ...resetHitDicePools[dieType],
                used: 0,
              };
            });

            // Reset HP to max (remove temp HP, heal to full)
            const resetHitPoints = {
              ...character.hitPoints,
              current: character.hitPoints.max,
              temporary: 0,
              deathSaves: undefined, // Clear death saves
            };

            // Reset reaction
            const resetReaction = {
              hasUsedReaction: false,
            };

            // Reset temp AC (deactivate but preserve saved value)
            const resetIsTempACActive = false;

            // Reset all class resources (long rest restores everything)
            const resetClassResources = Object.fromEntries(
              Object.entries(character.classResources ?? {}).map(
                ([id, usage]) => [id, { ...usage, usesExpended: 0 }]
              )
            );

            // Deactivate all temporary buffs (preserve them for re-enabling)
            const deactivatedBuffs = (character.temporaryBuffs || []).map(
              buff =>
                buff.isActive
                  ? {
                      ...buff,
                      isActive: false,
                      updatedAt: new Date().toISOString(),
                    }
                  : buff
            );

            // Reset summons HP to max, clear temp HP and conditions
            const resetSummons = character.summons?.map(summon => ({
              ...summon,
              entity: {
                ...summon.entity,
                currentHp: summon.entity.maxHp,
                tempHp: 0,
                conditions: summon.entity.conditions.filter(
                  c => c.source === 'dm'
                ),
              },
            }));

            return {
              character: {
                ...character,
                trackableTraits: resetTrackableTraits,
                extendedFeatures: resetExtendedFeatures,
                weapons: resetWeapons,
                magicItems: resetMagicItems,
                spells: resetSpells,
                spellSlots: resetSpellSlots,
                pactMagic: resetPactMagic,
                hitDicePools: resetHitDicePools,
                hitPoints: resetHitPoints,
                reaction: resetReaction,
                isTempACActive: resetIsTempACActive,
                classResources: resetClassResources,
                temporaryBuffs: deactivatedBuffs,
                summons: resetSummons,
                daysSpent: (character.daysSpent || 0) + 1,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Campaign tracking
        updateDaysSpent: (days: number) => {
          if (!Number.isFinite(days)) return;
          set(state => ({
            character: {
              ...state.character,
              daysSpent: Math.max(0, days),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as SaveStatus,
          }));
        },

        incrementDaysSpent: (amount = 1) => {
          // Callers may hand this straight to an onClick, so the argument can
          // be an event object; never let that turn daysSpent into NaN.
          const step = Number.isFinite(amount) ? amount : 1;
          set(state => ({
            character: {
              ...state.character,
              daysSpent: Math.max(0, (state.character.daysSpent || 0) + step),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as SaveStatus,
          }));
        },

        toggleShareHpWithParty: () => {
          set(state => ({
            character: {
              ...state.character,
              shareHpWithParty: !(state.character.shareHpWithParty ?? true),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as SaveStatus,
          }));
        },

        setSharePartyView: enabled =>
          set(state => {
            if ((state.character.sharePartyView ?? true) === enabled) {
              return state;
            }
            return {
              character: { ...state.character, sharePartyView: enabled },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          }),

        updateCharacterBackground: updates => {
          set(state => ({
            character: {
              ...state.character,
              characterBackground: {
                ...state.character.characterBackground,
                ...updates,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving' as SaveStatus,
          }));
        },

        // Weapon management actions
        addWeapon: weapon => {
          set(state => {
            const newWeapon: Weapon = {
              ...weapon,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            return {
              character: {
                ...state.character,
                weapons: [...state.character.weapons, newWeapon],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateWeapon: (id, updates) => {
          set(state => ({
            character: {
              ...state.character,
              weapons: state.character.weapons.map(weapon =>
                weapon.id === id
                  ? {
                      ...weapon,
                      ...updates,
                      updatedAt: new Date().toISOString(),
                    }
                  : weapon
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        deleteWeapon: id => {
          set(state => ({
            character: {
              ...state.character,
              weapons: state.character.weapons.filter(
                weapon => weapon.id !== id
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        equipWeapon: (id, equipped) => {
          set(state => ({
            character: {
              ...state.character,
              weapons: state.character.weapons.map(weapon =>
                weapon.id === id
                  ? {
                      ...weapon,
                      isEquipped: equipped,
                      updatedAt: new Date().toISOString(),
                    }
                  : weapon
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        reorderWeapons: (sourceId: string, destinationId: string) => {
          set(state => {
            const updatedWeapons = reorderEquipmentById(
              state.character.weapons,
              sourceId,
              destinationId
            );
            if (!updatedWeapons) return state;

            return {
              character: {
                ...state.character,
                weapons: updatedWeapons,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        expendWeaponCharge: (weaponId, chargeId) => {
          set(state => {
            const updatedWeapons = state.character.weapons.map(weapon => {
              if (weapon.id !== weaponId || !weapon.charges) return weapon;

              const updatedCharges = weapon.charges.map(charge => {
                if (charge.id !== chargeId) return charge;

                const maxCharges = calculateWeaponChargeMax(
                  charge,
                  state.character.level
                );
                const currentUsed = charge.usedCharges || 0;

                // Don't exceed max charges
                if (currentUsed >= maxCharges) return charge;

                return {
                  ...charge,
                  usedCharges: currentUsed + 1,
                };
              });

              return {
                ...weapon,
                charges: updatedCharges,
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: {
                ...state.character,
                weapons: updatedWeapons,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        restoreWeaponCharge: (weaponId, chargeId) => {
          set(state => {
            const updatedWeapons = state.character.weapons.map(weapon => {
              if (weapon.id !== weaponId || !weapon.charges) return weapon;

              const updatedCharges = weapon.charges.map(charge => {
                if (charge.id !== chargeId) return charge;

                const currentUsed = charge.usedCharges || 0;

                // Don't go below 0
                if (currentUsed <= 0) return charge;

                return {
                  ...charge,
                  usedCharges: currentUsed - 1,
                };
              });

              return {
                ...weapon,
                charges: updatedCharges,
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: {
                ...state.character,
                weapons: updatedWeapons,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        setWeaponChargeUsed: (weaponId, chargeId, usedCount) => {
          set(state => {
            const updatedWeapons = state.character.weapons.map(weapon => {
              if (weapon.id !== weaponId || !weapon.charges) return weapon;

              const updatedCharges = weapon.charges.map(charge => {
                if (charge.id !== chargeId) return charge;

                const maxCharges = calculateWeaponChargeMax(
                  charge,
                  state.character.level
                );

                // Clamp between 0 and max
                const clampedUsed = Math.max(
                  0,
                  Math.min(usedCount, maxCharges)
                );

                return {
                  ...charge,
                  usedCharges: clampedUsed,
                };
              });

              return {
                ...weapon,
                charges: updatedCharges,
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: {
                ...state.character,
                weapons: updatedWeapons,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        expendWeaponChargePoolAbility: (weaponId, abilityId) => {
          set(state => {
            const updatedWeapons = state.character.weapons.map(weapon => {
              if (weapon.id !== weaponId || !weapon.chargePool) return weapon;

              const ability = weapon.chargePool.abilities.find(
                a => a.id === abilityId
              );
              if (!ability) return weapon;

              const newUsed = weapon.chargePool.usedCharges + ability.cost;
              if (newUsed > weapon.chargePool.maxCharges) return weapon;

              return {
                ...weapon,
                chargePool: {
                  ...weapon.chargePool,
                  usedCharges: newUsed,
                },
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: { ...state.character, weapons: updatedWeapons },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        restoreWeaponChargePool: (weaponId, amount) => {
          set(state => {
            const updatedWeapons = state.character.weapons.map(weapon => {
              if (weapon.id !== weaponId || !weapon.chargePool) return weapon;

              const newUsed = Math.max(
                0,
                weapon.chargePool.usedCharges - amount
              );

              return {
                ...weapon,
                chargePool: {
                  ...weapon.chargePool,
                  usedCharges: newUsed,
                },
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: { ...state.character, weapons: updatedWeapons },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        setWeaponChargePoolUsed: (weaponId, usedCount) => {
          set(state => {
            const updatedWeapons = state.character.weapons.map(weapon => {
              if (weapon.id !== weaponId || !weapon.chargePool) return weapon;

              const clamped = Math.max(
                0,
                Math.min(usedCount, weapon.chargePool.maxCharges)
              );

              return {
                ...weapon,
                chargePool: {
                  ...weapon.chargePool,
                  usedCharges: clamped,
                },
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: { ...state.character, weapons: updatedWeapons },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Magic item management actions
        addMagicItem: item => {
          set(state => {
            const newItem: MagicItem = {
              ...item,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            return {
              character: {
                ...state.character,
                magicItems: [...(state.character.magicItems || []), newItem],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateMagicItem: (id, updates) => {
          set(state => ({
            character: {
              ...state.character,
              magicItems: (state.character.magicItems || []).map(item =>
                item.id === id
                  ? { ...item, ...updates, updatedAt: new Date().toISOString() }
                  : item
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        deleteMagicItem: id => {
          set(state => ({
            character: {
              ...state.character,
              magicItems: (state.character.magicItems || []).filter(
                item => item.id !== id
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        attuneMagicItem: (id, attuned) => {
          set(state => ({
            character: {
              ...state.character,
              magicItems: (state.character.magicItems || []).map(item =>
                item.id === id
                  ? {
                      ...item,
                      isAttuned: attuned,
                      updatedAt: new Date().toISOString(),
                    }
                  : item
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        updateAttunementSlots: max => {
          set(state => ({
            character: {
              ...state.character,
              attunementSlots: {
                ...state.character.attunementSlots,
                max,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        reorderMagicItems: (sourceId: string, destinationId: string) => {
          set(state => {
            const updatedMagicItems = reorderEquipmentById(
              state.character.magicItems || [],
              sourceId,
              destinationId
            );
            if (!updatedMagicItems) return state;

            return {
              character: {
                ...state.character,
                magicItems: updatedMagicItems,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        expendMagicItemCharge: (itemId, chargeId) => {
          set(state => {
            const updatedMagicItems = state.character.magicItems.map(item => {
              if (item.id !== itemId || !item.charges) return item;

              const updatedCharges = item.charges.map(charge => {
                if (charge.id !== chargeId) return charge;

                const maxCharges = calculateMagicItemChargeMax(
                  charge,
                  state.character.level
                );
                const currentUsed = charge.usedCharges || 0;

                // Don't exceed max charges
                if (currentUsed >= maxCharges) return charge;

                return {
                  ...charge,
                  usedCharges: currentUsed + 1,
                };
              });

              return {
                ...item,
                charges: updatedCharges,
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: {
                ...state.character,
                magicItems: updatedMagicItems,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        restoreMagicItemCharge: (itemId, chargeId) => {
          set(state => {
            const updatedMagicItems = state.character.magicItems.map(item => {
              if (item.id !== itemId || !item.charges) return item;

              const updatedCharges = item.charges.map(charge => {
                if (charge.id !== chargeId) return charge;

                const currentUsed = charge.usedCharges || 0;

                // Don't go below 0
                if (currentUsed <= 0) return charge;

                return {
                  ...charge,
                  usedCharges: currentUsed - 1,
                };
              });

              return {
                ...item,
                charges: updatedCharges,
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: {
                ...state.character,
                magicItems: updatedMagicItems,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        setMagicItemChargeUsed: (itemId, chargeId, usedCount) => {
          set(state => {
            const updatedMagicItems = state.character.magicItems.map(item => {
              if (item.id !== itemId || !item.charges) return item;

              const updatedCharges = item.charges.map(charge => {
                if (charge.id !== chargeId) return charge;

                const maxCharges = calculateMagicItemChargeMax(
                  charge,
                  state.character.level
                );

                // Clamp between 0 and max
                const clampedUsed = Math.max(
                  0,
                  Math.min(usedCount, maxCharges)
                );

                return {
                  ...charge,
                  usedCharges: clampedUsed,
                };
              });

              return {
                ...item,
                charges: updatedCharges,
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: {
                ...state.character,
                magicItems: updatedMagicItems,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        expendChargePoolAbility: (itemId, abilityId) => {
          set(state => {
            const updatedMagicItems = state.character.magicItems.map(item => {
              if (item.id !== itemId || !item.chargePool) return item;

              const ability = item.chargePool.abilities.find(
                a => a.id === abilityId
              );
              if (!ability) return item;

              const remaining =
                item.chargePool.maxCharges - item.chargePool.usedCharges;
              if (ability.cost > remaining) return item;

              return {
                ...item,
                chargePool: {
                  ...item.chargePool,
                  usedCharges: item.chargePool.usedCharges + ability.cost,
                },
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: { ...state.character, magicItems: updatedMagicItems },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        restoreChargePool: (itemId, amount) => {
          set(state => {
            const updatedMagicItems = state.character.magicItems.map(item => {
              if (item.id !== itemId || !item.chargePool) return item;

              const newUsed = Math.max(0, item.chargePool.usedCharges - amount);

              return {
                ...item,
                chargePool: {
                  ...item.chargePool,
                  usedCharges: newUsed,
                },
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: { ...state.character, magicItems: updatedMagicItems },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        setChargePoolUsed: (itemId, usedCount) => {
          set(state => {
            const updatedMagicItems = state.character.magicItems.map(item => {
              if (item.id !== itemId || !item.chargePool) return item;

              const clamped = Math.max(
                0,
                Math.min(usedCount, item.chargePool.maxCharges)
              );

              return {
                ...item,
                chargePool: {
                  ...item.chargePool,
                  usedCharges: clamped,
                },
                updatedAt: new Date().toISOString(),
              };
            });

            return {
              character: { ...state.character, magicItems: updatedMagicItems },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Armor management
        addArmorItem: item => {
          set(state => {
            const newItem: ArmorItem = {
              ...item,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            return {
              character: {
                ...state.character,
                armorItems: [...(state.character.armorItems || []), newItem],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateArmorItem: (id, updates) => {
          set(state => ({
            character: {
              ...state.character,
              armorItems: state.character.armorItems.map(item =>
                item.id === id
                  ? { ...item, ...updates, updatedAt: new Date().toISOString() }
                  : item
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        deleteArmorItem: id => {
          set(state => ({
            character: {
              ...state.character,
              armorItems: state.character.armorItems.filter(
                item => item.id !== id
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        equipArmorItem: (id, equipped) => {
          set(state => ({
            character: {
              ...state.character,
              armorItems: state.character.armorItems.map(item =>
                item.id === id
                  ? {
                      ...item,
                      isEquipped: equipped,
                      updatedAt: new Date().toISOString(),
                    }
                  : item
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        reorderArmorItems: (sourceId: string, destinationId: string) => {
          set(state => {
            const updatedArmorItems = reorderEquipmentById(
              state.character.armorItems,
              sourceId,
              destinationId
            );
            if (!updatedArmorItems) return state;

            return {
              character: {
                ...state.character,
                armorItems: updatedArmorItems,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Inventory management
        addInventoryItem: item => {
          set(state => {
            const newItem: InventoryItem = {
              ...item,
              id: generateId(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };

            return {
              character: {
                ...state.character,
                inventoryItems: [
                  ...(state.character.inventoryItems || []),
                  newItem,
                ],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        updateInventoryItem: (id, updates) => {
          set(state => ({
            character: {
              ...state.character,
              inventoryItems: state.character.inventoryItems.map(item =>
                item.id === id
                  ? { ...item, ...updates, updatedAt: new Date().toISOString() }
                  : item
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        consumeInventoryCost: cost => {
          if (!cost) return true;
          if (!canPayInventoryCost(get().character, cost)) return false;
          set(state => ({
            character: {
              ...state.character,
              inventoryItems: state.character.inventoryItems.map(candidate =>
                candidate.id === cost.inventoryItemId
                  ? {
                      ...candidate,
                      quantity: candidate.quantity - cost.quantity,
                      updatedAt: new Date().toISOString(),
                    }
                  : candidate
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
          return true;
        },

        useWeapon: weaponId => {
          const weapon = get().character.weapons.find(w => w.id === weaponId);
          if (!weapon) return false;
          return get().consumeInventoryCost(weapon.inventoryCost);
        },

        deleteInventoryItem: id => {
          set(state => ({
            character: {
              ...state.character,
              inventoryItems: state.character.inventoryItems.filter(
                item => item.id !== id
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        updateItemQuantity: (id, quantity) => {
          set(state => ({
            character: {
              ...state.character,
              inventoryItems: state.character.inventoryItems.map(item =>
                item.id === id ? { ...item, quantity } : item
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        adjustItemQuantity: (id, delta) => {
          set(state => {
            if (!Number.isFinite(delta) || delta === 0) return state;
            const item = state.character.inventoryItems.find(
              candidate => candidate.id === id
            );
            if (!item) return state;
            const quantity = Math.max(0, item.quantity + Math.trunc(delta));
            if (quantity === item.quantity) return state;
            return {
              character: {
                ...state.character,
                inventoryItems: state.character.inventoryItems.map(candidate =>
                  candidate.id === id
                    ? {
                        ...candidate,
                        quantity,
                        updatedAt: new Date().toISOString(),
                      }
                    : candidate
                ),
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        reorderInventoryItems: (
          sourceIndex: number,
          destinationIndex: number
        ) => {
          set(state => {
            const inventoryItems = [...state.character.inventoryItems];
            const [removed] = inventoryItems.splice(sourceIndex, 1);
            inventoryItems.splice(destinationIndex, 0, removed);

            // Update all inventory items with new timestamps
            const updatedInventoryItems = inventoryItems.map(item => ({
              ...item,
              updatedAt: new Date().toISOString(),
            }));

            return {
              character: {
                ...state.character,
                inventoryItems: updatedInventoryItems,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Currency management
        updateCurrency: updates => {
          set(state => ({
            character: {
              ...state.character,
              currency: {
                ...state.character.currency,
                ...updates,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        addCurrency: (type, amount) => {
          set(state => ({
            character: {
              ...state.character,
              currency: {
                ...state.character.currency,
                [type]: (state.character.currency[type] || 0) + amount,
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        subtractCurrency: (type, amount) => {
          set(state => ({
            character: {
              ...state.character,
              currency: {
                ...state.character.currency,
                [type]: Math.max(
                  0,
                  (state.character.currency[type] || 0) - amount
                ),
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // Spellbook management
        addSpellToSpellbook: spellId => {
          set(state => {
            const isAlreadyKnown =
              state.character.spellbook.knownSpells.includes(spellId);
            if (!isAlreadyKnown) {
              return {
                character: {
                  ...state.character,
                  spellbook: {
                    ...state.character.spellbook,
                    knownSpells: [
                      ...state.character.spellbook.knownSpells,
                      spellId,
                    ],
                  },
                },
                hasUnsavedChanges: true,
                saveStatus: 'saving',
              };
            }
            return state;
          });
        },

        removeSpellFromSpellbook: spellId => {
          set(state => ({
            character: {
              ...state.character,
              spellbook: {
                ...state.character.spellbook,
                knownSpells: state.character.spellbook.knownSpells.filter(
                  id => id !== spellId
                ),
                preparedSpells: state.character.spellbook.preparedSpells.filter(
                  id => id !== spellId
                ),
                favoriteSpells: state.character.spellbook.favoriteSpells.filter(
                  id => id !== spellId
                ),
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        toggleSpellFavorite: spellId => {
          set(state => {
            const isFavorite =
              state.character.spellbook.favoriteSpells.includes(spellId);
            return {
              character: {
                ...state.character,
                spellbook: {
                  ...state.character.spellbook,
                  favoriteSpells: isFavorite
                    ? state.character.spellbook.favoriteSpells.filter(
                        id => id !== spellId
                      )
                    : [...state.character.spellbook.favoriteSpells, spellId],
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        prepareSpell: spellId => {
          set(state => {
            const isAlreadyPrepared =
              state.character.spellbook.preparedSpells.includes(spellId);
            if (!isAlreadyPrepared) {
              return {
                character: {
                  ...state.character,
                  spellbook: {
                    ...state.character.spellbook,
                    preparedSpells: [
                      ...state.character.spellbook.preparedSpells,
                      spellId,
                    ],
                  },
                },
                hasUnsavedChanges: true,
                saveStatus: 'saving',
              };
            }
            return state;
          });
        },

        unprepareSpell: spellId => {
          set(state => ({
            character: {
              ...state.character,
              spellbook: {
                ...state.character.spellbook,
                preparedSpells: state.character.spellbook.preparedSpells.filter(
                  id => id !== spellId
                ),
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        updateSpellbookSettings: settings => {
          set(state => ({
            character: {
              ...state.character,
              spellbook: {
                ...state.character.spellbook,
                spellbookSettings: {
                  ...state.character.spellbook.spellbookSettings,
                  ...settings,
                },
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        addCustomSpell: (spell: ProcessedSpell) => {
          set(state => ({
            character: {
              ...state.character,
              spellbook: {
                ...state.character.spellbook,
                customSpells: [
                  ...(state.character.spellbook.customSpells || []),
                  spell,
                ],
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        removeCustomSpell: spellId => {
          set(state => ({
            character: {
              ...state.character,
              spellbook: {
                ...state.character.spellbook,
                customSpells: (
                  state.character.spellbook.customSpells || []
                ).filter(s => s.id !== spellId),
              },
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        reorderPreparedSpells: (
          sourceIndex: number,
          destinationIndex: number
        ) => {
          set(state => {
            const preparedSpells = [
              ...state.character.spellbook.preparedSpells,
            ];
            const [removed] = preparedSpells.splice(sourceIndex, 1);
            preparedSpells.splice(destinationIndex, 0, removed);

            return {
              character: {
                ...state.character,
                spellbook: {
                  ...state.character.spellbook,
                  preparedSpells,
                },
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        reorderSpells: (sourceIndex: number, destinationIndex: number) => {
          set(state => {
            const spells = [...state.character.spells];
            const [removed] = spells.splice(sourceIndex, 1);
            spells.splice(destinationIndex, 0, removed);

            return {
              character: {
                ...state.character,
                spells,
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving',
            };
          });
        },

        // Summon management
        addSummon: summon => {
          set(state => {
            const summons = state.character.summons || [];
            // For familiars, replace existing one
            if (summon.type === 'familiar') {
              return {
                character: {
                  ...state.character,
                  summons: [
                    ...summons.filter(s => s.type !== 'familiar'),
                    summon,
                  ],
                },
                hasUnsavedChanges: true,
                saveStatus: 'saving' as const,
              };
            }
            return {
              character: {
                ...state.character,
                summons: [...summons, summon],
              },
              hasUnsavedChanges: true,
              saveStatus: 'saving' as const,
            };
          });
        },

        removeSummon: summonId => {
          set(state => ({
            character: {
              ...state.character,
              summons: (state.character.summons || []).filter(
                s => s.id !== summonId
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        updateSummonEntity: (summonId, updates) => {
          set(state => ({
            character: {
              ...state.character,
              summons: (state.character.summons || []).map(s =>
                s.id === summonId
                  ? { ...s, entity: { ...s.entity, ...updates } }
                  : s
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        damageSummon: (summonId, amount) => {
          set(state => ({
            character: {
              ...state.character,
              summons: (state.character.summons || []).map(s => {
                if (s.id !== summonId) return s;
                let remaining = amount;
                let newTemp = s.entity.tempHp;
                let newCurrent = s.entity.currentHp;
                // Temp HP absorbs first
                if (newTemp > 0) {
                  if (remaining <= newTemp) {
                    newTemp -= remaining;
                    remaining = 0;
                  } else {
                    remaining -= newTemp;
                    newTemp = 0;
                  }
                }
                newCurrent = Math.max(0, newCurrent - remaining);
                return {
                  ...s,
                  entity: {
                    ...s.entity,
                    currentHp: newCurrent,
                    tempHp: newTemp,
                  },
                };
              }),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        healSummon: (summonId, amount) => {
          set(state => ({
            character: {
              ...state.character,
              summons: (state.character.summons || []).map(s =>
                s.id === summonId
                  ? {
                      ...s,
                      entity: {
                        ...s.entity,
                        currentHp: Math.min(
                          s.entity.maxHp,
                          s.entity.currentHp + amount
                        ),
                      },
                    }
                  : s
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        addSummonTempHp: (summonId, amount) => {
          set(state => ({
            character: {
              ...state.character,
              summons: (state.character.summons || []).map(s =>
                s.id === summonId
                  ? {
                      ...s,
                      entity: {
                        ...s.entity,
                        tempHp: Math.max(s.entity.tempHp, amount),
                      },
                    }
                  : s
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        addSummonCondition: (summonId, condition) => {
          set(state => ({
            character: {
              ...state.character,
              summons: (state.character.summons || []).map(s =>
                s.id === summonId
                  ? {
                      ...s,
                      entity: {
                        ...s.entity,
                        conditions: [...s.entity.conditions, condition],
                      },
                    }
                  : s
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        removeSummonCondition: (summonId, conditionId) => {
          set(state => ({
            character: {
              ...state.character,
              summons: (state.character.summons || []).map(s =>
                s.id === summonId
                  ? {
                      ...s,
                      entity: {
                        ...s.entity,
                        conditions: s.entity.conditions.filter(
                          c => c.id !== conditionId
                        ),
                      },
                    }
                  : s
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        removeConcentrationSummons: () => {
          set(state => ({
            character: {
              ...state.character,
              summons: (state.character.summons || []).filter(
                s => !s.requiresConcentration
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        dismissFamiliar: () => {
          set(state => ({
            character: {
              ...state.character,
              summons: (state.character.summons || []).filter(
                s => s.type !== 'familiar'
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // Saved creature templates
        addSavedCreature: creature => {
          set(state => ({
            character: {
              ...state.character,
              savedCreatures: [
                ...(state.character.savedCreatures || []),
                creature,
              ],
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        updateSavedCreature: (creatureId, updates) => {
          set(state => ({
            character: {
              ...state.character,
              savedCreatures: (state.character.savedCreatures || []).map(c =>
                c.id === creatureId
                  ? { ...c, ...updates, updatedAt: new Date().toISOString() }
                  : c
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        removeSavedCreature: creatureId => {
          set(state => ({
            character: {
              ...state.character,
              savedCreatures: (state.character.savedCreatures || []).filter(
                c => c.id !== creatureId
              ),
            },
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          }));
        },

        // Persistence actions
        saveCharacter: () => {
          try {
            // Save to localStorage (handled by persist middleware)
            set({
              saveStatus: 'saved',
              lastSaved: new Date(),
              hasUnsavedChanges: false,
            });
          } catch (error) {
            console.error('Failed to save character:', error);
            set({ saveStatus: 'error' });
          }
        },

        loadCharacter: character => {
          armCanonicalPersistence(character.id);
          withExternalApply(() =>
            set({
              character,
              saveStatus: 'saved',
              lastSaved: new Date(),
              hasUnsavedChanges: false,
            })
          );
        },

        // Clears the sheet in place. Keeps the id (roster entry, URL,
        // envelope key, campaign playerId) and passes the current revision
        // through so withCanonicalMutation bumps it: every revision-gated
        // reader (roster write-back, load arbitration, other tabs, campaign
        // sync) then accepts the reset as newer. The DM XP award ledger is
        // dedup state, not sheet content, so awards never apply twice.
        resetCharacter: () => {
          const { id, revision, appliedDmXpAwardIds } = get().character;
          set({
            character: {
              ...DEFAULT_CHARACTER_STATE,
              id,
              revision,
              appliedDmXpAwardIds,
            },
            saveStatus: 'saved',
            lastSaved: new Date(),
            hasUnsavedChanges: false,
          });
        },

        exportCharacter: () => {
          const state = get();
          return {
            version: APP_VERSION,
            exportDate: new Date().toISOString(),
            character: state.character,
          };
        },

        importCharacter: exportData => {
          try {
            // Basic validation
            if (
              !exportData.character ||
              typeof exportData.character !== 'object'
            ) {
              throw new Error('Invalid character data');
            }

            // Version compatibility check (for future use)
            if (exportData.version && exportData.version !== APP_VERSION) {
              console.warn(
                `Version mismatch: expected ${APP_VERSION}, got ${exportData.version}`
              );
            }

            armCanonicalPersistence(exportData.character.id);
            set({
              character: exportData.character,
              saveStatus: 'saved',
              lastSaved: new Date(),
              hasUnsavedChanges: false,
            });

            return true;
          } catch (error) {
            console.error('Failed to import character:', error);
            set({ saveStatus: 'error' });
            return false;
          }
        },

        // Auto-save control
        setSaveStatus: status => {
          set({ saveStatus: status });
        },

        markSaved: () => {
          set({
            saveStatus: 'saved',
            lastSaved: new Date(),
            hasUnsavedChanges: false,
          });
        },

        markUnsaved: () => {
          set({
            hasUnsavedChanges: true,
            saveStatus: 'saving',
          });
        },

        noteIntentApplied: (tabId, seq) =>
          set(state => ({
            intentWatermarks: advanceWatermark(state.intentWatermarks, {
              tabId,
              seq,
            }),
          })),

        recordAppliedTransfer: transferId =>
          set(state =>
            state.appliedTransferIds.includes(transferId)
              ? {}
              : {
                  appliedTransferIds: capAppliedTransferIds([
                    ...state.appliedTransferIds,
                    transferId,
                  ]),
                }
          ),

        clearAppliedTransfer: transferId =>
          set(state =>
            state.appliedTransferIds.includes(transferId)
              ? {
                  appliedTransferIds: state.appliedTransferIds.filter(
                    id => id !== transferId
                  ),
                }
              : {}
          ),
      }))
    ),
    {
      name: STORAGE_KEY,
      skipHydration: isBrowserCharacterCutoverParticipant(),
      storage: createJSONStorage(() => createPerCharacterStorage()),
      partialize: state => ({
        character: state.character,
        lastSaved: state.lastSaved,
        intentWatermarks: state.intentWatermarks,
        appliedTransferIds: state.appliedTransferIds,
      }),
      // No onRehydrateStorage: the adapter's getItem returns null, the
      // store boots empty, and hydration happens through the explicit
      // load-by-id flow (useCharacterRosterSync → loadCharacterState).
    }
  )
);

// ——— single-writer wiring ———

function applyForwardedIntent(intent: CharacterIntent): void {
  const state = useCharacterStore.getState();
  const action = (state as unknown as Record<string, unknown>)[
    intent.actionName
  ];
  try {
    if (typeof action === 'function') {
      withIntentContext({ tabId: intent.tabId, seq: intent.seq }, () => {
        (action as (...a: unknown[]) => void)(...intent.args);
      });
    }
  } finally {
    // Actions that never called set (early return before set, or a throw)
    // still need the watermark advanced so the sender's retry is dedupable
    // after failover and its later intents are not held back.
    if (
      (useCharacterStore.getState().intentWatermarks[intent.tabId]?.seq ?? 0) <
      intent.seq
    ) {
      useCharacterStore.getState().noteIntentApplied(intent.tabId, intent.seq);
    }
  }
}

export const characterIntentBus = new CharacterIntentBus({
  isLeader: characterId => characterWriterLock.isLeader(characterId),
  getLoadedCharacterId: () => useCharacterStore.getState().character.id,
  getWatermark: (_characterId, tabId) =>
    useCharacterStore.getState().intentWatermarks[tabId]?.seq ?? 0,
  applyIntent: applyForwardedIntent,
});

// Exported for direct unit testing: `characterWriterLock.switchTo`'s
// `onPromoted` callback is only ever invoked when the Web Locks API is
// available, which jsdom does not implement — so a test can't reach this
// function through the real module-load wiring below. Not intended to be
// called from outside characterStore.ts/tests otherwise.
export function onPromotedToLeader(characterId: string): void {
  // Hydration barrier (spec): adopt the canonical envelope BEFORE serving
  // intents or announcing — lock acquisition must not race ahead of the
  // previous leader's queued storage event.
  const envelope = readCharacterEnvelope(characterId);
  const state = useCharacterStore.getState();
  if (envelope && envelope.character.id === state.character.id) {
    if (isStrictlyFresher(envelope.character, state.character)) {
      state.loadCharacterState(envelope.character);
    }
    useCharacterStore.setState(current => ({
      intentWatermarks: mergeWatermarks(
        envelope.intentWatermarks,
        current.intentWatermarks
      ),
      appliedTransferIds: mergeAppliedTransferIds(
        envelope.appliedTransferIds,
        current.appliedTransferIds
      ),
    }));
  }
  characterIntentBus.reconcileOwnPending(characterId);
  characterIntentBus.announceLeadership(characterId);
}

if (typeof window !== 'undefined') {
  characterIntentBus.start();
  // BC listener is installed by start() BEFORE any lock request below —
  // spec's discovery ordering rule 1.
  let lastLockTarget: string | null = null;
  const syncLockTarget = () => {
    const id = useCharacterStore.getState().character.id;
    if (id === lastLockTarget) return;
    lastLockTarget = id;
    characterWriterLock.switchTo(id, { onPromoted: onPromotedToLeader });
  };
  useCharacterStore.subscribe(syncLockTarget);
  syncLockTarget();
}

// Cross-tab convergence: adopt fresher envelope writes from other tabs.
initCrossTabCharacterSync(useCharacterStore);

exposeStoreForE2E('character', useCharacterStore);
