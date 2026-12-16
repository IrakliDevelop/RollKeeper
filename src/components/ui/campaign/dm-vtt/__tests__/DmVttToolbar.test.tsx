import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DmVttToolbar } from '@/components/ui/campaign/dm-vtt/DmVttToolbar';
import DmLocationToolOptions from '@/components/ui/campaign/location-map/DmLocationToolOptions';
import type { DmFogControls } from '@/components/ui/campaign/location-map/fog';
import {
  MARKER_MIXED_AUDIENCE_MESSAGE,
  MARKER_SHARE_REVEALS_CLASSIFICATION,
} from '@/components/ui/campaign/location-map/markerAudienceCopy';

let mockActiveTool = 'select';

vi.mock('@fieldnotes/react', () => ({
  useActiveTool: () => [mockActiveTool, vi.fn()] as const,
  useToolOptions: () => [undefined, vi.fn()] as const,
}));

// The shared options bar's own behavior (including the select-branch and its
// empty-selection gating) is covered by DmLocationToolOptions.test.tsx —
// stubbed here so this file stays focused on DmVttToolbar's own chrome, and
// so we can assert exactly what props DmVttToolbar wires into it below.
vi.mock('@/components/ui/campaign/location-map/DmLocationToolOptions', () => ({
  default: vi.fn(() => null),
}));

const baseProps = {
  onClearDrawings: vi.fn(),
  tokenInfoToggle: { mode: 'compact' as const, onCycle: vi.fn() },
  hiddenPlacementActive: false,
  onToggleHiddenPlacement: vi.fn(),
  hiddenElementCount: 0,
  onRevealAll: vi.fn(),
  selectedElementId: null,
  selectedElementIsDmOnly: false,
  onToggleSelectedDmOnly: vi.fn(),
};

