import { useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { GripVertical, RouteOff, Undo2, Wand, X } from 'lucide-react';
import { Button } from '@/components/ui/forms/button';
import { NumberInput } from '@/components/ui/forms/NumberInput';
import { OVERLAY_SURFACE } from '@/components/ui/primitives/variants';
import { useDraggablePosition } from '@/hooks/useDraggablePosition';
import { cn } from '@/utils/cn';
import {
  useBattleMapMovement,
  type BattleMapMovementProps,
} from './useBattleMapMovement';
import { TELEPORT_KIND_ID } from './teleportEffect';
import { returnToTurnStart } from './movementOrigin';

export const MOVEMENT_BAR_POSITION_KEY = 'rollkeeper-vtt-movement-position';
const KEY_STEP = 16;
const KEY_MOVES: Record<string, [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};
/** Button labels show on wide screens; narrower ones get icons only. */
const LABEL = 'hidden xl:inline';

const feet = (value: number | null | undefined) =>
  Math.round((value ?? 0) * 10) / 10;

interface MovementBarProps extends BattleMapMovementProps {
  /**
   * Adds a grip that moves the bar anywhere on screen (saved per device).
   * Off where the bar sits inside another panel, like the player toolbar.
   */
  movable?: boolean;
}

export function BattleMapMovement({ movable, ...props }: MovementBarProps) {
  const [range, setRange] = useState<number | undefined>(30);
  const { tracker, token, movement, epoch, placing, setPlacing, canReturn } =
    useBattleMapMovement(props);
  const { position, containerRef, startDrag, nudge, reset } =
    useDraggablePosition(MOVEMENT_BAR_POSITION_KEY);
  if (!epoch || !token) return null;

  const moved = feet(movement?.feet);
  const remaining = feet(movement?.remaining);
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

  const floating = movable ? position : null;
  const bar = (
    <div
      ref={containerRef}
      style={floating ? { left: floating.x, top: floating.y } : undefined}
      className={cn(
        OVERLAY_SURFACE,
        'type-small pointer-events-auto inline-flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-x-2 gap-y-1 p-1.5',
        floating && 'fixed z-30 w-max'
      )}
      aria-label="Turn movement"
    >
      {movable && (
        <Button
          variant="ghost"
          size="xs"
          aria-label="Move movement bar"
          title="Drag to move this bar. Double-click to put it back."
          onPointerDown={startDrag}
          onKeyDown={handleGripKeyDown}
          onDoubleClick={reset}
          className="w-5 shrink-0 cursor-grab touch-none px-0 select-none active:cursor-grabbing"
        >
          <GripVertical size={14} className="text-muted" aria-hidden />
        </Button>
      )}
      <span
        className="text-body whitespace-nowrap"
        title="Drag to move · F adds a waypoint"
      >
        <span className="sr-only xl:not-sr-only">
          {moved} ft moved · {remaining} ft remaining
        </span>
        <span className="xl:hidden" aria-hidden>
          {remaining} ft left
        </span>
      </span>
      <div className="flex items-center gap-1 whitespace-nowrap">
        <Button
          variant="ghost"
          size="xs"
          disabled={!canReturn}
          aria-label="Back to start"
          title="Move the token back to where its turn started and clear its movement"
          leftIcon={<Undo2 size={14} />}
          onClick={() =>
            returnToTurnStart(props.viewport, tracker, token.id, epoch)
          }
        >
          <span className={LABEL}>Back to start</span>
        </Button>
        <Button
          variant="ghost"
          size="xs"
          aria-label="Clear movement path"
          title="Clear the feet moved and the path. The token stays where it is."
          leftIcon={<RouteOff size={14} />}
          onClick={() => tracker.reset(token.id)}
        >
          <span className={LABEL}>Clear path</span>
        </Button>
      </div>
      <div className="flex items-center gap-1 whitespace-nowrap">
        <NumberInput
          aria-label="Teleport range in feet"
          min="0"
          value={range}
          onChange={setRange}
          allowEmpty
          size="sm"
          wrapperClassName="w-14 shrink-0"
          className="px-1.5 text-center"
        />
        <span className="text-muted">ft</span>
        <Button
          size="xs"
          aria-label="Teleport"
          title="Teleport the token up to this many feet"
          leftIcon={<Wand size={14} />}
          disabled={range === undefined || !Number.isFinite(range) || range < 0}
          onClick={() =>
            setPlacing(
              tracker.startPlacement(
                token.id,
                {
                  id: TELEPORT_KIND_ID,
                  label: 'Teleport',
                  counts: false,
                  maxFeet: Number(range),
                },
                { hint: 'Choose teleport destination · Escape cancels' }
              )
            )
          }
        >
          <span className={LABEL}>Teleport</span>
        </Button>
        {placing && (
          <Button
            variant="ghost"
            size="xs"
            aria-label="Cancel teleport"
            leftIcon={<X size={14} />}
            onClick={() => tracker.cancelPlacement()}
          >
            <span className={LABEL}>Cancel teleport</span>
          </Button>
        )}
      </div>
      <span className="sr-only">Drag to move · F adds a waypoint</span>
    </div>
  );
  // A moved bar leaves the map canvas's stacking context, so the map's side
  // panels can't cover it wherever it is dropped.
  return floating ? createPortal(bar, document.body) : bar;
}
