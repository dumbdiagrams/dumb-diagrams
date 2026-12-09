import { expect, test, type Page } from "@playwright/test";

import { openSourceDrawer, waitForStudioReady } from "./support/helpers";

const SOURCE = `dgm 1
diagram fleet {
  grammar aws
  flow lr
  cloud-agnostic.client sensors "Factory sensor fleet"
  aws.cloud cloud "AWS Cloud" {
    aws.aws-iot-core iot
    aws.aws-lambda normalize "Normalize readings"
    aws.timestream store
  }
  cloud-agnostic.client dashboard "Operations dashboard"
  sensors -> iot { id e1 label "sensor readings" }
  iot -> normalize { id e2 label "route readings" }
  normalize -> store { id e3 label "time-series" }
  store -> dashboard { id e4 label "read telemetry" }
}
view default {
  place sensors { x 40 y 120 pin manual }
  place cloud { x 240 y 40 w 640 h 260 pin manual }
  place iot { x 300 y 120 pin manual }
  place normalize { x 500 y 120 pin manual }
  place store { x 720 y 120 pin manual }
  place dashboard { x 980 y 120 pin manual }
}
`;

const RESOURCES = ["sensors", "iot", "normalize", "store", "dashboard"];

async function openFleet(page: Page) {
  await page.goto("/");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "fleet.dgm", mimeType: "text/plain", buffer: Buffer.from(SOURCE) });
  await waitForStudioReady(page);
  await expect(page.locator('[data-entity-kind="resource"]')).toHaveCount(RESOURCES.length);
}

async function selectAll(page: Page) {
  await page.keyboard.press("ControlOrMeta+a");
  const panel = page.getByRole("dialog", { name: "10 selected", exact: true });
  await expect(panel).toBeVisible();
  return panel;
}

const iconPositions = (page: Page) =>
  page.evaluate(
    (ids) =>
      ids.map((id) => {
        const icon = document.querySelector(`svg g#res-${id} :is(image, use)`)!;
        const box = icon.getBoundingClientRect();
        return `${id}:${Math.round(box.x)},${Math.round(box.y)}`;
      }),
    RESOURCES,
  );

const serviceLabels = (page: Page) => page.locator('svg g[id^="res-"] text[font-weight="500"]');
const undo = (page: Page) => page.getByRole("button", { name: "Undo", exact: true }).click();

test("selecting everything shows one panel of shared settings and nothing about a single item", async ({ page }) => {
  await openFleet(page);
  const panel = await selectAll(page);

  await expect(panel).toContainText("5 services · 1 boundary · 4 connectors");
  await expect(page.locator(".floating-panel.inspector-sheet, .floating-panel.edge-sheet")).toHaveCount(1);
  await expect(page.getByRole("dialog", { name: "Connector", exact: true })).toHaveCount(0);
  await expect(panel.locator("input, textarea")).toHaveCount(0);
  await expect(panel.getByRole("group", { name: "Align selection", exact: true })).toBeVisible();
  const horizontal = panel.getByRole("group", { name: "Horizontal", exact: true });
  const vertical = panel.getByRole("group", { name: "Vertical", exact: true });
  const distribute = panel.getByRole("group", { name: "Distribute", exact: true });
  const alignLeft = horizontal.getByRole("button", { name: "Align left", exact: true });
  const alignRight = horizontal.getByRole("button", { name: "Align right", exact: true });
  const alignMiddle = vertical.getByRole("button", { name: "Align middle", exact: true });
  const alignBottom = vertical.getByRole("button", { name: "Align bottom", exact: true });
  const distributeH = distribute.getByRole("button", { name: "Distribute horizontally", exact: true });
  const distributeV = distribute.getByRole("button", { name: "Distribute vertically", exact: true });
  await expect(alignLeft).toBeVisible();
  await expect(alignRight).toBeVisible();
  await expect(vertical.getByRole("button", { name: "Align top", exact: true })).toBeVisible();
  await expect(distributeH).toBeVisible();
  await expect(distributeV).toBeVisible();
  // Custom hover tooltips stay inside the right drawer without clipping at either edge.
  const panelBox = await panel.boundingBox();
  expect(panelBox).not.toBeNull();
  for (const button of [alignLeft, alignRight, alignMiddle, alignBottom, distributeH, distributeV]) {
    const tipId = await button.getAttribute("aria-describedby");
    expect(tipId).toBeTruthy();
    const tip = page.locator(`[id="${tipId}"]`);
    await button.hover();
    await expect(tip).toBeVisible();
    const tipBox = await tip.boundingBox();
    expect(tipBox).not.toBeNull();
    expect(tipBox!.x).toBeGreaterThanOrEqual(panelBox!.x);
    expect(tipBox!.x + tipBox!.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width);
  }
  // Every kind is listed without scrolling; only the first is unfolded.
  for (const name of ["Services · 5", "Boundaries · 1", "Connectors · 4"])
    await expect(panel.getByText(name, { exact: true })).toBeInViewport();
  await expect(panel.getByRole("region", { name: "Services", exact: true })).toBeVisible();
  await expect(panel.getByRole("region", { name: "Connectors", exact: true })).toBeHidden();
  await expect(panel.getByText(/^Notes/)).toHaveCount(0);
});

