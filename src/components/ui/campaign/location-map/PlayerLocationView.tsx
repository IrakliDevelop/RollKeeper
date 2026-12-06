'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { ArrowLeft, Map as MapIcon, Loader2, X, Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/forms/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/feedback/dialog';
import { MapPlanner } from '@/components/ui/campaign/map-planner/MapPlanner';
import { useLocationSync } from '@/hooks/useLocationSync';
import type { LocationMetadata, SyncedLocation } from '@/types/location';

interface PlayerLocationViewProps {
  characterId: string;
  campaignCode: string | undefined;
}

/* ─── Fullscreen lightbox with pan / zoom ───────────────────── */

function MapLightbox({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerElement, setContainerElement] =
    useState<HTMLDivElement | null>(null);
  const attachContainer = useCallback((element: HTMLDivElement | null) => {
    containerRef.current = element;
    setContainerElement(element);
  }, []);

  // Track active pointers for pan + pinch-to-zoom
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    originX: number;
    originY: number;
    originScale: number;
    startMidX: number;
    startMidY: number;
    startDist: number;
  } | null>(null);

  // Wheel zoom (desktop)
  useEffect(() => {
    const el = containerElement;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      setTransform(prev => ({
        ...prev,
        scale: Math.max(0.1, Math.min(10, prev.scale * delta)),
      }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [containerElement]);

  // Prevent iOS Safari bounce / pull-to-refresh inside the lightbox
  useEffect(() => {
    const el = containerElement;
    if (!el) return;
    const prevent = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    el.addEventListener('touchmove', prevent, { passive: false });
    return () => el.removeEventListener('touchmove', prevent);
  }, [containerElement]);

  const getMidpoint = useCallback(
    (pointers: Map<number, { x: number; y: number }>) => {
      const pts = Array.from(pointers.values());
      const sumX = pts.reduce((s, p) => s + p.x, 0);
      const sumY = pts.reduce((s, p) => s + p.y, 0);
      return { x: sumX / pts.length, y: sumY / pts.length };
    },
    []
  );

  const getDistance = useCallback(
    (pointers: Map<number, { x: number; y: number }>) => {
      const pts = Array.from(pointers.values());
      if (pts.length < 2) return 0;
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      return Math.sqrt(dx * dx + dy * dy);
    },
    []
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      // Only capture on the image container, not buttons
      if (containerRef.current?.contains(e.target as Node)) {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const mid = getMidpoint(pointersRef.current);
      gestureRef.current = {
        originX: transform.x,
        originY: transform.y,
        originScale: transform.scale,
        startMidX: mid.x,
        startMidY: mid.y,
        startDist: getDistance(pointersRef.current),
      };
    },
    [transform.x, transform.y, transform.scale, getMidpoint, getDistance]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture) return;

      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const mid = getMidpoint(pointersRef.current);

      // Pan
      const dx = mid.x - gesture.startMidX;
      const dy = mid.y - gesture.startMidY;

      // Pinch zoom (2+ pointers)
      let newScale = gesture.originScale;
      if (pointersRef.current.size >= 2 && gesture.startDist > 0) {
        const currentDist = getDistance(pointersRef.current);
        newScale = Math.max(
          0.1,
          Math.min(10, gesture.originScale * (currentDist / gesture.startDist))
        );
      }

      setTransform({
        x: gesture.originX + dx,
        y: gesture.originY + dy,
        scale: newScale,
      });
    },
    [getMidpoint, getDistance]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      pointersRef.current.delete(e.pointerId);

      if (pointersRef.current.size === 0) {
        gestureRef.current = null;
      } else {
        // Remaining fingers — reset gesture origin so pan doesn't jump
        setTransform(prev => {
          const mid = getMidpoint(pointersRef.current);
          gestureRef.current = {
            originX: prev.x,
            originY: prev.y,
            originScale: prev.scale,
            startMidX: mid.x,
            startMidY: mid.y,
            startDist: getDistance(pointersRef.current),
          };
          return prev;
        });
      }
    },
    [getMidpoint, getDistance]
  );

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent
        size="full"
        showCloseButton={false}
        aria-describedby={undefined}
        className="h-[95vh] max-h-[95vh] overflow-hidden p-0"
      >
        <DialogTitle className="sr-only">{alt}</DialogTitle>
        {/* Close button */}
        <Button
          variant="ghost"
          size="sm"
          onClick={onClose}
          className="bg-surface-elevated border-input-border text-heading absolute top-4 right-4 z-10 rounded-sm border"
          aria-label="Close map"
        >
          <X size={22} />
        </Button>

        {/* Reset zoom */}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setTransform({ x: 0, y: 0, scale: 1 })}
          className="bg-surface-elevated border-input-border absolute right-4 bottom-4 z-10 border"
        >
          Reset zoom
        </Button>

        {/* Pannable / zoomable image */}
        <div
          ref={attachContainer}
          className="h-full w-full cursor-grab touch-none overflow-hidden active:cursor-grabbing"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <div
            className="flex h-full w-full items-center justify-center"
            style={{
              transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            }}
          >
            <img
              src={src}
              alt={alt}
              draggable={false}
              className="max-h-full max-w-full object-contain select-none"
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Main component ────────────────────────────────────────── */

