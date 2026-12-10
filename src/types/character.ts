// Basic character types for D&D 5e character sheet
export type AbilityName =
  | 'strength'
  | 'dexterity'
  | 'constitution'
  | 'intelligence'
  | 'wisdom'
  | 'charisma';
export type SkillName =
  | 'acrobatics'
  | 'animalHandling'
  | 'arcana'
  | 'athletics'
  | 'deception'
  | 'history'
  | 'insight'
  | 'intimidation'
  | 'investigation'
  | 'medicine'
  | 'nature'
  | 'perception'
  | 'performance'
  | 'persuasion'
  | 'religion'
  | 'sleightOfHand'
  | 'stealth'
  | 'survival';

import type { CharacterDiceSet } from './dice';
import type { Theme } from './theme';
import type { SpellbookState } from './spells';
import type { Summon } from './summon';
import type { SpellAoe } from './spellAoe';

// Character abilities with scores
export interface CharacterAbilities {
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
}

// Skill proficiency data
export interface SkillProficiency {
  proficient: boolean;
  expertise: boolean;
  customModifier?: number;
  bonusAbilities?: AbilityName[];
}

// Tool proficiency levels
export type ToolProficiencyLevel = 'none' | 'proficient' | 'expertise';

// Tool proficiency tracking
export interface ToolProficiency {
  id: string;
  name: string; // e.g., "Thieves' Tools", "Smith's Tools", "Lute"
  proficiencyLevel: ToolProficiencyLevel;
  isTemporary?: boolean; // Swappable proficiency (e.g. elf trance)
  createdAt: string;
  updatedAt: string;
}

// Language tracking
export interface Language {
  id: string;
  name: string; // e.g., "Common", "Elvish", "Draconic"
  script?: string; // e.g., "Common", "Elvish", "Draconic" (optional)
  createdAt: string;
  updatedAt: string;
}

