import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type { CharacterState, InventoryItem } from '@/types/character';
import { describeMutateActions } from './characterStore-mutate.harness';

const OLD = '2026-01-01T00:00:00.000Z';

const item = (id: string, quantity: number): InventoryItem => ({
  id,
  name: id,
  category: 'misc',
  quantity,
  tags: [],
  createdAt: OLD,
  updatedAt: OLD,
});

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-inventory',
    inventoryItems: [item('arrows', 20), item('rope', 1), item('torch', 0)],
    currency: { gold: 10, silver: 5, copper: 0, electrum: 0, platinum: 1 },
  });

const quantities = (c: CharacterState) => c.inventoryItems.map(i => i.quantity);

describeMutateActions(
  'inventory actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addInventoryItem',
      run: s =>
        s.addInventoryItem({
          name: 'Bedroll',
          category: 'misc',
          quantity: 1,
          tags: [],
        }),
      touched: ['inventoryItems'],
      check: (c, before) => {
        expect(c.inventoryItems).toHaveLength(4);
        expect(c.inventoryItems[0]).toBe(before.inventoryItems[0]);
        expect(c.inventoryItems[3]).toMatchObject({
          name: 'Bedroll',
          id: expect.any(String),
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        });
      },
    },
    {
      name: 'addInventoryItem (no list yet)',
      base: () => ({
        ...baseCharacter(),
        inventoryItems: undefined as unknown as InventoryItem[],
      }),
      run: s =>
        s.addInventoryItem({
          name: 'Bedroll',
          category: 'misc',
          quantity: 1,
          tags: [],
        }),
      touched: ['inventoryItems'],
      check: c =>
        expect(c.inventoryItems.map(i => i.name)).toEqual(['Bedroll']),
    },
    {
      name: 'updateInventoryItem',
      run: s => s.updateInventoryItem('rope', { name: 'Silk Rope' }),
      touched: ['inventoryItems'],
      check: (c, before) => {
        expect(c.inventoryItems[0]).toBe(before.inventoryItems[0]);
        expect(c.inventoryItems[1].name).toBe('Silk Rope');
        expect(c.inventoryItems[1].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'consumeInventoryCost',
      run: s =>
        expect(
          s.consumeInventoryCost({ inventoryItemId: 'arrows', quantity: 3 })
        ).toBe(true),
      touched: ['inventoryItems'],
      check: (c, before) => {
        expect(quantities(c)).toEqual([17, 1, 0]);
        expect(c.inventoryItems[0].updatedAt).not.toBe(OLD);
        expect(c.inventoryItems[1]).toBe(before.inventoryItems[1]);
      },
    },
    {
      name: 'consumeInventoryCost (whole stack)',
      run: s =>
        expect(
          s.consumeInventoryCost({ inventoryItemId: 'rope', quantity: 1 })
        ).toBe(true),
      touched: ['inventoryItems'],
      check: c => expect(quantities(c)).toEqual([20, 0, 0]),
    },
    {
      name: 'deleteInventoryItem',
      run: s => s.deleteInventoryItem('rope'),
      touched: ['inventoryItems'],
      check: c =>
        expect(c.inventoryItems.map(i => i.id)).toEqual(['arrows', 'torch']),
    },
    {
      name: 'updateItemQuantity',
      run: s => s.updateItemQuantity('rope', 4),
      touched: ['inventoryItems'],
      check: (c, before) => {
        expect(quantities(c)).toEqual([20, 4, 0]);
        // No timestamp bump on this path.
        expect(c.inventoryItems[1].updatedAt).toBe(OLD);
        expect(c.inventoryItems[0]).toBe(before.inventoryItems[0]);
      },
    },
    {
      name: 'updateItemQuantity (same value still writes)',
      run: s => s.updateItemQuantity('rope', 1),
      touched: ['inventoryItems'],
      check: (c, before) =>
        expect(c.inventoryItems[1]).not.toBe(before.inventoryItems[1]),
    },
    {
      name: 'adjustItemQuantity',
      run: s => s.adjustItemQuantity('arrows', -5),
      touched: ['inventoryItems'],
      check: (c, before) => {
        expect(quantities(c)).toEqual([15, 1, 0]);
        expect(c.inventoryItems[0].updatedAt).not.toBe(OLD);
        expect(c.inventoryItems[1]).toBe(before.inventoryItems[1]);
      },
    },
    {
      name: 'adjustItemQuantity (fraction truncated)',
      run: s => s.adjustItemQuantity('rope', 2.9),
      touched: ['inventoryItems'],
      check: c => expect(quantities(c)).toEqual([20, 3, 0]),
    },
    {
      name: 'adjustItemQuantity (floored at 0)',
      run: s => s.adjustItemQuantity('arrows', -50),
      touched: ['inventoryItems'],
      check: c => expect(quantities(c)).toEqual([0, 1, 0]),
    },
    {
      name: 'reorderInventoryItems',
      run: s => s.reorderInventoryItems(2, 0),
      touched: ['inventoryItems'],
      check: c => {
        expect(c.inventoryItems.map(i => i.id)).toEqual([
          'torch',
          'arrows',
          'rope',
        ]);
        expect(c.inventoryItems.every(i => i.updatedAt !== OLD)).toBe(true);
      },
    },
    {
      name: 'reorderInventoryItems (same index still writes)',
      run: s => s.reorderInventoryItems(1, 1),
      touched: ['inventoryItems'],
      check: c => {
        expect(c.inventoryItems.map(i => i.id)).toEqual([
          'arrows',
          'rope',
          'torch',
        ]);
        expect(c.inventoryItems.every(i => i.updatedAt !== OLD)).toBe(true);
      },
    },
  ],
  [
    {
      name: 'consumeInventoryCost (no cost)',
      run: s => expect(s.consumeInventoryCost(undefined)).toBe(true),
    },
    {
      name: 'consumeInventoryCost (not enough)',
      run: s =>
        expect(
          s.consumeInventoryCost({ inventoryItemId: 'rope', quantity: 2 })
        ).toBe(false),
    },
    {
      name: 'consumeInventoryCost (unknown item)',
      run: s =>
        expect(
          s.consumeInventoryCost({ inventoryItemId: 'missing', quantity: 1 })
        ).toBe(false),
    },
    {
      name: 'adjustItemQuantity (zero delta)',
      run: s => s.adjustItemQuantity('arrows', 0),
    },
    {
      name: 'adjustItemQuantity (non-finite delta)',
      run: s => s.adjustItemQuantity('arrows', Number.NaN),
    },
    {
      name: 'adjustItemQuantity (unknown item)',
      run: s => s.adjustItemQuantity('missing', 1),
    },
    {
      name: 'adjustItemQuantity (already at 0)',
      run: s => s.adjustItemQuantity('torch', -1),
    },
    {
      name: 'adjustItemQuantity (truncates to 0)',
      run: s => s.adjustItemQuantity('arrows', 0.5),
    },
  ]
);

