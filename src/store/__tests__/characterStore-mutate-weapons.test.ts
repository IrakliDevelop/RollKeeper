import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { CharacterState, Weapon } from '@/types/character';
import { describeMutateActions } from './characterStore-mutate.harness';

const OLD = '2026-01-01T00:00:00.000Z';

const longsword = {
  id: 'longsword',
  name: 'Longsword',
  isEquipped: true,
  charges: [
    {
      id: 'smite',
      name: 'Smite',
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
} as unknown as Weapon;

const staff = {
  id: 'staff',
  name: 'Staff of Power',
  isEquipped: false,
  chargePool: {
    maxCharges: 10,
    usedCharges: 4,
    rechargeType: 'dawn',
    abilities: [
      { id: 'fireball', name: 'Fireball', cost: 5 },
      { id: 'light', name: 'Light', cost: 1 },
    ],
  },
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as Weapon;

const dagger = {
  id: 'dagger',
  name: 'Dagger',
  isEquipped: false,
  createdAt: OLD,
  updatedAt: OLD,
} as unknown as Weapon;

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-weapons',
    weapons: [longsword, staff, dagger],
  });

const usedOf = (c: CharacterState, chargeId: string) =>
  c.weapons[0].charges?.find(ch => ch.id === chargeId)?.usedCharges;

describeMutateActions(
  'weapon actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addWeapon',
      run: s =>
        s.addWeapon({
          name: 'Handaxe',
          isEquipped: false,
        } as unknown as Omit<Weapon, 'id' | 'createdAt' | 'updatedAt'>),
      touched: ['weapons'],
      check: (c, before) => {
        expect(c.weapons).toHaveLength(4);
        expect(c.weapons[0]).toBe(before.weapons[0]);
        expect(c.weapons[3]).toMatchObject({
          name: 'Handaxe',
          id: expect.any(String),
          createdAt: expect.any(String),
        });
      },
    },
    {
      name: 'updateWeapon',
      run: s => s.updateWeapon('dagger', { name: 'Silvered Dagger' }),
      touched: ['weapons'],
      check: (c, before) => {
        expect(c.weapons[0]).toBe(before.weapons[0]);
        expect(c.weapons[2].name).toBe('Silvered Dagger');
        expect(c.weapons[2].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'deleteWeapon',
      run: s => s.deleteWeapon('staff'),
      touched: ['weapons'],
      check: c =>
        expect(c.weapons.map(w => w.id)).toEqual(['longsword', 'dagger']),
    },
    {
      name: 'equipWeapon',
      run: s => s.equipWeapon('dagger', true),
      touched: ['weapons'],
      check: (c, before) => {
        expect(c.weapons[1]).toBe(before.weapons[1]);
        expect(c.weapons[2].isEquipped).toBe(true);
        expect(c.weapons[2].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'reorderWeapons',
      run: s => s.reorderWeapons('dagger', 'longsword'),
      touched: ['weapons'],
      check: c => {
        expect(c.weapons.map(w => w.id)).toEqual([
          'dagger',
          'longsword',
          'staff',
        ]);
        expect(c.weapons.every(w => w.updatedAt !== OLD)).toBe(true);
      },
    },
    {
      name: 'expendWeaponCharge',
      run: s => s.expendWeaponCharge('longsword', 'smite'),
      touched: ['weapons'],
      check: (c, before) => {
        expect(usedOf(c, 'smite')).toBe(2);
        expect(c.weapons[0].charges?.[1]).toBe(before.weapons[0].charges?.[1]);
        expect(c.weapons[0].updatedAt).not.toBe(OLD);
        expect(c.weapons[1]).toBe(before.weapons[1]);
      },
    },
    {
      name: 'expendWeaponCharge (max scales with proficiency)',
      base: () => ({
        ...baseCharacter(),
        weapons: [
          {
            ...longsword,
            charges: [{ ...longsword.charges![1], usedCharges: 2 }],
          },
        ],
      }),
      run: s => s.expendWeaponCharge('longsword', 'scaled'),
      touched: ['weapons'],
      check: c => expect(usedOf(c, 'scaled')).toBe(3),
    },
    {
      name: 'expendWeaponCharge (at max still writes)',
      base: () => ({
        ...baseCharacter(),
        weapons: [
          {
            ...longsword,
            charges: [{ ...longsword.charges![0], usedCharges: 2 }],
          },
        ],
      }),
      run: s => s.expendWeaponCharge('longsword', 'smite'),
      touched: ['weapons'],
      check: c => {
        expect(usedOf(c, 'smite')).toBe(2);
        expect(c.weapons[0].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'expendWeaponCharge (unknown weapon still writes)',
      run: s => s.expendWeaponCharge('missing', 'smite'),
      touched: ['weapons'],
      check: (c, before) => {
        expect(c.weapons).not.toBe(before.weapons);
        c.weapons.forEach((w, i) => expect(w).toBe(before.weapons[i]));
      },
    },
    {
      name: 'restoreWeaponCharge',
      run: s => s.restoreWeaponCharge('longsword', 'smite'),
      touched: ['weapons'],
      check: c => expect(usedOf(c, 'smite')).toBe(0),
    },
    {
      name: 'restoreWeaponCharge (at 0 still writes)',
      run: s => s.restoreWeaponCharge('longsword', 'scaled'),
      touched: ['weapons'],
      check: c => {
        expect(usedOf(c, 'scaled')).toBe(0);
        expect(c.weapons[0].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'setWeaponChargeUsed',
      run: s => s.setWeaponChargeUsed('longsword', 'smite', 2),
      touched: ['weapons'],
      check: c => expect(usedOf(c, 'smite')).toBe(2),
    },
    {
      name: 'setWeaponChargeUsed (clamped to max)',
      run: s => s.setWeaponChargeUsed('longsword', 'scaled', 99),
      touched: ['weapons'],
      check: c => expect(usedOf(c, 'scaled')).toBe(3),
    },
    {
      name: 'setWeaponChargeUsed (clamped to 0)',
      run: s => s.setWeaponChargeUsed('longsword', 'smite', -4),
      touched: ['weapons'],
      check: c => expect(usedOf(c, 'smite')).toBe(0),
    },
    {
      name: 'expendWeaponChargePoolAbility',
      run: s => s.expendWeaponChargePoolAbility('staff', 'fireball'),
      touched: ['weapons'],
      check: (c, before) => {
        expect(c.weapons[1].chargePool?.usedCharges).toBe(9);
        expect(c.weapons[1].chargePool?.abilities).toBe(
          before.weapons[1].chargePool?.abilities
        );
        expect(c.weapons[1].updatedAt).not.toBe(OLD);
        expect(c.weapons[0]).toBe(before.weapons[0]);
      },
    },
    {
      name: 'expendWeaponChargePoolAbility (over max still writes)',
      base: () => ({
        ...baseCharacter(),
        weapons: [
          longsword,
          { ...staff, chargePool: { ...staff.chargePool!, usedCharges: 8 } },
        ],
      }),
      run: s => s.expendWeaponChargePoolAbility('staff', 'fireball'),
      touched: ['weapons'],
      check: (c, before) => expect(c.weapons[1]).toBe(before.weapons[1]),
    },
    {
      name: 'restoreWeaponChargePool',
      run: s => s.restoreWeaponChargePool('staff', 3),
      touched: ['weapons'],
      check: c => expect(c.weapons[1].chargePool?.usedCharges).toBe(1),
    },
    {
      name: 'restoreWeaponChargePool (floored at 0)',
      run: s => s.restoreWeaponChargePool('staff', 50),
      touched: ['weapons'],
      check: c => expect(c.weapons[1].chargePool?.usedCharges).toBe(0),
    },
    {
      name: 'setWeaponChargePoolUsed',
      run: s => s.setWeaponChargePoolUsed('staff', 7),
      touched: ['weapons'],
      check: c => expect(c.weapons[1].chargePool?.usedCharges).toBe(7),
    },
    {
      name: 'setWeaponChargePoolUsed (clamped to max)',
      run: s => s.setWeaponChargePoolUsed('staff', 40),
      touched: ['weapons'],
      check: c => expect(c.weapons[1].chargePool?.usedCharges).toBe(10),
    },
  ],
  [
    {
      name: 'reorderWeapons (same id)',
      run: s => s.reorderWeapons('dagger', 'dagger'),
    },
    {
      name: 'reorderWeapons (unknown id)',
      run: s => s.reorderWeapons('missing', 'dagger'),
    },
  ]
);
