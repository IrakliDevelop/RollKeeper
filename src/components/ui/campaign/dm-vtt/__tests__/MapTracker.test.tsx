import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useBattleMapStore } from '@/store/battleMapStore';
import { useDmStore } from '@/store/dmStore';
import { useEncounterStore } from '@/store/encounterStore';
import {
  createMockCampaignInfo,
  createMockEncounter,
  createMockEncounterEntity,
} from '@/test/helpers';
import { useDmVttScreen } from '../DmVttScreen.hooks';
import { MapTracker } from '../MapTracker';

const target = { campaignCode: 'ABC', battleMapId: 'crypt', dmId: 'dm' };
function Harness() {
  const vtt = useDmVttScreen(target);
  return <MapTracker {...target} vtt={vtt} />;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useDmStore.setState({ campaigns: [] });
  useEncounterStore.setState({ encounters: [], activeEncounterId: null });
  useBattleMapStore.setState({ battleMaps: {} });
});

it('shares campaign counters, turn controls and configuration with the map fight', () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false }))
  );
  useDmStore.setState({
    campaigns: [
      createMockCampaignInfo({ code: 'ABC', customCounterLabel: 'Luck' }),
    ],
  });
  const hero = createMockEncounterEntity({
    name: 'Mira',
    type: 'player',
    id: 'hero',
    playerCharacterId: 'pc',
    initiative: 20,
  });
  const foe = createMockEncounterEntity({
    name: 'Sentry',
    type: 'monster',
    id: 'foe',
    initiative: 9,
  });
  const fight = createMockEncounter({
    campaignCode: 'ABC',
    id: 'fight',
    isActive: true,
    currentTurn: 0,
    entities: [hero, foe],
  });
  useEncounterStore.setState({
    encounters: [fight],
    activeEncounterId: 'fight',
  });
  useBattleMapStore.getState().addBattleMap('ABC', {
    id: 'crypt',
    name: 'Crypt',
    campaignCode: 'ABC',
    mapImageUrl: '',
    mapImageSize: { w: 200, h: 200 },
    canvasState: '',
    dmOnlyElements: {},
    gridEnabled: false,
    linkedEncounterIds: ['fight'],
    combatEncounterId: 'fight',
    actors: [hero, foe],
    createdAt: '',
    updatedAt: '',
  });
  render(<Harness />);
  const press = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }));
  press('Full tracker');
  press('Increase Luck for Mira');
  expect(useDmStore.getState().getCampaign('ABC')?.playerCounters?.pc).toBe(1);
  press('Next turn');
  expect(useEncounterStore.getState().getEncounter('fight')?.currentTurn).toBe(
    1
  );
  press('Open combat configuration');
  expect(
    screen.getByRole('tab', { name: 'Custom conditions' })
  ).toBeInTheDocument();
  press('Cancel');
  press('Back to map');
  expect(useEncounterStore.getState().getEncounter('fight')?.isActive).toBe(
    true
  );
});
