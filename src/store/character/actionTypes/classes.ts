// Class, spell slot, multiclass, hit dice, condition and XP action types of
// the character store.
import type {
  ClassInfo,
  SpellSlots,
  ActiveCondition,
  ActiveDisease,
  ExhaustionVariant,
} from '@/types/character';
import type { DmXpAward } from '@/types/sharedState';

export interface CharacterClassActions {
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
  resetHalfHitDice: () => void;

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
}