// Character sense (darkvision, blindsight, etc.)
export interface CharacterSense {
  id: string;
  name: string; // e.g., "Darkvision", "Blindsight"
  range: number; // Range in feet
  source?: string; // e.g., "Racial", "Class Feature", "Spell"
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// Saving throw proficiency
export interface SavingThrowProficiency {
  proficient: boolean;
  customModifier?: number;
}

// Hit Points calculation mode
export type HPCalculationMode = 'auto' | 'manual';

// Death Saving Throws
export interface DeathSavingThrows {
  successes: number; // 0-3
  failures: number; // 0-3
  isStabilized: boolean;
}

// Hit points tracking
export interface HitPoints {
  current: number;
  max: number;
  temporary: number;
  calculationMode: HPCalculationMode;
  manualMaxOverride?: number; // Used when calculationMode is 'manual'
  deathSaves?: DeathSavingThrows; // Only present when at 0 HP
}

// Initiative tracking with override capability
export interface InitiativeData {
  value: number;
  isOverridden: boolean; // If true, use custom value; if false, calculate from DEX
}

// Reaction tracking for combat
export interface ReactionData {
  hasUsedReaction: boolean; // Whether reaction has been used this turn/round
}

// Heroic Inspiration tracking (stackable)
export interface HeroicInspiration {
  count: number; // Number of inspiration dice available
  maxCount?: number; // Optional maximum (some DMs set limits)
}

// Generic class resource usage, keyed by ClassResourceDefinition.id
// (see src/utils/classResources). Maximum is always computed from the
// registry — never persisted.
export interface ClassResourceUsage {
  usesExpended: number;
}

// Rich text content for character information
export interface RichTextContent {
  id: string;
  title: string;
  content: string; // HTML content from WYSIWYG editor
  category: 'feature' | 'trait' | 'background' | 'note' | 'spell';
  order?: number; // For ordering notes
  createdAt: string;
  updatedAt: string;
}

// Character background and history
export interface CharacterBackground {
  backstory: string; // Rich text HTML content
  personality: string; // Rich text HTML content
  ideals: string; // Rich text HTML content
  bonds: string; // Rich text HTML content
  flaws: string; // Rich text HTML content
}

// Spell slot tracking for each level
export interface SpellSlot {
  max: number;
  used: number;
}

// Spell slot data structure
export interface SpellSlots {
  1: SpellSlot;
  2: SpellSlot;
  3: SpellSlot;
  4: SpellSlot;
  5: SpellSlot;
  6: SpellSlot;
  7: SpellSlot;
  8: SpellSlot;
  9: SpellSlot;
}

// Trackable trait/feature with limited uses
export interface TrackableTrait {
  id: string;
  name: string;
  description?: string;
  maxUses: number;
  usedUses: number;
  restType: 'short' | 'long'; // Recharges on short or long rest
  source?: string; // e.g., "Racial", "Feat", "Class Feature", etc.
  scaleWithProficiency?: boolean; // If true, maxUses scales with proficiency bonus
  proficiencyMultiplier?: number; // Multiplier for proficiency bonus (default 1)
  isPassive?: boolean; // If true, this is a passive ability (no usage tracking needed)
  createdAt: string;
  updatedAt: string;
}

// Extended feature source types
export type FeatureSourceType =
  | 'class' // Class features (e.g., Action Surge, Sneak Attack)
  | 'race' // Racial features (e.g., Darkvision, Breath Weapon)
  | 'feat' // Feat abilities (e.g., Great Weapon Master, Lucky)
  | 'background' // Background features (e.g., Criminal Contact)
  | 'magic-item' // Magic item abilities
  | 'other'; // Custom/miscellaneous features

// Extended feature interface that builds upon TrackableTrait
export interface ExtendedFeature extends TrackableTrait {
  sourceType: FeatureSourceType;
  sourceDetail?: string; // e.g., "Fighter Level 2", "Hill Dwarf", "Winged Boots"
  category?: string; // Custom categorization within source type
  displayOrder: number; // For drag & drop ordering within categories
  isPassive?: boolean; // True for passive abilities (no usage tracking)
}

// Feature category grouping for UI organization
export interface FeatureCategory {
  sourceType: FeatureSourceType;
  label: string;
  description: string;
  features: ExtendedFeature[];
  isCollapsed?: boolean;
}

// Constants for feature source types
export const FEATURE_SOURCE_LABELS: Record<FeatureSourceType, string> = {
  class: 'Class Features',
  race: 'Racial Features',
  feat: 'Feats',
  background: 'Background Features',
  'magic-item': 'Magic Items',
  other: 'Other/Custom',
};

export const FEATURE_SOURCE_DESCRIPTIONS: Record<FeatureSourceType, string> = {
  class: 'Abilities gained from your character class and level',
  race: "Traits and abilities from your character's race and subrace",
  feat: 'Special abilities gained from feats',
  background: "Features from your character's background",
  'magic-item': 'Abilities granted by magic items and equipment',
  other: 'Custom or miscellaneous abilities',
};

// Warlock pact magic slots
export interface PactMagic {
  slots: SpellSlot;
  level: number; // Pact slot level (1-5)
}

// Spellcasting ability types
export type SpellcastingAbility = 'intelligence' | 'wisdom' | 'charisma';

// Spell action types
export type SpellActionType = 'attack' | 'save' | 'utility';

// Concentration tracking state
export interface ConcentrationState {
  isConcentrating: boolean;
  spellName?: string; // Name of the spell being concentrated on
  spellId?: string; // ID of the spell being concentrated on (for user spells)
  castAt?: number; // What level the concentration spell was cast at
  startedAt?: string; // ISO timestamp when concentration started
}

// Spell information
export interface Spell {
  id: string;
  name: string;
  level: number; // 0 for cantrips, 1-9 for spells
  school: string; // Divination, Evocation, etc.
  castingTime: string; // "1 action", "1 bonus action", "1 minute", etc.
  range: string; // "Touch", "30 feet", "Self", etc.
  components: {
    verbal: boolean;
    somatic: boolean;
    material: boolean;
    materialDescription?: string; // e.g., "a handful of clay"
  };
  duration: string; // "Instantaneous", "1 minute", "Concentration, up to 1 hour", etc.
  description: string;
  higherLevel?: string; // Description of what happens when cast at higher levels
  ritual?: boolean; // Can be cast as a ritual
  concentration?: boolean; // Requires concentration
  isPrepared?: boolean; // For classes that prepare spells
  isAlwaysPrepared?: boolean; // For domain spells, patron spells, etc.
  actionType?: SpellActionType; // Whether spell requires attack roll, saving throw, or is utility
  savingThrow?: string; // Which saving throw (if actionType is 'save'): "Dexterity", "Constitution", etc.
  damage?: string; // Damage dice (if applicable): "1d10", "3d6", etc.
  damageType?: string; // Type of damage: "fire", "cold", "psychic", etc.
  source?: string; // PHB, XGE, etc.
  castingSource?: string; // e.g. "Fey Touched", "Drow Magic", "Eldritch Invocation"
  freeCastMax?: number; // 0 = at will (unlimited), 1+ = X free casts per long rest
  freeCastsUsed?: number; // how many free casts used since last long rest
  tags?: string[];
  aoe?: SpellAoe | null; // undefined = never detected; null = no AoE (detected-none or user-cleared)
  damageScaling?: Record<number, string> | null; // undefined = never enriched; null = user-customized damage (scaling off); object = character-level threshold → dice, e.g. { 1: '1d8', 5: '2d8', 11: '3d8', 17: '4d8' }
  inventoryCost?: InventoryCost;
  createdAt: string;
  updatedAt: string;
}

// Spellcasting statistics with override capability
export interface SpellcastingStats {
  spellcastingAbility: SpellcastingAbility | null; // null for non-spellcasters
  isAbilityOverridden: boolean; // If true, use manual override instead of class-based
  spellAttackBonus?: number; // Manual override for spell attack bonus
  spellSaveDC?: number; // Manual override for spell save DC
}

// Class information with custom support
export interface ClassInfo {
  name: string;
  isCustom: boolean;
  spellcaster?: 'full' | 'half' | 'third' | 'warlock' | 'none';
  hitDie: number; // d6, d8, d10, d12 - the size of the hit die for this class
}

// Multiclass information for individual classes
export interface MulticlassInfo {
  className: string;
  level: number;
  isCustom: boolean;
  spellcaster?: 'full' | 'half' | 'third' | 'warlock' | 'none';
  hitDie: number; // d6, d8, d10, d12 - the size of the hit die for this class
  subclass?: string; // Optional subclass name
  classSource?: string; // PHB or XPHB
}

// Multiclass validation result
export interface MulticlassValidation {
  valid: boolean;
  errors: string[];
  warnings?: string[];
}

// Weapon and magic item types
export type WeaponCategory = 'simple' | 'martial' | 'magic' | 'artifact';
export type WeaponType =
  | 'melee'
  | 'ranged'
  | 'finesse'
  | 'versatile'
  | 'light'
  | 'heavy'
  | 'reach'
  | 'thrown'
  | 'ammunition'
  | 'loading'
  | 'special';
export type DamageType =
  | 'acid'
  | 'bludgeoning'
  | 'cold'
  | 'fire'
  | 'force'
  | 'lightning'
  | 'necrotic'
  | 'piercing'
  | 'poison'
  | 'psychic'
  | 'radiant'
  | 'slashing'
  | 'thunder';

// Weapon damage entry for multiple damage types
export interface WeaponDamage {
  dice: string; // e.g., "1d8", "2d6"
  type: DamageType;
  versatiledice?: string; // For versatile weapons (e.g., "1d10")
  label?: string; // Optional label like "Cold Damage", "Fire Damage", etc.
}

// Individual charge/ability for a weapon (e.g., "Cast Fireball", "Smite Evil")
export interface WeaponCharge {
  id: string; // Unique identifier for this charge type
  name: string; // Name of the ability (e.g., "Cast Fireball", "Divine Smite")
  description?: string; // Description of what this charge does
  maxCharges: number; // Maximum number of charges
  usedCharges: number; // Number of charges already used
  restType: 'short' | 'long' | 'dawn';
  scaleWithProficiency?: boolean;
  proficiencyMultiplier?: number;
}

export interface Weapon {
  id: string;
  name: string;
  category: WeaponCategory;
  weaponType: WeaponType[];
  damage: WeaponDamage[];
  legacyDamage?: {
    dice: string;
    type: DamageType;
    versatiledice?: string;
  };
  enhancementBonus: number;
  attackBonus?: number;
  damageBonus?: number;
  abilityOverride?: AbilityName; // Override ability for attack/damage (e.g., CHA for Pact of the Blade)
  properties: string[];
  description?: string;
  range?: {
    normal: number;
    long?: number;
  };
  isEquipped: boolean;
  manualProficiency?: boolean;
  requiresAttunement?: boolean;
  isAttuned?: boolean;
  charges?: WeaponCharge[];
  chargePool?: ChargePool;
  bonusSpellAttack?: number;
  bonusSpellSaveDc?: number;
  weight?: number;
  value?: number; // In copper pieces
  inventoryCost?: InventoryCost;
  createdAt: string;
  updatedAt: string;
}

/** An inventory stack consumed when a spell, weapon, or NPC entry is used. */
export interface InventoryCost {
  inventoryItemId: string;
  quantity: number;
}

// Magic item categories and types
export type MagicItemCategory =
  | 'wondrous'
  | 'armor'
  | 'shield'
  | 'ring'
  | 'staff'
  | 'wand'
  | 'rod'
  | 'scroll'
  | 'potion'
  | 'artifact'
  | 'other';
export type MagicItemRarity =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'very rare'
  | 'legendary'
  | 'artifact';

// Individual charge/ability for a magic item (e.g., "Cast Fireball", "Teleport")
export interface MagicItemCharge {
  id: string; // Unique identifier for this charge type
  name: string; // Name of the ability (e.g., "Cast Fireball", "Teleport")
  description?: string; // Description of what this charge does
  maxCharges: number; // Maximum number of charges
  usedCharges: number; // Number of charges already used
  restType: 'short' | 'long' | 'dawn'; // When this charge recharges (dawn for "at dawn" items)
  scaleWithProficiency?: boolean; // If true, maxCharges scales with proficiency bonus
  proficiencyMultiplier?: number; // Multiplier for proficiency bonus (default 1)
}

// Shared charge pool: a single pool of charges with abilities that cost varying amounts
export interface ChargePoolAbility {
  id: string;
  name: string;
  description?: string;
  cost: number;
  isSpell?: boolean;
  spellLevel?: number;
}

export interface ChargePool {
  maxCharges: number;
  usedCharges: number;
  rechargeType: 'short' | 'long' | 'dawn' | 'dusk' | 'midnight' | 'special';
  rechargeAmount?: string;
  abilities: ChargePoolAbility[];
}

// Magic item interface
export interface MagicItem {
  id: string;
  name: string;
  category: MagicItemCategory;
  rarity: MagicItemRarity;
  description: string;
  properties: string[];
  requiresAttunement: boolean;
  isAttuned: boolean;
  isEquipped?: boolean;
  charges?: MagicItemCharge[];
  chargePool?: ChargePool;
  bonusSpellAttack?: number;
  bonusSpellSaveDc?: number;
  legacyCharges?: {
    current: number;
    max: number;
    rechargeRule?: string;
  };
  createdAt: string;
  updatedAt: string;
}

// Attunement tracking
export interface AttunementSlots {
  used: number;
  max: number; // Usually 3, but can be modified by features
}

// Armor types and interfaces
export type ArmorCategory = 'light' | 'medium' | 'heavy' | 'shield';
export type ArmorType =
  | 'padded'
  | 'leather'
  | 'studded-leather'
  | 'hide'
  | 'chain-shirt'
  | 'scale-mail'
  | 'breastplate'
  | 'half-plate'
  | 'ring-mail'
  | 'chain-mail'
  | 'splint'
  | 'plate'
  | 'shield'
  | 'custom';

export interface ArmorItem {
  id: string;
  name: string;
  category: ArmorCategory;
  type: ArmorType;
  baseAC: number; // Base AC provided by armor
  maxDexBonus?: number; // Max dex bonus (null = unlimited)
  stealthDisadvantage: boolean;
  strengthRequirement?: number;
  enhancementBonus: number; // +0, +1, +2, +3
  isEquipped: boolean;
  requiresAttunement?: boolean;
  isAttuned?: boolean;
  description?: string;
  weight?: number;
  value?: number; // In copper pieces
  createdAt: string;
  updatedAt: string;
}

// General inventory item
export interface InventoryItem {
  id: string;
  name: string;
  category: string; // "weapon", "armor", "tool", "consumable", "treasure", "misc"
  location?: string; // Custom location like "backpack", "bag of holding", "pocket", etc.
  rarity?: MagicItemRarity; // Item rarity (common, uncommon, rare, etc.)
  type?: MagicItemCategory; // Item type (wondrous, ring, potion, etc.)
  quantity: number;
  weight?: number; // Per item
  value?: number; // Per item, in copper pieces
  description?: string;
  tags: string[]; // For filtering/organization
  createdAt: string;
  updatedAt: string;
}

// Currency tracking
export interface Currency {
  copper: number;
  silver: number;
  electrum: number;
  gold: number;
  platinum: number;
}

// Pinned entries shown on the sheet drawer's favorites strip. Spell and
// feature membership mirrors the legacy flags (spellbook.favoriteSpells,
// favoriteFeatureIds); this list adds items and preserves pin order.
export type SheetFavoriteKind = 'item' | 'spell' | 'feature';
export interface SheetFavorite {
  kind: SheetFavoriteKind;
  id: string;
}

// Main character state interface
export interface CharacterState {
  id: string;
  /** Monotonic per-character mutation counter. Every consumer (other tab,
   * Redis, DM view) accepts a snapshot only if its revision is newer.
   * Optional for backwards compat — readers must treat missing as 0. */
  revision?: number;
  /** Wall-clock stamp of the last local mutation (same set as the revision
   * bump). Tiebreak component for equal-revision cross-tab conflicts. */
  lastMutatedAt?: number;
  /** TAB_ID of the tab that made the last local mutation. Final tiebreak. */
  lastMutatedBy?: string;
  /** Shape version of this saved character (CHARACTER_SCHEMA_VERSION when
   * written by this build). Missing on saves from before versions existed;
   * the load path reads that as 0 and stamps the current version. */
  schemaVersion: number;
  // Basic Information
  name: string;
  race: string;
  avatar?: string; // Base64 encoded image data

