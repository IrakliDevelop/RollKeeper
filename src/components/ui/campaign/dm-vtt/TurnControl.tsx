import type { KeyboardEvent } from 'react';

import { GripVertical, Rewind, Play } from 'lucide-react';

import { Button } from '@/components/ui/forms/button';
import { Tooltip } from '@/components/ui/primitives/Tooltip';
import { OVERLAY_SURFACE } from '@/components/ui/primitives/variants';

import { useDraggablePosition } from '@/hooks/useDraggablePosition';

import { cn } from '@/utils/cn';

export const TURN_CONTROL_POSITION_KEY = 'rollkeeper-vtt-turn-control-position';
const KEY_STEP = 16;
const KEY_MOVES: Record<string, [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};

interface TurnControlProps {
  primary?: boolean;
  round: number;
  activeName: string;
  onNext: () => void;
  onPrev: () => void;
}

/**
 * Bottom-center bar showing the current round/turn and driving
 * next/previous turn — an overlay surface docked to the bottom edge, like
 * `RosterTray`/`StudioPanel` on their edges. The Tooltip needs the
 * `TooltipProvider` that `DmVttScreen` wraps around the floating panels.
 *
 * The grip moves the bar anywhere on screen (drag, or arrow keys when
 * focused); the spot is saved per device. Double-click or Home docks it again.
 */
export function TurnControl({
  primary = true,
  round,
  activeName,
  onNext,
  onPrev,
}: TurnControlProps) {
  const { position, containerRef, startDrag, nudge, reset } =
    useDraggablePosition(TURN_CONTROL_POSITION_KEY);

  const handleGripKeyDown = (e: KeyboardEvent) => {
    const move = KEY_MOVES[e.key];
    if (move) {
      e.preventDefault();
      nudge(move[0], move[1]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      reset();
    }
  };

  return (
    <div
      ref={containerRef}
      data-testid="turn-control"
      style={position ? { left: position.x, top: position.y } : undefined}
      className={cn(
        OVERLAY_SURFACE,
        'pointer-events-auto fixed flex max-w-[calc(100vw-1rem)] items-center gap-2 py-1.5 pr-2 pl-1 sm:pr-3',
        !position &&
          'bottom-0 left-1/2 max-w-[calc(100vw-300px)] -translate-x-1/2 rounded-b-none border-b-0'
      )}
    >
      <Button
        variant="ghost"
        size="sm"
        aria-label="Move turn bar"
        title="Drag to move. Double-click to put it back at the bottom."
        onPointerDown={startDrag}
        onKeyDown={handleGripKeyDown}
        onDoubleClick={reset}
        className="w-6 shrink-0 cursor-grab touch-none px-0 select-none active:cursor-grabbing"
      >
        <GripVertical size={16} className="text-muted" aria-hidden />
      </Button>

      <div className="flex max-w-24 min-w-0 flex-col leading-tight lg:max-w-48">
        <span className="type-small text-muted whitespace-nowrap">
          Round {round}
        </span>
        <span className="type-ui text-heading truncate">{activeName}</span>
      </div>

      <Tooltip content="Previous turn">
        <Button
          variant="ghost"
          size="sm"
          aria-label="Previous turn"
          onClick={onPrev}
          className="w-9 shrink-0 px-0"
        >
          <Rewind size={16} />
        </Button>
      </Tooltip>

      <Button
        variant={primary ? 'primary' : 'secondary'}
        size="sm"
        onClick={onNext}
        rightIcon={<Play size={16} />}
        className="shrink-0 whitespace-nowrap"
      >
        Next turn
      </Button>
    </div>
  );
}
