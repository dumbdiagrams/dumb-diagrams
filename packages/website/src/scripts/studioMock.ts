// Clickable preview of Studio for the homepage hero. Loaded only when the Studio stage first opens.
// Nothing here edits a diagram: it is a small, resettable stand-in for the real editor.

type Child = Node | string;
type Provider = "aws" | "azure" | "gcp" | "cloud";

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
  ...children: Child[]
) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

function button(className: string, label: Child | Child[], onClick: (self: HTMLButtonElement) => void) {
  const element = h("button", { type: "button", class: className }, ...[label].flat());
  element.addEventListener("click", () => onClick(element));
  return element;
}

const boundaries: Array<[string, Provider]> = [
  ["AWS Cloud", "aws"],
  ["AWS Account", "aws"],
  ["Availability Zone", "aws"],
  ["Resource group", "azure"],
  ["Virtual network", "azure"],
  ["Project", "gcp"],
  ["VPC network", "gcp"],
  ["Cluster", "cloud"],
  ["Zone", "cloud"],
];
const providerFilters: Array<[string, Provider | ""]> = [
  ["All", ""],
  ["AWS", "aws"],
  ["Azure", "azure"],
  ["GCP", "gcp"],
  ["Cloud", "cloud"],
];
const noteStyles: Array<[string, string, string]> = [
  ["paper", "Paper", "Warm pinned note"],
  ["text", "Text", "Plain editable text"],
  ["code", "Code snippet", "Monospace dark card"],
  ["callout", "Callout", "Focused explanation"],
  ["checklist", "Checklist", "Actionable items"],
];
const noteSamples: Record<string, string> = {
  paper: "Confirm alert thresholds with the plant team",
  text: "Plain editable text",
  code: "dumbdiagrams validate",
  callout: "ⓘ Readings are normalized before storage",
  checklist: "☑ Ingest\n☐ Normalize\n☐ Alert",
};
const noteColours = ["#f7982c", "#f0531e", "#2f86d6", "#3a9d63", "#7a5cd6"];
const exportFormats: Array<[string, string, string]> = [
  ["png", "PNG", "Crisp image with transparency"],
  ["jpg", "JPEG", "Compact image for sharing"],
  ["svg", "SVG", "Scalable, editable vector"],
  ["pdf", "PDF", "Print-ready document"],
  ["dgm", "DGM source", "Canonical source file"],
];

