// Ability, skill, inspiration, class resource, Armor Class and hit point
// action types of the character store.
import type {
  CharacterState,
  AbilityName,
  HeroicInspiration,
} from '@/types/character';

export interface CharacterStatActions {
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
}
