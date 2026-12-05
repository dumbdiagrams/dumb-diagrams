// Scroll entrances. Content is visible without JS; the inline head script only hides
// [data-reveal] targets once it knows this module runs (window.__ddMotion).
//   data-reveal           fade and rise as one block
//   data-reveal="stagger" children rise one after another
//   data-reveal="split"   heading lines slide up out of a mask (lines split at <br>)
(window as Window & { __ddMotion?: boolean }).__ddMotion = true;

const root = document.documentElement;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

function splitLines(heading: HTMLElement) {
  if (heading.dataset.split === "done") return;
  const lines: Node[][] = [[]];
  [...heading.childNodes].forEach((node) => {
    if (node.nodeName === "BR") lines.push([]);
    else lines.at(-1)!.push(node);
  });
  heading.replaceChildren(
    ...lines
      .filter((nodes) => nodes.some((node) => node.textContent?.trim()))
      .map((nodes, index) => {
        const line = document.createElement("span");
        const inner = document.createElement("span");
        line.className = "split-line";
        inner.className = "split-inner";
        inner.style.setProperty("--li", String(index));
        inner.append(...nodes);
        line.append(inner);
        return line;
      }),
  );
  heading.dataset.split = "done";
}

function revealAll() {
  document.querySelectorAll("[data-reveal]").forEach((element) => element.classList.add("is-revealed"));
}

const targets = [...document.querySelectorAll<HTMLElement>("[data-reveal]")];
targets.forEach((element) => {
  if (element.dataset.reveal === "split") splitLines(element);
  if (element.dataset.reveal === "stagger" && !element.classList.contains("is-revealed")) {
    [...element.children].forEach((child, index) => (child as HTMLElement).style.setProperty("--ri", String(index)));
  }
});

if (reduced.matches || !("IntersectionObserver" in window)) revealAll();
else {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        // Anything already scrolled past (a reload mid-page) is shown at once.
        if (!entry.isIntersecting && entry.boundingClientRect.bottom > 0) return;
        entry.target.classList.add("is-revealed");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.14, rootMargin: "0px 0px -6% 0px" },
  );
  // Above-the-fold entrances (marked is-revealed in markup) play from first paint in CSS.
  targets
    .filter((element) => !element.classList.contains("is-revealed"))
    .forEach((element) => observer.observe(element));
}

// Demo videos play only while on screen, and never for people who asked for less motion.
if (!reduced.matches) {
  const watch = new IntersectionObserver((entries) =>
    entries.forEach(({ target, isIntersecting }) =>
      isIntersecting ? (target as HTMLVideoElement).play().catch(() => {}) : (target as HTMLVideoElement).pause(),
    ),
  );
  document.querySelectorAll("video[data-autoplay]").forEach((video) => watch.observe(video));
}

reduced.addEventListener("change", () => {
  if (reduced.matches) {
    root.classList.remove("motion-ok");
    revealAll();
  }
});

export {};