export function mountStudioMock(root: HTMLElement) {
  const body = root.querySelector<HTMLElement>(".studio-body")!;
  const canvas = root.querySelector<HTMLElement>(".studio-canvas")!;
  const artboard = root.querySelector<HTMLElement>(".studio-artboard")!;
  const readout = root.querySelector<HTMLElement>(".studio-zoom-readout")!;
  const exportButton = root.querySelector<HTMLButtonElement>('[data-act="export"]')!;
  const snapButton = root.querySelector<HTMLButtonElement>('[data-act="snap"]')!;
  const tools = [...root.querySelectorAll<HTMLButtonElement>("[data-tool]")];
  const studioLink =
    document.querySelector<HTMLAnchorElement>("a[data-studio-link]")?.href ?? "https://studio.dumbdiagrams.com";

  let openTool = "";
  let zoom = 1;
  // Phones open zoomed in on the start of the flow so labels are legible.
  const phone = window.matchMedia("(max-width: 540px)");
  let userZoomed = false;
  let moveMode = false;
  let pan = { x: 0, y: 0 };
  let placed = 0;
  let toastTimer = 0;
  const hidden = new Set<string>();

  const drawer = h("aside", { class: "studio-drawer", "data-lenis-prevent": "" });
  const menu = h("div", { class: "studio-menu", role: "group", "aria-label": "Export as", "data-lenis-prevent": "" });
  const toast = h("div", { class: "studio-toast", role: "status" });
  drawer.hidden = menu.hidden = true;
  body.append(drawer);
  root.append(menu, toast);

  const studioAnchor = (label: string) =>
    h("a", { href: studioLink, "data-studio-link": "", target: "_blank", rel: "noopener noreferrer" }, label);

  function say(message: string, withLink = false) {
    window.clearTimeout(toastTimer);
    toast.replaceChildren(message, ...(withLink ? [" ", studioAnchor("Open Studio ↗")] : []));
    toast.classList.add("is-shown");
    toastTimer = window.setTimeout(() => toast.classList.remove("is-shown"), withLink ? 4200 : 2400);
  }

  // ---------- Canvas: zoom, pan and the things a visitor drops on it ----------
  function applyView() {
    // `translate` and `scale` stay independent of the artboard's entrance animation on `transform`.
    artboard.style.translate = `${pan.x}px ${pan.y}px`;
    artboard.style.scale = String(zoom);
    readout.textContent = `${Math.round(zoom * 100)}%`;
    // Page scrolling keeps the finger until the visitor zooms on purpose.
    canvas.classList.toggle("is-zoomed", moveMode || (zoom > 1 && userZoomed));
  }

  function setZoom(value: number) {
    zoom = Math.min(2.5, Math.max(0.5, Math.round(value * 4) / 4));
    applyView();
  }

  function fit() {
    pan = { x: 0, y: 0 };
    userZoomed = false;
    moveMode = false;
    root.querySelector('[data-act="move"]')?.setAttribute("aria-pressed", "false");
    setZoom(phone.matches ? 2 : 1);
  }

  function drag(handle: HTMLElement, event: PointerEvent, move: (dx: number, dy: number) => void) {
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const onMove = (next: PointerEvent) => move(next.clientX - event.clientX, next.clientY - event.clientY);
    const stop = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  }

  canvas.addEventListener("pointerdown", (event) => {
    const target = event.target as Element;
    // Pointer capture would swallow node clicks, so drags only start on empty canvas.
    if (event.button !== 0 || target.closest('button, .studio-item, g[id^="res-"]')) return;
    // A finger on the unzoomed canvas should keep scrolling the page.
    if (event.pointerType === "touch" && !canvas.classList.contains("is-zoomed")) return;
    const start = { ...pan };
    drag(canvas, event, (dx, dy) => {
      pan = { x: start.x + dx, y: start.y + dy };
      applyView();
    });
  });

  canvas.addEventListener("click", (event) => {
    const node = (event.target as Element).closest('g[id^="res-"]');
    if (node) pick(node.id);
  });

  function pick(id: string) {
    for (const element of artboard.querySelectorAll("g[id]"))
      element.classList.toggle("is-picked", element.id === id && !element.classList.contains("is-picked"));
  }

  function place(kind: string, content: Child[], colour = "") {
    const item = h(
      "div",
      {
        class: `studio-item studio-item--${kind}`,
        tabindex: "0",
        role: "group",
        "aria-label": "Placed item. Drag or use arrow keys to move, Delete to remove.",
      },
      ...content,
    );
    if (colour) item.style.setProperty("--item-colour", colour);
    const position = { x: 0, y: 0 };
    const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
    const moveTo = (x: number, y: number) => {
      const step = snapButton.getAttribute("aria-pressed") === "true" ? 12 : 1;
      // Keep a grabbable part of every item inside the canvas.
      const top = -artboard.offsetTop;
      position.x = clamp(Math.round(x / step) * step, -24, artboard.offsetWidth - 36);
      position.y = clamp(Math.round(y / step) * step, top, top + canvas.clientHeight - 28);
      item.style.left = `${position.x}px`;
      item.style.top = `${position.y}px`;
    };
    item.addEventListener("pointerdown", (event) => {
      const start = { ...position };
      item.focus({ preventScroll: true });
      drag(item, event, (dx, dy) => moveTo(start.x + dx / zoom, start.y + dy / zoom));
    });
    item.addEventListener("keydown", (event) => {
      if (event.key === "Delete" || event.key === "Backspace") item.remove();
      else if (event.key.startsWith("Arrow")) {
        const x = event.key === "ArrowLeft" ? -12 : event.key === "ArrowRight" ? 12 : 0;
        const y = event.key === "ArrowUp" ? -12 : event.key === "ArrowDown" ? 12 : 0;
        moveTo(position.x + x, position.y + y);
      } else return;
      event.preventDefault();
    });
    artboard.append(item);
    // New items line up under the diagram, left to right.
    const gap = Math.max(40, Math.min(168, (artboard.offsetWidth - 150) / 3));
    moveTo(12 + (placed % 4) * gap, artboard.offsetHeight + 8 + (Math.floor(placed / 4) % 3) * 16);
    placed += 1;
    closeDrawer();
    say("Placed. Drag it around.");
  }

  // ---------- Drawers ----------
  function searchable(placeholder: string, cards: HTMLElement[], filters: boolean) {
    const input = h("input", { type: "search", class: "studio-search", placeholder, "aria-label": placeholder });
    const empty = h("p", { class: "studio-empty" }, "Nothing here in the preview.");
    let provider = "";
    const update = () => {
      const query = input.value.trim().toLowerCase();
      for (const card of cards)
        card.hidden =
          !card.textContent!.toLowerCase().includes(query) || (provider !== "" && card.dataset.provider !== provider);
      empty.hidden = cards.some((card) => !card.hidden);
    };
    input.addEventListener("input", update);
    const chips = h("div", { class: "studio-chips" });
    if (filters)
      for (const [label, value] of providerFilters) {
        const chip = button("", label, (self) => {
          provider = value;
          for (const other of chips.children) other.setAttribute("aria-pressed", String(other === self));
          update();
        });
        chip.setAttribute("aria-pressed", String(value === ""));
        chips.append(chip);
      }
    update();
    return [input, ...(filters ? [chips] : []), empty];
  }

  function catalogCard(name: string, provider: Provider, art: HTMLElement | HTMLImageElement, kind: string) {
    const card = button("studio-card", [art, h("span", {}, name)], () => {
      place(kind, kind === "resource" ? [art.cloneNode() as Node, h("span", {}, name)] : [h("span", {}, name)]);
    });
    card.dataset.provider = provider;
    return card;
  }

  function resourceList() {
    return [...artboard.querySelectorAll<SVGGElement>('g[id^="res-"]')].map((group) => {
      const [name = "", detail = ""] = [...group.querySelectorAll("text")].map(
        (text) => text.textContent?.trim() ?? "",
      );
      return { id: group.id, name, detail, icon: group.querySelector("image")?.getAttribute("href") ?? "" };
    });
  }

  function layerRow(id: string, name: string, kind: string) {
    const eye = button("studio-eye", hidden.has(id) ? "Show" : "Hide", (self) => {
      if (!hidden.delete(id)) hidden.add(id);
      artboard.querySelector(`[id="${id}"]`)?.classList.toggle("is-off", hidden.has(id));
      self.textContent = hidden.has(id) ? "Show" : "Hide";
      self.setAttribute("aria-label", `${self.textContent} ${name}`);
    });
    eye.setAttribute("aria-label", `${eye.textContent} ${name}`);
    return h(
      "div",
      { class: "studio-layer" },
      button("studio-layer-name", [h("strong", {}, name), h("small", {}, kind)], () => pick(id)),
      eye,
    );
  }

  const panels: Record<string, () => [string, string, Child[]]> = {
    groups() {
      const cards = boundaries.map(([name, provider]) =>
        catalogCard(name, provider, h("i", { class: `studio-boundary-art is-${provider}` }), "boundary"),
      );
      return [
        "Boundaries",
        "Logical and infrastructure scopes",
        [...searchable("Search boundaries", cards, true), h("div", { class: "studio-grid" }, ...cards)],
      ];
    },
    resources() {
      const seen = new Set<string>();
      const cards = resourceList()
        .filter((resource) => !seen.has(resource.name) && seen.add(resource.name))
        .map((resource) => catalogCard(resource.name, "aws", h("img", { src: resource.icon, alt: "" }), "resource"));
      const more = h("p", { class: "studio-empty" }, "The real Studio has the full catalog.");
      return [
        "Resources",
        "Services used in this diagram",
        [...searchable("Search services", cards, false), h("div", { class: "studio-grid" }, ...cards), more],
      ];
    },
    text() {
      const input = h("textarea", {
        class: "studio-textarea",
        rows: "3",
        placeholder: "Type something…",
        "aria-label": "Text content",
      });
      let font = "sans";
      const fonts = h("div", { class: "studio-chips" });
      for (const [label, value] of [
        ["Sans", "sans"],
        ["Serif", "serif"],
        ["Mono", "mono"],
      ] as const) {
        const chip = button("", label, (self) => {
          font = value;
          for (const other of fonts.children) other.setAttribute("aria-pressed", String(other === self));
        });
        chip.setAttribute("aria-pressed", String(value === font));
        fonts.append(chip);
      }
      const add = button("studio-primary", "Add text", () =>
        place(`text is-${font}`, [input.value.trim() || "Hello, diagram"]),
      );
      return ["Text", "Write, then place it on the canvas", [input, fonts, add]];
    },
    note() {
      let style = "paper";
      let colour = noteColours[0]!;
      const types = h("div", { class: "studio-grid" });
      for (const [value, label, description] of noteStyles) {
        const card = button(
          "studio-card studio-note-type",
          [h("i", { class: `studio-note-art is-${value}` }), h("span", {}, label), h("small", {}, description)],
          (self) => {
            style = value;
            for (const other of types.children) other.setAttribute("aria-pressed", String(other === self));
          },
        );
        card.setAttribute("aria-pressed", String(value === style));
        types.append(card);
      }
      const swatches = h("div", { class: "studio-swatches", role: "group", "aria-label": "Colour theme" });
      for (const value of noteColours) {
        const swatch = button("", "", (self) => {
          colour = value;
          for (const other of swatches.children) other.setAttribute("aria-pressed", String(other === self));
        });
        swatch.style.background = value;
        swatch.setAttribute("aria-label", `Colour ${noteColours.indexOf(value) + 1}`);
        swatch.setAttribute("aria-pressed", String(value === colour));
        swatches.append(swatch);
      }
      const add = button("studio-primary", "Place note", () =>
        place(`note is-${style}`, [noteSamples[style]!], colour),
      );
      return ["Choose note style", "Pick a format, then place it", [types, swatches, add]];
    },
    layers() {
      const rows = [
        ...[...artboard.querySelectorAll('g[id^="group-"]')].map((group) =>
          layerRow(group.id, group.querySelector("text")?.textContent?.trim() || "Boundary", "Boundary"),
        ),
        ...resourceList().map((resource) => layerRow(resource.id, resource.detail || resource.name, resource.name)),
        ...[...artboard.querySelectorAll('g[id^="edge-"]')].map((edge) =>
          layerRow(edge.id, edge.querySelector(".edge-label")?.textContent?.trim() || "Connection", "Connection"),
        ),
      ];
      return ["Layers", "Hierarchy and visibility", [...searchable("Search layers", rows, false), ...rows]];
    },
    code() {
      const lines = [...root.closest("[data-hero-journey]")!.querySelectorAll(".ide-code .line")].map(
        (line) => line.textContent ?? "",
      );
      const copy = button("studio-secondary", "Copy", (self) => {
        navigator.clipboard?.writeText(`${lines.join("\n")}\n`).then(
          () => {
            self.textContent = "Copied";
          },
          () => say("Copying is blocked in this browser."),
        );
      });
      const code = h(
        "pre",
        { class: "studio-code-view", tabindex: "0", "aria-label": "Diagram source" },
        ...lines.map((line) => h("span", {}, line || " ")),
      );
      return [
        "Source",
        "Valid edits sync to the canvas",
        [copy, code, h("p", { class: "studio-synced" }, "Valid · Synced to canvas")],
      ];
    },
  };

  function markTool(name: string) {
    for (const tool of tools) {
      const active = tool.dataset.tool === (name || "select");
      tool.classList.toggle("is-active", active);
      tool.setAttribute("aria-pressed", String(active));
    }
  }

  function closeDrawer() {
    // Keep keyboard users on the rail instead of dropping focus to the page.
    if (drawer.contains(document.activeElement))
      tools.find((tool) => tool.dataset.tool === openTool)?.focus({ preventScroll: true });
    openTool = "";
    drawer.hidden = true;
    markTool("");
  }

  function toggleDrawer(name: string) {
    const panel = panels[name];
    if (!panel || openTool === name) return closeDrawer();
    const [title, subtitle, content] = panel();
    openTool = name;
    const close = button("studio-close", "✕", closeDrawer);
    close.setAttribute("aria-label", `Close ${title}`);
    drawer.replaceChildren(
      h("header", {}, h("div", {}, h("strong", {}, title), h("small", {}, subtitle)), close),
      h("div", { class: "studio-drawer-body" }, ...content),
    );
    drawer.setAttribute("aria-label", title);
    drawer.hidden = false;
    markTool(name);
    // Escape is handled on the studio root, and Safari doesn't focus buttons on click, so move focus in.
    close.focus({ preventScroll: true });
  }

  // ---------- Export menu ----------
  function closeMenu() {
    menu.hidden = true;
    exportButton.setAttribute("aria-expanded", "false");
  }

  for (const [extension, label, description] of exportFormats) {
    const content = [
      h("code", {}, `.${extension}`),
      h("span", {}, h("strong", {}, label), h("small", {}, description)),
    ];
    // SVG and source are real files shipped with the site; the rest need the editor.
    const file = extension === "svg" ? root.dataset.svg : extension === "dgm" ? root.dataset.dgm : undefined;
    if (file) {
      const link = h("a", { href: file, download: `factory-iot-telemetry.${extension}` }, ...content);
      link.addEventListener("click", () => {
        closeMenu();
        say(`Downloading the ${label} file.`);
      });
      menu.append(link);
    } else
      menu.append(
        button("", content, () => {
          closeMenu();
          say(`${label} export runs in the real Studio.`, true);
        }),
      );
  }
  menu.prepend(h("p", {}, "Export as"));
  menu.append(h("p", {}, studioAnchor("Open the real Studio ↗")));

  // ---------- Toolbar ----------
  const actions: Record<string, (self: HTMLButtonElement) => void> = {
    export(self) {
      menu.hidden = !menu.hidden;
      self.setAttribute("aria-expanded", String(!menu.hidden));
    },
    autofix() {
      fit();
      // Replay the draw-in, as if the layout had just been routed again.
      for (const animation of artboard.querySelector("svg")?.getAnimations({ subtree: true }) ?? []) {
        animation.currentTime = 0;
        animation.play();
      }
      say("Layout tidied.");
    },
    snap(self) {
      const on = self.getAttribute("aria-pressed") !== "true";
      self.setAttribute("aria-pressed", String(on));
      say(on ? "Snap to grid on." : "Snap to grid off.");
    },
    theme(self) {
      const dark = root.dataset.studioTheme !== "dark";
      root.dataset.studioTheme = dark ? "dark" : "light";
      self.setAttribute("aria-pressed", String(dark));
    },
    "zoom-in": () => {
      userZoomed = true;
      setZoom(zoom + 0.25);
    },
    "zoom-out": () => {
      userZoomed = true;
      setZoom(zoom - 0.25);
    },
    "zoom-fit": fit,
    move(self) {
      moveMode = self.getAttribute("aria-pressed") !== "true";
      self.setAttribute("aria-pressed", String(moveMode));
      applyView();
    },
    tab: () => say("Tabs switch diagrams in the real Studio.", true),
    "new-tab": () => say("New diagrams start in the real Studio.", true),
  };

  root.addEventListener("click", (event) => {
    const control = (event.target as Element).closest<HTMLButtonElement>("button[data-tool], button[data-act]");
    if (control?.dataset.act !== "export" && !menu.contains(event.target as Node)) closeMenu();
    if (control?.dataset.tool) toggleDrawer(control.dataset.tool);
    else if (control?.dataset.act) actions[control.dataset.act]?.(control);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!root.contains(event.target as Node)) closeMenu();
  });
  root.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!menu.hidden) {
      closeMenu();
      exportButton.focus({ preventScroll: true });
    } else closeDrawer();
  });

  fit();
  return {
    reset() {
      closeDrawer();
      closeMenu();
      fit();
      hidden.clear();
      placed = 0;
      for (const item of artboard.querySelectorAll(".studio-item")) item.remove();
      for (const element of artboard.querySelectorAll(".is-off, .is-picked"))
        element.classList.remove("is-off", "is-picked");
      snapButton.setAttribute("aria-pressed", "true");
      root.querySelector('[data-act="theme"]')?.setAttribute("aria-pressed", "false");
      delete root.dataset.studioTheme;
      toast.classList.remove("is-shown");
    },
  };
}
