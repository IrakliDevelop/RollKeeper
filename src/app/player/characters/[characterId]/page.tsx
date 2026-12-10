'use client';

import { Button } from '@/components/ui/forms/button';

import { FileText, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { usePlayerStore } from '@/store/playerStore';
import { useCharacterStore } from '@/store/characterStore';
import { useAutoSave } from '@/hooks/useAutoSave';
import { useCantripScalingBackfill } from '@/hooks/useCantripScalingBackfill';
import { useCharacterAnimations } from '@/hooks/useCharacterAnimations';
import { usePlayerSync } from '@/hooks/usePlayerSync';
import { SyncIndicator } from '@/components/ui/campaign/SyncIndicator';
import { PartyHPSidebar } from '@/components/ui/campaign/PartyHPSidebar';
import { DmMessageNotification } from '@/components/ui/campaign/DmMessageNotification';
import { ItemTransferNotification } from '@/components/ui/campaign/ItemTransferNotification';
import {
  SendItemDialog,
  SendItemTarget,
} from '@/components/ui/campaign/SendItemDialog';
import { DmEffectsNotification } from '@/components/ui/campaign/DmEffectsNotification';
import { DmCounterNotification } from '@/components/ui/campaign/DmCounterNotification';
import { useDmConditionOverrides } from '@/hooks/useDmConditionOverrides';
import type { DmEffect, ItemTransfer, DmXpAward } from '@/types/sharedState';
import ErrorBoundary from '@/components/ui/feedback/ErrorBoundary';
import {
  ToastContainer,
  longRestToast,
  useToast,
} from '@/components/ui/feedback/Toast';
import { confirmDialog } from '@/components/ui/feedback/confirm-dialog';
import { YouDiedOverlay } from '@/components/ui/feedback/YouDiedOverlay';
import { LevelUpOverlay } from '@/components/ui/feedback/LevelUpOverlay';
import { CombatStartBanner } from '@/components/ui/feedback/CombatStartBanner';
import { BattleMapLiveBanner } from '@/components/ui/campaign/BattleMapLiveBanner';
import { useStorageQuotaListener } from '@/hooks/useStorageQuotaListener';

import CharacterSheetHeader from '@/components/ui/character/CharacterSheetHeader';
import {
  SheetModeProvider,
  useSheetModeState,
} from '@/components/ui/character/SheetMode';
import { useHydration } from '@/hooks/useHydration';
import { useCharacterRosterSync } from '@/hooks/useCharacterRosterSync';
import { useItemTransferAutoMerge } from '@/hooks/useItemTransferAutoMerge';
import { ABILITY_NAMES, SKILL_NAMES } from '@/utils/constants';
import {
  calculateModifier,
  getProficiencyBonus,
  getRestSlots,
  hasSpellSlots,
  calculateSkillModifier,
} from '@/utils/calculations';
import { exportCharacterToFile } from '@/utils/fileOperations';
import { formatCurrencyFromCopper } from '@/utils/currency';
import { DEFAULT_DICE_SET, parseDiceSet } from '@/utils/diceSet';
import { DEFAULT_DICE_PREFERENCES } from '@/utils/dicePreferences';
import {
  AbilityName,
  SkillName,
  CharacterState,
  Spell,
  SpellSlots,
  InventoryItem,
} from '@/types/character';
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { NavigationContext } from '@/contexts/NavigationContext';
import { useSimpleDiceRoll } from '@/hooks/useSimpleDiceRoll';
import { useSheetRoll } from '@/hooks/useSheetRoll';
import { useLiveInitiative } from '@/hooks/useLiveInitiative';
import { usePartySync } from '@/hooks/usePartySync';

import { RollSummary } from '@/types/dice';
import NotHydrated from '@/components/ui/feedback/NotHydrated';
import CharacterHUD from '@/components/ui/character/CharacterHUD';
import { InitiativePanel } from '@/components/ui/campaign/InitiativePanel';
import { InitiativeRollPrompt } from '@/components/ui/campaign/InitiativeRollPrompt';
import { SheetFloatingStack } from '@/components/ui/campaign/SheetFloatingStack';
import { useInitiativePrompt } from '@/components/ui/campaign/useInitiativePrompt';
import RestDialog from '@/components/ui/character/RestDialog';
import { useCalendarStore } from '@/store/calendarStore';
import { useSharedCampaignState } from '@/hooks/useSharedCampaignState';
import { useDmXpAwardProcessor } from '@/hooks/useDmXpAwardProcessor';
import { useJoinedBattleMap } from '@/hooks/useJoinedBattleMap';
import { useBattleMapPokes } from '@/hooks/useBattleMapPokes';
import { useMaterializeCampaignStackable } from '@/hooks/useMaterializeCampaignStackable';
import { getCampaignDays } from '@/utils/calendarCalculations';
import {
  advanceLocalCalendarForLongRest,
  calendarRestDetails,
  getSyncedCalendar,
} from '@/utils/longRestCalendar';
import TabbedCharacterSheet from '@/components/ui/character/TabbedCharacterSheet';
import type { TabbedCharacterSheetRef } from '@/components/ui/character/TabbedCharacterSheet';
import {
  setCombatSubTab,
  setCharacterSubTab,
  setInventorySubTab,
} from '@/components/ui/character/tabbedSheetConfig';
import { alertDialog } from '@/components/ui/feedback/confirm-dialog';

export default function CharacterSheet() {
  const params = useParams();
  const characterId = params.characterId as string;
  const sheetMode = useSheetModeState(characterId);

  const { getCharacterById, updateCharacterData } = usePlayerStore();
  const playerCharacter = getCharacterById(characterId);
  const playerSettings = usePlayerStore(s => s.settings);
  const [showCombatBanner, setShowCombatBanner] = useState(false);

  const hasHydrated = useHydration();

  const storedDiceSet = useCharacterStore(state => state.character.diceSet);
  const characterDiceSet = useMemo(
    () => parseDiceSet(storedDiceSet),
    [storedDiceSet]
  );
  const { isReady: diceBoxInitialized, roll: rollDice } = useSimpleDiceRoll({
    containerId: 'main-dice-container',
    skin: characterDiceSet?.skin ?? DEFAULT_DICE_SET.skin,
    dieScale: characterDiceSet?.dieScale ?? DEFAULT_DICE_SET.dieScale,
    trayOptions: characterDiceSet?.options ?? DEFAULT_DICE_PREFERENCES,
    onRollComplete: (summary: RollSummary) => {
      console.log('Dice roll completed:', summary);
    },
    onError: (error: string) => {
      console.error('Dice roll error:', error);
    },
  });

  const {
    toasts,
    dismissToast,
    showAttackRoll,
    showSavingThrow,
    showDamageRoll,
    showShortRest,
    addToast,
  } = useToast();
  const [floatingStackHeight, setFloatingStackHeight] = useState(0);

  const rollD20ForSheet = useSheetRoll({
    diceReady: diceBoxInitialized,
    rollDice,
    showAttackRoll,
  });

  const handleRemovedFromCampaign = useCallback(() => {
    addToast({
      type: 'info',
      title: 'Removed from campaign',
      message: 'The DM removed this character from the campaign.',
      duration: 8000,
    });
  }, [addToast]);

  // A committed item-transfer purchase whose cost exceeded the purse on
  // hand (see useItemTransferAutoMerge) — the item is kept and the purse is
  // drained, and this is the only place that tells the player why. Wrapped
  // in useCallback (not inline at the call site) so its identity is stable
  // across renders — the hook's effect re-runs whenever any of its callback
  // props changes identity.
  const handleInsufficientFunds = useCallback(
    ({
      costCopper,
      heldCopper,
    }: {
      transferId: string;
      costCopper: number;
      heldCopper: number;
      shortfallCopper: number;
    }) => {
      addToast({
        type: 'error',
        title: 'Could not fully pay for item',
        message:
          `This item cost ${formatCurrencyFromCopper(costCopper)}, but your purse only had ` +
          `${heldCopper > 0 ? formatCurrencyFromCopper(heldCopper) : 'nothing'} left. ` +
          'The item is yours, but every coin you had was spent trying to cover it.',
        duration: 15000,
      });
    },
    [addToast]
  );

  // Warn if a save fails because localStorage is full (auto-save writes here).
  useStorageQuotaListener(
    useCallback(() => {
      addToast({
        type: 'error',
        title: 'Save failed — storage full',
        message:
          'This change could not be saved. Export a backup from the character list now to avoid losing data.',
        duration: 12000,
      });
    }, [addToast])
  );

  const character = useCharacterStore(s => s.character);
  const saveStatus = useCharacterStore(s => s.saveStatus);
  const lastSaved = useCharacterStore(s => s.lastSaved);
  const hasUnsavedChanges = useCharacterStore(s => s.hasUnsavedChanges);
  const updateCharacter = useCharacterStore(s => s.updateCharacter);
  const updateAbilityScore = useCharacterStore(s => s.updateAbilityScore);
  const updateSkillProficiency = useCharacterStore(
    s => s.updateSkillProficiency
  );
  const updateSkillExpertise = useCharacterStore(s => s.updateSkillExpertise);
  const toggleSkillBonusAbility = useCharacterStore(
    s => s.toggleSkillBonusAbility
  );
  const updateSavingThrowProficiency = useCharacterStore(
    s => s.updateSavingThrowProficiency
  );
  const updateHitPoints = useCharacterStore(s => s.updateHitPoints);
  const setCurrentHitPoints = useCharacterStore(s => s.setCurrentHitPoints);
  const updateInitiative = useCharacterStore(s => s.updateInitiative);
  const resetInitiativeToDefault = useCharacterStore(
    s => s.resetInitiativeToDefault
  );
  const applyDamageToCharacter = useCharacterStore(
    s => s.applyDamageToCharacter
  );
  const applyHealingToCharacter = useCharacterStore(
    s => s.applyHealingToCharacter
  );
  const addTemporaryHPToCharacter = useCharacterStore(
    s => s.addTemporaryHPToCharacter
  );
  const makeDeathSavingThrow = useCharacterStore(s => s.makeDeathSavingThrow);
  const resetDeathSavingThrows = useCharacterStore(
    s => s.resetDeathSavingThrows
  );
  const toggleHPCalculationMode = useCharacterStore(
    s => s.toggleHPCalculationMode
  );
  const recalculateMaxHP = useCharacterStore(s => s.recalculateMaxHP);
  const updateClass = useCharacterStore(s => s.updateClass);
  const updateLevel = useCharacterStore(s => s.updateLevel);
  const spendSpellSlot = useCharacterStore(s => s.spendSpellSlot);
  const restoreSpellSlot = useCharacterStore(s => s.restoreSpellSlot);
  const spendPactMagicSlot = useCharacterStore(s => s.spendPactMagicSlot);
  const restorePactMagicSlot = useCharacterStore(s => s.restorePactMagicSlot);
  const resetSpellSlots = useCharacterStore(s => s.resetSpellSlots);
  const resetPactMagicSlots = useCharacterStore(s => s.resetPactMagicSlots);
  const addExperience = useCharacterStore(s => s.addExperience);
  const setExperience = useCharacterStore(s => s.setExperience);
  const applyDmXpAward = useCharacterStore(s => s.applyDmXpAward);
  const addFeature = useCharacterStore(s => s.addFeature);
  const updateFeature = useCharacterStore(s => s.updateFeature);
  const deleteFeature = useCharacterStore(s => s.deleteFeature);
  const addTrait = useCharacterStore(s => s.addTrait);
  const updateTrait = useCharacterStore(s => s.updateTrait);
  const deleteTrait = useCharacterStore(s => s.deleteTrait);
  const addNote = useCharacterStore(s => s.addNote);
  const updateNote = useCharacterStore(s => s.updateNote);
  const deleteNote = useCharacterStore(s => s.deleteNote);
  const reorderNotes = useCharacterStore(s => s.reorderNotes);
  const addExtendedFeature = useCharacterStore(s => s.addExtendedFeature);
  const updateExtendedFeature = useCharacterStore(s => s.updateExtendedFeature);
  const deleteExtendedFeature = useCharacterStore(s => s.deleteExtendedFeature);
  const spendExtendedFeature = useCharacterStore(s => s.useExtendedFeature);
  const resetExtendedFeatures = useCharacterStore(s => s.resetExtendedFeatures);
  const reorderExtendedFeatures = useCharacterStore(
    s => s.reorderExtendedFeatures
  );
  const toggleFavoriteFeature = useCharacterStore(s => s.toggleFavoriteFeature);
  const migrateTraitsToExtendedFeatures = useCharacterStore(
    s => s.migrateTraitsToExtendedFeatures
  );
  const updateCharacterBackground = useCharacterStore(
    s => s.updateCharacterBackground
  );
  const exportCharacter = useCharacterStore(s => s.exportCharacter);
  const resetCharacter = useCharacterStore(s => s.resetCharacter);
  const addHeroicInspiration = useCharacterStore(s => s.addHeroicInspiration);
  const updateHeroicInspiration = useCharacterStore(
    s => s.updateHeroicInspiration
  );
  const spendHeroicInspiration = useCharacterStore(s => s.useHeroicInspiration);
  const resetHeroicInspiration = useCharacterStore(
    s => s.resetHeroicInspiration
  );
  const setStackableInspiration = useCharacterStore(
    s => s.setStackableInspiration
  );
  const toggleReaction = useCharacterStore(s => s.toggleReaction);
  const resetReaction = useCharacterStore(s => s.resetReaction);
  // Class resource methods
  const expendClassResource = useCharacterStore(s => s.useClassResource);
  const restoreClassResource = useCharacterStore(s => s.restoreClassResource);
  const resetClassResource = useCharacterStore(s => s.resetClassResource);
  const updateTempArmorClass = useCharacterStore(s => s.updateTempArmorClass);
  const setTempACActive = useCharacterStore(s => s.setTempACActive);
  const toggleJackOfAllTrades = useCharacterStore(s => s.toggleJackOfAllTrades);
  const setShieldEquipped = useCharacterStore(s => s.setShieldEquipped);
  const updateShieldBonus = useCharacterStore(s => s.updateShieldBonus);
  const stopConcentration = useCharacterStore(s => s.stopConcentration);
  const loadCharacterState = useCharacterStore(s => s.loadCharacterState);
  // Multiclass methods
  const addClassLevel = useCharacterStore(s => s.addClassLevel);
  const removeClassLevel = useCharacterStore(s => s.removeClassLevel);
  const updateClassLevel = useCharacterStore(s => s.updateClassLevel);
  const getClassDisplayString = useCharacterStore(s => s.getClassDisplayString);
  // Hit dice methods
  const spendHitDie = useCharacterStore(s => s.useHitDie);
  const restoreHitDice = useCharacterStore(s => s.restoreHitDice);
  const resetAllHitDice = useCharacterStore(s => s.resetAllHitDice);
  // Rest management (centralized)
  const takeShortRest = useCharacterStore(s => s.takeShortRest);
  const takeLongRest = useCharacterStore(s => s.takeLongRest);
  // Language and tool proficiency methods
  const addLanguage = useCharacterStore(s => s.addLanguage);
  const deleteLanguage = useCharacterStore(s => s.deleteLanguage);
  const addToolProficiency = useCharacterStore(s => s.addToolProficiency);
  const updateToolProficiency = useCharacterStore(s => s.updateToolProficiency);
  const deleteToolProficiency = useCharacterStore(s => s.deleteToolProficiency);
  // Temporary buffs
  const toggleBuff = useCharacterStore(s => s.toggleBuff);
  // Campaign tracking
  const updateDaysSpent = useCharacterStore(s => s.updateDaysSpent);
  const incrementDaysSpent = useCharacterStore(s => s.incrementDaysSpent);
  const toggleShareHpWithParty = useCharacterStore(
    s => s.toggleShareHpWithParty
  );
  const setSharePartyView = useCharacterStore(s => s.setSharePartyView);
  // Easter egg animations
  const showDeathAnimation = useCharacterStore(s => s.showDeathAnimation);
  const clearDeathAnimation = useCharacterStore(s => s.clearDeathAnimation);
  const showLevelUpAnimation = useCharacterStore(s => s.showLevelUpAnimation);
  const levelUpAnimationLevel = useCharacterStore(s => s.levelUpAnimationLevel);
  const clearLevelUpAnimation = useCharacterStore(s => s.clearLevelUpAnimation);
  const addInventoryItem = useCharacterStore(s => s.addInventoryItem);
  const addMagicItem = useCharacterStore(s => s.addMagicItem);
  const deleteInventoryItem = useCharacterStore(s => s.deleteInventoryItem);
  const appliedTransferIds = useCharacterStore(s => s.appliedTransferIds);
  const recordAppliedTransfer = useCharacterStore(s => s.recordAppliedTransfer);
  const clearAppliedTransfer = useCharacterStore(s => s.clearAppliedTransfer);
  const updateCurrency = useCharacterStore(s => s.updateCurrency);

  // Derive campaign days from local calendar (may be overridden by shared state below)
  const playerCalendar = useCalendarStore(state =>
    state.calendars.find(c => c.campaignCode === characterId)
  );

  // Delta dispatchers for pip trackers — forwarded intents must carry
  // deltas, never absolute values computed from possibly-stale renders.
  const changeSpellSlotBy = useCallback(
    (level: keyof SpellSlots, delta: number) => {
      if (delta > 0) spendSpellSlot(level, delta);
      else if (delta < 0) restoreSpellSlot(level, -delta);
    },
    [spendSpellSlot, restoreSpellSlot]
  );

  const changePactMagicBy = useCallback(
    (delta: number) => {
      if (delta > 0) spendPactMagicSlot(delta);
      else if (delta < 0) restorePactMagicSlot(-delta);
    },
    [spendPactMagicSlot, restorePactMagicSlot]
  );

  const handleAddSpellsFromFeat = useCallback(
    (spells: Spell[]) => {
      if (spells.length === 0) return;
      updateCharacter({
        spells: [...(character.spells || []), ...spells],
      });
    },
    [character.spells, updateCharacter]
  );

  const [pendingRestType, setPendingRestType] = useState<
    'short' | 'long' | null
  >(null);
  const [sendingItem, setSendingItem] = useState<InventoryItem | null>(null);
  const [sendItemDialogOpen, setSendItemDialogOpen] = useState(false);
  const [isSendingItem, setIsSendingItem] = useState(false);
  const tabbedSheetRef = useRef<TabbedCharacterSheetRef>(null);

  const playerSync = usePlayerSync({
    characterId,
    onRemovedFromCampaign: handleRemovedFromCampaign,
  });

  // Party sync — used for send-item targets, the party HP sidebar, and the
  // initiative panel. A single instance shared across all three so poke-
  // driven refreshes reach everything and polling isn't duplicated.
  const {
    partyMembers,
    loading: partyMembersLoading,
    refetchNow: refetchPartyHpNow,
  } = usePartySync({
    campaignCode: playerSync.campaignCode ?? null,
    currentCharacterId: characterId,
  });

  // Shared DM calendar state (when in a campaign)
  const {
    sharedState,
    acknowledgeMessage,
    acknowledgeDmEffects,
    acknowledgeTransfers,
    acknowledgeXpAward,
    pendingTransfers,
    clearPendingTransfer,
    refetchNow,
  } = useSharedCampaignState(playerSync.campaignCode, characterId);
  const sharedCalendar = sharedState?.calendar ?? null;

  const inCampaign = Boolean(playerSync.campaignCode);
  useMaterializeCampaignStackable({
    inCampaign,
    sharedStateLoaded: sharedState !== null,
    campaignStackable: sharedState?.settings?.stackableInspiration,
    currentStackable: character.stackableInspiration ?? false,
    setStackableInspiration,
  });

  // Live battle map join-state derives from this too — derived here (rather
  // than lower in the file, where it used to live) so it's available before
  // the poke listener hook below without violating hook-order rules.
  const activeBattleMapId = sharedState?.battleMap?.activeBattleMapId ?? null;

  // Best-effort relay listener: a DM poke shaves latency off the next
  // initiative/party-HP refetch instead of waiting on the poll interval.
  // Polling remains the source-of-truth guarantee if this never connects.
  useBattleMapPokes({
    campaignCode: playerSync.campaignCode,
    battleMapId: activeBattleMapId,
    tokenRequest: characterId
      ? { role: 'player', playerId: characterId }
      : null,
    onPoke: feature => {
      if (feature === 'initiative') refetchNow();
      if (feature === 'players') refetchPartyHpNow();
    },
  });

  // DM → player "roll for initiative" prompt
  const initiativePrompt = useInitiativePrompt({
    campaignCode: playerSync.campaignCode,
    characterId,
    sharedState,
  });

  // Auto-save DM messages to notes on arrival so they're never lost
  const savedMessageIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const messages = sharedState?.messages ?? [];
    for (const msg of messages) {
      if (!savedMessageIdsRef.current.has(msg.id)) {
        savedMessageIdsRef.current.add(msg.id);
        addNote({
          title: `[DM] ${msg.title}`,
          content: msg.content,
          category: 'note',
        });
      }
    }
  }, [sharedState?.messages, addNote]);

  // Auto-merge incoming item transfers into inventory. Dedupes against
  // `appliedTransferIds` (persisted on characterStore) instead of an
  // in-memory ref — see useItemTransferAutoMerge for why: a ref is reset on
  // every mount, so a failed/never-sent acknowledgeTransfers() DELETE would
  // otherwise re-apply every transfer still in the queue on the next load.
  useItemTransferAutoMerge({
    transfers: sharedState?.transfers,
    appliedTransferIds,
    recordAppliedTransfer,
    clearAppliedTransfer,
    addInventoryItem,
    addMagicItem,
    acknowledgeTransfers,
    currency: character.currency,
    updateCurrency,
    onInsufficientFunds: handleInsufficientFunds,
  });

  // Latch DM effects into local state for the notification toast before
  // acknowledgment clears them from shared state.
  const [pendingEffectToasts, setPendingEffectToasts] = useState<DmEffect[]>(
    []
  );

  useEffect(() => {
    const additions = (sharedState?.dmEffects ?? []).filter(
      e => e.action === 'add'
    );
    if (additions.length > 0) {
      setPendingEffectToasts(additions);
    }
  }, [sharedState?.dmEffects]);

  // Apply DM condition overrides (additions/removals) to character store,
  // then acknowledge to clear them from Redis so the player owns the conditions.
  useDmConditionOverrides(sharedState?.dmEffects, acknowledgeDmEffects);

  // Detect custom counter changes from the DM and show a toast
  const prevCounterRef = useRef<number | null>(null);
  const [counterToast, setCounterToast] = useState<{
    label: string;
    value: number;
    delta: number;
  } | null>(null);

  useEffect(() => {
    const counter = sharedState?.customCounter;
    if (!counter) return;

    const prev = prevCounterRef.current;
    prevCounterRef.current = counter.value;

    if (prev !== null && counter.value !== prev) {
      setCounterToast({
        label: counter.label,
        value: counter.value,
        delta: counter.value - prev,
      });
    }
  }, [sharedState?.customCounter]);

  // Apply queued DM XP awards (idempotent), ack each, and toast new ones.
  const handleXpAwardApplied = useCallback(
    (award: DmXpAward, becamePending: boolean) => {
      const headline =
        award.mode === 'add'
          ? `DM granted ${award.amount.toLocaleString()} XP`
          : `DM set your XP to ${award.amount.toLocaleString()}`;
      addToast({
        type: 'success',
        title: headline,
        message: becamePending ? 'You can level up from the Stats tab.' : '',
      });
    },
    [addToast]
  );

  useDmXpAwardProcessor({
    xpAwards: sharedState?.xpAwards,
    applyDmXpAward,
    acknowledgeXpAward,
    onApplied: handleXpAwardApplied,
  });

  const calendarDays = sharedCalendar
    ? getCampaignDays(
        sharedCalendar.currentTime,
        sharedCalendar.startTime,
        sharedCalendar.config
      )
    : playerCalendar
      ? getCampaignDays(
          playerCalendar.currentTime,
          playerCalendar.startTime ?? 0,
          playerCalendar.config
        )
      : null;

  const handleAfterSave = useCallback(() => {
    if (playerSync.syncEnabled && playerSync.autoSync && character) {
      playerSync.syncNow(character);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    playerSync.syncEnabled,
    playerSync.autoSync,
    playerSync.syncNow,
    character,
  ]);

  const { manualSave } = useAutoSave({ onAfterSave: handleAfterSave });

  useCantripScalingBackfill();
  useCharacterAnimations();

  // Auto-migrate existing traits to extended features once a character loads
  // (mirrors the same load event the roster-sync hook fires on).
  const handleCharacterLoaded = useCallback(
    (loadedCharacterData: CharacterState) => {
      const hasTraits = (loadedCharacterData.trackableTraits || []).length > 0;
      const hasExtended =
        (loadedCharacterData.extendedFeatures || []).length > 0;

      if (hasTraits && !hasExtended) {
        // Small delay to ensure character state is loaded first
        setTimeout(() => {
          migrateTraitsToExtendedFeatures();
        }, 100);
      }
    },
    [migrateTraitsToExtendedFeatures]
  );

  // Load character data into the store and sync live edits back to the
  // roster blob (skipping the initial load) — see useCharacterRosterSync.
  useCharacterRosterSync({
    playerCharacter,
    hasHydrated,
    characterId,
    character,
    loadCharacterState,
    updateCharacterData,
    onLoad: handleCharacterLoaded,
  });

  // Calculate derived values (needs to be before early returns due to hooks)
  const totalLevel = character.totalLevel || character.level;
  const proficiencyBonus = getProficiencyBonus(totalLevel);

  // Helper function to get ability modifier
  const getAbilityModifier = useCallback(
    (ability: AbilityName) => {
      return calculateModifier(character.abilities[ability]);
    },
    [character.abilities]
  );

  const switchToTab = useCallback(
    (tabId: string, options?: { scroll?: boolean }) => {
      tabbedSheetRef.current?.switchToTab(tabId, options);
    },
    []
  );

  // Auto-update initiative when dexterity changes (if not overridden)
  useEffect(() => {
    if (!character.initiative.isOverridden) {
      const dexModifier = getAbilityModifier('dexterity');
      if (character.initiative.value !== dexModifier) {
        updateInitiative(dexModifier, false);
      }
    }
  }, [
    character.abilities.dexterity,
    character.initiative.isOverridden,
    character.initiative.value,
    getAbilityModifier,
    updateInitiative,
  ]);

  // Auto-recalculate max HP when level or constitution changes (if in auto mode)
  useEffect(() => {
    if (character.hitPoints.calculationMode === 'auto') {
      recalculateMaxHP();
    }
  }, [
    character.level,
    character.abilities.constitution,
    character.class.name,
    character.hitPoints.calculationMode,
    recalculateMaxHP,
  ]);

  // Send item to another player
  const handleSendItem = useCallback((item: InventoryItem) => {
    setSendingItem(item);
    setSendItemDialogOpen(true);
  }, []);

  const sendItemTargets: SendItemTarget[] = useMemo(
    () =>
      partyMembers.map(m => ({
        playerId: m.characterId,
        playerName: m.playerName,
        characterName: m.characterName,
        characterId: m.characterId,
      })),
    [partyMembers]
  );

  const handleConfirmSendItem = useCallback(
    async (item: InventoryItem, target: SendItemTarget) => {
      if (!playerSync.campaignCode) return;
      setIsSendingItem(true);
      try {
        const transfer: ItemTransfer = {
          id: `transfer-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          item,
          fromPlayerName: character.playerName || character.name || 'Unknown',
          fromCharacterName: character.name || 'Unknown',
          fromType: 'player',
          sentAt: new Date().toISOString(),
        };

        const res = await fetch(
          `/api/campaign/${playerSync.campaignCode}/shared`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-rollkeeper-csrf': '1',
            },
            body: JSON.stringify({
              feature: 'item_transfer',
              data: { transfer, playerId: target.characterId },
            }),
          }
        );

        if (!res.ok) throw new Error('Failed to send item');
        deleteInventoryItem(item.id);
      } catch (err) {
        console.error('Failed to send item:', err);
      } finally {
        setIsSendingItem(false);
      }
    },
    [
      playerSync.campaignCode,
      character.playerName,
      character.name,
      deleteInventoryItem,
    ]
  );

  const handleEndTurn = useCallback(
    async (entityId: string) => {
      const init = sharedState?.initiative;
      if (!playerSync.campaignCode || !init) return;
      try {
        const res = await fetch(
          `/api/campaign/${playerSync.campaignCode}/turn-request`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-rollkeeper-csrf': '1',
            },
            body: JSON.stringify({
              encounterId: init.encounterId,
              round: init.round,
              entityId,
              playerId: characterId,
              requestedAt: new Date().toISOString(),
            }),
          }
        );
        if (!res.ok) {
          console.warn(
            'End-turn request was rejected by the server:',
            res.status
          );
        }
      } catch (err) {
        console.error('Failed to send end-turn request:', err);
      }
    },
    [playerSync.campaignCode, sharedState?.initiative, characterId]
  );

  const onSendItem = playerSync.campaignCode ? handleSendItem : undefined;

  // "Combat begins" banner: fire ONCE per encounter when combat reaches
  // round 1 — acknowledged in localStorage so reloads during round 1 don't
  // re-fire it. round !== 1 is ignored so loading into an in-progress fight
  // doesn't trigger it.
  const COMBAT_BANNER_ACK_KEY = 'rollkeeper-combat-banner-ack';
  const enableCombatStartBanner = playerSettings.enableCombatStartBanner;
  const combatBannerShownForRef = useRef<string | null>(null);
  const initiativeActive = sharedState?.initiative?.isActive ?? false;
  const initiativeRound = sharedState?.initiative?.round ?? 0;
  const initiativeEncounterId = sharedState?.initiative?.encounterId ?? null;

  // Overlay live player HP onto the DM-published initiative snapshot so the
  // InitiativePanel doesn't wait on the DM tab's poll -> merge -> push
  // round trip (mirrors the player VTT screen's usePlayerVttState).
  const liveInitiative = useLiveInitiative(
    sharedState?.initiative ?? null,
    character,
    characterId,
    partyMembers
  );

  // Live battle map join-state: the bottom banner hides once THIS map was
  // joined (a new map id brings it back). `activeBattleMapId` is derived
  // earlier in this file (see the poke listener wiring above).
  const { joined: joinedBattleMap, markJoined: markBattleMapJoinedNow } =
    useJoinedBattleMap(activeBattleMapId);
  useEffect(() => {
    if (!initiativeActive) {
      combatBannerShownForRef.current = null;
      return;
    }
    if (initiativeRound !== 1) return;
    if (combatBannerShownForRef.current === initiativeEncounterId) return;
    combatBannerShownForRef.current = initiativeEncounterId;
    if (!enableCombatStartBanner) return;
    if (initiativeEncounterId) {
      try {
        if (
          window.localStorage.getItem(COMBAT_BANNER_ACK_KEY) ===
          initiativeEncounterId
        ) {
          return; // already shown for this encounter (e.g. before a reload)
        }
        window.localStorage.setItem(
          COMBAT_BANNER_ACK_KEY,
          initiativeEncounterId
        );
      } catch {
        // storage unavailable — fall back to once-per-mount behavior
      }
    }
    setShowCombatBanner(true);
  }, [
    initiativeActive,
    initiativeRound,
    initiativeEncounterId,
    enableCombatStartBanner,
  ]);

  if (!hasHydrated) {
    return <NotHydrated />;
  }

  if (!playerCharacter) {
    return (
      <div className="bg-surface flex min-h-screen items-center justify-center">
        <div className="text-center">
          <FileText size={64} className="text-faint mx-auto mb-6" />
          <h1 className="text-heading mb-2 text-2xl font-bold">
            Character not found
          </h1>
          <p className="text-body mb-6">
            This character isn&apos;t on this device.
          </p>
          <Button asChild variant="primary" leftIcon={<ArrowLeft size={16} />}>
            <Link href="/player">Back to characters</Link>
          </Button>
        </div>
      </div>
    );
  }

  // Helper function to get skill modifier
  const getSkillModifier = (skillName: SkillName) => {
    return calculateSkillModifier(character, skillName);
  };

  // Helper function to get saving throw modifier
  const getSavingThrowModifier = (ability: AbilityName) => {
    const savingThrow = character.savingThrows[ability];
    let modifier = getAbilityModifier(ability);

    if (savingThrow.proficient) modifier += proficiencyBonus;
    if (savingThrow.customModifier) modifier += savingThrow.customModifier;

    return modifier;
  };

  // Get initiative modifier - either calculated or overridden
  const getInitiativeModifier = () => {
    if (character.initiative.isOverridden) {
      return character.initiative.value;
    }
    return getAbilityModifier('dexterity');
  };

  // Roll saving throw
  const rollSavingThrow = (ability: AbilityName) =>
    rollD20ForSheet(
      `${ABILITY_NAMES[ability]} save`,
      getSavingThrowModifier(ability)
    );
  // Roll skill check
  const rollSkillCheck = (skillName: SkillName) =>
    rollD20ForSheet(SKILL_NAMES[skillName], getSkillModifier(skillName));
  // Roll ability check
  const rollAbilityCheck = (ability: AbilityName) =>
    rollD20ForSheet(
      `${ABILITY_NAMES[ability]} check`,
      getAbilityModifier(ability)
    );
  // Roll initiative
  const rollInitiative = () =>
    rollD20ForSheet('Initiative', getInitiativeModifier());

  // Check if character has spell capabilities
  const characterHasSpells = hasSpellSlots(
    character.spellSlots,
    character.pactMagic
  );

  const handleToggleInspiration = () => {
    if ((character.heroicInspiration?.count || 0) > 0) {
      spendHeroicInspiration();
    } else {
      addHeroicInspiration();
    }
  };

  // Export functionality
  const handleExport = () => {
    try {
      const exportData = exportCharacter();
      exportCharacterToFile(exportData);
    } catch (error) {
      console.error('Export failed:', error);
      void alertDialog({ title: "Couldn't export the character. Try again." });
    }
  };

  const hasCampaignNotifications =
    pendingEffectToasts.some(effect => effect.action === 'add') ||
    Boolean(counterToast) ||
    (sharedState?.messages?.length ?? 0) > 0 ||
    pendingTransfers.length > 0;

  return (
    <ErrorBoundary>
      <NavigationContext.Provider value={{ switchToTab }}>
        <SheetModeProvider value={sheetMode}>
          <div className="bg-surface relative min-h-screen">
            {/* Party HP Sidebar */}
            <PartyHPSidebar
              campaignCode={playerSync.campaignCode ?? null}
              partyMembers={partyMembers}
              loading={partyMembersLoading}
            />

            {/* Shared initiative panel — shown during active combat */}
            <InitiativePanel
              state={liveInitiative}
              characterId={characterId}
              onEndTurn={handleEndTurn}
              bottomReservedHeight={floatingStackHeight + 24}
              battleMapHref={
                playerSync.campaignCode && activeBattleMapId
                  ? `/player/campaign/${playerSync.campaignCode}/battlemap/${activeBattleMapId}?character=${encodeURIComponent(characterId)}`
                  : undefined
              }
            />

            {/* "Combat begins" flourish when a fight starts */}
            <CombatStartBanner
              isVisible={showCombatBanner}
              onDone={() => setShowCombatBanner(false)}
            />

            {/* Header */}
            <CharacterSheetHeader
              characterId={characterId}
              characterName={character.name}
              characterRace={character.race}
              characterClass={
                getClassDisplayString() ||
                character.class?.name ||
                'Unknown Class'
              }
              characterLevel={character.totalLevel || character.level}
              characterAlignment={character.alignment}
              characterCreatureType={character.creatureType || 'Humanoid'}
              saveStatus={saveStatus}
              lastSaved={lastSaved}
              hasUnsavedChanges={hasUnsavedChanges}
              onManualSave={manualSave}
              onExport={handleExport}
              onShowResetModal={async () => {
                if (
                  await confirmDialog({
                    title: 'Reset character?',
                    message:
                      "This clears every ability, item, spell and note. It can't be undone.",
                    confirmLabel: 'Reset character',
                    cancelLabel: 'Keep character',
                    tone: 'danger',
                  })
                )
                  resetCharacter();
              }}
              onUpdateName={name => updateCharacter({ name })}
              extraHeaderContent={
                <SyncIndicator
                  syncStatus={playerSync.syncStatus}
                  lastSyncedAt={playerSync.lastSyncedAt}
                  campaignCode={playerSync.campaignCode}
                  campaignName={playerSync.campaignName}
                  autoSync={playerSync.autoSync}
                  syncEnabled={playerSync.syncEnabled}
                  onSyncNow={playerSync.syncNow}
                  onToggleAutoSync={playerSync.toggleAutoSync}
                  onLeaveCampaign={playerSync.leaveCampaign}
                  characterData={character}
                  shareHpWithParty={character.shareHpWithParty ?? true}
                  onToggleShareHp={toggleShareHpWithParty}
                  sharePartyView={character.sharePartyView ?? true}
                  onSharePartyViewChange={setSharePartyView}
                />
              }
            />

            <div className="p-4">
              {/* Main Dice Container */}
              <div
                id="main-dice-container"
                className="pointer-events-none fixed inset-0 z-[9999]"
                style={{
                  width: '100vw',
                  height: '100vh',
                  top: 0,
                  left: 0,
                }}
              ></div>
              <style jsx global>{`
                #main-dice-container {
                  position: fixed;
                  inset: 0;
                  width: 100vw;
                  height: 100vh;
                }
                #main-dice-container canvas,
                #main-dice-container > div,
                #main-dice-container > canvas {
                  position: absolute !important;
                  top: 0 !important;
                  left: 0 !important;
                  width: 100% !important;
                  height: 100% !important;
                  max-width: 100% !important;
                  max-height: 100% !important;
                  display: block !important;
                }
              `}</style>

              {/* Character HUD */}
              <CharacterHUD
                character={character}
                editing={sheetMode.editing}
                calendarDays={calendarDays}
                onShortRest={() => setPendingRestType('short')}
                onLongRest={() => setPendingRestType('long')}
                onIncrementDays={() => incrementDaysSpent(1)}
                onDecrementDays={() =>
                  updateDaysSpent(Math.max(0, (character.daysSpent || 0) - 1))
                }
                onToggleInspiration={handleToggleInspiration}
                onToggleReaction={toggleReaction}
                onUseClassResource={expendClassResource}
                onRestoreClassResource={restoreClassResource}
                onStopConcentration={stopConcentration}
                onNavigateToConditions={() => {
                  switchToTab('combat', { scroll: false });
                  setCombatSubTab('player', { scrollToConditions: true });
                }}
                onNavigateToBuffs={() => {
                  switchToTab('combat');
                  setCombatSubTab('defenses');
                }}
                onNavigateToCombat={() => {
                  switchToTab('combat');
                }}
                onNavigateToSpells={() => {
                  switchToTab('spells');
                }}
                onToggleBuff={toggleBuff}
                onUpdateCharacter={updateCharacter}
              />

              <SheetFloatingStack
                onHeightChange={setFloatingStackHeight}
                prompt={
                  initiativePrompt.showPrompt && initiativePrompt.request ? (
                    <InitiativeRollPrompt
                      embedded
                      request={initiativePrompt.request}
                      modifier={getInitiativeModifier()}
                      onSubmit={initiativePrompt.handleSubmit}
                      onDismiss={initiativePrompt.dismiss}
                    />
                  ) : null
                }
                notifications={
                  hasCampaignNotifications ? (
                    <>
                      {pendingEffectToasts.length > 0 && (
                        <DmEffectsNotification
                          effects={pendingEffectToasts}
                          onDismiss={() => setPendingEffectToasts([])}
                        />
                      )}
                      {counterToast && (
                        <DmCounterNotification
                          label={counterToast.label}
                          value={counterToast.value}
                          delta={counterToast.delta}
                          onDismiss={() => setCounterToast(null)}
                        />
                      )}
                      {(sharedState?.messages?.length ?? 0) > 0 && (
                        <DmMessageNotification
                          messages={sharedState!.messages}
                          onAccept={msg => {
                            acknowledgeMessage(msg.id);
                            switchToTab('character');
                            setCharacterSubTab('notes');
                          }}
                          onDismiss={messageId => acknowledgeMessage(messageId)}
                        />
                      )}
                      {pendingTransfers.length > 0 && (
                        <ItemTransferNotification
                          transfers={pendingTransfers}
                          onDismiss={clearPendingTransfer}
                          onNavigateToInventory={() => {
                            switchToTab('inventory');
                            setInventorySubTab('items');
                          }}
                        />
                      )}
                    </>
                  ) : null
                }
                mapAccess={
                  playerSync.campaignCode && activeBattleMapId ? (
                    !joinedBattleMap ? (
                      <BattleMapLiveBanner
                        campaignCode={playerSync.campaignCode}
                        battleMapId={activeBattleMapId}
                        mapName={sharedState?.battleMap?.name}
                        characterId={characterId}
                        onJoin={markBattleMapJoinedNow}
                      />
                    ) : !initiativeActive ? (
                      <BattleMapLiveBanner
                        compact
                        campaignCode={playerSync.campaignCode}
                        battleMapId={activeBattleMapId}
                        mapName={sharedState?.battleMap?.name}
                        characterId={characterId}
                      />
                    ) : null
                  ) : null
                }
                toasts={
                  <ToastContainer
                    embedded
                    toasts={toasts}
                    onDismiss={dismissToast}
                  />
                }
              />

              {/* Send Item Dialog */}
              <SendItemDialog
                open={sendItemDialogOpen}
                onClose={() => {
                  setSendItemDialogOpen(false);
                  setSendingItem(null);
                }}
                item={sendingItem}
                targets={sendItemTargets}
                onSend={handleConfirmSendItem}
                sending={isSendingItem}
              />

              {/* Rest Dialog triggered from HUD */}
              <RestDialog
                restType={pendingRestType}
                slots={getRestSlots(character)}
                onConfirm={() => {
                  if (pendingRestType === 'short') {
                    takeShortRest();
                    showShortRest(getRestSlots(character));
                  } else if (pendingRestType === 'long') {
                    takeLongRest();
                    // Advance calendar by 1 day if not synced with DM
                    const calendarAdvanced = advanceLocalCalendarForLongRest({
                      synced:
                        getSyncedCalendar(
                          playerSync.campaignCode,
                          sharedCalendar
                        ) !== null,
                      calendar: useCalendarStore
                        .getState()
                        .getCalendar(characterId),
                      advance: ms =>
                        useCalendarStore
                          .getState()
                          .advanceTime(characterId, ms),
                    });
                    // The same toast as a long rest from the Calendar tab.
                    addToast(
                      longRestToast(
                        getRestSlots(character),
                        calendarRestDetails(calendarAdvanced)
                      )
                    );
                  }
                }}
                onClose={() => setPendingRestType(null)}
              />

              <main className="relative z-10 mx-auto max-w-7xl">
                <TabbedCharacterSheet
                  ref={tabbedSheetRef}
                  editing={sheetMode.editing}
                  character={character}
                  hasHydrated={hasHydrated}
                  totalLevel={totalLevel}
                  proficiencyBonus={proficiencyBonus}
                  characterHasSpells={characterHasSpells}
                  updateAbilityScore={updateAbilityScore}
                  rollAbilityCheck={rollAbilityCheck}
                  getSavingThrowModifier={getSavingThrowModifier}
                  updateSavingThrowProficiency={updateSavingThrowProficiency}
                  rollSavingThrow={rollSavingThrow}
                  getSkillModifier={getSkillModifier}
                  updateSkillProficiency={updateSkillProficiency}
                  updateSkillExpertise={updateSkillExpertise}
                  toggleJackOfAllTrades={toggleJackOfAllTrades}
                  rollSkillCheck={rollSkillCheck}
                  toggleSkillBonusAbility={toggleSkillBonusAbility}
                  updateCharacter={updateCharacter}
                  updateClass={updateClass}
                  updateLevel={updateLevel}
                  addClassLevel={addClassLevel}
                  removeClassLevel={removeClassLevel}
                  updateClassLevel={updateClassLevel}
                  getClassDisplayString={getClassDisplayString}
                  addExperience={addExperience}
                  setExperience={setExperience}
                  changeSpellSlotBy={changeSpellSlotBy}
                  changePactMagicBy={changePactMagicBy}
                  resetSpellSlots={resetSpellSlots}
                  resetPactMagicSlots={resetPactMagicSlots}
                  getInitiativeModifier={getInitiativeModifier}
                  updateInitiative={updateInitiative}
                  resetInitiativeToDefault={resetInitiativeToDefault}
                  toggleReaction={toggleReaction}
                  resetReaction={resetReaction}
                  rollInitiative={rollInitiative}
                  updateTempArmorClass={updateTempArmorClass}
                  setTempACActive={setTempACActive}
                  setShieldEquipped={setShieldEquipped}
                  updateShieldBonus={updateShieldBonus}
                  applyDamageToCharacter={applyDamageToCharacter}
                  applyHealingToCharacter={applyHealingToCharacter}
                  addTemporaryHPToCharacter={addTemporaryHPToCharacter}
                  makeDeathSavingThrow={makeDeathSavingThrow}
                  resetDeathSavingThrows={resetDeathSavingThrows}
                  toggleHPCalculationMode={toggleHPCalculationMode}
                  recalculateMaxHP={recalculateMaxHP}
                  updateHitPoints={updateHitPoints}
                  setCurrentHitPoints={setCurrentHitPoints}
                  useHitDie={spendHitDie}
                  restoreHitDice={restoreHitDice}
                  resetAllHitDice={resetAllHitDice}
                  showAttackRoll={showAttackRoll}
                  showSavingThrow={showSavingThrow}
                  showDamageRoll={showDamageRoll}
                  animateRoll={diceBoxInitialized ? rollDice : undefined}
                  switchToTab={switchToTab}
                  stopConcentration={stopConcentration}
                  addExtendedFeature={addExtendedFeature}
                  updateExtendedFeature={updateExtendedFeature}
                  deleteExtendedFeature={deleteExtendedFeature}
                  useExtendedFeature={spendExtendedFeature}
                  resetExtendedFeatures={resetExtendedFeatures}
                  reorderExtendedFeatures={reorderExtendedFeatures}
                  addSpellsFromFeat={handleAddSpellsFromFeat}
                  toggleFavoriteFeature={toggleFavoriteFeature}
                  addToolProficiency={addToolProficiency}
                  updateToolProficiency={updateToolProficiency}
                  deleteToolProficiency={deleteToolProficiency}
                  addHeroicInspiration={addHeroicInspiration}
                  updateHeroicInspiration={updateHeroicInspiration}
                  useHeroicInspiration={spendHeroicInspiration}
                  resetHeroicInspiration={resetHeroicInspiration}
                  stackableInspiration={character.stackableInspiration ?? false}
                  inCampaign={inCampaign}
                  setStackableInspiration={setStackableInspiration}
                  useClassResource={expendClassResource}
                  restoreClassResource={restoreClassResource}
                  resetClassResource={resetClassResource}
                  addLanguage={addLanguage}
                  deleteLanguage={deleteLanguage}
                  addFeature={addFeature}
                  updateFeature={updateFeature}
                  deleteFeature={deleteFeature}
                  addTrait={addTrait}
                  updateTrait={updateTrait}
                  deleteTrait={deleteTrait}
                  updateCharacterBackground={updateCharacterBackground}
                  addNote={addNote}
                  updateNote={updateNote}
                  deleteNote={deleteNote}
                  reorderNotes={reorderNotes}
                  addToast={addToast}
                  calendarDays={calendarDays}
                  campaignCode={playerSync.campaignCode ?? undefined}
                  customCounter={sharedState?.customCounter}
                  onSendItem={onSendItem}
                />
              </main>

              <YouDiedOverlay
                isVisible={showDeathAnimation}
                onDismiss={clearDeathAnimation}
                characterName={character.name}
              />

              <LevelUpOverlay
                isVisible={showLevelUpAnimation}
                onDismiss={clearLevelUpAnimation}
                newLevel={levelUpAnimationLevel}
                characterName={character.name}
              />
            </div>
          </div>
        </SheetModeProvider>
      </NavigationContext.Provider>
    </ErrorBoundary>
  );
}
