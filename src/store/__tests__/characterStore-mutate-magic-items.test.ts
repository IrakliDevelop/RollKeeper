import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { ArmorItem, CharacterState, MagicItem } from '@/types/character';
import { describeMutateActions } from './characterStore-mutate.harness';

const OLD = '2026-01-01T00:00:00.000Z';

const cloak = {
  id: 'cloak',
  name: 'Cloak of Protection',
  isAttuned: false,
  charges: [
    {
      id: 'ward',
      name: 'Ward',
      maxCharges: 2,
      usedCharges: 1,
      restType: 'long',
    },
    {
      id: 'scaled',
      name: 'Scaled',
      maxCharges: 1,
      usedCharges: 0,
      restType: 'short',
      scaleWithProficiency: true,
    },
  ],
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as MagicItem;

const wand = {
  id: 'wand',
  name: 'Wand of Fireballs',
  isAttuned: true,
  chargePool: {
    maxCharges: 7,
    usedCharges: 2,
    rechargeType: 'dawn',
    abilities: [
      { id: 'fireball', name: 'Fireball', cost: 3 },
      { id: 'big', name: 'Big Fireball', cost: 6 },
    ],
  },
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as MagicItem;

const ring = {
  id: 'ring',
  name: 'Ring of Warmth',
  isAttuned: false,
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as MagicItem;

const chain = {
  id: 'chain',
  name: 'Chain Mail',
  isEquipped: true,
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as ArmorItem;

const shield = {
  id: 'shield',
  name: 'Shield',
  isEquipped: false,
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as ArmorItem;

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-magic-items',
    magicItems: [cloak, wand, ring],
    armorItems: [chain, shield],
  });

const usedOf = (c: CharacterState, chargeId: string) =>
  c.magicItems[0].charges?.find(ch => ch.id === chargeId)?.usedCharges;

describeMutateActions(
  'magic item actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addMagicItem',
      run: s =>
        s.addMagicItem({
          name: 'Bag of Holding',
          isAttuned: false,
        } as unknown as Omit<MagicItem, 'id' | 'createdAt' | 'updatedAt'>),
      touched: ['magicItems'],
      check: (c, before) => {
        expect(c.magicItems).toHaveLength(4);
        expect(c.magicItems[0]).toBe(before.magicItems[0]);
        expect(c.magicItems[3]).toMatchObject({
          name: 'Bag of Holding',
          id: expect.any(String),
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        });
      },
    },
    {
      name: 'addMagicItem (no list yet)',
      base: () => ({
        ...baseCharacter(),
        magicItems: undefined as unknown as MagicItem[],
      }),
      run: s =>
        s.addMagicItem({
          name: 'Bag of Holding',
        } as unknown as Omit<MagicItem, 'id' | 'createdAt' | 'updatedAt'>),
      touched: ['magicItems'],
      check: c =>
        expect(c.magicItems.map(i => i.name)).toEqual(['Bag of Holding']),
    },
    {
      name: 'updateMagicItem',
      run: s => s.updateMagicItem('ring', { name: 'Ring of Fire' }),
      touched: ['magicItems'],
      check: (c, before) => {
        expect(c.magicItems[0]).toBe(before.magicItems[0]);
        expect(c.magicItems[2].name).toBe('Ring of Fire');
        expect(c.magicItems[2].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'updateMagicItem (unknown id still writes)',
      run: s => s.updateMagicItem('missing', { name: 'x' }),
      touched: ['magicItems'],
      check: (c, before) =>
        c.magicItems.forEach((i, n) => expect(i).toBe(before.magicItems[n])),
    },
    {
      name: 'deleteMagicItem',
      run: s => s.deleteMagicItem('wand'),
      touched: ['magicItems'],
      check: c =>
        expect(c.magicItems.map(i => i.id)).toEqual(['cloak', 'ring']),
    },
    {
      name: 'attuneMagicItem',
      run: s => s.attuneMagicItem('ring', true),
      touched: ['magicItems'],
      check: (c, before) => {
        expect(c.magicItems[1]).toBe(before.magicItems[1]);
        expect(c.magicItems[2].isAttuned).toBe(true);
        expect(c.magicItems[2].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'reorderMagicItems',
      run: s => s.reorderMagicItems('ring', 'cloak'),
      touched: ['magicItems'],
      check: c => {
        expect(c.magicItems.map(i => i.id)).toEqual(['ring', 'cloak', 'wand']);
        expect(c.magicItems.every(i => i.updatedAt !== OLD)).toBe(true);
      },
    },
    {
      name: 'expendMagicItemCharge',
      run: s => s.expendMagicItemCharge('cloak', 'ward'),
      touched: ['magicItems'],
      check: (c, before) => {
        expect(usedOf(c, 'ward')).toBe(2);
        expect(c.magicItems[0].charges?.[1]).toBe(
          before.magicItems[0].charges?.[1]
        );
        expect(c.magicItems[0].updatedAt).not.toBe(OLD);
        expect(c.magicItems[1]).toBe(before.magicItems[1]);
      },
    },
    {
      name: 'expendMagicItemCharge (max scales with proficiency)',
      base: () => ({
        ...baseCharacter(),
        magicItems: [
          { ...cloak, charges: [{ ...cloak.charges![1], usedCharges: 2 }] },
        ],
      }),
      run: s => s.expendMagicItemCharge('cloak', 'scaled'),
      touched: ['magicItems'],
      check: c => expect(usedOf(c, 'scaled')).toBe(3),
    },
    {
      name: 'expendMagicItemCharge (at max still writes)',
      base: () => ({
        ...baseCharacter(),
        magicItems: [
          { ...cloak, charges: [{ ...cloak.charges![0], usedCharges: 2 }] },
        ],
      }),
      run: s => s.expendMagicItemCharge('cloak', 'ward'),
      touched: ['magicItems'],
      check: (c, before) => {
        expect(usedOf(c, 'ward')).toBe(2);
        expect(c.magicItems[0].charges?.[0]).toBe(
          before.magicItems[0].charges?.[0]
        );
        expect(c.magicItems[0].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'expendMagicItemCharge (unknown item still writes)',
      run: s => s.expendMagicItemCharge('missing', 'ward'),
      touched: ['magicItems'],
      check: (c, before) => {
        expect(c.magicItems).not.toBe(before.magicItems);
        c.magicItems.forEach((i, n) => expect(i).toBe(before.magicItems[n]));
      },
    },
    {
      name: 'restoreMagicItemCharge',
      run: s => s.restoreMagicItemCharge('cloak', 'ward'),
      touched: ['magicItems'],
      check: c => {
        expect(usedOf(c, 'ward')).toBe(0);
        expect(c.magicItems[0].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'restoreMagicItemCharge (at 0 still writes)',
      run: s => s.restoreMagicItemCharge('cloak', 'scaled'),
      touched: ['magicItems'],
      check: c => {
        expect(usedOf(c, 'scaled')).toBe(0);
        expect(c.magicItems[0].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'expendChargePoolAbility',
      run: s => s.expendChargePoolAbility('wand', 'fireball'),
      touched: ['magicItems'],
      check: (c, before) => {
        expect(c.magicItems[1].chargePool?.usedCharges).toBe(5);
        expect(c.magicItems[1].chargePool?.abilities).toBe(
          before.magicItems[1].chargePool?.abilities
        );
        expect(c.magicItems[1].updatedAt).not.toBe(OLD);
        expect(c.magicItems[0]).toBe(before.magicItems[0]);
      },
    },
    {
      name: 'expendChargePoolAbility (over remaining still writes)',
      run: s => s.expendChargePoolAbility('wand', 'big'),
      touched: ['magicItems'],
      check: (c, before) => {
        expect(c.magicItems).not.toBe(before.magicItems);
        expect(c.magicItems[1]).toBe(before.magicItems[1]);
      },
    },
    {
      name: 'expendChargePoolAbility (unknown ability still writes)',
      run: s => s.expendChargePoolAbility('wand', 'missing'),
      touched: ['magicItems'],
      check: (c, before) => expect(c.magicItems[1]).toBe(before.magicItems[1]),
    },
    {
      name: 'restoreChargePool',
      run: s => s.restoreChargePool('wand', 1),
      touched: ['magicItems'],
      check: c => {
        expect(c.magicItems[1].chargePool?.usedCharges).toBe(1);
        expect(c.magicItems[1].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'restoreChargePool (floored at 0)',
      run: s => s.restoreChargePool('wand', 50),
      touched: ['magicItems'],
      check: c => expect(c.magicItems[1].chargePool?.usedCharges).toBe(0),
    },
    {
      name: 'setChargePoolUsed',
      run: s => s.setChargePoolUsed('wand', 4),
      touched: ['magicItems'],
      check: c => expect(c.magicItems[1].chargePool?.usedCharges).toBe(4),
    },
    {
      name: 'setChargePoolUsed (clamped to max)',
      run: s => s.setChargePoolUsed('wand', 40),
      touched: ['magicItems'],
      check: c => expect(c.magicItems[1].chargePool?.usedCharges).toBe(7),
    },
    {
      name: 'setChargePoolUsed (clamped to 0)',
      run: s => s.setChargePoolUsed('wand', -3),
      touched: ['magicItems'],
      check: c => expect(c.magicItems[1].chargePool?.usedCharges).toBe(0),
    },
  ],
  [
    {
      name: 'reorderMagicItems (same id)',
      run: s => s.reorderMagicItems('ring', 'ring'),
    },
    {
      name: 'reorderMagicItems (unknown id)',
      run: s => s.reorderMagicItems('missing', 'ring'),
    },
  ]
);

describeMutateActions(
  'armor actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addArmorItem',
      run: s =>
        s.addArmorItem({
          name: 'Leather',
          isEquipped: false,
        } as unknown as Omit<ArmorItem, 'id' | 'createdAt' | 'updatedAt'>),
      touched: ['armorItems'],
      check: (c, before) => {
        expect(c.armorItems).toHaveLength(3);
        expect(c.armorItems[0]).toBe(before.armorItems[0]);
        expect(c.armorItems[2]).toMatchObject({
          name: 'Leather',
          id: expect.any(String),
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        });
      },
    },
    {
      name: 'addArmorItem (no list yet)',
      base: () => ({
        ...baseCharacter(),
        armorItems: undefined as unknown as ArmorItem[],
      }),
      run: s =>
        s.addArmorItem({
          name: 'Leather',
        } as unknown as Omit<ArmorItem, 'id' | 'createdAt' | 'updatedAt'>),
      touched: ['armorItems'],
      check: c => expect(c.armorItems.map(i => i.name)).toEqual(['Leather']),
    },
    {
      name: 'updateArmorItem',
      run: s => s.updateArmorItem('shield', { name: 'Spiked Shield' }),
      touched: ['armorItems'],
      check: (c, before) => {
        expect(c.armorItems[0]).toBe(before.armorItems[0]);
        expect(c.armorItems[1].name).toBe('Spiked Shield');
        expect(c.armorItems[1].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'deleteArmorItem',
      run: s => s.deleteArmorItem('chain'),
      touched: ['armorItems'],
      check: c => expect(c.armorItems.map(i => i.id)).toEqual(['shield']),
    },
    {
      name: 'equipArmorItem',
      run: s => s.equipArmorItem('shield', true),
      touched: ['armorItems'],
      check: (c, before) => {
        expect(c.armorItems[0]).toBe(before.armorItems[0]);
        expect(c.armorItems[1].isEquipped).toBe(true);
        expect(c.armorItems[1].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'reorderArmorItems',
      run: s => s.reorderArmorItems('shield', 'chain'),
      touched: ['armorItems'],
      check: c => {
        expect(c.armorItems.map(i => i.id)).toEqual(['shield', 'chain']);
        expect(c.armorItems.every(i => i.updatedAt !== OLD)).toBe(true);
      },
    },
  ],
  [
    {
      name: 'reorderArmorItems (same id)',
      run: s => s.reorderArmorItems('shield', 'shield'),
    },
    {
      name: 'reorderArmorItems (unknown id)',
      run: s => s.reorderArmorItems('shield', 'missing'),
    },
  ]
);
