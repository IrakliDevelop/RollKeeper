// Encounter tracker types for DM combat management

import { Currency, Spell } from './character';
import type {
  ClassResourceIcon,
  ClassResourceColor,
} from '@/utils/classResources';
import type { ConditionIconName } from '@/utils/conditionIconRegistry';

export interface EncounterCondition {
  id: string;
  name: string;
  description?: string;
  duration?: string; // "Until end of next turn", "1 minute", etc.
  sourceEntity?: string; // Who applied this
  sourceSpell?: string; // What spell caused this
  stackCount?: number;
  source?: 'player-sync' | 'dm'; // Where this condition came from
  kind?: 'buff' | 'debuff' | 'neutral';
  /** Where the rules text came from; absent on legacy/free-form effects. */
  origin?: 'official' | 'custom' | 'spell';
  /** Rules source code, e.g. XPHB or PHB. */
  rulesSource?: string;
  /** DM-chosen registry icon; absent → name/kind lookup in getConditionIcon. */
  icon?: ConditionIconName;
  rounds?: number | null; // remaining rounds; null/undefined = untimed (∞)
}

/** A DM-defined reusable condition (library entry, or a creature's copy of one). */
export interface CustomCondition {
  id: string;
  name: string;
  /** Player-facing by design: shown on token hover and on the affected sheet. */
  description: string;
  icon: ConditionIconName;
  kind: 'buff' | 'debuff' | 'neutral';
  /** Official entries are canonical condition snapshots, not library rows. */
  origin?: 'official' | 'custom';
  /** Rules source code, e.g. XPHB or PHB. */
  rulesSource?: string;
}

export interface MonsterAbility {
  id: string;
  name: string;
  description: string;
  usageType: 'unlimited' | 'recharge' | 'per-rest' | 'per-day';
  rechargeOn?: number; // Recharge 5-6 means 5
  maxUses?: number;
  usedUses: number;
  restType?: 'short' | 'long' | 'dawn';
  /**
   * Provenance: 'npc' = backed by a CampaignNPC entry (authoritative sync);
   * 'entity' = per-encounter only (monsters, custom, combat-added entries).
   * Absent on legacy data = treated as 'entity'.
   */
  source?: 'npc' | 'entity';
}

/** Shared shape for the five stat-block entry sections. */
export interface StatBlockEntry {
  /** Stable instance id, unique within a stat block. Store-enforced (npcStore migration + create/update normalization); encounter MonsterAbility.id matches it. */
  id?: string;
  name: string;
  text: string;
  /** Static per-day/authoring uses hint (feeds the abilities pipeline). */
  uses?: number;
  /** Link to an NpcResource: using this feature spends `amount` uses. */
  resourceCost?: {
    resourceId: string; // NpcResource.id (instance id)
    amount: number; // positive integer, default 1
  };
  /** Optional inventory stack consumed whenever this entry is used. */
  inventoryCost?: import('./character').InventoryCost;
}

/**
 * A class-resource pool attached to an NPC (Wild Shape, Channel Divinity, …).
 * CampaignNPC.resources is the persistent source of truth for usage;
 * EncounterEntity.resources is a per-add snapshot with the same ids.
 * Long rest always restores everything; only short-rest recovery is configurable.
 */
export interface NpcResource {
  id: string; // instance id, stable across NPC ↔ entity snapshots
  definitionId?: string; // ClassResourceDefinition.id when registry-picked; absent = custom
  name: string;
  icon: ClassResourceIcon;
  color: ClassResourceColor;
  displayStyle: 'pips' | 'pool';
  maxUses: number; // DM-entered positive integer (NPCs have no level)
  usesExpended: number; // 0..maxUses
  shortRestReset: 'all' | number; // number = restore up to N on short rest; 0 = none
}

export interface LegendaryActionPool {
  maxActions: number;
  usedActions: number;
  actions: Array<{
    id: string;
    name: string;
    cost: number;
    description: string;
  }>;
}

export interface MonsterSpellcasting {
  ability: string;
  dc: number;
  toHit: number;
  atWill: string[];
  perDay: Record<string, string[]>; // "3": ["fireball", "lightning bolt"]
  slots?: Record<string, { max: number; used: number }>; // Spell slots by level
  /**
   * Slotted spells by level ("1".."9" → plain names). Absent on creatures
   * added before spell lists were kept.
   */
  spellsByLevel?: Record<string, string[]>;
  usedSpells: Record<string, number>; // Per-day casts spent, by spell name
}

