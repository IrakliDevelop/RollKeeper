import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  CharacterState,
  ExtendedFeature,
  TrackableTrait,
} from '@/types/character';
import { describeMutateActions } from './characterStore-mutate.harness';

const OLD = '2026-01-01T00:00:00.000Z';

const secondWind: TrackableTrait = {
  id: 'second-wind',
  name: 'Second Wind',
  maxUses: 2,
  usedUses: 1,
  restType: 'short',
  source: 'Class Feature',
  createdAt: OLD,
  updatedAt: OLD,
};

const rage: TrackableTrait = {
  ...secondWind,
  id: 'rage',
  name: 'Rage',
  maxUses: 3,
  usedUses: 2,
  restType: 'long',
};

const asFeature = (trait: TrackableTrait, order: number): ExtendedFeature => ({
  ...trait,
  sourceType: 'class',
  sourceDetail: 'Fighter 1',
  displayOrder: order,
  isPassive: false,
});

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-extended-features',
    trackableTraits: [secondWind, rage],
    extendedFeatures: [asFeature(secondWind, 0), asFeature(rage, 1)],
    favoriteFeatureIds: ['second-wind'],
  });

const traitsOnly = (): CharacterState => ({
  ...baseCharacter(),
  extendedFeatures: [],
});

describeMutateActions(
  'extended feature and favourite actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addExtendedFeature',
      run: s =>
        s.addExtendedFeature({
          name: 'Action Surge',
          maxUses: 1,
          usedUses: 0,
          restType: 'short',
          source: 'Class Feature',
          sourceType: 'class',
          sourceDetail: 'Fighter 2',
          displayOrder: 2,
          isPassive: false,
        }),
      touched: ['extendedFeatures', 'trackableTraits'],
      check: (c, before) => {
        expect(c.extendedFeatures).toHaveLength(3);
        expect(c.extendedFeatures[0]).toBe(before.extendedFeatures[0]);
        const added = c.extendedFeatures[2];
        expect(added).toMatchObject({
          name: 'Action Surge',
          id: expect.any(String),
        });
        expect(c.trackableTraits[2]).toMatchObject({
          id: added.id,
          name: 'Action Surge',
          source: 'Fighter 2',
          createdAt: added.createdAt,
        });
      },
    },
    {
      name: 'updateExtendedFeature',
      run: s =>
        s.updateExtendedFeature('rage', { name: 'Frenzy', sourceDetail: 'X' }),
      touched: ['extendedFeatures', 'trackableTraits'],
      check: (c, before) => {
        expect(c.extendedFeatures[0]).toBe(before.extendedFeatures[0]);
        expect(c.extendedFeatures[1]).toMatchObject({
          name: 'Frenzy',
          sourceDetail: 'X',
        });
        expect(c.extendedFeatures[1].updatedAt).not.toBe(OLD);
        expect(c.trackableTraits[1]).toMatchObject({
          name: 'Frenzy',
          source: 'X',
        });
      },
    },
    {
      name: 'updateExtendedFeature (unknown id still writes)',
      run: s => s.updateExtendedFeature('missing', { name: 'Nope' }),
      touched: ['extendedFeatures', 'trackableTraits'],
      check: (c, before) => {
        expect(c.extendedFeatures).toEqual(before.extendedFeatures);
        expect(c.trackableTraits).toEqual(before.trackableTraits);
      },
    },
    {
      name: 'deleteExtendedFeature',
      run: s => s.deleteExtendedFeature('second-wind'),
      touched: ['extendedFeatures', 'trackableTraits', 'favoriteFeatureIds'],
      check: c => {
        expect(c.extendedFeatures.map(f => f.id)).toEqual(['rage']);
        expect(c.trackableTraits.map(t => t.id)).toEqual(['rage']);
        expect(c.favoriteFeatureIds).toEqual([]);
      },
    },
    {
      name: 'useExtendedFeature',
      run: s => s.useExtendedFeature('second-wind'),
      touched: ['extendedFeatures', 'trackableTraits'],
      check: (c, before) => {
        expect(c.extendedFeatures[0].usedUses).toBe(2);
        expect(c.trackableTraits[0].usedUses).toBe(2);
        expect(c.extendedFeatures[1]).toBe(before.extendedFeatures[1]);
      },
    },
    {
      name: 'useExtendedFeature (capped at max)',
      run: s => s.useExtendedFeature('rage'),
      touched: ['extendedFeatures', 'trackableTraits'],
      check: c => {
        expect(c.extendedFeatures[1].usedUses).toBe(3);
        expect(c.trackableTraits[1].usedUses).toBe(3);
      },
    },
    {
      name: 'resetExtendedFeatures (short)',
      run: s => s.resetExtendedFeatures('short'),
      touched: ['extendedFeatures', 'trackableTraits'],
      check: (c, before) => {
        expect(c.extendedFeatures[0].usedUses).toBe(0);
        expect(c.trackableTraits[0].usedUses).toBe(0);
        expect(c.extendedFeatures[1]).toBe(before.extendedFeatures[1]);
        expect(c.trackableTraits[1]).toBe(before.trackableTraits[1]);
      },
    },
    {
      name: 'resetExtendedFeatures (long)',
      run: s => s.resetExtendedFeatures('long'),
      touched: ['extendedFeatures', 'trackableTraits'],
      check: c => {
        expect(c.extendedFeatures.map(f => f.usedUses)).toEqual([0, 0]);
        expect(c.trackableTraits.map(t => t.usedUses)).toEqual([0, 0]);
      },
    },
    {
      name: 'reorderExtendedFeatures',
      run: s => s.reorderExtendedFeatures('rage', 'second-wind'),
      touched: ['extendedFeatures'],
      check: c => {
        expect(c.extendedFeatures.map(f => [f.id, f.displayOrder])).toEqual([
          ['rage', 0],
          ['second-wind', 1],
        ]);
        expect(c.extendedFeatures[0].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'toggleFavoriteFeature (unpin)',
      run: s => s.toggleFavoriteFeature('second-wind'),
      touched: ['favoriteFeatureIds'],
      check: c => expect(c.favoriteFeatureIds).toEqual([]),
    },
    {
      name: 'toggleFavoriteFeature (pin, no list yet)',
      base: () =>
        ({
          ...baseCharacter(),
          favoriteFeatureIds: undefined,
        }) as unknown as CharacterState,
      run: s => s.toggleFavoriteFeature('rage'),
      touched: ['favoriteFeatureIds'],
      check: c => expect(c.favoriteFeatureIds).toEqual(['rage']),
    },
    {
      name: 'setSheetFavorite (pin feature)',
      run: s => s.setSheetFavorite('feature', 'rage', true),
      touched: ['sheetFavorites', 'favoriteFeatureIds'],
      check: c => {
        expect(c.sheetFavorites).toEqual([
          { kind: 'feature', id: 'second-wind' },
          { kind: 'feature', id: 'rage' },
        ]);
        expect(c.favoriteFeatureIds).toEqual(['second-wind', 'rage']);
      },
    },
    {
      name: 'setSheetFavorite (unpin feature)',
      run: s => s.setSheetFavorite('feature', 'second-wind', false),
      touched: ['sheetFavorites', 'favoriteFeatureIds'],
      check: c => {
        expect(c.sheetFavorites).toEqual([]);
        expect(c.favoriteFeatureIds).toEqual([]);
      },
    },
    {
      name: 'setSheetFavorite (pin spell)',
      run: s => s.setSheetFavorite('spell', 'fireball', true),
      touched: ['sheetFavorites', 'spellbook'],
      check: (c, before) => {
        expect(c.sheetFavorites).toEqual([
          { kind: 'feature', id: 'second-wind' },
          { kind: 'spell', id: 'fireball' },
        ]);
        expect(c.spellbook).toEqual({
          ...before.spellbook,
          favoriteSpells: ['fireball'],
        });
      },
    },
    {
      name: 'migrateTraitsToExtendedFeatures',
      base: traitsOnly,
      run: s => s.migrateTraitsToExtendedFeatures(),
      touched: ['extendedFeatures'],
      check: c => {
        expect(c.extendedFeatures).toEqual([
          {
            ...secondWind,
            sourceType: 'other',
            sourceDetail: 'Class Feature',
            displayOrder: 0,
            isPassive: false,
          },
          {
            ...rage,
            sourceType: 'other',
            sourceDetail: 'Class Feature',
            displayOrder: 1,
            isPassive: false,
          },
        ]);
      },
    },
  ],
  [
    {
      name: 'reorderExtendedFeatures (same id)',
      run: s => s.reorderExtendedFeatures('rage', 'rage'),
    },
    {
      name: 'reorderExtendedFeatures (unknown id)',
      run: s => s.reorderExtendedFeatures('missing', 'rage'),
    },
    {
      name: 'setSheetFavorite (already pinned)',
      run: s => s.setSheetFavorite('feature', 'second-wind', true),
    },
    {
      name: 'setSheetFavorite (unpin a spell that is not pinned)',
      run: s => s.setSheetFavorite('spell', 'fireball', false),
    },
    {
      name: 'migrateTraitsToExtendedFeatures (already migrated)',
      run: s => s.migrateTraitsToExtendedFeatures(),
    },
    {
      name: 'migrateTraitsToExtendedFeatures (no traits)',
      base: () => ({ ...traitsOnly(), trackableTraits: [] }),
      run: s => s.migrateTraitsToExtendedFeatures(),
    },
  ]
);
