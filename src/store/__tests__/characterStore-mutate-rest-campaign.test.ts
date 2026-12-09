import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  CharacterState,
  ExtendedFeature,
  MagicItem,
  TemporaryBuff,
  TrackableTrait,
  Weapon,
} from '@/types/character';
import { describeMutateActions } from './characterStore-mutate.harness';

const OLD = '2026-01-01T00:00:00.000Z';

const shortTrait: TrackableTrait = {
  id: 'second-wind',
  name: 'Second Wind',
  maxUses: 1,
  usedUses: 1,
  restType: 'short',
  createdAt: OLD,
  updatedAt: OLD,
};

const longTrait: TrackableTrait = {
  ...shortTrait,
  id: 'indomitable',
  name: 'Indomitable',
  restType: 'long',
};

const asFeature = (
  trait: TrackableTrait,
  order: number,
  isPassive = false
): ExtendedFeature => ({
  ...trait,
  sourceType: 'class',
  displayOrder: order,
  isPassive,
});

const chargedWeapon = {
  id: 'flame-tongue',
  name: 'Flame Tongue',
  isEquipped: true,
  charges: [
    {
      id: 'burst',
      name: 'Burst',
      maxCharges: 2,
      usedCharges: 1,
      restType: 'short',
    },
    {
      id: 'ignite',
      name: 'Ignite',
      maxCharges: 1,
      usedCharges: 1,
      restType: 'long',
    },
  ],
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as Weapon;

const plainWeapon = {
  id: 'dagger',
  name: 'Dagger',
  isEquipped: false,
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as Weapon;

const wand = {
  id: 'wand',
  name: 'Wand of Sparks',
  charges: [
    {
      id: 'spark',
      name: 'Spark',
      maxCharges: 3,
      usedCharges: 2,
      restType: 'dawn',
    },
  ],
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as MagicItem;

const activeBuff: TemporaryBuff = {
  id: 'bless',
  name: 'Bless',
  isActive: true,
  effects: [],
  createdAt: OLD,
  updatedAt: OLD,
};

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-rest-campaign',
    hitPoints: {
      current: 20,
      max: 44,
      temporary: 5,
      calculationMode: 'auto',
    },
    trackableTraits: [shortTrait, longTrait],
    extendedFeatures: [
      asFeature(shortTrait, 0),
      asFeature(longTrait, 1),
      { ...asFeature(shortTrait, 2, true), id: 'passive' },
    ],
    weapons: [chargedWeapon, plainWeapon],
    magicItems: [wand],
    pactMagic: { slots: { max: 2, used: 2 }, level: 3 },
    spellSlots: {
      ...makeCharacter().spellSlots,
      1: { max: 4, used: 3 },
    },
    hitDicePools: { d10: { max: 5, used: 3 } },
    reaction: { hasUsedReaction: true },
    isTempACActive: true,
    classResources: { 'action-surge': { usesExpended: 1 } },
    temporaryBuffs: [activeBuff],
    daysSpent: 4,
    shareHpWithParty: true,
    sharePartyView: true,
  });

describeMutateActions(
  'rest, campaign link and background actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'takeShortRest',
      run: s => s.takeShortRest(),
      touched: [
        'trackableTraits',
        'extendedFeatures',
        'weapons',
        'magicItems',
        'pactMagic',
        'reaction',
        'classResources',
      ],
      check: (c, before) => {
        expect(c.trackableTraits.map(t => t.usedUses)).toEqual([0, 1]);
        expect(c.extendedFeatures.map(f => f.usedUses)).toEqual([0, 1, 1]);
        expect(c.weapons[0].charges?.map(ch => ch.usedCharges)).toEqual([0, 1]);
        expect(c.weapons[0].updatedAt).not.toBe(OLD);
        expect(c.weapons[1]).toBe(before.weapons[1]);
        expect(c.magicItems[0]).toBe(before.magicItems[0]);
        expect(c.pactMagic?.slots.used).toBe(0);
        expect(c.reaction).toEqual({ hasUsedReaction: false });
        expect(c.hitPoints).toBe(before.hitPoints);
        expect(c.daysSpent).toBe(4);
      },
    },
    {
      name: 'takeLongRest',
      run: s => s.takeLongRest(),
      touched: [
        'trackableTraits',
        'extendedFeatures',
        'weapons',
        'magicItems',
        'spells',
        'spellSlots',
        'pactMagic',
        'hitDicePools',
        'hitPoints',
        'reaction',
        'isTempACActive',
        'classResources',
        'temporaryBuffs',
        // Ending an active buff goes through the toggle, which writes these.
        'damageResistances',
        'damageImmunities',
        'conditionImmunities',
        'summons',
        'daysSpent',
      ],
      check: (c, before) => {
        expect(c.trackableTraits.map(t => t.usedUses)).toEqual([0, 0]);
        expect(c.extendedFeatures.map(f => f.usedUses)).toEqual([0, 0, 1]);
        expect(c.weapons[0].charges?.map(ch => ch.usedCharges)).toEqual([0, 0]);
        expect(c.weapons[1]).toBe(before.weapons[1]);
        expect(c.magicItems[0].charges?.[0].usedCharges).toBe(0);
        expect(c.spellSlots[1]).toEqual({ max: 4, used: 0 });
        expect(c.pactMagic?.slots.used).toBe(0);
        expect(c.hitDicePools).toEqual({ d10: { max: 5, used: 0 } });
        expect(c.hitPoints).toMatchObject({
          current: 44,
          max: 44,
          temporary: 0,
          deathSaves: undefined,
        });
        expect(c.isTempACActive).toBe(false);
        expect(c.classResources).toEqual({
          'action-surge': { usesExpended: 0 },
        });
        expect(c.temporaryBuffs?.[0].isActive).toBe(false);
        expect(c.summons).toEqual([]);
        expect(c.daysSpent).toBe(5);
      },
    },
    {
      name: 'updateDaysSpent',
      run: s => s.updateDaysSpent(12),
      touched: ['daysSpent'],
      check: c => expect(c.daysSpent).toBe(12),
    },
    {
      name: 'updateDaysSpent (negative floored at 0)',
      run: s => s.updateDaysSpent(-3),
      touched: ['daysSpent'],
      check: c => expect(c.daysSpent).toBe(0),
    },
    {
      name: 'updateDaysSpent (same value still writes)',
      run: s => s.updateDaysSpent(4),
      touched: [],
      check: c => expect(c.daysSpent).toBe(4),
    },
    {
      name: 'incrementDaysSpent (default step)',
      run: s => s.incrementDaysSpent(),
      touched: ['daysSpent'],
      check: c => expect(c.daysSpent).toBe(5),
    },
    {
      name: 'incrementDaysSpent (non-number step counts as 1)',
      run: s => s.incrementDaysSpent(NaN),
      touched: ['daysSpent'],
      check: c => expect(c.daysSpent).toBe(5),
    },
    {
      name: 'incrementDaysSpent (floored at 0)',
      run: s => s.incrementDaysSpent(-10),
      touched: ['daysSpent'],
      check: c => expect(c.daysSpent).toBe(0),
    },
    {
      name: 'toggleShareHpWithParty',
      run: s => s.toggleShareHpWithParty(),
      touched: ['shareHpWithParty'],
      check: c => expect(c.shareHpWithParty).toBe(false),
    },
    {
      name: 'toggleShareHpWithParty (unset counts as shared)',
      base: () => ({ ...baseCharacter(), shareHpWithParty: undefined }),
      run: s => s.toggleShareHpWithParty(),
      touched: ['shareHpWithParty'],
      check: c => expect(c.shareHpWithParty).toBe(false),
    },
    {
      name: 'setSharePartyView',
      run: s => s.setSharePartyView(false),
      touched: ['sharePartyView'],
      check: c => expect(c.sharePartyView).toBe(false),
    },
    {
      name: 'updateCharacterBackground',
      run: s => s.updateCharacterBackground({ backstory: '<p>Orphan</p>' }),
      touched: ['characterBackground'],
      check: (c, before) =>
        expect(c.characterBackground).toEqual({
          ...before.characterBackground,
          backstory: '<p>Orphan</p>',
        }),
    },
  ],
  [
    {
      name: 'updateDaysSpent (not a finite number)',
      run: s => s.updateDaysSpent(NaN),
    },
    {
      name: 'setSharePartyView (already shared)',
      run: s => s.setSharePartyView(true),
    },
    {
      name: 'setSharePartyView (unset counts as shared)',
      base: () => ({ ...baseCharacter(), sharePartyView: undefined }),
      run: s => s.setSharePartyView(true),
    },
  ]
);