test("hides every main label and moves every label above its icon, each as one undo step", async ({ page }) => {
  await openFleet(page);
  const icons = await iconPositions(page);
  const labelCount = await serviceLabels(page).count();
  expect(labelCount).toBeGreaterThanOrEqual(RESOURCES.length);
  const panel = await selectAll(page);
  const services = panel.getByRole("region", { name: "Services", exact: true });

  const visibility = services.getByRole("group", { name: "Main labels" });
  await visibility.getByRole("button", { name: "Hide all" }).click();
  await expect(serviceLabels(page)).toHaveCount(0);
  await expect(visibility.getByRole("button", { name: "Hide all" })).toHaveAttribute("aria-pressed", "true");
  expect(await iconPositions(page)).toEqual(icons);
  await undo(page);
  await expect(serviceLabels(page)).toHaveCount(labelCount);

  const position = (await selectAll(page))
    .getByRole("region", { name: "Services", exact: true })
    .getByRole("group", { name: "Label position" });
  await position.getByRole("button", { name: "Above", exact: true }).click();
  await expect(position.getByRole("button", { name: "Above", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => iconPositions(page)).toEqual(icons);
  const source = await openSourceDrawer(page);
  await expect.poll(async () => (await source.locator(".cm-content").innerText()).match(/position top/g)?.length).toBe(
    RESOURCES.length,
  );
  await undo(page);
  await expect(source.locator(".cm-content")).not.toContainText("position top");
});

test("changes every connector together and says when values are mixed", async ({ page }) => {
  await openFleet(page);
  const panel = await selectAll(page);
  await panel.getByText("Connectors · 4", { exact: true }).click();
  const connectors = panel.getByRole("region", { name: "Connectors", exact: true });
  const line = connectors.getByRole("group", { name: "Line" });
  const dashed = page.locator('svg g[id^="edge-"] [stroke-dasharray]');
  const dashedBefore = await dashed.count();

  await line.getByRole("button", { name: "Dashed" }).click();
  await expect(line.getByRole("button", { name: "Dashed" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => dashed.count()).toBeGreaterThanOrEqual(dashedBefore + 4);
  await undo(page);
  await expect.poll(() => dashed.count()).toBe(dashedBefore);

  // Two resources of which one hides its name: neither choice is pressed.
  await page.keyboard.press("Escape");
  await page.locator('[data-entity-kind="resource"][data-entity-id="iot"]').click();
  await page.getByRole("button", { name: "Hide main label" }).click();
  await page.locator('[data-entity-kind="resource"][data-entity-id="store"]').click({ modifiers: ["Shift"] });
  const pair = page.getByRole("dialog", { name: "2 selected", exact: true });
  const mainLabels = pair.getByRole("group", { name: "Main labels" });
  await expect(pair).toContainText("Mixed");
  await expect(mainLabels.locator('[aria-pressed="true"]')).toHaveCount(0);
  await mainLabels.getByRole("button", { name: "Show all" }).click();
  await expect(mainLabels.getByRole("button", { name: "Show all" })).toHaveAttribute("aria-pressed", "true");
  await expect(pair).not.toContainText("Mixed");
});

test("keeps a single item's panel for a single item and commits a pending edit when more are added", async ({
  page,
}) => {
  await openFleet(page);
  await page.locator('[data-entity-kind="resource"][data-entity-id="normalize"]').click();
  await page.locator("#inspector-label").fill("Clean readings");
  await page.locator('[data-entity-kind="resource"][data-entity-id="store"]').click({ modifiers: ["Shift"] });

  await expect(page.getByRole("dialog", { name: "2 selected", exact: true })).toBeVisible();
  await expect(page.locator("svg g#res-normalize")).toContainText("Clean readings");

  await page.keyboard.press("Escape");
  await page.locator('[data-edge-label="e1"], [data-entity-kind="edge"]').first().click({ force: true });
  await expect(page.getByRole("dialog", { name: "Connector", exact: true })).toBeVisible();
});

test("offers object alignment, distribution, and grid alignment commands in the command palette", async ({ page }) => {
  await openFleet(page);
  await selectAll(page);
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  const search = palette.getByRole("searchbox", { name: "Search commands" });
  await search.fill("align");
  await expect(palette.getByRole("option", { name: /Align selection to grid/ })).toBeVisible();
  await expect(palette.getByRole("option", { name: /Align center/ })).toBeVisible();
  await expect(palette.getByRole("option", { name: /Align middle/ })).toBeVisible();
  await search.fill("distribute");
  await expect(palette.getByRole("option", { name: /Distribute horizontally/ })).toBeVisible();
  await expect(palette.getByRole("option", { name: /Distribute vertically/ })).toBeVisible();
});

test("arrow keys move the whole selection exactly one step, with snap off too", async ({ page }) => {
  await openFleet(page);
  await page.getByRole("button", { name: "Snap to grid", exact: true }).click();
  const before = await iconPositions(page);
  await selectAll(page);
  await page.keyboard.press("Shift+ArrowDown");
  await expect.poll(async () => (await iconPositions(page)).join()).not.toBe(before.join());
  const parse = (positions: string[]) => positions.map((entry) => entry.split(":")[1]!.split(",").map(Number));
  const start = parse(before);
  const moved = parse(await iconPositions(page)).map(([x, y], index) => [x! - start[index]![0]!, y! - start[index]![1]!]);
  const [stepX, stepY] = moved[0]!;
  expect(stepX).toBe(0);
  expect(stepY).toBeGreaterThan(0);
  // Resources inside the selected boundary travel with it, not twice as far.
  for (const delta of moved) {
    expect(Math.abs(delta[0]!)).toBeLessThanOrEqual(1);
    expect(Math.abs(delta[1]! - stepY!)).toBeLessThanOrEqual(1);
  }
});

const resource = (page: Page, id: string) => page.locator(`[data-entity-kind="resource"][data-entity-id="${id}"]`);
const allIcons = (page: Page) =>
  page
    .locator('[data-entity-kind="resource"]')
    .evaluateAll((hits) => hits.map((hit) => `${Math.round(+hit.getAttribute("x")!)},${Math.round(+hit.getAttribute("y")!)}`));

test("dragging a selection keeps all of it selected; a click without dragging picks one", async ({ page }) => {
  await openFleet(page);
  await resource(page, "sensors").click();
  await resource(page, "dashboard").click({ modifiers: ["Shift"] });
  const pair = page.getByRole("dialog", { name: "2 selected", exact: true });
  await expect(pair).toBeVisible();
  const before = await allIcons(page);

  const box = (await resource(page, "sensors").boundingBox())!;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x, center.y + 120, { steps: 6 });
  await page.mouse.up();

  await expect.poll(async () => (await allIcons(page)).filter((icon, index) => icon !== before[index]).length).toBe(2);
  await expect(pair).toBeVisible();

  await resource(page, "sensors").click();
  await expect(pair).toHaveCount(0);
  await expect(page.locator('[data-entity-kind][aria-selected="true"]')).toHaveCount(1);
});

test("copies of automatically placed items stay apart and duplicates stay in their boundary", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "auto.dgm",
    mimeType: "text/plain",
    buffer: Buffer.from(SOURCE.slice(0, SOURCE.indexOf("view default"))),
  });
  await waitForStudioReady(page);
  await expect(page.locator('[data-entity-kind="resource"]')).toHaveCount(RESOURCES.length);
  await resource(page, "iot").click();
  await resource(page, "normalize").click({ modifiers: ["Shift"] });

  await page.keyboard.press("ControlOrMeta+d");
  await expect(page.locator('[data-entity-kind="resource"]')).toHaveCount(7);
  await expect(page.locator('[data-entity-kind="group"]')).toHaveCount(1);
  expect(new Set(await allIcons(page)).size).toBe(7);

  await page.keyboard.press("ControlOrMeta+c");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.locator('[data-entity-kind="resource"]')).toHaveCount(9);
  expect(new Set(await allIcons(page)).size).toBe(9);
});

