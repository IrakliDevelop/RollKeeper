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
