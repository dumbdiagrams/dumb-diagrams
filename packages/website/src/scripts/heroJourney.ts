const journeys = document.querySelectorAll<HTMLElement>("[data-hero-journey]");

journeys.forEach((journey) => {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const tabs = [...journey.querySelectorAll<HTMLButtonElement>("[data-stage-tab]")];
  const fills = tabs.map((tab) => tab.querySelector<HTMLElement>(".journey-stage-progress"));
  const panels = [...journey.querySelectorAll<HTMLElement>("[data-stage-panel]")];
  const next = journey.querySelector<HTMLButtonElement>("[data-next-step]");
  const nextStepNumber = journey.querySelector<HTMLElement>("[data-next-step-number]");
  const nextLabel = journey.querySelector<HTMLElement>("[data-next-label]");
  const status = journey.querySelector<HTMLElement>("[data-journey-status]");
  const terminal = journey.querySelector<HTMLElement>("[data-terminal]");
  const prompt = journey.querySelector<HTMLElement>("[data-editor-prompt]");
  if (!next || !nextStepNumber || !nextLabel || !status || !terminal || !prompt) return;
  const nextButton = next;
  const nextStepNumberElement = nextStepNumber;
  const nextLabelElement = nextLabel;
  const statusElement = status;
  const promptElement = prompt;

  const fullPrompt = promptElement.textContent?.replace(/\s*$/, "") || "";
  let current = 0;
  let promptDone = reduced.matches;
  let typingFrame = 0;
  let promptStarted = false;
  // The journey plays 1 -> 2 -> 3 once on its own, then waits. Any manual choice ends the autoplay.
  // Step 1 holds only briefly after the terminal finishes typing; step 2 likewise after the prompt.
  const terminalHold = 1400;
  const stepDurations = [terminalHold, 1600];
  let autoTimer = 0;
  let autoplay = !reduced.matches;
  let visible = !("IntersectionObserver" in window);

  const messages = [
    "Create a project, then open it with your coding agent to draft a .dgm file.",
    "Describe your architecture in your favourite code editor with an integrated LLM.",
    "Studio picks up the file and keeps it in live sync. Move, route and export, then commit.",
  ];

  // Moves one stage's progress bar to `value` (0-1), optionally easing there over `ms`.
  function fill(index: number, value: number, ms = 0, easing = "linear") {
    const bar = fills[index];
    if (!bar) return;
    bar.style.transition = ms && !reduced.matches ? `transform ${ms}ms ${easing}` : "none";
    bar.style.transform = `scaleX(${value})`;
  }

  // While a stage plays on its own its bar creeps forward; once the stage settles it runs out to the end.
  function startStageProgress() {
    if (!autoplay || current >= 2) {
      fill(current, 1, 320, "ease-out");
      return;
    }
    fill(current, 0);
    void fills[current]?.offsetWidth;
    fill(current, 0.82, 9000, "cubic-bezier(.2, .7, .3, 1)");
  }

  function updateControls() {
    tabs.forEach((tab, index) => {
      const active = index === current;
      tab.setAttribute("aria-selected", String(active));
      tab.toggleAttribute("data-done", index < current);
      if (index !== current) fill(index, index < current ? 1 : 0);
      tab.id = `journey-stage-tab-${index}`;
    });
    if (current === 0) {
      nextStepNumberElement.textContent = "Next";
      nextLabelElement.textContent = "Open project with agent";
      statusElement.textContent = messages[0];
    } else if (current === 1) {
      nextStepNumberElement.textContent = "Next";
      nextLabelElement.textContent = "Open the file in Studio";
      statusElement.textContent = messages[1];
    } else {
      nextStepNumberElement.textContent = "Again";
      nextLabelElement.textContent = "Watch again";
      statusElement.textContent = messages[2];
    }
  }

  // Drops the window left underneath once the next one fully covers it.
  function settlePanels() {
    panels.forEach((panel, index) => {
      panel.removeAttribute("data-entering");
      panel.removeAttribute("data-leaving");
      if (index !== current) panel.removeAttribute("data-active");
    });
  }

  // Fades the current panel in over the previous one, which keeps its finished state until covered.
  function showPanel(previous: number) {
    settlePanels();
    panels.forEach((panel, index) => {
      panel.setAttribute("aria-hidden", String(index !== current));
      panel.inert = index !== current;
    });
    const incoming = panels[current];
    if (!reduced.matches) {
      panels[previous].setAttribute("data-active", "");
      panels[previous].setAttribute("data-leaving", "");
      // Restart the entrance animations if this panel was only just left.
      incoming.removeAttribute("data-active");
      void incoming.offsetWidth;
      incoming.setAttribute("data-entering", "");
    }
    incoming.setAttribute("data-active", "");
  }

  function finishPrompt() {
    if (promptDone) return;
    promptDone = true;
    promptElement.textContent = fullPrompt;
    promptElement.scrollTop = promptElement.scrollHeight;
    updateControls();
    journey.dispatchEvent(new CustomEvent("hero-journey:prompt-complete", { bubbles: true }));
    if (current === 1) scheduleAdvance();
  }

  function typePrompt() {
    if (promptStarted || promptDone) return;
    promptStarted = true;
    if (reduced.matches) {
      finishPrompt();
      return;
    }
    const started = performance.now();
    const duration = Math.min(4200, Math.max(2000, fullPrompt.length * 1.45));
    const frame = (now: number) => {
      const progress = Math.min(1, (now - started) / duration);
      promptElement.textContent = fullPrompt.slice(0, Math.floor(fullPrompt.length * progress));
      promptElement.scrollTop = promptElement.scrollHeight;
      if (progress >= 1) finishPrompt();
      else typingFrame = requestAnimationFrame(frame);
    };
    typingFrame = requestAnimationFrame(frame);
  }

  // The clickable Studio preview is only downloaded once someone reaches that stage.
  let studioMock: Promise<{ reset(): void } | undefined> | undefined;
  function mountStudio() {
    const studio = journey.querySelector<HTMLElement>(".studio-window");
    if (!studio) return;
    studioMock ??= import("./studioMock")
      .then(({ mountStudioMock }) => mountStudioMock(studio))
      .catch(() => {
        studioMock = undefined;
        return undefined;
      });
  }

  function stopAutoplay() {
    autoplay = false;
    window.clearTimeout(autoTimer);
    journey.classList.remove("is-timing");
    fill(current, 1, 320, "ease-out");
  }

  // Returns true while the active panel still has a finite animation running; re-schedules once they all settle.
  function waitForPanelAnimations() {
    const panel = panels[current];
    if (!panel || typeof panel.getAnimations !== "function") return false;
    const running = panel
      .getAnimations({ subtree: true })
      .filter(
        (animation) =>
          animation.playState === "running" &&
          animation.effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY,
      );
    if (running.length === 0) return false;
    const stage = current;
    Promise.allSettled(running.map((animation) => animation.finished)).then(() => {
      if (current === stage) scheduleAdvance();
    });
    return true;
  }

  function scheduleAdvance() {
    window.clearTimeout(autoTimer);
    journey.classList.remove("is-timing");
    if (!autoplay || !visible || current >= 2) return;
    // Do not start the step-1 clock until the terminal run has finished.
    if (current === 0 && terminal && terminal.dataset.terminalComplete !== "true") return;
    // Same for step 2: the clock starts once the prompt has finished typing.
    if (current === 1 && !promptDone) return;
    // ...and once the editor's own reveal (the .dgm lines fading in) has finished too, so the bar never runs mid-generation.
    if (current === 1 && waitForPanelAnimations()) return;
    const duration = stepDurations[current];
    journey.classList.add("is-timing");
    fill(current, 1, duration);
    autoTimer = window.setTimeout(() => setStage(current + 1, true), duration);
  }

  function setStage(stage: number, auto = false) {
    if (!auto) stopAutoplay();
    const target = Math.max(0, Math.min(2, stage));
    const previous = current;
    current = target;
    if (current !== previous) showPanel(previous);
    if (current === 1) typePrompt();
    if (current === 2) mountStudio();
    updateControls();
    if (auto || current !== previous) startStageProgress();
    scheduleAdvance();
  }

  terminal.addEventListener("terminal:complete", () => {
    if (current === 0) scheduleAdvance();
  });

  journey.classList.add("is-enhanced");
  panels.forEach((panel) => {
    panel.addEventListener("animationend", (event) => {
      if (event.target === panel && event.animationName === "journey-panel-in") settlePanels();
    });
  });
  // Swap the static preview for the inline SVG so Studio can draw it in: edges trace, icons and step badges pop.
  const staticDiagram = journey.querySelector<HTMLImageElement>("img[data-studio-diagram]");
  if (staticDiagram) {
    fetch(staticDiagram.src)
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error("diagram unavailable"))))
      .then((source) => {
        let drawIndex = 0;
        const markup = source
          .replace(
            /<svg\b([^>]*?)\swidth="\d+"\s+height="\d+"/,
            '<svg$1 class="studio-diagram" role="img" aria-label="Rendered AWS image thumbnail pipeline diagram" preserveAspectRatio="xMidYMid meet"',
          )
          .replace(
            /(<g id="edge-[^"]*" class="edge[^"]*">\s*)<path /g,
            (_m, g) => `${g}<path pathLength="1" style="--i:${drawIndex++}" `,
          )
          .replace(
            /<(image|circle class="edge-badge-circle"|text class="edge-badge-text")/g,
            (_m, t) => `<${t} style="--p:${drawIndex++ % 9}"`,
          );
        const holder = document.createElement("div");
        holder.innerHTML = markup;
        const svg = holder.querySelector("svg");
        if (svg && staticDiagram.isConnected) staticDiagram.replaceWith(svg);
      })
      .catch(() => undefined);
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => setStage(index));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const position = tabs.indexOf(tab);
      const target =
        event.key === "Home"
          ? tabs[0]
          : event.key === "End"
            ? tabs.at(-1)
            : event.key === "ArrowRight"
              ? tabs[(position + 1) % tabs.length]
              : tabs[(position - 1 + tabs.length) % tabs.length];
      target?.focus();
      target?.click();
    });
  });
  nextButton.addEventListener("click", () => {
    if (current < 2) setStage(current + 1);
    else {
      cancelAnimationFrame(typingFrame);
      promptStarted = false;
      promptDone = reduced.matches;
      promptElement.textContent = fullPrompt;
      autoplay = !reduced.matches;
      studioMock?.then((mock) => mock?.reset());
      // Clears the finished flag first, so step 1 waits for the new run before advancing.
      terminal.dispatchEvent(new CustomEvent("terminal:restart"));
      setStage(0, true);
    }
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) scheduleAdvance();
        else window.clearTimeout(autoTimer);
      },
      { threshold: 0.4 },
    ).observe(journey);
  }
  reduced.addEventListener("change", () => {
    if (reduced.matches) {
      stopAutoplay();
      cancelAnimationFrame(typingFrame);
      finishPrompt();
      settlePanels();
      updateControls();
    }
  });

  updateControls();
  startStageProgress();
  scheduleAdvance();
});
