import { useEffect, useRef, type PointerEvent } from "react";

/** One pointer owns a drag. A host focus change can end it without a pointerup. */
export function useDragCapture(finish: () => void) {
  const owner = useRef<{ element: Element; id: number } | null>(null);
  const latest = useRef(finish);
  useEffect(() => { latest.current = finish; });

  function release() {
    const pointer = owner.current;
    if (!pointer) return;
    owner.current = null;
    if (pointer.element.hasPointerCapture(pointer.id)) pointer.element.releasePointerCapture(pointer.id);
    latest.current();
  }
  useEffect(() => {
    window.addEventListener("blur", release);
    return () => window.removeEventListener("blur", release);
  }, []);

  const owns = (e: PointerEvent) => owner.current?.id === e.pointerId;
  const end = (e: PointerEvent) => { if (owns(e)) release(); };
  const begin = (e: PointerEvent) => {
    if (e.button !== 0 || owner.current) return false;
    e.currentTarget.setPointerCapture(e.pointerId);
    owner.current = { element: e.currentTarget, id: e.pointerId };
    return true;
  };
  return { begin, owns, end, handlers: { onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end } };
}