export default function PlayerLocationView({
  characterId,
  campaignCode,
}: PlayerLocationViewProps) {
  const { locations, loading, fetchLocationState } =
    useLocationSync(campaignCode);

  const [selectedLocation, setSelectedLocation] =
    useState<LocationMetadata | null>(null);
  const [locationState, setLocationState] = useState<SyncedLocation | null>(
    null
  );
  const [stateLoading, setStateLoading] = useState(false);
  const [stateError, setStateError] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const handleSelectLocation = useCallback(
    async (location: LocationMetadata) => {
      setSelectedLocation(location);
      setLocationState(null);
      setStateError(false);
      setStateLoading(true);
      try {
        const state = await fetchLocationState(location.id);
        if (!state) {
          setStateError(true);
        } else {
          setLocationState(state);
        }
      } catch {
        setStateError(true);
      } finally {
        setStateLoading(false);
      }
    },
    [fetchLocationState]
  );

  // Auto-select if only one location
  const prevLocationsLengthRef = useRef(0);
  if (
    locations.length === 1 &&
    prevLocationsLengthRef.current !== 1 &&
    !selectedLocation
  ) {
    prevLocationsLengthRef.current = 1;
    setTimeout(() => handleSelectLocation(locations[0]), 0);
  } else if (locations.length !== 1) {
    prevLocationsLengthRef.current = locations.length;
  }

  const handleBack = useCallback(() => {
    setSelectedLocation(null);
    setLocationState(null);
    setStateError(false);
  }, []);

  // Prefer snapshot, fall back to raw map image
  const displayImageUrl =
    locationState?.snapshotUrl || locationState?.mapImageUrl;

  const planner = (
    <MapPlanner
      scope={`player:${characterId}`}
      image={
        locationState && displayImageUrl
          ? {
              key: JSON.stringify([
                campaignCode,
                locationState.id,
                locationState.updatedAt,
              ]),
              name: locationState.name,
              src: displayImageUrl,
            }
          : undefined
      }
    />
  );

  // Empty state
  if (!campaignCode || (!loading && locations.length === 0)) {
    return (
      <div className="flex h-full items-center justify-center py-16">
        <div className="flex flex-col items-center gap-3">
          <MapIcon size={36} className="text-faint" />
          <p className="text-muted text-sm">No maps shared yet</p>
          {planner}
        </div>
      </div>
    );
  }

  // Loading locations list
  if (loading && locations.length === 0) {
    return (
      <div className="flex h-full items-center justify-center py-16">
        <Loader2 size={24} className="text-muted animate-spin" />
        {planner}
      </div>
    );
  }

  // Map view — a location is selected
  if (selectedLocation) {
    return (
      <div className="flex flex-col">
        {/* Header */}
        <div className="border-divider bg-surface-raised flex items-center gap-2 border-b px-3 py-2">
          {locations.length > 1 && (
            <Button
              variant="ghost"
              className="h-8 w-8 p-0"
              onClick={handleBack}
              title="Back to maps"
              aria-label="Back to maps"
            >
              <ArrowLeft size={15} />
            </Button>
          )}
          <span className="text-heading truncate text-sm font-semibold">
            {selectedLocation.name}
          </span>
          {planner}
        </div>

        {/* Map area */}
        <div className="relative">
          {stateLoading && (
            <div className="flex items-center justify-center py-24">
              <Loader2 size={24} className="text-muted animate-spin" />
            </div>
          )}

          {stateError && (
            <div className="flex items-center justify-center py-24">
              <p className="text-muted text-sm">No map available</p>
            </div>
          )}

          {!stateLoading && !stateError && displayImageUrl ? (
            <>
              {/* Fitted preview image */}
              <button
                type="button"
                aria-label={`Expand map of ${selectedLocation.name}`}
                className="group relative block w-full cursor-pointer"
                onClick={() => setLightboxOpen(true)}
              >
                <img
                  src={displayImageUrl}
                  alt={selectedLocation.name}
                  className="w-full rounded-b-lg object-contain"
                  style={{ maxHeight: '60vh' }}
                />
                {/* Expand overlay */}
                <div className="absolute right-3 bottom-3">
                  <span className="bg-surface-elevated border-input-border text-body flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs">
                    <Maximize2 size={13} />
                    Expand map
                  </span>
                </div>
              </button>

              {/* Fullscreen lightbox */}
              {lightboxOpen && (
                <MapLightbox
                  src={displayImageUrl}
                  alt={selectedLocation.name}
                  onClose={() => setLightboxOpen(false)}
                />
              )}
            </>
          ) : (
            !stateLoading &&
            !stateError &&
            locationState && (
              <div className="flex items-center justify-center py-24">
                <p className="text-muted text-sm">No map available</p>
              </div>
            )
          )}
        </div>
      </div>
    );
  }

  // Location list view
  return (
    <div className="p-4">
      <div className="mb-4 flex items-center gap-3">
        <h2 className="text-heading text-sm font-semibold">Maps</h2>
        {planner}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {locations.map(location => (
          <button
            key={location.id}
            onClick={() => handleSelectLocation(location)}
            className="bg-surface-raised border-divider group overflow-hidden rounded-lg border shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="bg-surface-secondary relative h-40 w-full overflow-hidden">
              {location.mapImageUrl ? (
                <img
                  src={location.mapImageUrl}
                  alt={location.name}
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
              ) : (
                <div className="text-muted flex h-full w-full items-center justify-center">
                  <MapIcon size={28} />
                </div>
              )}
            </div>
            <div className="bg-surface-raised border-divider border-t px-3 py-2 text-left">
              <p className="text-heading truncate text-sm font-semibold">
                {location.name}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
