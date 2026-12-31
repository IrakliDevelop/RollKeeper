import {
  cleanup,
  render,
  screen,
  fireEvent,
  act,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { useBattleMapStore } from '@/store/battleMapStore';
import { useEncounterStore } from '@/store/encounterStore';
import { createMockEncounterEntity } from '@/test/helpers';

import { MapCombatControls } from '../MapCombatControls';

vi.mock('../useCombatantTokens', () => ({
  useCombatantTokens: () =>
    new Map([
      ['fighter', ['fighter-token']],
      ['bystander', ['bystander-token']],
      ['hidden', ['hidden-token']],
    ]),
}));

afterEach(() => {
  cleanup();
  useEncounterStore.setState({ encounters: [], activeEncounterId: null });
  useBattleMapStore.setState({ battleMaps: {} });
});

it('starts with visible combatants and offers revealed tokens without adding bystanders', () => {
  const fighter = createMockEncounterEntity({
    id: 'fighter',
    name: 'Sable',
    initiative: 15,
  });
  const bystander = createMockEncounterEntity({
    id: 'bystander',
    name: 'Innkeeper',
    playerDisposition: 'neutral',
  });
  const hidden = createMockEncounterEntity({
    id: 'hidden',
    name: 'Ghoul',
    isHidden: true,
  });
  const actors = [fighter, bystander, hidden];
  const campaignCode = 'TEST';
  const mapId = 'map-1';
  useBattleMapStore.getState().addBattleMap(campaignCode, {
    id: mapId,
    name: 'Crypt',
    campaignCode,
    mapImageUrl: '',
    mapImageSize: { w: 200, h: 200 },
    canvasState: '',
    dmOnlyElements: { 'hidden-token': true },
    gridEnabled: false,
    linkedEncounterIds: [],
    actors,
    createdAt: '',
    updatedAt: '',
  });

  render(
    <MapCombatControls
      canPublish
      dmId="test-dm"
      campaignCode={campaignCode}
      battleMapId={mapId}
      viewport={null}
      encounter={null}
      linkedEntities={actors}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'Start combat' }));

  expect(screen.getByRole('checkbox', { name: 'Sable' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Innkeeper' })).not.toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Ghoul' })).toBeDisabled();

  act(() =>
    useBattleMapStore
      .getState()
      .setDmOnly(campaignCode, mapId, 'hidden-token', false)
  );
  expect(screen.getByRole('checkbox', { name: 'Ghoul' })).toBeChecked();
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Initiative for Ghoul' }),
    { target: { value: '22' } }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Start combat' }));

  const state = useEncounterStore.getState();
  expect(state.getEncounter(state.activeEncounterId!)).toMatchObject({
    isActive: true,
    entities: [
      { id: 'hidden', initiative: 22 },
      { id: 'fighter', initiative: 15 },
    ],
  });
});

it('takes a linked player roll into combat and clears only that prompt', async () => {
  const player = createMockEncounterEntity({
    id: 'fighter',
    type: 'player',
    name: 'Mira',
    playerCharacterId: 'pc1',
    initiative: 11,
  });
  const bystander = createMockEncounterEntity({
    id: 'bystander',
    type: 'player',
    name: 'Innkeeper',
    playerCharacterId: 'pc2',
    playerDisposition: 'neutral',
  });
  let requestId = '';
  let targets: string[] = [];
  let cleared = '';
  const send = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.body) {
      const { data, clearRequestId } = JSON.parse(String(options.body));
      if (data) {
        requestId = data.requestId;
        targets = data.playerIds;
      } else cleared = clearRequestId;
    }
    return {
      ok: true,
      json: async () => ({
        submissions: {
          pc1: { requestId, value: 18 },
          pc2: { requestId, value: 9 },
        },
      }),
    };
  });
  vi.stubGlobal('fetch', send);
  try {
    const props = {
      campaignCode: 'TEST',
      dmId: 'dm',
      battleMapId: 'crypt',
      viewport: null,
      encounter: null,
      linkedEntities: [player, bystander],
    };
    useBattleMapStore.getState().addBattleMap('TEST', {
      id: 'crypt',
      name: 'Crypt',
      campaignCode: 'TEST',
      mapImageUrl: '',
      mapImageSize: { w: 200, h: 200 },
      canvasState: '',
      dmOnlyElements: {},
      gridEnabled: false,
      linkedEncounterIds: [],
      actors: [player, bystander],
      createdAt: '',
      updatedAt: '',
    });
    const { rerender } = render(
      <MapCombatControls {...props} canPublish={false} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start combat' }));
    expect(
      screen.getByRole('button', { name: 'Request player rolls' })
    ).toBeDisabled();
    rerender(<MapCombatControls {...props} canPublish />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Request player rolls' })
    );
    await screen.findByText('All player rolls received.');
    expect(targets).toEqual(['pc1']);
    expect(
      screen.getByRole('textbox', { name: 'Initiative for Mira' })
    ).toHaveValue('18');
    expect(
      screen.getByRole('textbox', { name: 'Initiative for Innkeeper' })
    ).not.toHaveValue('9');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start combat' }));
    });
    expect(cleared).toBe(requestId);
    expect(
      useEncounterStore.getState().encounters.find(e => e.isActive)?.entities[0]
        ?.initiative
    ).toBe(18);
  } finally {
    vi.unstubAllGlobals();
  }
});
