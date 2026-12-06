import { useEffect, useState } from 'react';
import type { Point } from '@fieldnotes/core';
import { Button } from '@/components/ui/forms/button';
import { NumberInput } from '@/components/ui/forms/NumberInput';
import { ScaleControls } from './ScaleControls';
import { PlanMap } from './PlanMap';
import { useRouteDraft } from './useRouteDraft';
import { routeFeet, type Waypoint } from './plan';

export interface PlannerImage {
  src: string;
  name: string;
  key: string;
}

export function PlanEditor({
  image,
  scope,
}: {
  image: PlannerImage;
  scope: string;
}) {
  const key = 'map-route-v1:' + JSON.stringify([scope, image.key]);
  const { plan, editPlan, saveError } = useRouteDraft(key);
  const [changingScale, setCalibrating] = useState(false);
  const calibrating = changingScale || !plan.feetPerPixel;
  const [marks, setMarks] = useState<Waypoint[]>([]);
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.onload = () =>
      setSize({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => setLoadError(true);
    img.src = image.src;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [image.src]);

  function updatePoints(change: (old: Waypoint[]) => Waypoint[]) {
    if (calibrating) setMarks(change);
    else {
      editPlan(old => ({ ...old, points: change(old.points) }));
    }
  }
  function handleAdd(p: Point) {
    const point = {
      ...p,
      id: crypto.getRandomValues(new Uint32Array(2)).join('-'),
    };
    updatePoints(old =>
      calibrating && old.length === 2 ? old : [...old, point]
    );
  }
  const points = calibrating ? marks : plan.points;
  const lengthLabel = plan.feetPerPixel
    ? Math.round(routeFeet(plan.points, plan.feetPerPixel)).toLocaleString() +
      ' ft'
    : undefined;
  if (loadError)
    return <p role="alert">Couldn’t read this map. Choose another image.</p>;
  if (!size) return <p role="status">Opening map…</p>;
  return (
    <>
      {calibrating ? (
        <ScaleControls
          marks={marks}
          onApply={feetPerPixel => {
            editPlan(old => ({ ...old, feetPerPixel }));
            setCalibrating(false);
          }}
          onCancel={plan.feetPerPixel ? () => setCalibrating(false) : undefined}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <p className="type-small text-muted">Route length</p>
              <output className="type-num-lg text-heading">
                {lengthLabel}
              </output>
            </div>
            <NumberInput
              wrapperClassName="w-32"
              label="Radius (ft)"
              allowEmpty
              integer={false}
              min={0}
              value={plan.radius}
              onChange={radius => {
                editPlan(old => ({
                  ...old,
                  radius: Math.max(0, radius ?? 0) || undefined,
                }));
              }}
            />
            <Button
              size="sm"
              onClick={() => {
                setMarks([]);
                setCalibrating(true);
              }}
            >
              Change scale
            </Button>
          </div>
          <p className="type-small text-muted">
            Tap along the road to trace your route. Drag a point to move it.
          </p>
        </>
      )}
      <PlanMap
        {...size}
        src={image.src}
        name={image.name}
        points={points}
        radius={calibrating ? 0 : (plan.radius ?? 0) / plan.feetPerPixel!}
        label={
          calibrating
            ? undefined
            : points.length === 1 && plan.radius
              ? plan.radius.toLocaleString() + ' ft radius'
              : lengthLabel
        }
        onUndo={() => {
          const id = points.at(-1)?.id;
          updatePoints(old => old.filter(point => point.id !== id));
        }}
        onAdd={handleAdd}
        onMove={(id, point) =>
          updatePoints(old =>
            old.map(p => (p.id === id ? { ...p, ...point } : p))
          )
        }
      />
      {saveError && (
        <p role="alert">
          Your browser couldn’t save this route on this device.
        </p>
      )}
    </>
  );
}
