import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLocationSync } from '@/hooks/useLocationSync';
import type { SyncedLocation, LocationMetadata } from '@/types/location';
import PlayerLocationView from './PlayerLocationView';

vi.mock('@/hooks/useLocationSync', () => ({ useLocationSync: vi.fn() }));

const ruins: SyncedLocation = {
  id: 'ruins',
  name: 'Ruins',
  mapImageUrl: '/ruins.png',
  snapshotUrl: '/shared-ruins.png',
  updatedAt: '2026-01-01',
  mapImageSize: { w: 100, h: 50 },
  canvasState: '',
  gridEnabled: false,
  snapshotFrame: [2, 0, 0, 200, 100],
};
let locations: LocationMetadata[];
const fetchLocationState = vi.fn(async () => ruins);
const view = <PlayerLocationView characterId="hero" campaignCode="camp" />;
beforeEach(() => {
  locations = [ruins];
  fetchLocationState.mockReset().mockResolvedValue(ruins);
  vi.mocked(useLocationSync).mockImplementation(() => ({
    locations,
    loading: false,
    fetchLocationState,
  }));
});
afterEach(() => vi.restoreAllMocks());

describe('PlayerLocationView', () => {
  it('opens the shared player snapshot for private planning', async () => {
    const preview = document.createElement('img');
    const image = vi.spyOn(window, 'Image').mockImplementation(function () {
      return preview;
    });
    render(<PlayerLocationView characterId="hero" campaignCode="camp" />);
    await screen.findByRole('button', { name: 'Expand map of Ruins' });
    fireEvent.click(screen.getByRole('button', { name: 'Plan a route' }));
    expect(screen.getByRole('dialog', { name: 'Ruins' })).toBeVisible();
    expect(preview).toHaveAttribute('src', '/shared-ruins.png');
    image.mockRestore();
  });

  it('withdraws the selected shared map from an open planner as soon as its listing disappears', async () => {
    const { rerender } = render(view);
    await screen.findByRole('button', { name: 'Expand map of Ruins' });
    fireEvent.click(screen.getByRole('button', { name: 'Plan a route' }));
    expect(screen.getByRole('dialog', { name: 'Ruins' })).toBeVisible();
    locations = [];
    rerender(<PlayerLocationView characterId="hero" campaignCode="camp" />);
    expect(screen.getByRole('dialog', { name: 'Plan a route' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Expand map of Ruins' })
    ).toBeNull();
  });

  it('keeps an open local image when the first shared location arrives', async () => {
    locations = [];
    const { rerender } = render(view);
    fireEvent.click(screen.getByRole('button', { name: 'Plan a route' }));
    const picker = screen
      .getByRole('dialog')
      .querySelector('input[type=file]')!;
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:town');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    fireEvent.change(picker, {
      target: { files: [new File(['png'], 'Town.png')] },
    });
    expect(
      await screen.findByRole('dialog', { name: 'Town.png' })
    ).toBeVisible();
    locations = [ruins];
    rerender(<PlayerLocationView characterId="hero" campaignCode="camp" />);
    await screen.findByRole('button', { name: 'Use location map' });
    expect(screen.getByRole('dialog', { name: 'Town.png' })).toBeVisible();
  });

  it('reuses the private draft after an identical republication and separates a changed export origin', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem');
    const readKey = () =>
      get.mock.calls
        .map(([key]) => key)
        .filter(key => key.startsWith('map-route-v1:'))
        .at(-1);
    const { rerender } = render(view);
    await screen.findByRole('button', { name: 'Expand map of Ruins' });
    fireEvent.click(screen.getByRole('button', { name: 'Plan a route' }));
    const original = readKey();
    expect(original).toBeTruthy();
    async function publish(
      updatedAt: string,
      snapshotFrame: SyncedLocation['snapshotFrame']
    ) {
      const next = {
        ...ruins,
        updatedAt,
        snapshotFrame,
        snapshotUrl: '/map-' + updatedAt + '.png',
      };
      locations = [next];
      fetchLocationState.mockResolvedValue(next);
      get.mockClear();
      rerender(<PlayerLocationView characterId="hero" campaignCode="camp" />);
      await waitFor(() => expect(readKey()).toBeTruthy());
    }
    await publish('2', ruins.snapshotFrame);
    expect(readKey()).toBe(original);
    await publish('3', [2, -10, 0, 200, 100]);
    expect(readKey()).not.toBe(original);
  });

  it('zooms with the wheel after the map dialog opens', async () => {
    render(<PlayerLocationView characterId="hero" campaignCode="camp" />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Expand map of Ruins' })
    );

    const dialog = screen.getByRole('dialog', { name: 'Ruins' });
    const container = dialog.querySelector<HTMLElement>('.cursor-grab');
    expect(container).not.toBeNull();
    fireEvent.wheel(container!, { deltaY: -100 });
    await waitFor(() =>
      expect(container!.firstElementChild).toHaveStyle({
        transform: 'translate(0px, 0px) scale(1.1)',
      })
    );
  });
});
