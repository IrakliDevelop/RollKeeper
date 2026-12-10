import type { CharacterActionName } from '@/store/character/types';

/** Single-writer action classes (spec §Action classification):
 * - CANONICAL: mutates `character`; leader-executed; followers forward as intents.
 * - LOCAL_UI: tab-local flags; always executes locally.
 * - EXTERNAL_APPLY: wholesale adoption/replacement paths; always local, never forwarded.
 * - QUERY: read-only / value-returning; always local.
 * The table is typed against CharacterActionName, so `npm run type-check`
 * fails on a store action with no entry and on an entry that names no
 * action. A unit test also checks the live store — adding a store action
 * REQUIRES adding it here. */
export type ActionClass = 'CANONICAL' | 'LOCAL_UI' | 'EXTERNAL_APPLY' | 'QUERY';

export const CHARACTER_ACTION_CLASSIFICATION = {
  consumeInventoryCost: 'CANONICAL',
  useWeapon: 'CANONICAL',
  // — core sheet edits —
  updateCharacter: 'CANONICAL',
  updateAbilityScore: 'CANONICAL',
  updateSkillProficiency: 'CANONICAL',
  updateSkillExpertise: 'CANONICAL',
  toggleSkillBonusAbility: 'CANONICAL',
  updateSavingThrowProficiency: 'CANONICAL',
  updateHitPoints: 'CANONICAL',
  setCurrentHitPoints: 'CANONICAL',
  updateInitiative: 'CANONICAL',
  resetInitiativeToDefault: 'CANONICAL',
  toggleReaction: 'CANONICAL',
  resetReaction: 'CANONICAL',
  toggleJackOfAllTrades: 'CANONICAL',
  // — heroic inspiration —
  updateHeroicInspiration: 'CANONICAL',
  addHeroicInspiration: 'CANONICAL',
  useHeroicInspiration: 'CANONICAL',
  resetHeroicInspiration: 'CANONICAL',
  setStackableInspiration: 'CANONICAL',
  // — class resources / cantrips —
  useClassResource: 'CANONICAL',
  restoreClassResource: 'CANONICAL',
  resetClassResource: 'CANONICAL',
  backfillCantripScaling: 'CANONICAL',
  // — armor class —
  updateTempArmorClass: 'CANONICAL',
  toggleShield: 'CANONICAL',
  setTempACActive: 'CANONICAL',
  setShieldEquipped: 'CANONICAL',
  updateShieldBonus: 'CANONICAL',
  // — HP / death —
  applyDamageToCharacter: 'CANONICAL',
  applyHealingToCharacter: 'CANONICAL',
  addTemporaryHPToCharacter: 'CANONICAL',
  makeDeathSavingThrow: 'CANONICAL',
  resetDeathSavingThrows: 'CANONICAL',
  toggleHPCalculationMode: 'CANONICAL',
  recalculateMaxHP: 'CANONICAL',
  // — class / level / spell slots —
  updateClass: 'CANONICAL',
  updateLevel: 'CANONICAL',
  resetSpellSlots: 'CANONICAL',
  resetPactMagicSlots: 'CANONICAL',
  spendSpellSlot: 'CANONICAL',
  restoreSpellSlot: 'CANONICAL',
  spendPactMagicSlot: 'CANONICAL',
  restorePactMagicSlot: 'CANONICAL',
  addClassLevel: 'CANONICAL',
  removeClassLevel: 'CANONICAL',
  updateClassLevel: 'CANONICAL',
  // — hit dice —
  useHitDie: 'CANONICAL',
  restoreHitDice: 'CANONICAL',
  resetAllHitDice: 'CANONICAL',
  resetHalfHitDice: 'CANONICAL',
  // — concentration —
  startConcentration: 'CANONICAL',
  stopConcentration: 'CANONICAL',
  // — conditions / diseases —
  addCondition: 'CANONICAL',
  updateCondition: 'CANONICAL',
  removeCondition: 'CANONICAL',
  addDisease: 'CANONICAL',
  updateDisease: 'CANONICAL',
  removeDisease: 'CANONICAL',
  setExhaustionVariant: 'CANONICAL',
  clearNonBuffConditions: 'CANONICAL',
  clearAllDiseases: 'CANONICAL',
  // — XP —
  addExperience: 'CANONICAL',
  setExperience: 'CANONICAL',
  applyDmXpAward: 'CANONICAL',
  // — rich text —
  addFeature: 'CANONICAL',
  updateFeature: 'CANONICAL',
  deleteFeature: 'CANONICAL',
  addTrait: 'CANONICAL',
  updateTrait: 'CANONICAL',
  deleteTrait: 'CANONICAL',
  addNote: 'CANONICAL',
  updateNote: 'CANONICAL',
  deleteNote: 'CANONICAL',
  reorderNotes: 'CANONICAL',
  // — trackable traits / extended features —
  updateTrackableTrait: 'CANONICAL',
  useTrackableTrait: 'CANONICAL',
  addExtendedFeature: 'CANONICAL',
  updateExtendedFeature: 'CANONICAL',
  deleteExtendedFeature: 'CANONICAL',
  useExtendedFeature: 'CANONICAL',
  resetExtendedFeatures: 'CANONICAL',
  reorderExtendedFeatures: 'CANONICAL',
  toggleFavoriteFeature: 'CANONICAL',
  setSheetFavorite: 'CANONICAL',
  migrateTraitsToExtendedFeatures: 'CANONICAL',
  // — languages / tools / immunities / senses —
  addLanguage: 'CANONICAL',
  deleteLanguage: 'CANONICAL',
  addToolProficiency: 'CANONICAL',
  updateToolProficiency: 'CANONICAL',
  deleteToolProficiency: 'CANONICAL',
  addDamageImmunity: 'CANONICAL',
  removeDamageImmunity: 'CANONICAL',
  addDamageResistance: 'CANONICAL',
  removeDamageResistance: 'CANONICAL',
  addConditionImmunity: 'CANONICAL',
  removeConditionImmunity: 'CANONICAL',
  addSense: 'CANONICAL',
  removeSense: 'CANONICAL',
  // — buffs —
  addBuff: 'CANONICAL',
  updateBuff: 'CANONICAL',
  deleteBuff: 'CANONICAL',
  toggleBuff: 'CANONICAL',
  clearAllBuffs: 'CANONICAL',
  // — rest / campaign —
  takeShortRest: 'CANONICAL',
  takeLongRest: 'CANONICAL',
  updateDaysSpent: 'CANONICAL',
  incrementDaysSpent: 'CANONICAL',
  toggleShareHpWithParty: 'CANONICAL',
  setSharePartyView: 'CANONICAL',
  updateCharacterBackground: 'CANONICAL',
  // — weapons —
  addWeapon: 'CANONICAL',
  updateWeapon: 'CANONICAL',
  deleteWeapon: 'CANONICAL',
  equipWeapon: 'CANONICAL',
  reorderWeapons: 'CANONICAL',
  expendWeaponCharge: 'CANONICAL',
  restoreWeaponCharge: 'CANONICAL',
  setWeaponChargeUsed: 'CANONICAL',
  expendWeaponChargePoolAbility: 'CANONICAL',
  restoreWeaponChargePool: 'CANONICAL',
  setWeaponChargePoolUsed: 'CANONICAL',
  // — magic items —
  addMagicItem: 'CANONICAL',
  updateMagicItem: 'CANONICAL',
  deleteMagicItem: 'CANONICAL',
  attuneMagicItem: 'CANONICAL',
  reorderMagicItems: 'CANONICAL',
  expendMagicItemCharge: 'CANONICAL',
  restoreMagicItemCharge: 'CANONICAL',
  expendChargePoolAbility: 'CANONICAL',
  restoreChargePool: 'CANONICAL',
  setChargePoolUsed: 'CANONICAL',
  // — armor / inventory / currency —
  addArmorItem: 'CANONICAL',
  updateArmorItem: 'CANONICAL',
  deleteArmorItem: 'CANONICAL',
  equipArmorItem: 'CANONICAL',
  reorderArmorItems: 'CANONICAL',
  addInventoryItem: 'CANONICAL',
  updateInventoryItem: 'CANONICAL',
  deleteInventoryItem: 'CANONICAL',
  updateItemQuantity: 'CANONICAL',
  adjustItemQuantity: 'CANONICAL',
  reorderInventoryItems: 'CANONICAL',
  updateCurrency: 'CANONICAL',
  addCurrency: 'CANONICAL',
  subtractCurrency: 'CANONICAL',
  // — spellbook —
  addSpellToSpellbook: 'CANONICAL',
  removeSpellFromSpellbook: 'CANONICAL',
  toggleSpellFavorite: 'CANONICAL',
  prepareSpell: 'CANONICAL',
  unprepareSpell: 'CANONICAL',
  reorderSpells: 'CANONICAL',
  // — summons / saved creatures —
  addSummon: 'CANONICAL',
  removeSummon: 'CANONICAL',
  damageSummon: 'CANONICAL',
  healSummon: 'CANONICAL',
  addSummonTempHp: 'CANONICAL',
  addSummonCondition: 'CANONICAL',
  removeSummonCondition: 'CANONICAL',
  addSavedCreature: 'CANONICAL',
  updateSavedCreature: 'CANONICAL',
  removeSavedCreature: 'CANONICAL',
  // — wholesale replacement / adoption (always local) —
  loadCharacterState: 'EXTERNAL_APPLY',
  loadCharacter: 'EXTERNAL_APPLY',
  importCharacter: 'EXTERNAL_APPLY',
  // Not an adoption: reset clears the loaded character in place (same id,
  // revision bumped), so a follower tab must forward it to the leader like
  // any other edit, or the leader's next envelope reverts it.
  resetCharacter: 'CANONICAL',
  // — tab-local UI —
  saveCharacter: 'LOCAL_UI',
  setSaveStatus: 'LOCAL_UI',
  markSaved: 'LOCAL_UI',
  clearDeathAnimation: 'LOCAL_UI',
  clearLevelUpAnimation: 'LOCAL_UI',
  noteIntentApplied: 'LOCAL_UI',
  // Exception to the "mutates `character`" framing above: recordAppliedTransfer
  // mutates the sibling `appliedTransferIds` field, never `character`. It is
  // classified CANONICAL anyway because `createPerCharacterStorage`'s
  // persistence gate is per-TAB (leader-only), not per-field — a follower
  // tab's LOCAL_UI write would update memory but never reach localStorage.
  // The item-transfer auto-merge effect runs in whichever tab has the sheet
  // page open, which is not necessarily the writer-lock leader (e.g.
  // PlayerVttScreen holds the lock but never applies transfers), so this
  // must ride the leader-executed/forwarded pipeline like a real canonical
  // mutation to actually persist.
  recordAppliedTransfer: 'CANONICAL',
  // Same exception and rationale as recordAppliedTransfer immediately above.
  clearAppliedTransfer: 'CANONICAL',
  triggerDeathAnimation: 'LOCAL_UI',
  triggerLevelUpAnimation: 'LOCAL_UI',
  // — queries —
  isMulticlassed: 'QUERY',
  getClassDisplayString: 'QUERY',
  exportCharacter: 'QUERY',
} as const satisfies Record<CharacterActionName, ActionClass>;

/** Actions a follower tab forwards to the leader instead of running. */
export type CanonicalActionName = {
  [K in CharacterActionName]: (typeof CHARACTER_ACTION_CLASSIFICATION)[K] extends 'CANONICAL'
    ? K
    : never;
}[CharacterActionName];

/** Runtime check for an action name that arrives as a plain string, such as
 * an intent from another tab: true only for a name the table lists. */
export function isCharacterActionName(
  name: string
): name is CharacterActionName {
  return Object.hasOwn(CHARACTER_ACTION_CLASSIFICATION, name);
}

function isCanonicalActionName(
  name: CharacterActionName
): name is CanonicalActionName {
  return CHARACTER_ACTION_CLASSIFICATION[name] === 'CANONICAL';
}

/** The CANONICAL action names, in table order. */
export const CANONICAL_ACTION_NAMES: readonly CanonicalActionName[] =
  Object.keys(CHARACTER_ACTION_CLASSIFICATION)
    .filter(isCharacterActionName)
    .filter(isCanonicalActionName);
