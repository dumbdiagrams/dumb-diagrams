// Two-finger pinch for the diagram viewers. One finger keeps panning through native scrolling.
export function pinchZoom(viewport: HTMLElement, get: () => number, set: (zoom: number) => void) {
  const touches = new Map<number, PointerEvent>();
  let gap = 0;
  const measure = () => {
    const [a, b] = [...touches.values()];
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };
  viewport.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch") return;
    touches.set(event.pointerId, event);
    if (touches.size === 2) gap = measure();
  });
  viewport.addEventListener("pointermove", (event) => {
    if (!touches.has(event.pointerId)) return;
    touches.set(event.pointerId, event);
    if (touches.size !== 2 || !gap) return;
    const next = measure();
    set(get() * (next / gap));
    gap = next;
  });
  for (const type of ["pointerup", "pointercancel"])
    viewport.addEventListener(type, (event) => {
      touches.delete((event as PointerEvent).pointerId);
      gap = 0;
    });
}
