import Lenis from "lenis";

export function createLenis() {
  return new Lenis({
    lerp: 0.09,
    wheelMultiplier: 0.9,
    smoothWheel: true,
    syncTouch: false,
    allowNestedScroll: true,
    stopInertiaOnNavigate: true,
    anchors: { offset: -24, duration: 1.1 },
    autoRaf: true,
  });
}
