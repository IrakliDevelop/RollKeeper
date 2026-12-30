import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  TurnControl,
  TURN_CONTROL_POSITION_KEY,
} from '@/components/ui/campaign/dm-vtt/TurnControl';
import { TooltipProvider } from '@/components/ui/primitives/Tooltip';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderControl(onNext = vi.fn(), onPrev = vi.fn()) {
  render(
    <TooltipProvider>
      <TurnControl
        round={3}
        activeName="Goblin"
        onNext={onNext}
        onPrev={onPrev}
      />
    </TooltipProvider>
  );
  return { onNext, onPrev };
}

describe('TurnControl', () => {
  it('shows the round and the active name with Next as the one primary', () => {
    renderControl();

    expect(screen.getByText('Round 3')).toBeInTheDocument();
    expect(screen.getByText('Goblin')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next turn' })).toHaveAttribute(
      'data-variant',
      'primary'
    );
    expect(
      screen.getByRole('button', { name: 'Previous turn' })
    ).toHaveAttribute('data-variant', 'ghost');
    expect(screen.queryByText(/ROUND|NOW/)).not.toBeInTheDocument();
  });

  it('calls onNext and onPrev from the buttons', async () => {
    const user = userEvent.setup();
    const { onNext, onPrev } = renderControl();

    await user.click(screen.getByRole('button', { name: 'Next turn' }));
    await user.click(screen.getByRole('button', { name: 'Previous turn' }));

    expect(onNext).toHaveBeenCalledOnce();
    expect(onPrev).toHaveBeenCalledOnce();
  });

  it('stays docked at the bottom until moved', () => {
    renderControl();
    const bar = screen.getByTestId('turn-control');
    expect(bar).toHaveClass('bottom-0');
    expect(bar.style.left).toBe('');
  });

  it('follows a drag of the grip and saves the spot', () => {
    renderControl();
    const grip = screen.getByRole('button', { name: 'Move turn bar' });
    fireEvent.pointerDown(grip, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(document, {
      buttons: 1,
      clientX: 200,
      clientY: 150,
    });
    fireEvent.pointerUp(document);

    const bar = screen.getByTestId('turn-control');
    expect(bar).not.toHaveClass('bottom-0');
    expect(bar.style.left).toBe('200px');
    expect(bar.style.top).toBe('150px');
    expect(
      JSON.parse(localStorage.getItem(TURN_CONTROL_POSITION_KEY)!)
    ).toEqual({ x: 200, y: 150 });
  });

  it('restores a saved spot and docks again on double-click', () => {
    localStorage.setItem(
      TURN_CONTROL_POSITION_KEY,
      JSON.stringify({ x: 40, y: 60 })
    );
    renderControl();
    const bar = screen.getByTestId('turn-control');
    expect(bar.style.left).toBe('40px');

    fireEvent.doubleClick(
      screen.getByRole('button', { name: 'Move turn bar' })
    );
    expect(bar).toHaveClass('bottom-0');
    expect(localStorage.getItem(TURN_CONTROL_POSITION_KEY)).toBeNull();
  });

  it('moves with arrow keys and docks with Home', () => {
    localStorage.setItem(
      TURN_CONTROL_POSITION_KEY,
      JSON.stringify({ x: 100, y: 100 })
    );
    renderControl();
    const grip = screen.getByRole('button', { name: 'Move turn bar' });
    fireEvent.keyDown(grip, { key: 'ArrowRight' });
    fireEvent.keyDown(grip, { key: 'ArrowUp' });
    const bar = screen.getByTestId('turn-control');
    expect(bar.style.left).toBe('116px');
    expect(bar.style.top).toBe('84px');

    fireEvent.keyDown(grip, { key: 'Home' });
    expect(bar).toHaveClass('bottom-0');
  });

  it('pulls a saved spot back on screen when the window is smaller', () => {
    localStorage.setItem(
      TURN_CONTROL_POSITION_KEY,
      JSON.stringify({ x: 5000, y: 5000 })
    );
    renderControl();
    const bar = screen.getByTestId('turn-control');
    expect(bar.style.left).toBe(`${window.innerWidth - 8}px`);
    expect(bar.style.top).toBe(`${window.innerHeight - 8}px`);
  });

  it('stops following the pointer once no button is held', () => {
    renderControl();
    const grip = screen.getByRole('button', { name: 'Move turn bar' });
    fireEvent.pointerDown(grip, { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(document, { buttons: 1, clientX: 100, clientY: 90 });
    // The release was lost; the next move arrives with no button held.
    fireEvent.pointerMove(document, { buttons: 0, clientX: 300, clientY: 300 });
    fireEvent.pointerMove(document, { buttons: 0, clientX: 400, clientY: 400 });

    const bar = screen.getByTestId('turn-control');
    expect(bar.style.left).toBe('100px');
    expect(bar.style.top).toBe('90px');
    expect(
      JSON.parse(localStorage.getItem(TURN_CONTROL_POSITION_KEY)!)
    ).toEqual({ x: 100, y: 90 });
  });
});