  // Multiclass Support (new)
  classes?: MulticlassInfo[]; // Array of classes for multiclass characters
  totalLevel?: number; // Sum of all class levels
  hitDicePools?: HitDicePools; // Hit dice pools by die type

  // Backwards Compatibility (deprecated but maintained)
  class: ClassInfo; // Single class info (for backwards compatibility)
  level: number; // Total character level (for backwards compatibility)

  experience: number;
  // DM XP award ids already applied to this character (idempotency guard).
  // Optional so legacy characters need no migration; capped at 150 entries.
  appliedDmXpAwardIds?: string[];
  background: string;
  alignment: string;
  creatureType: string;
  playerName: string;

  // Ability Scores
  abilities: CharacterAbilities;

  // Skills (all 18 D&D skills)
  skills: {
    acrobatics: SkillProficiency;
    animalHandling: SkillProficiency;
    arcana: SkillProficiency;
    athletics: SkillProficiency;
    deception: SkillProficiency;
    history: SkillProficiency;
    insight: SkillProficiency;
    intimidation: SkillProficiency;
    investigation: SkillProficiency;
    medicine: SkillProficiency;
    nature: SkillProficiency;
    perception: SkillProficiency;
    performance: SkillProficiency;
    persuasion: SkillProficiency;
    religion: SkillProficiency;
    sleightOfHand: SkillProficiency;
    stealth: SkillProficiency;
    survival: SkillProficiency;
  };