describe('DmVttToolbar', () => {
  beforeEach(() => {
    mockActiveTool = 'select';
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
    vi.restoreAllMocks();
  });

  it('shows the fog confirmation while Pan is still active', () => {
    mockActiveTool = 'hand';
    const { container, rerender } = render(<DmVttToolbar {...baseProps} />);
    const options = container.firstElementChild?.lastElementChild;
    expect(options).toHaveAttribute('hidden');
    rerender(
      <DmVttToolbar
        {...baseProps}
        fogControls={{ pendingAction: 'enable' } as DmFogControls}
      />
    );
    expect(options).not.toHaveAttribute('hidden');
  });

  it('active tool and fog use the selected outline', () => {
    mockActiveTool = 'fog';
    const fogControls = { disabled: false, requestActivate: vi.fn() };
    const { rerender } = render(
      <DmVttToolbar
        {...baseProps}
        fogControls={fogControls as unknown as DmFogControls}
      />
    );
    const fog = screen.getByRole('button', { name: 'Fog of war' });
    expect(fog).toHaveAttribute('aria-pressed', 'true');
    expect(fog).toHaveAttribute('data-variant', 'ghost');
    expect(fog).toHaveAttribute('data-selected');
    const select = screen.getByRole('button', { name: 'Select' });
    expect(select).toHaveAttribute('aria-pressed', 'false');
    expect(select).not.toHaveAttribute('data-selected');

    mockActiveTool = 'select';
    rerender(
      <DmVttToolbar
        {...baseProps}
        fogControls={fogControls as unknown as DmFogControls}
      />
    );
    expect(select).toHaveAttribute('aria-pressed', 'true');
    expect(select).toHaveAttribute('data-variant', 'ghost');
    expect(select).toHaveAttribute('data-selected');
    expect(fog).toHaveAttribute('aria-pressed', 'false');
  });

  it('uses the shared tool vocabulary and carries no title attributes', () => {
    const { container } = render(<DmVttToolbar {...baseProps} />);
    expect(screen.getByRole('button', { name: 'Sticky note' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ping' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Template' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Sticky Note' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Ping (look here)' })
    ).toBeNull();
    expect(container.querySelectorAll('[title]')).toHaveLength(0);
  });

  it('keeps the active tool in view', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView');
    const { rerender } = render(<DmVttToolbar {...baseProps} />);
    spy.mockClear();

    mockActiveTool = 'pencil';
    rerender(<DmVttToolbar {...baseProps} />);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith({
      block: 'nearest',
      inline: 'nearest',
    });
    expect(spy.mock.contexts.at(-1)).toBe(
      screen.getByRole('button', { name: 'Draw' })
    );
  });

  it('does not scroll again when a rerender keeps the same active tool', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView');
    const { rerender } = render(<DmVttToolbar {...baseProps} />);
    spy.mockClear();

    rerender(<DmVttToolbar {...baseProps} hiddenElementCount={3} />);

    expect(spy).not.toHaveBeenCalled();
  });

  it('Clear drawings is a danger icon button', () => {
    render(<DmVttToolbar {...baseProps} />);
    expect(
      screen.getByRole('button', { name: 'Clear drawings' })
    ).toHaveAttribute('data-variant', 'danger');
  });

  it('shows the hidden-placement words and the reveal count with their tooltips', async () => {
    const user = userEvent.setup();
    render(
      <DmVttToolbar
        {...baseProps}
        hiddenPlacementActive
        hiddenElementCount={2}
      />
    );
    expect(screen.getByText('Placing hidden')).toBeInTheDocument();
    expect(screen.getByText('Reveal all (2)')).toBeInTheDocument();
    await user.hover(
      screen.getByRole('button', { name: 'Reveal all hidden elements (2)' })
    );
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Reveal all 2 hidden elements'
    );
  });

  it('explains a disabled Reveal all through its tooltip', async () => {
    const user = userEvent.setup();
    render(<DmVttToolbar {...baseProps} />);
    const reveal = screen.getByRole('button', {
      name: 'Reveal all hidden elements (0)',
    });
    expect(reveal).toBeDisabled();
    await user.hover(reveal.parentElement as HTMLElement);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'No hidden elements to reveal'
    );
  });

  it('threads the shared fog controller into the button and options bar', () => {
    const requestActivate = vi.fn();
    const fogControls = {
      initialized: false,
      disabled: false,
      operation: 'reveal' as const,
      shape: 'brush' as const,
      radius: 40,
      preview: false,
      diagnostic: null,
      pendingAction: null,
      requestActivate,
      setOperation: vi.fn(),
      setShape: vi.fn(),
      setRadius: vi.fn(),
      setPreview: vi.fn(),
      requestAction: vi.fn(),
      confirmAction: vi.fn(),
      cancelAction: vi.fn(),
      reconcileBounds: vi.fn(),
      reportError: vi.fn(),
    };
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId={null}
        selectedElementIsDmOnly={false}
        onToggleSelectedDmOnly={vi.fn()}
        fogControls={fogControls}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Fog of war' }));
    expect(requestActivate).toHaveBeenCalledOnce();
    expect(vi.mocked(DmLocationToolOptions)).toHaveBeenLastCalledWith(
      expect.objectContaining({ fogControls }),
      undefined
    );
  });

  it('offers a real eraser tool separately from clearing drawings', () => {
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId={null}
        selectedElementIsDmOnly={false}
        onToggleSelectedDmOnly={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: 'Eraser' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Clear drawings' })
    ).toBeInTheDocument();
  });

  it('uses an edge-to-edge responsive command rail', () => {
    const { container } = render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId={null}
        selectedElementIsDmOnly={false}
        onToggleSelectedDmOnly={vi.fn()}
      />
    );
    const dock = container.firstChild as HTMLElement;
    expect(dock).toHaveAttribute('data-testid', 'dm-vtt-command-dock');
    expect(dock.className).toContain('flex-col');
    expect(dock.className).toContain('inset-x-0');
    expect(dock.className).toContain('w-full');
    expect(dock.className).not.toContain('2xl:flex-row');
    expect(dock.querySelector('.overflow-x-auto')).toBeInTheDocument();
  });

  it('toggles hidden placement and offers reveal all', () => {
    const onToggle = vi.fn();
    const onRevealAll = vi.fn();
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive
        onToggleHiddenPlacement={onToggle}
        hiddenElementCount={2}
        onRevealAll={onRevealAll}
        selectedElementId="trap-1"
        selectedElementIsDmOnly
        onToggleSelectedDmOnly={vi.fn()}
      />
    );

    const placement = screen.getByRole('button', {
      name: 'Place hidden elements',
    });
    expect(placement).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(placement);
    fireEvent.click(
      screen.getByRole('button', { name: 'Reveal all hidden elements (2)' })
    );
    expect(onToggle).toHaveBeenCalledOnce();
    expect(onRevealAll).toHaveBeenCalledOnce();
    expect(
      screen.getByRole('button', { name: 'Reveal selected element' })
    ).toBeInTheDocument();
  });

  it('renders viewsControl next to exportControl', () => {
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId={null}
        selectedElementIsDmOnly={false}
        onToggleSelectedDmOnly={vi.fn()}
        exportControl={<div data-testid="export-control-marker" />}
        viewsControl={<div data-testid="views-control-marker" />}
      />
    );

    expect(screen.getByTestId('export-control-marker')).toBeInTheDocument();
    expect(screen.getByTestId('views-control-marker')).toBeInTheDocument();
  });

  it('renders presenceControl next to viewsControl', () => {
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId={null}
        selectedElementIsDmOnly={false}
        onToggleSelectedDmOnly={vi.fn()}
        viewsControl={<div data-testid="views-control-marker" />}
        presenceControl={<div data-testid="presence-slot" />}
      />
    );

    expect(screen.getByTestId('views-control-marker')).toBeInTheDocument();
    expect(screen.getByTestId('presence-slot')).toBeInTheDocument();
  });

  it('wires selectionControls into the shared tool options bar', () => {
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId={null}
        selectedElementIsDmOnly={false}
        onToggleSelectedDmOnly={vi.fn()}
      />
    );

    const lastProps = vi.mocked(DmLocationToolOptions).mock.calls.at(-1)?.[0];
    expect(lastProps).toEqual(
      expect.objectContaining({ mode: 'battlemap', selectionControls: true })
    );
  });

  it('offers a Marker tool button', () => {
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId={null}
        selectedElementIsDmOnly={false}
        onToggleSelectedDmOnly={vi.fn()}
      />
    );

    const marker = screen.getByRole('button', { name: 'Marker' });
    expect(marker).toBeInTheDocument();
    expect(marker).toHaveAttribute('data-variant');
  });

  it('threads markerControls through to the shared tool options bar', () => {
    const markerControls = {
      kind: 'trap' as const,
      color: 'red' as const,
      onKindChange: vi.fn(),
      onColorChange: vi.fn(),
    };
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId={null}
        selectedElementIsDmOnly={false}
        onToggleSelectedDmOnly={vi.fn()}
        markerControls={markerControls}
      />
    );

    const lastProps = vi.mocked(DmLocationToolOptions).mock.calls.at(-1)?.[0];
    expect(lastProps).toEqual(expect.objectContaining({ markerControls }));
  });

  it('offers a Token tool button and threads tokenControls to the options bar', () => {
    const tokenControls = {
      config: { label: 'Cart', color: '#ef4444', size: 2 as const },
      onChange: vi.fn(),
    };
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId={null}
        selectedElementIsDmOnly={false}
        onToggleSelectedDmOnly={vi.fn()}
        tokenControls={tokenControls}
      />
    );

    expect(screen.getByRole('button', { name: 'Token' })).toBeInTheDocument();
    const lastProps = vi.mocked(DmLocationToolOptions).mock.calls.at(-1)?.[0];
    expect(lastProps).toEqual(expect.objectContaining({ tokenControls }));
  });

  it('surfaces a refused marker audience transition, and nothing when there is none', () => {
    const { unmount } = render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId="pin-1"
        selectedElementIsDmOnly
        selectedElementIsMarker
        onToggleSelectedDmOnly={vi.fn()}
        markerAudienceNotice={MARKER_MIXED_AUDIENCE_MESSAGE}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      /pins don't currently agree/i
    );
    unmount();

    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId="pin-1"
        selectedElementIsDmOnly
        selectedElementIsMarker
        onToggleSelectedDmOnly={vi.fn()}
        markerAudienceNotice={null}
      />
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('the DM-only toggle warns that a shared marker publishes its kind, label and colour', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId="pin-1"
        selectedElementIsDmOnly
        selectedElementIsMarker
        onToggleSelectedDmOnly={vi.fn()}
      />
    );
    const markerToggle = screen.getByTestId('dm-vtt-dm-only-toggle');
    expect(markerToggle).not.toHaveAttribute('title');
    expect(markerToggle.getAttribute('aria-label')).toContain(
      MARKER_SHARE_REVEALS_CLASSIFICATION
    );

    // The one allowed class assertion: jsdom computes no widths, and the
    // Radix popper sets `min-width: max-content`, so without a max width the
    // ~260-character marker copy renders as one unwrapped line.
    await user.hover(markerToggle);
    const markerTooltip = await screen.findByRole('tooltip');
    expect(markerTooltip).toHaveTextContent(
      MARKER_SHARE_REVEALS_CLASSIFICATION
    );
    expect(
      (markerTooltip.closest('[data-side]') as HTMLElement).className
    ).toContain('max-w-xs');
    await user.unhover(markerToggle);
    unmount();

    // Positive control: a non-marker selection keeps the shipped copy.
    render(
      <DmVttToolbar
        onClearDrawings={vi.fn()}
        tokenInfoToggle={{ mode: 'compact', onCycle: vi.fn() }}
        hiddenPlacementActive={false}
        onToggleHiddenPlacement={vi.fn()}
        hiddenElementCount={0}
        onRevealAll={vi.fn()}
        selectedElementId="shape-1"
        selectedElementIsDmOnly
        onToggleSelectedDmOnly={vi.fn()}
      />
    );
    const plainToggle = screen.getByTestId('dm-vtt-dm-only-toggle');
    await user.hover(plainToggle);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Reveal selected element to players'
    );
  });
});