describeMutateActions(
  'currency actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'updateCurrency',
      run: s => s.updateCurrency({ gold: 3, copper: 7 }),
      touched: ['currency'],
      check: c =>
        expect(c.currency).toEqual({
          gold: 3,
          silver: 5,
          copper: 7,
          electrum: 0,
          platinum: 1,
        }),
    },
    {
      name: 'updateCurrency (same values still writes)',
      run: s => s.updateCurrency({ gold: 10 }),
      touched: ['currency'],
      check: c => expect(c.currency.gold).toBe(10),
    },
    {
      name: 'addCurrency',
      run: s => s.addCurrency('gold', 15),
      touched: ['currency'],
      check: c => {
        expect(c.currency.gold).toBe(25);
        expect(c.currency.silver).toBe(5);
      },
    },
    {
      name: 'addCurrency (missing coin starts at 0)',
      base: () => ({
        ...baseCharacter(),
        currency: {
          gold: 10,
          silver: 5,
          platinum: 1,
          electrum: 0,
        } as CharacterState['currency'],
      }),
      run: s => s.addCurrency('copper', 4),
      touched: ['currency'],
      check: c => expect(c.currency.copper).toBe(4),
    },
    {
      name: 'subtractCurrency',
      run: s => s.subtractCurrency('gold', 4),
      touched: ['currency'],
      check: c => expect(c.currency.gold).toBe(6),
    },
    {
      name: 'subtractCurrency (floored at 0)',
      run: s => s.subtractCurrency('silver', 50),
      touched: ['currency'],
      check: c => expect(c.currency.silver).toBe(0),
    },
  ],
  []
);
