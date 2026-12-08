import { describe, it, expect, beforeEach } from 'vitest';

import { useCharacterStore, type CharacterStore } from '@/store/characterStore';
import { TAB_ID } from '@/lib/tabIdentity';
import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { CharacterState, Spell } from '@/types/character';

const BASE_REVISION = 10;

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-char',
    revision: BASE_REVISION,
    classes: [{ className: 'Bard', level: 5, isCustom: false, hitDie: 8 }],
    totalLevel: 5,
    abilities: {
      strength: 10,
      dexterity: 12,
      constitution: 10,
      intelligence: 10,
      wisdom: 10,
      charisma: 16,
    },
    hitPoints: {
      current: 20,
      max: 30,
      temporary: 0,
      calculationMode: 'manual',
    },
    classResources: { 'bardic-inspiration': { usesExpended: 1 } },
    spells: [{ id: 'cantrip-1', name: 'Test Cantrip', level: 0 } as Spell],
  });

beforeEach(() => {
  window.localStorage.clear();
  useCharacterStore.getState().loadCharacterState(baseCharacter());
  useCharacterStore.setState({ intentWatermarks: {} });
});

type Case = [
  name: string,
  run: (store: CharacterStore) => void,
  check: (character: CharacterState) => void,
];

// Every stats-domain action converted to `mutate`, called once on a loaded
// character. Each must set both flags and bump revision by exactly 1, even
// when the value written equals the old one (resetReaction, resetInitiative…).
const CHANGING: Case[] = [
  [
    'updateCharacter',
    s => s.updateCharacter({ name: 'Renamed' }),
    c => expect(c.name).toBe('Renamed'),
  ],
  [
    'updateAbilityScore',
    s => s.updateAbilityScore('dexterity', 14),
    c => {
      expect(c.abilities.dexterity).toBe(14);
      expect(c.initiative.value).toBe(2);
    },
  ],
  [
    'updateSkillProficiency',
    s => s.updateSkillProficiency('stealth', true),
    c => expect(c.skills.stealth.proficient).toBe(true),
  ],
  [
    'updateSkillExpertise',
    s => s.updateSkillExpertise('stealth', true),
    c => expect(c.skills.stealth.expertise).toBe(true),
  ],
  [
    'toggleSkillBonusAbility',
    s => s.toggleSkillBonusAbility('stealth', 'wisdom'),
    c => expect(c.skills.stealth.bonusAbilities).toEqual(['wisdom']),
  ],
  [
    'updateSavingThrowProficiency',
    s => s.updateSavingThrowProficiency('wisdom', true),
    c => expect(c.savingThrows.wisdom.proficient).toBe(true),
  ],
  [
    'setCurrentHitPoints',
    s => s.setCurrentHitPoints(12),
    c => expect(c.hitPoints.current).toBe(12),
  ],
  [
    'updateHitPoints',
    s => s.updateHitPoints({ temporary: 5 }),
    c => expect(c.hitPoints.temporary).toBe(5),
  ],
  [
    'updateInitiative',
    s => s.updateInitiative(4, true),
    c => expect(c.initiative).toEqual({ value: 4, isOverridden: true }),
  ],
  [
    'resetInitiativeToDefault',
    s => s.resetInitiativeToDefault(),
    c => expect(c.initiative).toEqual({ value: 1, isOverridden: false }),
  ],
  [
    'toggleReaction',
    s => s.toggleReaction(),
    c => expect(c.reaction.hasUsedReaction).toBe(true),
  ],
  [
    'resetReaction',
    s => s.resetReaction(),
    c => expect(c.reaction.hasUsedReaction).toBe(false),
  ],
  [
    'toggleJackOfAllTrades',
    s => s.toggleJackOfAllTrades(),
    c => expect(c.jackOfAllTrades).toBe(true),
  ],
  [
    'updateHeroicInspiration',
    s => s.updateHeroicInspiration({ count: 3 }),
    c => expect(c.heroicInspiration.count).toBe(1),
  ],
  [
    'addHeroicInspiration',
    s => s.addHeroicInspiration(),
    c => expect(c.heroicInspiration.count).toBe(1),
  ],
  [
    'setStackableInspiration',
    s => s.setStackableInspiration(true),
    c => expect(c.stackableInspiration).toBe(true),
  ],
  [
    'useHeroicInspiration',
    s => s.useHeroicInspiration(),
    c => expect(c.heroicInspiration.count).toBe(0),
  ],
  [
    'resetHeroicInspiration',
    s => s.resetHeroicInspiration(),
    c => expect(c.heroicInspiration.count).toBe(0),
  ],
  [
    'useClassResource',
    s => s.useClassResource('bardic-inspiration'),
    c => expect(c.classResources?.['bardic-inspiration']?.usesExpended).toBe(2),
  ],
  [
    'restoreClassResource',
    s => s.restoreClassResource('bardic-inspiration'),
    c => expect(c.classResources?.['bardic-inspiration']?.usesExpended).toBe(0),
  ],
  [
    'resetClassResource',
    s => s.resetClassResource('bardic-inspiration'),
    c => expect(c.classResources?.['bardic-inspiration']?.usesExpended).toBe(0),
  ],
  [
    'backfillCantripScaling',
    s =>
      s.backfillCantripScaling([
        { spellId: 'cantrip-1', scaling: { 1: '1d8', 5: '2d8' } },
      ]),
    c =>
      expect(c.spells.find(sp => sp.id === 'cantrip-1')?.damageScaling).toEqual(
        { 1: '1d8', 5: '2d8' }
      ),
  ],
  [
    'updateTempArmorClass',
    s => s.updateTempArmorClass(2),
    c => expect(c.tempArmorClass).toBe(2),
  ],
  [
    'toggleShield',
    s => s.toggleShield(),
    c => expect(c.isWearingShield).toBe(true),
  ],
  [
    'setShieldEquipped',
    s => s.setShieldEquipped(true),
    c => expect(c.isWearingShield).toBe(true),
  ],
  [
    'setTempACActive',
    s => s.setTempACActive(true),
    c => expect(c.isTempACActive).toBe(true),
  ],
  [
    'updateShieldBonus',
    s => s.updateShieldBonus(3),
    c => expect(c.shieldBonus).toBe(3),
  ],
];