  // Combat Stats
  hitPoints: HitPoints;
  armorClass: number;
  tempArmorClass: number; // Temporary AC bonuses from spells, effects, etc.
  isTempACActive: boolean; // Whether temporary AC bonus is currently active
  isWearingShield: boolean; // Whether character is currently wearing/using a shield
  shieldBonus: number; // AC bonus from shield (default +2, but can be +1, +3, etc.)
  initiative: InitiativeData;
  reaction: ReactionData;
  speed: number;
  flySpeed?: number;
  climbSpeed?: number;
  swimSpeed?: number;
  hitDice: string; // e.g., "1d8", "2d6" (for backwards compatibility)

  // Saving Throws
  savingThrows: {
    strength: SavingThrowProficiency;
    dexterity: SavingThrowProficiency;
    constitution: SavingThrowProficiency;
    intelligence: SavingThrowProficiency;
    wisdom: SavingThrowProficiency;
    charisma: SavingThrowProficiency;
  };

  // Spell Slots
  spellSlots: SpellSlots;
  pactMagic?: PactMagic; // Only for warlocks

  // Heroic Inspiration
  heroicInspiration: HeroicInspiration;

  // Generic class resources (Rage, Wild Shape, Channel Divinity, ...)
  classResources?: Record<string, ClassResourceUsage>;

