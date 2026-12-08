import { expect } from 'vitest';

import { makeCharacter } from '@/utils/__tests__/test-utils';
import type {
  CharacterState,
  ExtendedFeature,
  RichTextContent,
  TrackableTrait,
} from '@/types/character';
import { describeMutateActions } from './characterStore-mutate.harness';

const OLD = '2026-01-01T00:00:00.000Z';

const text = (
  id: string,
  category: RichTextContent['category'],
  order?: number
): RichTextContent => ({
  id,
  title: `Title ${id}`,
  content: `<p>${id}</p>`,
  category,
  ...(order === undefined ? {} : { order }),
  createdAt: OLD,
  updatedAt: OLD,
});

const trait: TrackableTrait = {
  id: 'second-wind',
  name: 'Second Wind',
  maxUses: 2,
  usedUses: 0,
  restType: 'short',
  source: 'Class Feature',
  createdAt: OLD,
  updatedAt: OLD,
};

const feature: ExtendedFeature = {
  ...trait,
  sourceType: 'class',
  sourceDetail: 'Fighter 1',
  displayOrder: 0,
  isPassive: false,
};

const otherFeature: ExtendedFeature = {
  ...feature,
  id: 'action-surge',
  name: 'Action Surge',
  maxUses: 1,
  displayOrder: 1,
};

const baseCharacter = (): CharacterState =>
  makeCharacter({
    id: 'mutate-features',
    experience: 6500,
    features: [text('f1', 'feature'), text('f2', 'feature')],
    traits: [text('t1', 'trait')],
    notes: [
      text('n1', 'note', 0),
      text('n2', 'note', 1),
      text('n3', 'note', 2),
    ],
    trackableTraits: [trait],
    extendedFeatures: [feature, otherFeature],
  });

const award = (id: string, mode: 'add' | 'set', amount: number) => ({
  id,
  mode,
  amount,
  awardedAt: OLD,
});

