import { useLayoutEffect, useRef, useState } from 'react';

// Keep labels and outlines sized in screen pixels while points stay in image coordinates.
export function useOverlayViewport() {
  const ref = useRef<SVGGElement>(null);
  const [viewport, setViewport] = useState({
    unitsPerPixel: 1,
    right: Infinity,
    top: 0,
  });
  useLayoutEffect(() => {
    const svg = ref.current?.ownerSVGElement?.ownerSVGElement;
    const scroller = svg?.parentElement;
    if (!svg || !scroller) return;
    function measure() {
      const matrix = svg?.getScreenCTM();
      if (!matrix?.a || !scroller) return;
      const bounds = scroller.getBoundingClientRect();
      setViewport({
        unitsPerPixel: 1 / matrix.a,
        right: (bounds.right - matrix.e) / matrix.a,
        top: (bounds.top - matrix.f) / matrix.d,
      });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(svg);
    scroller.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', measure);
    };
  }, []);
  return { ref, ...viewport };
}
