import type Lenis from "lenis";

// Inertial wheel scrolling on top of native scroll: position, keyboard, find-in-page and
// scrollbars stay native. Off when the visitor prefers reduced motion, and while a modal is
// open. Lenis loads after first paint so it never counts against the initial script budget.
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
// Touch devices already scroll natively with inertia; Lenis there only adds main-thread work.
const touch = window.matchMedia("(hover: none), (pointer: coarse)");
let lenis: Lenis | undefined;
let loading: Promise<void> | undefined;

async function start() {
  if (lenis || reduced.matches || touch.matches || document.body.classList.contains("docs-page")) return;
  loading ??= import("./lenis-setup").then(({ createLenis }) => {
    loading = undefined;
    if (!reduced.matches && !touch.matches && !lenis && !document.body.classList.contains("docs-page"))
      lenis = createLenis();
  });
  await loading;
}

function stop() {
  lenis?.destroy();
  lenis = undefined;
}

reduced.addEventListener("change", () => (reduced.matches ? stop() : void start()));

// Modal dialogs and the full-screen phone menu own the wheel while open.
new MutationObserver(() => {
  if (!lenis) return;
  if (document.querySelector("dialog[open]:modal, details.mobile-nav[open]")) lenis.stop();
  else lenis.start();
}).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });

const idle = (callback: () => void) =>
  typeof window.requestIdleCallback === "function"
    ? window.requestIdleCallback(callback, { timeout: 1200 })
    : setTimeout(callback, 200);
if (document.readyState === "complete") idle(() => void start());
else window.addEventListener("load", () => idle(() => void start()), { once: true });
