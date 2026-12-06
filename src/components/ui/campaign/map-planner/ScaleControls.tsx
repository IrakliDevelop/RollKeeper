import { useState } from 'react';
import { Button } from '@/components/ui/forms/button';
import { NumberInput } from '@/components/ui/forms/NumberInput';
import { SelectField, SelectItem } from '@/components/ui/forms/select';
import type { Waypoint } from './plan';

export function ScaleControls({
  marks,
  onApply,
  onCancel,
  onGrid,
}: {
  marks: Waypoint[];
  onApply: (scale: number) => void;
  onCancel?: () => void;
  onGrid: () => void;
}) {
  const [distance, setDistance] = useState<number>();
  const [unit, setUnit] = useState('ft');
  const pixels =
    marks.length === 2
      ? Math.hypot(marks[1].x - marks[0].x, marks[1].y - marks[0].y)
      : 0;
  const scale = ((distance ?? 0) * (unit === 'mi' ? 5280 : 1)) / pixels;
  return (
    <>
      <p className="type-small text-muted">
        Mark two points and enter the straight-line distance between them. Use
        the map’s scale or a distance set by the DM.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <NumberInput
          wrapperClassName="w-32"
          label="Known distance"
          allowEmpty
          integer={false}
          min={0}
          value={distance}
          onChange={setDistance}
        />
        <SelectField
          wrapperClassName="w-24"
          label="Units"
          value={unit}
          onValueChange={setUnit}
        >
          <SelectItem value="ft">Feet</SelectItem>
          <SelectItem value="mi">Miles</SelectItem>
        </SelectField>
        <Button
          disabled={!pixels || !Number.isFinite(scale) || scale <= 0}
          onClick={() => onApply(scale)}
        >
          Set scale
        </Button>
        <Button onClick={onGrid}>Use a grid</Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </>
  );
}