  // Trackable Traits
  trackableTraits: TrackableTrait[];

  // Extended Features (new system)
  extendedFeatures: ExtendedFeature[];
  favoriteFeatureIds: string[];
  sheetFavorites?: SheetFavorite[];

  // Rich Text Content
  features: RichTextContent[];
  traits: RichTextContent[];
  notes: RichTextContent[];
  characterBackground: CharacterBackground;

  // Weapons and Equipment
  weapons: Weapon[];
  magicItems: MagicItem[];
  armorItems: ArmorItem[];
  inventoryItems: InventoryItem[];
  currency: Currency;
  attunementSlots: AttunementSlots;
  weaponProficiencies: {
    simpleWeapons: boolean;
    martialWeapons: boolean;
    specificWeapons: string[]; // Array of specific weapon names
  };

  // Spellcasting
  spells: Spell[]; // All spells and cantrips known/prepared
  spellcastingStats: SpellcastingStats;
  concentration: ConcentrationState; // Active concentration tracking

  // Death saving throws
  deathSavingThrows: DeathSavingThrows;

  // Spellbook and grimoire system
  spellbook: SpellbookState;

  // Conditions and diseases
  conditionsAndDiseases: ConditionsDiseasesState;

  // Defenses
  damageImmunities: string[];
  damageResistances: string[];
  conditionImmunities: string[];

