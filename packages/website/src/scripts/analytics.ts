const consentKey = "dumb-diagrams:analytics-consent:v1";
const maxAge = 180 * 24 * 60 * 60 * 1000;
type Choice = "granted" | "denied";

function readChoice(cloudflare: boolean): Choice | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(consentKey) || "null");
    const age = Date.now() - saved?.at;
    if (age >= 0 && age < maxAge && ["granted", "denied"].includes(saved?.choice)) {
      // Consent given before Cloudflare analytics was offered does not cover it.
      if (saved.choice === "granted" && cloudflare && saved.cloudflare !== true) return;
      return saved.choice;
    }
  } catch {
    /* Storage can be unavailable; never assume consent. */
  }
}

// Counts Open Studio clicks once analytics is allowed. The only parameter is
// the page area of the link; no diagram content is read or sent.
function gtagCommand(..._args: unknown[]) {
  const scoped = window as Window & { dataLayer?: unknown[] };
  scoped.dataLayer = scoped.dataLayer || [];
  // biome-ignore lint/complexity/noArguments: GA4 gtag.js expects Arguments objects in dataLayer.
  scoped.dataLayer.push(arguments);
}

function trackStudioClick(event: Event) {
  const link = (event.target as Element | null)?.closest?.("a[data-studio-link]");
  if (!link) return;
  const area = link.closest("header") ? "header" : link.closest("footer") ? "footer" : "content";
  gtagCommand("event", "studio_open", { link_location: area });
}

export function initAnalytics() {
  const banner = document.querySelector<HTMLElement>("[data-analytics-banner]");
  const settings = document.querySelectorAll<HTMLElement>("[data-analytics-settings]");
  const revoke = document.querySelectorAll<HTMLButtonElement>("[data-analytics-revoke]");
  const statuses = document.querySelectorAll<HTMLElement>("[data-analytics-status]");
  const close = banner?.querySelector<HTMLButtonElement>("[data-analytics-close]");
  if (!banner) return;
  const id = banner.dataset.analyticsId ?? "";
  const enabled = banner.dataset.analyticsEnabled === "true";
  const cloudflareToken = banner.dataset.analyticsCloudflare;
  let started = false;
  let choice = readChoice(Boolean(cloudflareToken));
  let returnFocus: HTMLElement | undefined;

  function syncControls() {
    revoke.forEach((button) => {
      button.hidden = choice !== "granted";
    });
    if (close) close.hidden = choice === undefined;
    const prefix = enabled ? "" : "Local preview · ";
    statuses.forEach((status) => {
      status.textContent =
        choice === "granted"
          ? `${prefix}analytics allowed.`
          : choice === "denied"
            ? `${prefix}necessary cookies only.`
            : `${prefix}no cookie preference saved yet.`;
    });
  }

  function start() {
    if (started || !enabled) return;
    started = true;
    if (cloudflareToken) {
      const beacon = document.createElement("script");
      beacon.defer = true;
      beacon.src = "https://static.cloudflareinsights.com/beacon.min.js";
      beacon.setAttribute("data-cf-beacon", JSON.stringify({ token: cloudflareToken }));
      document.head.append(beacon);
    }
    if (!id) return;
    const config = document.createElement("script");
    config.type = "text/partytown";
    config.textContent = `
      window.dataLayer = window.dataLayer || [];
      function gtag() { window.dataLayer.push(arguments); }
      gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
      gtag('js', new Date());
      gtag('config', ${JSON.stringify(id)}, { allow_google_signals: false, allow_ad_personalization_signals: false, cookie_domain: 'none', cookie_path: '/', cookie_expires: 15552000, cookie_update: false });
    `;
    const tag = document.createElement("script");
    tag.type = "text/partytown";
    tag.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
    document.head.append(config, tag);
    window.dispatchEvent(new CustomEvent("ptupdate"));
    for (const name of ["click", "auxclick"]) document.addEventListener(name, trackStudioClick, true);
  }

  function choose(next: Choice) {
    choice = next;
    try {
      localStorage.setItem(
        consentKey,
        JSON.stringify({ choice, at: Date.now(), cloudflare: Boolean(cloudflareToken) }),
      );
    } catch {
      /* This visit still works. */
    }
    banner!.hidden = true;
    returnFocus?.focus({ preventScroll: true });
    syncControls();
    if (choice === "granted") start();
    else {
      // Remove our host-only GA cookies, then unload the worker and tracker.
      for (const cookie of document.cookie.split(";")) {
        const name = cookie.trim().split("=")[0];
        if (name === "_ga" || (id && name === `_ga_${id.slice(2)}`))
          document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`;
      }
      // If storage is blocked, the next page asks again and still loads no tag.
      if (started) window.location.reload();
    }
  }

  banner.querySelectorAll<HTMLButtonElement>("[data-analytics-choice]").forEach((button) => {
    button.addEventListener("click", () => choose(button.dataset.analyticsChoice as Choice));
  });
  settings.forEach((control) =>
    control.addEventListener("click", (event) => {
      event.preventDefault();
      returnFocus = control;
      banner.hidden = false;
      syncControls();
      banner.querySelector<HTMLButtonElement>("[data-analytics-choice]")?.focus({ preventScroll: true });
    }),
  );
  close?.addEventListener("click", () => {
    banner.hidden = true;
    syncControls();
    returnFocus?.focus({ preventScroll: true });
  });
  banner.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && choice !== undefined) close?.click();
  });
  revoke.forEach((button) => button.addEventListener("click", () => choose("denied")));
  // Keep restored pages and other tabs in sync when consent changes elsewhere.
  window.addEventListener("storage", (event) => {
    if ((event.key === consentKey || event.key === null) && readChoice(Boolean(cloudflareToken)) !== choice)
      window.location.reload();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && readChoice(Boolean(cloudflareToken)) !== choice) window.location.reload();
  });
  banner.hidden = choice !== undefined;
  syncControls();
  if (choice === "granted") start();
}
