'use client';

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 2;
/** Steps for the zoom buttons and keys; Ctrl + scroll zooms smoothly in between. */
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

const clamp = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

interface Point {
  clientX: number;
  clientY: number;
}

export interface CanvasZoom {
  zoom: number;
  /** True while the zoom follows the available width. */
  isFit: boolean;
  setZoom: (zoom: number, at?: Point) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitWidth: () => void;
}

/**
 * Zoom for the case-study canvas. "Fit width" (the default) scales the page to the space available,
 * never above 100%. Ctrl/Cmd + scroll (and trackpad pinch) zooms around the pointer; buttons and keys
 * zoom around the middle of the view.
 *
 * @param frameWidth   width of the page frame at 100%, in px
 * @param available    width the frame can take without scrolling sideways, in px
 * @param viewportRef  the scrolling element around the canvas
 * @param frameRef     the scaled page frame
 */
export function useCanvasZoom(
  frameWidth: number,
  available: number,
  viewportRef: RefObject<HTMLElement | null>,
  frameRef: RefObject<HTMLElement | null>
): CanvasZoom {
  const [mode, setMode] = useState<'fit' | number>('fit');
  const fit = Math.min(1, clamp(available / frameWidth));
  const zoom = mode === 'fit' ? fit : mode;

  /** The page point under `client` before the zoom changed, put back under it afterwards. */
  const anchor = useRef<{ client: Point; x: number; y: number } | null>(null);

  const viewCentre = (): Point | undefined => {
    const rect = viewportRef.current?.getBoundingClientRect();
    return rect ? { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 } : undefined;
  };

  const setZoom = (next: number, at: Point | undefined = viewCentre()) => {
    const z = clamp(next);
    const frame = frameRef.current;
    if (at && frame) {
      const rect = frame.getBoundingClientRect();
      anchor.current = { client: at, x: (at.clientX - rect.left) / zoom, y: (at.clientY - rect.top) / zoom };
    }
    setMode(z);
  };

  useLayoutEffect(() => {
    const a = anchor.current;
    const frame = frameRef.current;
    const viewport = viewportRef.current;
    anchor.current = null;
    if (!a || !frame || !viewport) return;
    const rect = frame.getBoundingClientRect();
    viewport.scrollLeft += rect.left + a.x * zoom - a.client.clientX;
    viewport.scrollTop += rect.top + a.y * zoom - a.client.clientY;
  }, [zoom, frameRef, viewportRef]);

  const zoomIn = () => setZoom(ZOOM_STEPS.find((s) => s > zoom + 0.005) ?? ZOOM_MAX);
  const zoomOut = () => setZoom([...ZOOM_STEPS].reverse().find((s) => s < zoom - 0.005) ?? ZOOM_MIN);
  const fitWidth = () => setMode('fit');

  // Ctrl/Cmd + wheel (trackpad pinch arrives as Ctrl + wheel). Needs a non-passive listener to stop
  // the browser zooming the whole page.
  const latest = useRef({ zoom, setZoom });
  useLayoutEffect(() => {
    latest.current = { zoom, setZoom };
  });
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const { zoom: z, setZoom: set } = latest.current;
      set(z * Math.exp(-e.deltaY * 0.0015), { clientX: e.clientX, clientY: e.clientY });
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [viewportRef]);

  return { zoom, isFit: mode === 'fit', setZoom, zoomIn, zoomOut, fitWidth };
}
