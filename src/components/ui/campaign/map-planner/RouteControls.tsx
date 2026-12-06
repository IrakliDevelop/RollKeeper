import { Button } from '@/components/ui/forms/button';
import { NumberInput } from '@/components/ui/forms/NumberInput';
import { Switch } from '@/components/ui/forms/switch';
import type { RoutePlan } from './plan';

export function RouteControls({
  plan,
  lengthLabel,
  onMeasure,
  onRadius,
  onGrid,
  onShow,
}: {
  plan: RoutePlan;
  lengthLabel?: string;
  onMeasure: () => void;
  onGrid: () => void;
  onRadius: (radius?: number) => void;
  onShow: (visible: boolean) => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <p className="type-small text-muted">Route length</p>
          <output className="type-num-lg text-heading">{lengthLabel}</output>
        </div>
        <NumberInput
          wrapperClassName="w-32"
          label="Radius (ft)"
          allowEmpty
          integer={false}
          min={0}
          value={plan.radius}
          onChange={onRadius}
        />
        <Button size="sm" onClick={onMeasure}>
          Change scale
        </Button>
        <Button size="sm" onClick={onGrid}>
          {plan.grid ? 'Edit grid' : 'Use a grid'}
        </Button>
        {plan.grid && (
          <Switch
            label="Show grid"
            checked={plan.grid.visible}
            onCheckedChange={onShow}
          />
        )}
      </div>
      <p className="type-small text-muted">
        Tap along the road to trace your route. Drag a point to move it.
      </p>
    </>
  );
}
