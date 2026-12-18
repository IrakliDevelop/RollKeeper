import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DmVttTopBar } from '@/components/ui/campaign/dm-vtt/DmVttTopBar';
import { TooltipProvider } from '@/components/ui/primitives/Tooltip';
import { openTvDisplay } from '@/lib/openTvDisplay';

import type { BattleMapConnectionStatus } from '@/lib/battlemapSync';

vi.mock('@/lib/openTvDisplay', () => ({ openTvDisplay: vi.fn() }));

const baseProps = {
  campaignCode: 'ABC123',
  battleMapId: 'bm1',
  dmId: 'dm1',
  mapName: 'Crypt',
  status: 'live' as BattleMapConnectionStatus,
  gridMode: 'square' as const,
  onSetGridMode: vi.fn(),
  mode: 'play' as const,
  onModeChange: vi.fn(),
};

function renderTopBar(overrides: Partial<typeof baseProps> = {}) {
  return render(
    <TooltipProvider>
      <DmVttTopBar {...baseProps} {...overrides} />
    </TooltipProvider>
  );
}

describe('DmVttTopBar', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation(
          async () => new Response(JSON.stringify({ battleMap: null }))
        )
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('marks the current grid type and opens the map editor', async () => {
    const user = userEvent.setup();
    const onSetGridMode = vi.fn();
    const onModeChange = vi.fn();
    renderTopBar({ onSetGridMode, onModeChange });

    const grid = screen.getByRole('group', { name: 'Grid type' });
    const square = within(grid).getByRole('button', { name: 'Square' });
    const hex = within(grid).getByRole('button', { name: 'Hex' });
    expect(square).toHaveAttribute('aria-pressed', 'true');
    expect(hex).toHaveAttribute('aria-pressed', 'false');

    const edit = screen.getByRole('button', { name: 'Edit map' });
    for (const button of [square, hex, edit]) {
      expect(button).toHaveAttribute('data-variant', 'secondary');
    }

    await user.click(edit);
    expect(onModeChange).toHaveBeenCalledWith('setup');
    await user.click(hex);
    expect(onSetGridMode).toHaveBeenCalledWith('hex');
  });

  it.each([
    ['connecting', 'Connecting…'],
    ['offline', 'Offline'],
    ['denied', 'Sync denied'],
    ['unsupported', 'Sync unavailable'],
  ] as const)('shows the %s status word', (status, word) => {
    renderTopBar({ status });
    const text = screen.getByText(word, { exact: true });
    expect(text.closest('.sr-only')).toBeNull();
    expect(screen.getByTestId('live-sync-chip')).toHaveTextContent(word);
  });

  it('does not label a private relay connection as live for players', async () => {
    renderTopBar();
    expect(await screen.findByText('Players see: No map')).toBeInTheDocument();
    expect(screen.queryByTestId('live-sync-chip')).toBeNull();
  });

  it('only updates what players see after a confirmed show or stop', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          battleMap: { activeBattleMapId: 'bm2', name: 'Tavern' },
        })
      )
    );
    renderTopBar();

    expect(await screen.findByText('Players see: Tavern')).toBeInTheDocument();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await user.click(screen.getByRole('button', { name: 'Show to players' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't show the map"
    );
    expect(screen.queryByText('Players see: Crypt')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Show to players' }));
    expect(await screen.findByText('Players see: Crypt')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Stop showing' }));
    expect(await screen.findByText('Players see: No map')).toBeInTheDocument();
    const [, stopRequest] = fetchMock.mock.calls.at(-1) ?? [];
    expect(JSON.parse(String(stopRequest?.body))).toMatchObject({
      expectedActiveBattleMapId: 'bm1',
      data: { activeBattleMapId: null },
    });
  });

  it('links back to maps and opens the TV display', async () => {
    const user = userEvent.setup();
    renderTopBar();

    await user.click(screen.getByRole('button', { name: 'Maps' }));
    const back = screen.getByRole('link', { name: 'All maps' });
    expect(back).toHaveAttribute('href', '/dm/campaign/ABC123/battlemaps');
    expect(back.querySelector('button')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back to maps' })).toBeNull();

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Open TV display' }));
    expect(openTvDisplay).toHaveBeenCalledWith('ABC123', 'bm1', 'dm1');
  });
});
