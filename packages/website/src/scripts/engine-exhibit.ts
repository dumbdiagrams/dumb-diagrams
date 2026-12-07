// Played routing sequence for the homepage engine exhibit. Loaded only as the exhibit nears the viewport.
export function setupEngineExhibit(exhibit: HTMLElement, reduced: MediaQueryList) {
  const board = exhibit;
  const candidates = [...board.querySelectorAll<SVGGElement>("[data-candidate]")];
  const rows = [...board.querySelectorAll<HTMLElement>("[data-row]")];
  const obstacle = board.querySelector<SVGGElement>(".ex-node--obstacle")!;
  const replay = board.querySelector<HTMLButtonElement>("[data-exhibit-replay]")!;
  const ease = "cubic-bezier(.65, 0, .35, 1)";
  const out = "cubic-bezier(.16, 1, .3, 1)";
  let timers: number[] = [];
  let running: Animation[] = [];
  const at = (ms: number, run: () => void) => timers.push(window.setTimeout(run, ms));
  // SVG transform attribute -> CSS transform, so WAAPI can scale badges in place.
  const place = (element: Element, scale: number) => {
    const [x, y] = (element.getAttribute("transform")!.match(/-?[\d.]+/g) ?? ["0", "0"]).map(Number);
    return `translate(${x}px, ${y}px) scale(${scale})`;
  };

  function count(score: HTMLElement) {
    const target = Number(score.dataset.score);
    const text = score.firstChild!;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 700);
      text.textContent = Math.round(target * (1 - (1 - t) ** 3)).toLocaleString("en-US");
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function draw(index: number, duration: number) {
    const group = candidates[index];
    const path = group.querySelector(".ex-path")!;
    group.classList.add("is-on");
    running.push(path.animate({ strokeDashoffset: [1, 0] }, { duration, easing: ease, fill: "forwards" }));
    group
      .querySelectorAll(".ex-badge")
      .forEach((badge) =>
        running.push(
          badge.animate(
            { opacity: [0, 1], transform: [place(badge, 0.3), place(badge, 1)] },
            { duration: 420, delay: duration * 0.35, easing: out, fill: "both" },
          ),
        ),
      );
    group
      .querySelectorAll(".ex-hit")
      .forEach((hit) =>
        running.push(
          hit.animate(
            { opacity: [0, 1], transform: [place(hit, 0.2), place(hit, 1)] },
            { duration: 380, delay: duration * 0.55, easing: "cubic-bezier(.3, 1.6, .5, 1)", fill: "both" },
          ),
        ),
      );
    at(duration, () => group.classList.add("is-drawn"));
  }

  function showRow(index: number) {
    const row = rows[index];
    row.classList.add("is-on");
    running.push(
      row.animate({ opacity: [0, 1], transform: ["translateY(8px)", "none"] }, { duration: 520, easing: out }),
    );
    const score = row.querySelector<HTMLElement>("[data-score]");
    if (score) count(score);
  }

  function reset() {
    timers.forEach(clearTimeout);
    running.forEach((animation) => animation.cancel());
    timers = [];
    running = [];
    candidates.forEach((group) => group.classList.remove("is-on", "is-drawn", "is-faded"));
    rows.forEach((row) => row.classList.remove("is-on", "is-faded", "is-final"));
    obstacle.classList.remove("is-hit");
    replay.hidden = true;
  }

  function play() {
    reset();
    at(250, () => draw(0, 1100));
    at(1050, () => obstacle.classList.add("is-hit"));
    at(1250, () => showRow(0));
    at(2150, () => {
      candidates[0].classList.add("is-faded");
      draw(1, 750);
    });
    at(2700, () => showRow(1));
    at(3700, () => {
      candidates[1].classList.add("is-faded");
      draw(2, 1300);
    });
    at(4600, () => showRow(2));
    at(5300, () => {
      rows[0].classList.add("is-faded");
      rows[1].classList.add("is-faded");
      rows[2].classList.add("is-final");
      replay.hidden = false;
    });
  }

  function finish() {
    reset();
    candidates.forEach((group) => group.classList.add("is-on", "is-drawn"));
    rows.forEach((row) => row.classList.add("is-on"));
    rows[2].classList.add("is-final");
    obstacle.classList.add("is-hit");
    board.querySelectorAll<SVGPathElement>(".ex-path").forEach((path) => (path.style.strokeDashoffset = "0"));
  }

  board.dataset.armed = "";
  replay.addEventListener("click", () => {
    board
      .querySelectorAll<SVGPathElement>(".ex-path")
      .forEach((path) => path.style.removeProperty("stroke-dashoffset"));
    play();
  });
  reduced.addEventListener("change", () => {
    if (reduced.matches) {
      finish();
      delete board.dataset.armed;
    }
  });
  new IntersectionObserver(
    (entries, observer) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      play();
    },
    { threshold: 0.45 },
  ).observe(board);
}
