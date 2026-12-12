import { useCallback, useEffect, useRef } from "react";

/**
 * A canvas sized to its CSS box at the current display scale. `draw` gets a context in CSS pixels. Call the
 * returned `redraw` whenever the data changes. A lesson from the family's earlier plug-ins: WebKit's GPU canvas merges a path
 * of many rectangles one at a time, so draw areas as one path, never one rect per bin.
 */
export function useCanvas(draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = useRef({ w: 0, h: 0 });
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  });

  const redraw = useCallback(() => {
    const canvas = ref.current;
    const { w, h } = size.current;
    if (!canvas || !w || !h) return;
    // The compositor's device-pixel box can disagree with the WebView's display scale.
    // Checking at draw time also follows the window between 1x and Retina displays.
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(w * dpr));
    const height = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(width / w, 0, 0, height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawRef.current(ctx, w, h);
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const box = entry.contentRect;
      size.current = { w: box.width, h: box.height };
      redraw();
    });
    observer.observe(canvas, { box: "content-box" });
    return () => observer.disconnect();
  }, [redraw]);

  return { ref, redraw };
}
