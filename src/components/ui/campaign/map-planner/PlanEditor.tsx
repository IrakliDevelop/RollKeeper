import { useEffect, useState } from 'react';
import type { Point } from '@fieldnotes/core';
import { Button } from '@/components/ui/forms/button';
import { NumberInput } from '@/components/ui/forms/NumberInput';
import { ScaleControls } from './ScaleControls';
import { PlanMap } from './PlanMap';
import { loadPlan, routeFeet, type Waypoint } from './plan';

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
  const [plan, setPlan] = useState(() => loadPlan(key));
  const [calibrating, setCalibrating] = useState(!plan.feetPerPixel);
  const [marks, setMarks] = useState<Waypoint[]>([]);
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [dirty, setDirty] = useState(false);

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

  useEffect(() => {
    if (!dirty || !plan.feetPerPixel) return;
    try {
      localStorage.setItem(key, JSON.stringify(plan));
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }, [key, plan, dirty]);

  function updatePoints(change: (old: Waypoint[]) => Waypoint[]) {
    if (calibrating) setMarks(change);
    else {
      setDirty(true);
      setPlan(old => ({ ...old, points: change(old.points) }));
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
  if (loadError)
    return <p role="alert">Couldn’t read this map. Choose another image.</p>;
  if (!size) return <p role="status">Opening map…</p>;
  return (
    <>
      {calibrating ? (
        <ScaleControls
          marks={marks}
          onApply={feetPerPixel => {
            setDirty(true);
            setPlan(old => ({ ...old, feetPerPixel }));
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
                {Math.round(
                  routeFeet(plan.points, plan.feetPerPixel!)
                ).toLocaleString()}{' '}
                ft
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
                setDirty(true);
                setPlan(old => ({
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
        onUndo={() => updatePoints(old => old.slice(0, -1))}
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
