// Full-screen phone menu. It stays a <details> element, so it still opens without JavaScript;
// this script only adds the closing animation, Escape, scroll locking and label updates.
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

document.querySelectorAll<HTMLDetailsElement>("[data-mobile-nav]").forEach((menu) => {
  const summary = menu.querySelector<HTMLElement>("summary");
  const sheet = menu.querySelector<HTMLElement>(".mobile-nav__sheet");
  if (!summary || !sheet) return;
  const toggle = summary;
  const panel = sheet;
  let closing = false;
  let fallback = 0;

  function finish(restoreFocus: boolean) {
    window.clearTimeout(fallback);
    panel.removeEventListener("animationend", onEnd);
    closing = false;
    menu.removeAttribute("data-closing");
    menu.open = false;
    if (restoreFocus) toggle.focus();
  }

  let focusAfter = false;
  function onEnd(event: AnimationEvent) {
    if (event.target === panel) finish(focusAfter);
  }

  function close(restoreFocus = false) {
    if (!menu.open || closing) return;
    if (reduced.matches) {
      menu.open = false;
      if (restoreFocus) toggle.focus();
      return;
    }
    closing = true;
    focusAfter = restoreFocus;
    menu.setAttribute("data-closing", "");
    panel.addEventListener("animationend", onEnd);
    fallback = window.setTimeout(() => finish(restoreFocus), 700);
  }

  toggle.addEventListener("click", (event) => {
    if (!menu.open) return;
    event.preventDefault();
    close();
  });

  // The circle only needs to reach the corner farthest from the toggle.
  const measure = () => {
    const box = toggle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const reach = Math.ceil(Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)));
    panel.style.setProperty("--ox", `${x}px`);
    panel.style.setProperty("--oy", `${y}px`);
    panel.style.setProperty("--reach", `${reach}px`);
    panel.style.setProperty("--s0", String(22 / reach));
  };
  toggle.addEventListener("pointerdown", measure);
  window.addEventListener("resize", () => menu.open && measure(), { passive: true });
  toggle.addEventListener("keydown", measure);

  menu.addEventListener("toggle", () => {
    if (menu.open) measure();
    toggle.setAttribute("aria-label", menu.open ? "Close menu" : "Open menu");
    document.documentElement.classList.toggle("mobile-nav-open", menu.open);
  });

  // Leaving for another page: let the browser navigate at full speed instead of animating a close
  // that would compete with the page load. Only same-page links close the menu.
  panel.querySelectorAll("a").forEach((link) =>
    link.addEventListener("click", () => {
      if (link.target !== "_blank" && link.pathname !== location.pathname) return;
      close();
    }),
  );
  // Back/forward restores the page from cache with the menu as it was left.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && menu.open) finish(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) close(true);
  });

  // The floating toggle gets a shadow once content scrolls beneath it.
  const markScrolled = () => document.documentElement.toggleAttribute("data-scrolled", window.scrollY > 8);
  window.addEventListener("scroll", markScrolled, { passive: true });
  markScrolled();

  // Leaving the phone layout while the menu is open would strand the scroll lock.
  window.matchMedia("(max-width: 540px)").addEventListener("change", (event) => {
    if (!event.matches && menu.open) finish(false);
  });
});
export {};
