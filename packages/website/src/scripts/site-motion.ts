// One entry for site-wide motion so it ships as a single small module.
import "./reveal";
import "./smooth-scroll";

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

// Homepage provider strip: run the logo spotlight only while it is on screen.
const strip = document.querySelector<HTMLElement>("[data-provider-strip]");
if (strip && "IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => strip.classList.toggle("is-live", entry.isIntersecting), {
    threshold: 0.3,
  }).observe(strip);
}

// Homepage engine exhibit: complete without JS; the played sequence loads as it nears the viewport.
const exhibit = document.querySelector<HTMLElement>("[data-engine-exhibit]");
if (exhibit && typeof exhibit.animate === "function" && "IntersectionObserver" in window && !reduced.matches) {
  new IntersectionObserver(
    (entries, observer) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      import("./engine-exhibit")
        .then(({ setupEngineExhibit }) => setupEngineExhibit(exhibit, reduced))
        .catch(() => undefined);
    },
    { rootMargin: "0px 0px 400px 0px" },
  ).observe(exhibit);
}
