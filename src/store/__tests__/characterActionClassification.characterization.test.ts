/**
 * Characterization: the character action classification as it stands, and
 * which store actions a follower tab forwards to the leader instead of
 * running. Pinned so retyping the table cannot change either.
 *
 * withIntentForwarding wraps each CANONICAL action that exists on the store.
 * The wrapper asks `characterWriterLock.isLeader(character.id)` before doing
 * anything else, so a spy that throws for the loaded character's id tells a
 * wrapped action from one that runs directly. The probe character is never
 * armed for persistence, so the persistence gate never asks for that id.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';

import { useCharacterStore } from '@/store/characterStore';
import { CHARACTER_ACTION_CLASSIFICATION } from '@/store/characterActionClassification';
import { characterWriterLock } from '@/lib/characterWriterLock';
import { makeCharacter } from '@/utils/__tests__/test-utils';

const PINNED_CLASSIFICATION: Record<string, string[]> = {
  CANONICAL: [
    'addArmorItem',
    'addBuff',
    'addClassLevel',
    'addCondition',
    'addConditionImmunity',
    'addCurrency',
    'addDamageImmunity',
    'addDamageResistance',
    'addDisease',
    'addExperience',
    'addExtendedFeature',
    'addFeature',
    'addHeroicInspiration',
    'addInventoryItem',
    'addLanguage',
    'addMagicItem',
    'addNote',
    'addSavedCreature',
    'addSense',
    'addSpellToSpellbook',
    'addSummon',
    'addSummonCondition',
    'addSummonTempHp',
    'addTemporaryHPToCharacter',
    'addToolProficiency',
    'addTrait',
    'addWeapon',
    'adjustItemQuantity',
    'applyDamageToCharacter',
    'applyDmXpAward',
    'applyHealingToCharacter',
    'attuneMagicItem',
    'backfillCantripScaling',
    'clearAllBuffs',
    'clearAllDiseases',
    'clearAppliedTransfer',
    'clearNonBuffConditions',
    'consumeInventoryCost',
    'damageSummon',
    'deleteArmorItem',
    'deleteBuff',
    'deleteExtendedFeature',
    'deleteFeature',
    'deleteInventoryItem',
    'deleteLanguage',
    'deleteMagicItem',
    'deleteNote',
    'deleteToolProficiency',
    'deleteTrait',
    'deleteWeapon',
    'equipArmorItem',
    'equipWeapon',
    'expendChargePoolAbility',
    'expendMagicItemCharge',
    'expendWeaponCharge',
    'expendWeaponChargePoolAbility',
    'healSummon',
    'incrementDaysSpent',
    'makeDeathSavingThrow',
    'migrateTraitsToExtendedFeatures',
    'prepareSpell',
    'recalculateMaxHP',
    'recordAppliedTransfer',
    'removeClassLevel',
    'removeCondition',
    'removeConditionImmunity',
    'removeDamageImmunity',
    'removeDamageResistance',
    'removeDisease',
    'removeSavedCreature',
    'removeSense',
    'removeSpellFromSpellbook',
    'removeSummon',
    'removeSummonCondition',
    'reorderArmorItems',
    'reorderExtendedFeatures',
    'reorderInventoryItems',
    'reorderMagicItems',
    'reorderNotes',
    'reorderSpells',
    'reorderWeapons',
    'resetAllHitDice',
    'resetCharacter',
    'resetClassResource',
    'resetDeathSavingThrows',
    'resetExtendedFeatures',
    'resetHalfHitDice',
    'resetHeroicInspiration',
    'resetInitiativeToDefault',
    'resetPactMagicSlots',
    'resetReaction',
    'resetSpellSlots',
    'restoreChargePool',
    'restoreClassResource',
    'restoreHitDice',
    'restoreMagicItemCharge',
    'restorePactMagicSlot',
    'restoreSpellSlot',
    'restoreWeaponCharge',
    'restoreWeaponChargePool',
    'setChargePoolUsed',
    'setCurrentHitPoints',
    'setExhaustionVariant',
    'setExperience',
    'setSharePartyView',
    'setSheetFavorite',
    'setShieldEquipped',
    'setStackableInspiration',
    'setTempACActive',
    'setWeaponChargePoolUsed',
    'setWeaponChargeUsed',
    'spendPactMagicSlot',
    'spendSpellSlot',
    'startConcentration',
    'stopConcentration',
    'subtractCurrency',
    'takeLongRest',
    'takeShortRest',
    'toggleBuff',
    'toggleFavoriteFeature',
    'toggleHPCalculationMode',
    'toggleJackOfAllTrades',
    'toggleReaction',
    'toggleShareHpWithParty',
    'toggleShield',
    'toggleSkillBonusAbility',
    'toggleSpellFavorite',
    'unprepareSpell',
    'updateAbilityScore',
    'updateArmorItem',
    'updateBuff',
    'updateCharacter',
    'updateCharacterBackground',
    'updateClass',
    'updateClassLevel',
    'updateCondition',
    'updateCurrency',
    'updateDaysSpent',
    'updateDisease',
    'updateExtendedFeature',
    'updateFeature',
    'updateHeroicInspiration',
    'updateHitPoints',
    'updateInitiative',
    'updateInventoryItem',
    'updateItemQuantity',
    'updateLevel',
    'updateMagicItem',
    'updateNote',
    'updateSavedCreature',
    'updateSavingThrowProficiency',
    'updateShieldBonus',
    'updateSkillExpertise',
    'updateSkillProficiency',
    'updateTempArmorClass',
    'updateToolProficiency',
    'updateTrackableTrait',
    'updateTrait',
    'updateWeapon',
    'useClassResource',
    'useExtendedFeature',
    'useHeroicInspiration',
    'useHitDie',
    'useTrackableTrait',
    'useWeapon',
  ],
  EXTERNAL_APPLY: ['importCharacter', 'loadCharacter', 'loadCharacterState'],
  LOCAL_UI: [
    'clearDeathAnimation',
    'clearLevelUpAnimation',
    'markSaved',
    'noteIntentApplied',
    'saveCharacter',
    'setSaveStatus',
    'triggerDeathAnimation',
    'triggerLevelUpAnimation',
  ],
  QUERY: ['exportCharacter', 'getClassDisplayString', 'isMulticlassed'],
};

const PROBE_ID = 'classification-probe';

class WrapperReached extends Error {}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('character action classification (characterization)', () => {
  it('maps every action to the same class as before', () => {
    const grouped: Record<string, string[]> = {};
    for (const [name, klass] of Object.entries(
      CHARACTER_ACTION_CLASSIFICATION
    )) {
      (grouped[klass] ??= []).push(name);
    }
    for (const names of Object.values(grouped)) names.sort();
    expect(grouped).toEqual(PINNED_CLASSIFICATION);
  });

  it('wraps exactly the CANONICAL actions for forwarding', () => {
    vi.useFakeTimers();
    const initial = {
      ...useCharacterStore.getState(),
      character: makeCharacter({ id: PROBE_ID }),
    };
    const actionNames = Object.entries(initial)
      .filter(([, value]) => typeof value === 'function')
      .map(([name]) => name)
      .sort();
    vi.spyOn(characterWriterLock, 'isLeader').mockImplementation(id => {
      if (id === PROBE_ID) throw new WrapperReached();
      return false;
    });

    const wrapped: string[] = [];
    for (const name of actionNames) {
      useCharacterStore.setState(initial, true);
      const action = (
        useCharacterStore.getState() as unknown as Record<string, () => unknown>
      )[name];
      try {
        action();
      } catch (error) {
        if (error instanceof WrapperReached) wrapped.push(name);
      }
    }
    useCharacterStore.setState(initial, true);

    expect(wrapped).toEqual(PINNED_CLASSIFICATION.CANONICAL);
  });
});