export type NPCSpellcastingAbility = 'intelligence' | 'wisdom' | 'charisma';

export interface NPCSpellSlotOverrides {
  [level: number]: number;
}

export interface NPCSpellcasting {
  casterLevel: number;
  ability: NPCSpellcastingAbility;
  spellAttackBonus?: number;
  spellSaveDC?: number;
  slotOverrides?: NPCSpellSlotOverrides;
  slotsUsed: Record<number, number>;
  spells: Spell[];
}

export interface MonsterStatBlock {
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
  saves: string;
  /** Explicit save proficiencies; absent on legacy blocks, where `saves` implies them. */
  saveProficiencies?: Array<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'>;
  skills: string;
  speed: string;
  resistances: string;
  immunities: string;
  vulnerabilities: string;
  conditionImmunities: string[];
  senses: string;
  passivePerception: number;
  traits: StatBlockEntry[];
  actions: StatBlockEntry[];
  reactions: StatBlockEntry[];
  bonusActions: StatBlockEntry[];
  lairActions: StatBlockEntry[];
  cr: string;
  type: string;
  size: string;
  languages: string;
  alignment: string;
  hpFormula: string;
  /** Stat block HP text with no fixed number (summons scale with the caster). */
  hpSpecial?: string;
  /**
   * Conditions this creature can inflict — FULL COPIES that keep a stable
   * official or library id (NPCs cloud-sync, combatConfig does not, so id-only
   * custom references would dangle on a second device). Resolve through
   * resolveInflictableConditions(); always guard `?? []`.
   */
  inflictableConditions?: CustomCondition[];
}

export type EntityType = 'player' | 'npc' | 'monster' | 'lair';

export type ChessPiece =
  | 'king'
  | 'queen'
  | 'rook'
  | 'bishop'
  | 'knight'
  | 'pawn';

// Player-facing allegiance for a DM-controlled combatant (lets a villain be
// disguised as an ally until the DM reveals the twist).
export type PlayerDisposition = 'ally' | 'enemy' | 'neutral';

/** Token side length in grid cells: Tiny/Small/Medium 1, Large 2, Huge 3, Gargantuan 4. */
export type TokenCellSize = 1 | 2 | 3 | 4;

export interface EncounterEntity {
  id: string;
  type: EntityType;
  name: string;
  initiative: number | null;
  initiativeModifier: number;
  proficiencyBonus?: number; // Auto-derived from CR for monsters; overridable by DM

  // Combat stats
  currentHp: number;
  maxHp: number;
  tempHp: number;
  armorClass: number;
  tempAc?: number; // Temporary AC bonus (additive on top of armorClass)
  /**
   * Set when the creature was added without a usable base HP (its stat block
   * has none, or a caster-dependent one) and got the 1 HP floor. Cleared when
   * the DM sets max HP.
   */
  hpNeedsSetting?: true;

  // Conditions
  conditions: EncounterCondition[];
  concentrationSpell?: string;

  // For monsters/NPCs
  abilities?: MonsterAbility[];
  legendaryActions?: LegendaryActionPool;
  spellcasting?: MonsterSpellcasting;
  /** Snapshot of the source NPC's class resources (ids preserved). */
  resources?: NpcResource[];
  /** Snapshot of NPC inventory; authoritative NPC actions resync it after use. */
  inventory?: NPCInventoryItem[];

  // Monster source reference
  monsterSourceId?: string; // ProcessedMonster id for stat block lookup
  monsterStatBlock?: MonsterStatBlock; // Full stat block for display
  npcSourceId?: string; // CampaignNPC.id for persistent NPC/custom-monster lookup

  // Lair action specific
  lairActions?: Array<{
    id: string;
    name: string;
    description: string;
    usedThisRound: boolean;
  }>;
  regionalEffects?: string[];

  // NPC hit dice (for short rest healing in encounters)
  hitDice?: { current: number; max: number; dieType: string };

