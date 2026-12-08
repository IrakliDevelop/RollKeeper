// The character store's state and action types, moved out of
// characterStore.ts so the store's slices can share them.
import type { IntentWatermark } from '@/lib/characterCanonicalStorage';
import type {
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
  ToolProficiency,
  Language,
  AbilityName,
  TemporaryBuff,
  SheetFavoriteKind,
} from '@/types/character';
import type { DmXpAward } from '@/types/sharedState';
import type { DEFAULT_CHARACTER_STATE } from '@/utils/constants';
import type {
  CharacterStoreGet,
  CharacterStoreSet,
  Mutate,
} from '@/store/character/mutate';

export interface CharacterStore {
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
  toggleShield: () => void;
  /** Idempotent target-state forms — forwarded-intent safe. */
  setShieldEquipped: (equipped: boolean) => void;
  setTempACActive: (active: boolean) => void;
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
  updateTrackableTrait: (id: string, updates: Partial<TrackableTrait>) => void;
  useTrackableTrait: (id: string) => void;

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
  reorderMagicItems: (sourceId: string, destinationId: string) => void;
  expendMagicItemCharge: (itemId: string, chargeId: string) => void;
  restoreMagicItemCharge: (itemId: string, chargeId: string) => void;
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
  reorderSpells: (sourceIndex: number, destinationIndex: number) => void;

  // Summon management
  addSummon: (summon: import('@/types/summon').Summon) => void;
  removeSummon: (summonId: string) => void;
  damageSummon: (summonId: string, amount: number) => void;
  healSummon: (summonId: string, amount: number) => void;
  addSummonTempHp: (summonId: string, amount: number) => void;
  addSummonCondition: (
    summonId: string,
    condition: import('@/types/encounter').EncounterCondition
  ) => void;
  removeSummonCondition: (summonId: string, conditionId: string) => void;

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
}

// One slice of the store's actions. Slices get the store's wrapped `set`, its
// `get` and `mutate`, and return the actions named in K. `Extra` types an
// action the store object has but the CharacterStore interface does not list.
export type CharacterSlice<
  K extends keyof CharacterStore,
  Extra extends object = object,
> = (
  set: CharacterStoreSet,
  get: CharacterStoreGet,
  mutate: Mutate
) => Pick<CharacterStore, K> & Extra;
