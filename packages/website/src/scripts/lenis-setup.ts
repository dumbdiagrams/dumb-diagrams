import Lenis from "lenis";

export function createLenis() {
  const lenis = new Lenis({
    lerp: 0.09,
    wheelMultiplier: 0.9,
    smoothWheel: true,
    syncTouch: false,
    allowNestedScroll: true,
    stopInertiaOnNavigate: true,
    anchors: { offset: -24, duration: 1.1 },
    autoRaf: false,
  });

  // Drive Lenis on demand instead of running a permanent 60/120 Hz rAF loop on idle pages.
  let rafId = 0;
  let lastActiveAt = 0;

  const tick = (time: number) => {
    lenis.raf(time);
    const moving = Boolean(lenis.isScrolling) || Math.abs(lenis.targetScroll - lenis.animatedScroll) >= 0.1;
    if (moving) lastActiveAt = time;
    if (moving || time - lastActiveAt < 250) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  };

  const wake = () => {
    lastActiveAt = performance.now();
    if (!rafId) rafId = requestAnimationFrame(tick);
  };

  window.addEventListener("wheel", wake, { passive: true });
  window.addEventListener("scroll", wake, { passive: true });
  document.addEventListener("click", wake, { passive: true });

  const originalDestroy = lenis.destroy.bind(lenis);
  lenis.destroy = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    window.removeEventListener("wheel", wake);
    window.removeEventListener("scroll", wake);
    document.removeEventListener("click", wake);
    originalDestroy();
  };

  return lenis;
}
