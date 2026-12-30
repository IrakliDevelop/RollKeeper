import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_CAMPAIGN_CUSTOM_CONDITIONS, useDmStore } from '@/store/dmStore';
import type { CustomCondition } from '@/types/encounter';

const CODE = 'CONDS';

function condition(id: string, name: string): CustomCondition {
  return { id, name, description: '', icon: 'trending-down', kind: 'debuff' };
}

function library(): CustomCondition[] | undefined {
  return useDmStore.getState().getCampaign(CODE)?.customConditions;
}

beforeEach(() => {
  useDmStore.setState({
    campaigns: [
      { code: CODE, name: 'C', createdAt: '2026-09-05T00:00:00.000Z' },
      { code: 'OTHER', name: 'O', createdAt: '2026-09-05T00:00:00.000Z' },
    ],
  });
});

describe('campaign custom conditions', () => {
  it('is absent by default', () => {
    expect(library()).toBeUndefined();
    expect('customConditions' in useDmStore.getState().campaigns[0]).toBe(
      false
    );
  });

  it('stores a cleaned list: trimmed, deduped by name, invalid entries dropped', () => {
    useDmStore
      .getState()
      .setCampaignCustomConditions(CODE, [
        condition('a', '  Marked  '),
        condition('b', 'marked'),
        condition('c', '   '),
        { ...condition('d', 'Cursed'), icon: 'not-an-icon' as never },
        condition('a', 'Duplicate id'),
      ]);
    expect(library()).toEqual([
      condition('a', 'Marked'),
      { ...condition('d', 'Cursed'), icon: expect.any(String) },
    ]);
    expect(
      useDmStore.getState().getCampaign('OTHER')?.customConditions
    ).toBeUndefined();
  });

  it('removes the field when the list is emptied', () => {
    const { setCampaignCustomConditions } = useDmStore.getState();
    setCampaignCustomConditions(CODE, [condition('a', 'Marked')]);
    setCampaignCustomConditions(CODE, []);
    expect('customConditions' in useDmStore.getState().campaigns[0]).toBe(
      false
    );
  });

  it('caps the library', () => {
    const many = Array.from(
      { length: MAX_CAMPAIGN_CUSTOM_CONDITIONS + 5 },
      (_, i) => condition(`c${i}`, `Condition ${i}`)
    );
    useDmStore.getState().setCampaignCustomConditions(CODE, many);
    expect(library()).toHaveLength(MAX_CAMPAIGN_CUSTOM_CONDITIONS);
  });

  it('adds one condition, reusing an entry with the same name', () => {
    const { addCampaignCustomCondition } = useDmStore.getState();
    expect(addCampaignCustomCondition(CODE, condition('a', 'Marked'))).toEqual(
      condition('a', 'Marked')
    );
    expect(
      addCampaignCustomCondition(CODE, condition('b', ' MARKED '))
    ).toEqual(condition('a', 'Marked'));
    expect(library()).toEqual([condition('a', 'Marked')]);
  });

  it('refuses to add to an unknown campaign or a full library', () => {
    const { addCampaignCustomCondition, setCampaignCustomConditions } =
      useDmStore.getState();
    expect(
      addCampaignCustomCondition('NOPE', condition('a', 'Marked'))
    ).toBeNull();
    setCampaignCustomConditions(
      CODE,
      Array.from({ length: MAX_CAMPAIGN_CUSTOM_CONDITIONS }, (_, i) =>
        condition(`c${i}`, `Condition ${i}`)
      )
    );
    expect(
      addCampaignCustomCondition(CODE, condition('x', 'One more'))
    ).toBeNull();
    expect(library()).toHaveLength(MAX_CAMPAIGN_CUSTOM_CONDITIONS);
  });
});
