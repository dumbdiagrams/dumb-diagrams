const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

document.querySelectorAll<HTMLDetailsElement>(".faq-list details").forEach((details) => {
  const summary = details.querySelector("summary")!;
  const answer = details.querySelector("p")!;
  let expanded = details.open;
  let unfolding: Animation | undefined;
  let fading: Animation | undefined;

  function cancel() {
    if (unfolding) {
      unfolding.onfinish = null;
      unfolding.cancel();
    }
    fading?.cancel();
    unfolding = fading = undefined;
  }

  function finish() {
    details.open = expanded;
    cancel();
    details.style.removeProperty("height");
    details.style.removeProperty("overflow");
    delete details.dataset.faqExpanded;
  }

  summary.addEventListener("click", (event) => {
    // Leave the native disclosure behavior intact without animation support.
    if (typeof details.animate !== "function") return;
    event.preventDefault();
    expanded = unfolding ? !expanded : !details.open;
    if (reduced.matches) {
      finish();
      return;
    }

    // Capture the current frame so repeated clicks reverse without jumping.
    const height = details.getBoundingClientRect().height;
    const opacity = details.open ? getComputedStyle(answer).opacity : "0";
    cancel();
    details.style.removeProperty("height");
    details.open = true;
    details.dataset.faqExpanded = String(expanded);
    const border = details.offsetHeight - details.clientHeight;
    const target = expanded ? details.getBoundingClientRect().height : summary.getBoundingClientRect().height + border;
    details.style.height = `${height}px`;
    details.style.overflow = "hidden";
    const timing = { duration: expanded ? 380 : 280, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "both" as const };
    unfolding = details.animate({ height: [`${height}px`, `${target}px`] }, timing);
    fading = answer.animate({ opacity: [opacity, expanded ? "1" : "0"] }, timing);
    unfolding.onfinish = finish;
  });

  summary.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!event.repeat) summary.click();
  });

  reduced.addEventListener("change", () => {
    if (reduced.matches && unfolding) finish();
  });
});

const terminal = document.querySelector<HTMLElement>("[data-terminal]");
if (terminal) {
  const terminalElement = terminal;
  const command = terminal.querySelector<HTMLElement>("[data-terminal-command]")!;
  const fullCommand = command.textContent || "";
  const rows = [...terminal.querySelectorAll<HTMLElement>("[data-terminal-row]")];
  const viewport = terminal.querySelector<HTMLElement>("[data-terminal-viewport]")!;
  const pause = terminal.querySelector<HTMLButtonElement>("[data-terminal-pause]")!;
  const replay = terminal.querySelector<HTMLButtonElement>("[data-terminal-replay]")!;
  const controls = terminal.querySelector<HTMLElement>(".terminal-controls")!;
  const duration = Math.max(...rows.map((row) => Number(row.dataset.at))) + 150;
  let frame = 0;
  let elapsed = 0;
  let previousTime: number | null = null;
  let running = false;
  let userPaused = false;
  let inView = !("IntersectionObserver" in window);
  // Hold the first frame until the page has loaded and gone idle, so hydration never lands mid-typing.
  let ready = document.readyState === "complete";

  function stopFrame() {
    cancelAnimationFrame(frame);
    frame = 0;
    previousTime = null;
  }
  function finish(showBeginning = false, announce = false) {
    stopFrame();
    running = false;
    command.textContent = fullCommand;
    rows.forEach((row) => {
      row.hidden = false;
    });
    terminalElement.dataset.terminalComplete = "true";
    pause.style.visibility = "hidden";
    viewport.scrollTop = showBeginning ? 0 : viewport.scrollHeight;
    if (announce) terminalElement.dispatchEvent(new CustomEvent("terminal:complete", { bubbles: true }));
  }
  function tick(time: number) {
    if (!running || userPaused || document.hidden) return;
    // A long frame must not fast-forward the script into a burst of rows.
    if (previousTime !== null) elapsed += Math.min(time - previousTime, 50);
    previousTime = time;
    const nextCommand = fullCommand.slice(0, Math.floor(Math.min(1, elapsed / 700) * fullCommand.length));
    if (command.textContent !== nextCommand) command.textContent = nextCommand;
    let revealed = false;
    rows.forEach((row) => {
      if (row.hidden && elapsed >= Number(row.dataset.at)) {
        row.hidden = false;
        revealed = true;
      }
    });
    if (revealed) viewport.scrollTop = viewport.scrollHeight;
    if (elapsed >= duration) finish(false, true);
    else frame = requestAnimationFrame(tick);
  }
  function syncPlayback() {
    stopFrame();
    pause.textContent = userPaused ? "Resume" : "Pause";
    pause.setAttribute("aria-label", `${userPaused ? "Resume" : "Pause"} terminal animation`);
    if (running && !userPaused && !document.hidden && inView && ready) frame = requestAnimationFrame(tick);
  }
  function play() {
    finish(true);
    delete terminalElement.dataset.terminalComplete;
    if (reduced.matches) return;
    elapsed = 0;
    running = true;
    userPaused = false;
    command.textContent = "";
    rows.forEach((row) => {
      row.hidden = true;
    });
    pause.style.removeProperty("visibility");
    syncPlayback();
  }
  function preferenceChanged() {
    controls.hidden = reduced.matches;
    if (reduced.matches) finish(true, true);
    else play();
  }
  function pauseForReading() {
    if (running) {
      userPaused = true;
      syncPlayback();
    }
  }
  pause.addEventListener("click", () => {
    userPaused = !userPaused;
    syncPlayback();
  });
  replay.addEventListener("click", play);
  // The hero journey's "Watch again" restarts the run along with the other stages.
  terminalElement.addEventListener("terminal:restart", play);
  viewport.addEventListener("wheel", pauseForReading, { passive: true });
  viewport.addEventListener("touchstart", pauseForReading, { passive: true });
  viewport.addEventListener("keydown", (event) => {
    if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(event.key)) pauseForReading();
  });
  document.addEventListener("visibilitychange", syncPlayback);
  reduced.addEventListener("change", preferenceChanged);
  preferenceChanged();
  if (!ready) {
    const go = () => {
      ready = true;
      syncPlayback();
    };
    window.addEventListener(
      "load",
      () => ("requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 600 }) : setTimeout(go, 100)),
      { once: true },
    );
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        syncPlayback();
      },
      { threshold: 0.2 },
    ).observe(terminal);
  }
}

// Border accents run once in view; hover/focus can replay a border sweep, but nothing
// loops while the page idles. Scroll entrances live in reveal.ts.
if ("IntersectionObserver" in window) {
  const borders = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        borders.unobserve(entry.target);
        if (!reduced.matches) entry.target.setAttribute("data-tracing", "");
      });
    },
    { threshold: 0.65 },
  );
  document.querySelectorAll<HTMLElement>("[data-trace]").forEach((element) => {
    borders.observe(element);
    element.addEventListener("animationend", (event) => {
      if (event.animationName === "border-trace") element.removeAttribute("data-tracing");
    });
  });
  reduced.addEventListener("change", () => {
    if (reduced.matches)
      document.querySelectorAll("[data-tracing]").forEach((element) => element.removeAttribute("data-tracing"));
  });
}