  // Senses
  senses: CharacterSense[];

  // Temporary Buffs
  temporaryBuffs: TemporaryBuff[];

  // Class Features
  jackOfAllTrades: boolean; // Bard feature: add half proficiency to non-proficient skills

  // Languages and Tool Proficiencies
  languages: Language[];
  toolProficiencies: ToolProficiency[];

  daysSpent: number; // Number of in-game days spent in the campaign
  shareHpWithParty?: boolean; // Whether to share HP with party members (default true)
  sharePartyView?: boolean; // Whether to share the read-only party sheet view with party members (default true)
  spellSlotsExpanded?: boolean; // Whether the full Spell Slot Tracker panel is expanded (default false)
  stackableInspiration?: boolean; // House-rule: allow holding more than one Heroic Inspiration. Default false. When in a campaign, materialized from the DM's setting.
  /** 3D dice appearance. Absent uses Pollyroll's classic set. */
  diceSet?: CharacterDiceSet;
  /** Theme override saved with this character. Absent follows the app theme. */
  themePreference?: Theme;

  // Summons (familiars, summoned creatures)
  summons?: Summon[];

  // Saved creature templates (reusable across summon cycles)
  savedCreatures?: import('@/types/summon').SavedCreature[];

  // Miscellaneous
}

// UI state for managing application state
export interface UIState {
  activeTab: string;
  saveStatus: 'saving' | 'saved' | 'error';
  lastSaved: Date | null;
}

// Export/Import data structure
export interface CharacterExport {
  version: string;
  exportDate: string;
  character: CharacterState;
}

// Save state type
export type SaveStatus = 'saving' | 'saved' | 'error';

// Exhaustion variants (2014 vs 2024)
export type ExhaustionVariant = '2014' | '2024';

// Active condition tracking
export interface ActiveCondition {
  id: string;
  name: string;
  source: string; // PHB, XPHB, etc.
  description: string;
  stackable: boolean;
  count: number; // For stackable conditions like exhaustion
  appliedAt: string; // ISO date string
  notes?: string; // Optional player notes
  /** Preserves the encounter presentation so buffs are not shown as debuffs. */
  kind?: 'buff' | 'debuff' | 'neutral';
  /**
   * Registry icon of a DM custom condition (see conditionIconRegistry).
   * Plain string: it arrives over sync and is re-validated wherever rendered.
   */
  icon?: string;
}

// Active disease tracking
export interface ActiveDisease {
  id: string;
  name: string;
  source: string;
  description: string;
  onsetTime?: string; // When symptoms started
  appliedAt: string; // ISO date string
  notes?: string;
}

// Conditions and diseases state
export interface ConditionsDiseasesState {
  activeConditions: ActiveCondition[];
  activeDiseases: ActiveDisease[];
  exhaustionVariant: ExhaustionVariant; // Player's preference for exhaustion rules
}

// Raw JSON data types for conditions/diseases
export interface RawConditionEntry {
  type?: string;
  name?: string;
  entries?: (string | RawConditionEntry)[];
  items?: (string | RawConditionEntry)[];
  entry?: string; // Single entry field (used in item objects)
}

export interface RawCondition {
  name: string;
  source: string;
  page?: number;
  srd?: boolean;
  basicRules?: boolean;
  srd52?: boolean;
  basicRules2024?: boolean;
  reprintedAs?: string[];
  entries: (string | RawConditionEntry)[];
  hasFluffImages?: boolean;
}

export interface RawDisease {
  name: string;
  source: string;
  page?: number;
  type?: string;
  entries: string[];
}

export interface RawStatus {
  name: string;
  source: string;
  page?: number;
  srd?: boolean;
  basicRules?: boolean;
  srd52?: boolean;
  basicRules2024?: boolean;
  reprintedAs?: string[];
  entries: (string | RawConditionEntry)[];
}

export interface RawConditionsDiseasesData {
  condition: RawCondition[];
  disease: RawDisease[];
  status: RawStatus[];
}

// Processed condition/disease data
export interface ProcessedCondition {
  id: string;
  name: string;
  source: string;
  description: string;
  isExhaustion: boolean;
  stackable: boolean;
  variant?: '2014' | '2024'; // For conditions that have multiple versions
}

export interface ProcessedDisease {
  id: string;
  name: string;
  source: string;
  description: string;
  type?: string;
}

export interface ProcessedStatus {
  id: string;
  name: string;
  source: string;
  description: string;
}

// ========================================
// TEMPORARY BUFFS
// ========================================

// Which stat a buff effect targets
export type BuffTargetStat =
  | 'ac'
  | 'maxHp'
  | 'tempHp'
  | 'speed'
  | 'savingThrow'
  | 'attackBonus'
  | 'damageResistance'
  | 'damageImmunity'
  | 'conditionImmunity';

// How the buff modifies the stat
export type BuffMode =
  | 'add' // +N to stat (Haste: +2 AC, Aid: +5 max HP)
  | 'set' // Set stat to a value (Mage Armor: AC = 13 + DEX)
  | 'floor' // Minimum value (Barkskin: AC can't be less than 16)
  | 'grant'; // Grant a flat value (Wild Shape temp HP)

// A single effect within a buff
export interface BuffEffect {
  id: string;
  targetStat: BuffTargetStat;
  mode: BuffMode;
  value: number;
  targetAbility?: AbilityName; // For savingThrow target: which ability
  targetDamageType?: string; // For damageResistance/damageImmunity: which damage type
  targetCondition?: string; // For conditionImmunity: which condition
  description?: string;
}

// A complete buff with one or more effects
export interface TemporaryBuff {
  id: string;
  name: string;
  source?: string;
  effects: BuffEffect[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// Utility functions for extended features
export function migrateTraitToExtendedFeature(
  trait: TrackableTrait,
  index: number
): ExtendedFeature {
  return {
    ...trait,
    sourceType: 'other' as const,
    sourceDetail: trait.source || undefined,
    displayOrder: index,
    isPassive: trait.maxUses === 0,
  };
}

export function groupFeaturesBySource(
  features: ExtendedFeature[]
): FeatureCategory[] {
  const grouped = features.reduce(
    (acc, feature) => {
      if (!acc[feature.sourceType]) {
        acc[feature.sourceType] = [];
      }
      acc[feature.sourceType].push(feature);
      return acc;
    },
    {} as Record<FeatureSourceType, ExtendedFeature[]>
  );

  return Object.entries(grouped).map(([sourceType, features]) => ({
    sourceType: sourceType as FeatureSourceType,
    label: FEATURE_SOURCE_LABELS[sourceType as FeatureSourceType],
    description: FEATURE_SOURCE_DESCRIPTIONS[sourceType as FeatureSourceType],
    features: features.sort((a, b) => a.displayOrder - b.displayOrder),
    isCollapsed: false,
  }));
}

export function createDefaultExtendedFeature(
  sourceType: FeatureSourceType = 'other'
): Omit<ExtendedFeature, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: '',
    description: '',
    maxUses: 1,
    usedUses: 0,
    restType: 'long',
    source: '',
    sourceType,
    sourceDetail: '',
    category: '',
    displayOrder: 0,
    isPassive: false,
    scaleWithProficiency: false,
    proficiencyMultiplier: 1,
  };
}

// Multiclassing types
export interface MulticlassInfo {
  className: string;
  level: number;
  isCustom: boolean;
  spellcaster?: 'full' | 'half' | 'third' | 'warlock' | 'none';
  hitDie: number;
  subclass?: string;
  classSource?: string; // PHB or XPHB
}

export interface HitDicePools {
  [key: string]: {
    max: number;
    used: number;
  };
}

export interface MulticlassValidation {
  valid: boolean;
  errors: string[];
  warnings?: string[];
}