describeMutateActions(
  'XP, rich text and trackable trait actions: flags and revision',
  baseCharacter,
  [
    {
      name: 'addExperience',
      run: s => s.addExperience(500),
      touched: ['experience'],
      check: c => expect(c.experience).toBe(7000),
    },
    {
      name: 'addExperience (floored at 0)',
      run: s => s.addExperience(-99999),
      touched: ['experience'],
      check: c => expect(c.experience).toBe(0),
    },
    {
      name: 'addExperience (0 still writes)',
      run: s => s.addExperience(0),
      touched: [],
      check: c => expect(c.experience).toBe(6500),
    },
    {
      name: 'setExperience',
      run: s => s.setExperience(14000),
      touched: ['experience'],
      check: c => expect(c.experience).toBe(14000),
    },
    {
      name: 'setExperience (negative floored at 0)',
      run: s => s.setExperience(-5),
      touched: ['experience'],
      check: c => expect(c.experience).toBe(0),
    },
    {
      name: 'applyDmXpAward (add)',
      run: s => {
        expect(s.applyDmXpAward(award('a1', 'add', 7500))).toEqual({
          status: 'applied',
          becamePending: true,
        });
      },
      touched: ['experience', 'appliedDmXpAwardIds'],
      check: c => {
        expect(c.experience).toBe(14000);
        expect(c.appliedDmXpAwardIds).toEqual(['a1']);
      },
    },
    {
      name: 'applyDmXpAward (set, keeps the last 150 ids)',
      base: () => ({
        ...baseCharacter(),
        appliedDmXpAwardIds: Array.from({ length: 150 }, (_, i) => `old-${i}`),
      }),
      run: s => {
        expect(s.applyDmXpAward(award('a2', 'set', 100))).toEqual({
          status: 'applied',
          becamePending: false,
        });
      },
      touched: ['experience', 'appliedDmXpAwardIds'],
      check: c => {
        expect(c.experience).toBe(100);
        expect(c.appliedDmXpAwardIds).toHaveLength(150);
        expect(c.appliedDmXpAwardIds?.[0]).toBe('old-1');
        expect(c.appliedDmXpAwardIds?.[149]).toBe('a2');
      },
    },
    {
      name: 'addFeature',
      run: s =>
        s.addFeature({
          title: 'New',
          content: '<p>x</p>',
          category: 'feature',
        }),
      touched: ['features'],
      check: (c, before) => {
        expect(c.features).toHaveLength(3);
        expect(c.features[0]).toBe(before.features[0]);
        expect(c.features[2]).toMatchObject({
          title: 'New',
          content: '<p>x</p>',
          category: 'feature',
          id: expect.any(String),
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        });
      },
    },
    {
      name: 'updateFeature',
      run: s => s.updateFeature('f2', { title: 'Renamed' }),
      touched: ['features'],
      check: (c, before) => {
        expect(c.features[0]).toBe(before.features[0]);
        expect(c.features[1].title).toBe('Renamed');
        expect(c.features[1].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'deleteFeature',
      run: s => s.deleteFeature('f1'),
      touched: ['features'],
      check: c => expect(c.features.map(f => f.id)).toEqual(['f2']),
    },
    {
      name: 'deleteFeature (unknown id still writes)',
      run: s => s.deleteFeature('missing'),
      touched: ['features'],
      check: c => expect(c.features).toHaveLength(2),
    },
    {
      name: 'addTrait',
      run: s =>
        s.addTrait({ title: 'Brave', content: '<p>b</p>', category: 'trait' }),
      touched: ['traits'],
      check: c => {
        expect(c.traits).toHaveLength(2);
        expect(c.traits[1]).toMatchObject({
          title: 'Brave',
          category: 'trait',
        });
      },
    },
    {
      name: 'updateTrait',
      run: s => s.updateTrait('t1', { content: '<p>new</p>' }),
      touched: ['traits'],
      check: c => {
        expect(c.traits[0].content).toBe('<p>new</p>');
        expect(c.traits[0].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'deleteTrait',
      run: s => s.deleteTrait('t1'),
      touched: ['traits'],
      check: c => expect(c.traits).toEqual([]),
    },
    {
      name: 'addNote',
      run: s =>
        s.addNote({
          title: 'Session 4',
          content: '<p>s</p>',
          category: 'note',
        }),
      touched: ['notes'],
      check: c => {
        expect(c.notes).toHaveLength(4);
        expect(c.notes[3]).toMatchObject({ title: 'Session 4', order: 3 });
      },
    },
    {
      name: 'updateNote',
      run: s => s.updateNote('n2', { title: 'Edited' }),
      touched: ['notes'],
      check: (c, before) => {
        expect(c.notes[0]).toBe(before.notes[0]);
        expect(c.notes[1].title).toBe('Edited');
        expect(c.notes[1].updatedAt).not.toBe(OLD);
      },
    },
    {
      name: 'deleteNote',
      run: s => s.deleteNote('n2'),
      touched: ['notes'],
      check: c => expect(c.notes.map(n => n.id)).toEqual(['n1', 'n3']),
    },
    {
      name: 'reorderNotes',
      run: s => s.reorderNotes(0, 2),
      touched: ['notes'],
      check: c => {
        expect(c.notes.map(n => [n.id, n.order])).toEqual([
          ['n2', 0],
          ['n3', 1],
          ['n1', 2],
        ]);
        expect(c.notes.every(n => n.updatedAt !== OLD)).toBe(true);
      },
    },
    {
      name: 'updateTrackableTrait',
      run: s =>
        s.updateTrackableTrait('second-wind', { maxUses: 0, source: 'Feat' }),
      touched: ['trackableTraits', 'extendedFeatures'],
      check: (c, before) => {
        expect(c.trackableTraits?.[0]).toMatchObject({
          maxUses: 0,
          source: 'Feat',
        });
        expect(c.extendedFeatures?.[0]).toMatchObject({
          maxUses: 0,
          source: 'Feat',
          sourceDetail: 'Feat',
          isPassive: true,
        });
        expect(c.extendedFeatures?.[1]).toBe(before.extendedFeatures?.[1]);
      },
    },
    {
      name: 'updateTrackableTrait (no traits or features)',
      // Older saves can lack both arrays.
      base: () =>
        ({
          ...baseCharacter(),
          trackableTraits: undefined,
          extendedFeatures: undefined,
        }) as unknown as CharacterState,
      run: s => s.updateTrackableTrait('second-wind', { maxUses: 3 }),
      touched: ['trackableTraits', 'extendedFeatures'],
      check: c => {
        expect(c.trackableTraits).toEqual([]);
        expect(c.extendedFeatures).toEqual([]);
      },
    },
    {
      name: 'useTrackableTrait',
      run: s => s.useTrackableTrait('second-wind'),
      touched: ['trackableTraits', 'extendedFeatures'],
      check: c => {
        expect(c.trackableTraits?.[0].usedUses).toBe(1);
        expect(c.extendedFeatures?.[0].usedUses).toBe(1);
        expect(c.extendedFeatures?.[1].usedUses).toBe(0);
      },
    },
    {
      name: 'useTrackableTrait (capped at max)',
      base: () => ({
        ...baseCharacter(),
        trackableTraits: [{ ...trait, usedUses: 2 }],
        extendedFeatures: [{ ...feature, usedUses: 2 }],
      }),
      run: s => s.useTrackableTrait('second-wind'),
      touched: ['trackableTraits', 'extendedFeatures'],
      check: c => {
        expect(c.trackableTraits?.[0].usedUses).toBe(2);
        expect(c.extendedFeatures?.[0].usedUses).toBe(2);
      },
    },
  ],
  [
    {
      name: 'applyDmXpAward (duplicate)',
      base: () => ({ ...baseCharacter(), appliedDmXpAwardIds: ['dup'] }),
      run: s =>
        expect(s.applyDmXpAward(award('dup', 'add', 100))).toEqual({
          status: 'duplicate',
          becamePending: false,
        }),
    },
  ]
);