test("says when a selected boundary's contents are not selected and can include them", async ({ page }) => {
  await openFleet(page);
  await resource(page, "sensors").click();
  const cloud = page.locator('[data-entity-kind="group"][data-entity-id="cloud"]');
  const bounds = (await cloud.boundingBox())!;
  await cloud.click({ modifiers: ["Shift"], position: { x: bounds.width - 40, y: bounds.height - 20 } });
  const pair = page.getByRole("dialog", { name: "2 selected", exact: true });
  await expect(pair).toContainText("3 items inside the selected boundaries are not selected.");
  await expect(pair.getByText("Services · 1", { exact: true })).toBeVisible();

  await pair.getByRole("button", { name: "Select contents too" }).click();
  const all = page.getByRole("dialog", { name: "5 selected", exact: true });
  await expect(all.getByText("Services · 4", { exact: true })).toBeVisible();
  await expect(all).not.toContainText("not selected");
});

test("a selection-only export previews and frames only the selection, saved positions or not", async ({ page }) => {
  await page.goto("/");
  const unplaced = SOURCE.slice(0, SOURCE.indexOf("view default")).replace(
    "  sensors ->",
    '  annotation memo "Remember the retries"\n  sensors ->',
  );
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "memo.dgm", mimeType: "text/plain", buffer: Buffer.from(unplaced) });
  await waitForStudioReady(page);
  await resource(page, "sensors").click();
  await page.locator('[data-entity-kind="annotation"][data-entity-id="memo"]').click({ modifiers: ["Shift"] });
  await page.getByRole("button", { name: "Export selection" }).first().click();

  const preview = page.getByRole("img", { name: "Preview of the exported diagram" });
  const drawn = async () => decodeURIComponent((await preview.getAttribute("src"))!);
  await expect.poll(drawn).toContain('id="res-sensors"');
  expect(await drawn()).toContain('id="annotation-memo"');
  expect(await drawn()).not.toContain('id="res-dashboard"');
  // The frame has to reach the note where it is drawn.
  const framed = await page.evaluate((markup) => {
    const svg = new DOMParser().parseFromString(markup.slice(markup.indexOf(",") + 1), "image/svg+xml").documentElement;
    const host = document.body.appendChild(document.importNode(svg, true)) as unknown as SVGSVGElement;
    const view = host.viewBox.baseVal;
    const note = host.querySelector<SVGGElement>('[id="annotation-memo"]')!.getBBox();
    host.remove();
    return (
      note.x >= view.x &&
      note.y >= view.y &&
      note.x + note.width <= view.x + view.width &&
      note.y + note.height <= view.y + view.height
    );
  }, await drawn());
  expect(framed).toBe(true);
});
