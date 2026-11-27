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
