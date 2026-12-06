import { Button } from '@/components/ui/forms/button';
import { NumberInput } from '@/components/ui/forms/NumberInput';
import { SelectField, SelectItem } from '@/components/ui/forms/select';
import { RangeField } from '../location-map/ToolOptionControls';
import { MAX_CELLS_ACROSS, type GridDraft } from './plannerGrid';

export function GridScaleControls({
  grid,
  onChange,
  canApply,
  onApply,
  onCancel,
}: {
  grid: GridDraft;
  onChange: (next: GridDraft) => void;
  canApply: boolean;
  onApply: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      <p className="type-small text-muted">
        {grid.shape === 'hex'
          ? 'For hexes, measure from one cell’s center to the next.'
          : 'For squares, use the length of one side.'}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          wrapperClassName="w-28"
          label="Grid shape"
          value={grid.shape}
          onValueChange={shape =>
            onChange({ ...grid, shape: shape === 'hex' ? 'hex' : 'square' })
          }
        >
          <SelectItem value="square">Square</SelectItem>
          <SelectItem value="hex">Hex</SelectItem>
        </SelectField>
        <div>
          <span className="type-small text-muted">Cells across</span>
          <RangeField
            ariaLabel="Cells across"
            min={1}
            max={MAX_CELLS_ACROSS}
            step={1}
            value={grid.cellsAcross}
            onChange={cellsAcross => onChange({ ...grid, cellsAcross })}
            format={String}
          />
        </div>
        <NumberInput
          wrapperClassName="w-32"
          label="Feet per cell"
          allowEmpty
          integer={false}
          min={0}
          value={grid.feetPerCell}
          onChange={feetPerCell => onChange({ ...grid, feetPerCell })}
        />
        <Button onClick={onApply} disabled={!canApply}>
          Set scale
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </>
  );
}