  // Player-synced (read-only for DM)
  inspirationCount?: number; // Heroic inspiration dice from player
  deathSaves?: { successes: number; failures: number; isStabilized: boolean };
  hasUsedReaction?: boolean; // Whether player has used their reaction this round
  /**
   * Mirrors the synced player's `character.shareHpWithParty`: true when the
   * player shares exact HP with the rest of the party, false when they've
   * opted out. Undefined (never synced) is treated as shared. Consumed by
   * buildSharedInitiative to mask this player's HP from other players —
   * never affects what the DM sees.
   */
  hpSharedWithParty?: boolean;

  // Player-synced defenses & senses
  damageResistances?: string[];
  damageImmunities?: string[];
  conditionImmunities?: string[];
  senses?: Array<{ name: string; range: number; source?: string }>;

  // DM condition authority: player-synced conditions the DM explicitly removed
  suppressedConditions?: string[];

  // Visual
  color?: string; // For grouping same monsters
  avatarUrl?: string; // Portrait shown on DM VTT roster/tokens (players, NPCs, monsters)
  isHidden?: boolean; // DM can hide the real name from players (they see a generic label)
  playerAlias?: string; // Optional name players see instead (DM-controlled entities); takes precedence over the hidden generic label
  playerDisposition?: PlayerDisposition; // Allegiance players see (disguise); defaults to enemy for non-players
  /** DM opt-in: players see this entity's exact HP regardless of enemyHpDisplay. */
  hpVisibleToPlayers?: boolean;
  chessPiece?: ChessPiece; // Chess piece icon for map correlation
  tokenSize?: TokenCellSize; // Battle-map token footprint; absent = 1 (no migration needed)

  /** Effective walking speed from the latest player character sync, including buffs. */
  walkingSpeed?: number;

  // Player sync reference
  playerCharacterId?: string; // Link to playerStore character
  campaignCode?: string; // Campaign for live sync

  // Summon sync reference (auto-managed via player sync)
  summonId?: string; // Links to Summon.id from character's summons[]
  summonOwnerId?: string; // playerCharacterId of the summoning player
}

export interface Encounter {
  id: string;
  name: string;
  campaignCode?: string;

  // Combat state
  entities: EncounterEntity[];
  currentTurn: number; // Index in sorted initiative order
  round: number;
  isActive: boolean;

  // Settings
  sortOrder: 'initiative' | 'manual';

  // Active "roll initiative" request sent to players during setup (null/absent = none).
  // Persisted so a DM reload keeps the waiting-list; Redis carries the transport copy.
  pendingInitiativeRequest?: { requestId: string; requestedAt: number } | null;

  // Timestamps
  createdAt: string;
  updatedAt: string;
}

// How much of an enemy's (non-player) HP players may see during combat.
export type EnemyHpDisplay = 'off' | 'label' | 'bar' | 'percent' | 'exact';

// Whether players may see non-player conditions and concentration status.
export type EnemyConditionsDisplay = 'on' | 'off';

// A named HP band shown to players when enemyHpDisplay is 'label'. `minPercent`
// is the lowest HP percentage (inclusive) at which this label applies. A
// creature at 0 HP shows "Down" or "Defeated" instead, whatever the bands say.
export interface HpStateBand {
  minPercent: number;
  label: string;
}

// Global, DM-controlled combat settings (shared across all encounters).
export interface CombatConfig {
  enemyHpDisplay: EnemyHpDisplay;
  hpStateBands: HpStateBand[];
  enemyConditionsDisplay: EnemyConditionsDisplay;
  /**
   * DM-defined condition library available in every combat. Optional because
   * persisted configs predate it — read with EMPTY_CUSTOM_CONDITIONS.
   */
  customConditions?: CustomCondition[];
}

// The HP tiers' own words and thresholds (see hpTier in src/utils/hpState.ts).
export const DEFAULT_HP_STATE_BANDS: HpStateBand[] = [
  { minPercent: 75, label: 'Healthy' },
  { minPercent: 25, label: 'Bloodied' },
  { minPercent: 0, label: 'Critical' },
];

export const DEFAULT_COMBAT_CONFIG: CombatConfig = {
  enemyHpDisplay: 'off',
  hpStateBands: DEFAULT_HP_STATE_BANDS,
  enemyConditionsDisplay: 'off',
  customConditions: [],
};

