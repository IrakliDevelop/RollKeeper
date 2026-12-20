import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/forms/button';
import { NumberInput } from '@/components/ui/forms/NumberInput';
import { OVERLAY_SURFACE } from '@/components/ui/primitives/variants';
import {
  useBattleMapMovement,
  type BattleMapMovementProps,
} from './useBattleMapMovement';
import { TELEPORT_KIND_ID } from './teleportEffect';

export function BattleMapMovement(props: BattleMapMovementProps) {
  const [range, setRange] = useState<number | undefined>(30);
  const { tracker, token, movement, epoch, placing, setPlacing } =
    useBattleMapMovement(props);
  if (!epoch || !token) return null;
  return (
    <div
      className={`${OVERLAY_SURFACE} type-small pointer-events-auto inline-flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-x-2 gap-y-1 p-1.5`}
      aria-label="Turn movement"
    >
      <div className="flex items-center gap-1 whitespace-nowrap">
        <span className="text-body" title="Drag to move · F adds a waypoint">
          {Math.round((movement?.feet ?? 0) * 10) / 10} ft moved ·{' '}
          {Math.round((movement?.remaining ?? 0) * 10) / 10} ft remaining
        </span>
        <Button
          variant="ghost"
          size="xs"
          className="size-8 p-0"
          aria-label="Reset movement"
          title="Reset movement"
          onClick={() => tracker.reset(token.id)}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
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
          Teleport
        </Button>
        {placing && (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => tracker.cancelPlacement()}
          >
            Cancel teleport
          </Button>
        )}
      </div>
      <span className="sr-only">Drag to move · F adds a waypoint</span>
    </div>
  );
}