// Inputs that leave the character untouched: no new state object, no
// listener call, no revision, flags left as loaded.
const NO_OPS: Array<[name: string, run: (store: CharacterStore) => void]> = [
  ['setCurrentHitPoints (same value)', s => s.setCurrentHitPoints(20)],
  ['setCurrentHitPoints (NaN)', s => s.setCurrentHitPoints(Number.NaN)],
  ['useClassResource (inactive id)', s => s.useClassResource('rage')],
  ['restoreClassResource (already 0)', s => s.restoreClassResource('rage')],
  ['backfillCantripScaling (no entries)', s => s.backfillCantripScaling([])],
  ['setShieldEquipped (unchanged)', s => s.setShieldEquipped(false)],
  ['setTempACActive (unchanged)', s => s.setTempACActive(false)],
];

describe('stats actions: flags and revision', () => {
  it('starts from a clean loaded character', () => {
    const state = useCharacterStore.getState();
    expect(state.hasUnsavedChanges).toBe(false);
    expect(state.saveStatus).toBe('saved');
    expect(state.character.revision).toBe(BASE_REVISION);
  });

  it.each(CHANGING)(
    '%s sets both flags and bumps revision by 1',
    (_name, run, check) => {
      const before = useCharacterStore.getState();
      run(before);
      const after = useCharacterStore.getState();
      expect(after.hasUnsavedChanges).toBe(true);
      expect(after.saveStatus).toBe('saving');
      expect(after.character.revision).toBe(BASE_REVISION + 1);
      expect(after.character.lastMutatedBy).toBe(TAB_ID);
      expect(after.lastSaved).toBe(before.lastSaved);
      expect(after.intentWatermarks).toBe(before.intentWatermarks);
      check(after.character);
    }
  );

  it.each(NO_OPS)('%s is a no-op', (_name, run) => {
    const before = useCharacterStore.getState();
    let calls = 0;
    const unsubscribe = useCharacterStore.subscribe(() => {
      calls += 1;
    });
    run(before);
    unsubscribe();
    const after = useCharacterStore.getState();
    expect(calls).toBe(0);
    expect(after).toBe(before);
    expect(after.character.revision).toBe(BASE_REVISION);
    expect(after.hasUnsavedChanges).toBe(false);
    expect(after.saveStatus).toBe('saved');
  });
});
