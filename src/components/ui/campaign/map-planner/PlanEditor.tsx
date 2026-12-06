import { useEffect, useState } from 'react';
import type { Point } from '@fieldnotes/core';
import { GridScaleControls } from './GridScaleControls';
import { useGridCalibration } from './useGridCalibration';
import { RouteControls } from './RouteControls';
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
  const grid = useGridCalibration(plan, size?.width);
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
  const points = calibrating && !grid.draft ? marks : plan.points;
  const lengthLabel = plan.feetPerPixel
    ? Math.round(routeFeet(plan.points, plan.feetPerPixel)).toLocaleString() +
      ' ft'
    : undefined;
  if (loadError)
    return <p role="alert">Couldn’t read this map. Choose another image.</p>;
  if (!size) return <p role="status">Opening map…</p>;
  const previewScale = grid.draft ? grid.scale : plan.feetPerPixel;
  return (
    <>
      {grid.draft && (
        <GridScaleControls
          grid={grid.draft}
          onChange={grid.setDraft}
          canApply={!!grid.scale}
          onCancel={() => grid.setDraft(undefined)}
          onApply={() =>
            grid.apply((next, feetPerPixel) => {
              editPlan(old => ({ ...old, grid: next, feetPerPixel }));
              setCalibrating(false);
            })
          }
        />
      )}
      {calibrating && (
        <div className={grid.draft ? 'hidden' : 'contents'}>
          <ScaleControls
            marks={marks}
            onApply={feetPerPixel => {
              editPlan(old => ({ ...old, feetPerPixel, grid: undefined }));
              setCalibrating(false);
            }}
            onCancel={
              plan.feetPerPixel ? () => setCalibrating(false) : undefined
            }
            onGrid={grid.open}
          />
        </div>
      )}
      {!grid.draft && !calibrating && (
        <RouteControls
          plan={plan}
          lengthLabel={lengthLabel}
          onMeasure={() => {
            setMarks([]);
            setCalibrating(true);
          }}
          onGrid={grid.open}
          onRadius={radius =>
            editPlan(old => ({
              ...old,
              radius: Math.max(0, radius ?? 0) || undefined,
            }))
          }
          onShow={visible =>
            editPlan(old =>
              old.grid ? { ...old, grid: { ...old.grid, visible } } : old
            )
          }
        />
      )}
      <PlanMap
        {...size}
        src={image.src}
        name={image.name}
        points={points}
        grid={
          grid.draft ??
          (!calibrating && plan.grid?.visible ? plan.grid : undefined)
        }
        previewOnly={!!grid.draft}
        radius={
          (!calibrating || grid.draft) && previewScale
            ? (plan.radius ?? 0) / previewScale
            : 0
        }
        label={
          calibrating || grid.draft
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
