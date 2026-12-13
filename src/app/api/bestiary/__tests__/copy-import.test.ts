import type { NextRequest } from 'next/server';
import { expect, it } from 'vitest';
import { GET } from '../search/route';
import { loadAllBestiary } from '@/utils/bestiaryDataLoader';
import {
  draftFromMonster,
  emptyDraft,
} from '@/components/ui/campaign/NPCFormDialog/npcFormDraft';
import { buildNpcPayload } from '@/components/ui/campaign/NPCFormDialog/npcFormPayload';
import type { ProcessedMonster } from '@/types/bestiary';

it('imports the Baron’s inherited stats, identity and reaction from real search results', async () => {
  const query = encodeURIComponent('Baron Vargas Vallakovich');
  const response = await GET(
    new Request(
      `http://localhost/api/bestiary/search?q=${query}`
    ) as NextRequest
  );
  expect(response.status).toBe(200);
  const { monsters }: { monsters: ProcessedMonster[] } = await response.json();
  const [baron] = monsters;
  const npc = buildNpcPayload(draftFromMonster(baron, emptyDraft()));

  expect(npc).toMatchObject({
    name: 'Baron Vargas Vallakovich',
    bestiarySourceId: 'baron-vargas-vallakovich-cos',
    armorClass: '15',
    maxHp: 9,
    speed: '30 ft.',
    monsterStatBlock: {
      alignment: 'N, E',
      cr: '1/8',
      str: 11,
      dex: 12,
      con: 11,
      int: 12,
      wis: 14,
      cha: 16,
      actions: [{ name: 'Rapier' }],
      reactions: [{ name: 'Parry', text: expect.stringContaining('Vargas') }],
    },
  });
  expect(baron).toMatchObject({ page: 105, tokenSource: 'CoS' });
});

it('resolves cross-file and chained copies, applies templates and preserves the base', async () => {
  const monsters = await loadAllBestiary();
  const byId = new Map(monsters.map(monster => [monster.id, monster]));

  expect(byId.get('noble-mm')).toMatchObject({
    hpAverage: 9,
    reactions: [{ name: 'Parry', text: expect.stringContaining('The noble') }],
  });
  expect(byId.get('arrigal-cos')).toMatchObject({
    hpAverage: 78,
    actions: expect.arrayContaining([
      { name: expect.stringMatching(/^Evil Eye/), text: expect.any(String) },
    ]),
  });
  expect(byId.get('reduced-threat-owlbear-tftyp')).toMatchObject({
    hpAverage: 29,
    acValue: 13,
  });
  expect(byId.get('nurvureem--the-dark-lady-pota')?.actions).toContainEqual({
    name: expect.stringMatching(/Breath/),
    text: expect.stringContaining('under Nurvureem'),
  });
});