export interface NPCInventoryItem {
  id: string;
  name: string;
  quantity: number;
  description?: string;
  equipped?: boolean;
  type?: string; // weapon, armor, potion, wondrous, etc.
  category?: string; // weapon, armor, tool, consumable, treasure, misc
  weight?: number; // per item in lbs
  value?: number; // per item in copper pieces
  rarity?: string; // common, uncommon, rare, very rare, legendary, artifact
  /** Full reusable definition when this row came from the DM magic item library. */
  magicItem?: import('./character').MagicItem;

  // Merchant shop fields (DM-authored; unrelated to player-facing inventory)
  /** Whether this item is listed for sale in the NPC's shop. */
  forSale?: boolean;
  /** Per-item price override, in copper. Absent falls through to resolvePriceCopper(). */
  priceCopper?: number;
}

/**
 * Library classification for a DM-authored creature. Older persisted records
 * have no value and are treated as NPCs so the field is migration-free.
 */
export type CampaignCreatureKind = 'npc' | 'monster';

export interface CampaignNPC {
  id: string;
  campaignCode: string;
  name: string;
  description?: string;

  // Which campaign library section owns this creature. This does not change
  // the shared NPC mechanics or its stable encounter/source identity.
  kind?: CampaignCreatureKind;

  // Core combat stats
  // Free-text AC so the DM can annotate it (e.g. "16 (natural armor)",
  // "21 (shield spell)"). The numeric value for combat is parsed from the
  // leading number via parseArmorClass(). Older data may still be a number.
  armorClass: string;
  maxHp: number;
  currentHp?: number; // Persistent HP tracking (defaults to maxHp if undefined)
  tempHp?: number; // Temporary HP
  // Temporary AC bonus, free text so the DM can note the source
  // (e.g. "2 (shield spell)"). The leading number is parsed via parseAcBonus()
  // and added on top of the parsed armorClass. Older data may be a number.
  tempAc?: string;
  speed: string;

  // Full stat block (from bestiary import or manual entry)
  monsterStatBlock?: MonsterStatBlock;
  bestiarySourceId?: string;

  // Lore (DM-written HTML from rich text editor)
  loreHtml?: string;

  // XP reward for defeating this NPC
  xp?: number;

  // Portrait (S3 URL)
  avatarUrl?: string;

  // Grouping & organization
  group?: string;
  tags?: string[];

  // Hit dice
  hitDice?: { current: number; max: number; dieType: string };

  // Death saves (for encounter tracking)
  deathSaves?: { successes: number; failures: number };

  // Initiative modifier (defaults to DEX modifier when not set)
  initiativeModifier?: number;

  // Proficiency bonus (auto-calculated from CR, overridable)
  proficiencyBonus?: number;

  // Inventory
  inventory?: NPCInventoryItem[];
  currency?: Currency;

  // Spellcasting
  spellcasting?: NPCSpellcasting;

  // Class-resource pools (authoritative usage state; see NpcResource)
  resources?: NpcResource[];

  // Per-ability usage (entryId → usedUses). Authoritative, like resources.
  abilityUsage?: Record<string, number>;

  // UI state: which spell tab sections are collapsed
  collapsedSpellSections?: string[]; // e.g. ['stats', 'slotTracker', 'spells']

  // UI state: last viewed detail tab
  lastDetailTab?: 'stats' | 'spells' | 'inventory' | 'lore' | 'shop';

  // Merchant shop state. Absent means this NPC is not a merchant.
  shop?: {
    open: boolean;
    updatedAt: string;
    /**
     * Player-facing one-line flavour text shown under the merchant's name
     * (artboard 1b, e.g. "Ironmonger of the Low Market") — DELIBERATELY
     * separate from `CampaignNPC.description` (the DM's private free-text
     * note, authored with no indication it becomes player-visible; see
     * `shopProjection.ts`'s doc comment, controller ruling R17). Authoring
     * UI for this field is Task 13's job; `buildPublicShop` already
     * publishes it when present.
     */
    description?: string;
  };

  // Passive abilities
  passivePerception?: number;
  passiveInsight?: number;
  passiveInvestigation?: number;

  // Legacy fields (backward compat, superseded by monsterStatBlock when present)
  abilityScores?: {
    str: number;
    dex: number;
    con: number;
    int: number;
    wis: number;
    cha: number;
  };
  traits?: string[];
  actions?: string[];

  createdAt: string;
  updatedAt: string;
}
