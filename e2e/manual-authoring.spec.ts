import { expect, test, type Locator, type Page } from "@playwright/test";

import { ASYNC_DOCS, MOD, entityBox, settledWorldTransform, waitForStudioReady } from "./support/helpers";
import { openDiagram as openSourceDiagram, activeSource, BOUNDED, entity, TWO_SERVICES } from "./support/studio";

const resources = (page: Page) => page.locator('[data-entity-kind="resource"]');
const groups = (page: Page) => page.locator('[data-entity-kind="group"]');
const selected = (page: Page) => page.locator('[data-entity-kind][aria-selected="true"]');
const dock = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Diagram tools" }).getByRole("button", { name, exact: true });

type Box = { x: number; y: number; width: number; height: number };
const boxes = (locator: Locator) =>
  locator.evaluateAll((elements) =>
    elements.map((element) => {
      const read = (name: string) => Number(element.getAttribute(name));
      return { x: read("x"), y: read("y"), width: read("width"), height: read("height") };
    }),
  );
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const overlappingPairs = (items: Box[]) =>
  items.flatMap((a, index) => items.slice(index + 1).filter((b) => overlap(a, b)));
/** One box per resource: its icon and label are separate hit areas. */
const resourceBoxes = async (page: Page) => {
  const found = await resources(page).evaluateAll((elements) =>
    elements.map((element) => ({ id: element.getAttribute("data-entity-id")!, box: element.getBoundingClientRect() })),
  );
  const byId = new Map<string, Box>();
  for (const { id, box } of found) if (!byId.has(id)) byId.set(id, box);
  return [...byId.values()];
};

async function openBlank(page: Page) {
  await page.goto("/");
  await waitForStudioReady(page);
}

async function openDiagram(page: Page) {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles(ASYNC_DOCS);
  await waitForStudioReady(page);
  await expect(resources(page).first()).toBeVisible();
  await settledWorldTransform(page);
}

async function addResource(page: Page, type: string, search: string) {
  const drawer = page.getByRole("dialog", { name: "Resources", exact: true });
  if (!(await drawer.isVisible())) await dock(page, "Resources").click();
  await drawer.getByRole("textbox", { name: "Search catalog", exact: true }).fill(search);
  await drawer.locator(`[data-catalog-type="${type}"] .palette-item`).first().press("Enter");
}

async function addSource(page: Page, source: string) {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "authoring.dgm",
    mimeType: "text/plain",
    buffer: Buffer.from(source),
  });
  await waitForStudioReady(page);
  await expect(resources(page).first()).toBeVisible();
  await settledWorldTransform(page);
}

const PAIR = `diagram pair {
  grammar cloud-agnostic
  cloud-agnostic.server api "API"
  cloud-agnostic.database db "Orders"
}
view default {
  place api { x 96 y 96 pin manual }
  place db { x 336 y 96 pin manual }
}
`;

/** A point of the canvas with nothing drawn at it. */
const emptyPoint = (page: Page) =>
  page.getByTestId("canvas-stage").evaluate((stage) => {
    const box = stage.getBoundingClientRect();
    for (let y = box.bottom - 40; y > box.top; y -= 40)
      for (let x = box.right - 40; x > box.left; x -= 40) {
        const hit = document.elementFromPoint(x, y);
        if (hit && stage.contains(hit) && !hit.closest("[data-interactive], [data-entity-kind], button, input"))
          return { x, y };
      }
    throw new Error("no empty canvas");
  });

test("adds boundaries of one kind side by side instead of inside each other", async ({ page }) => {
  await openBlank(page);
  await dock(page, "Boundaries").click();
  const card = page.locator('[data-catalog-type="aws.cloud"] .palette-item').first();
  for (let count = 1; count <= 3; count++) {
    await card.press("Enter");
    await expect(groups(page)).toHaveCount(count);
  }
  const added = await boxes(groups(page));
  expect(added.every((box) => box.width > 0 && box.height > 0)).toBe(true);
  expect(overlappingPairs(added)).toEqual([]);
});

test("puts duplicates clear of their originals, however often it is repeated", async ({ page }) => {
  await openBlank(page);
  await addResource(page, "aws.aws-lambda", "Lambda");
  await expect(selected(page).first()).toBeVisible();
  await dock(page, "Select").click();
  for (let copies = 1; copies <= 3; copies++) {
    await page.keyboard.press(`${MOD}+d`);
    await expect.poll(async () => (await resourceBoxes(page)).length).toBe(copies + 1);
  }
  expect(overlappingPairs(await resourceBoxes(page))).toEqual([]);
});

test("offers only canvas actions on empty canvas, and the item's own on its handles", async ({ page }) => {
  await addSource(page, PAIR);
  const api = page.locator('[data-entity-kind="resource"][data-entity-id="api"]').first();
  await api.click();
  await expect(api).toHaveAttribute("aria-selected", "true");

  const menu = page.getByRole("menu", { name: "Canvas context menu" });
  const port = page.locator('[data-interactive][data-node-id="api"]').first();
  await port.dispatchEvent("contextmenu", { clientX: 300, clientY: 300 });
  await expect(menu.getByRole("menuitem", { name: /^Delete/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(api).toHaveAttribute("aria-selected", "true");

  const point = await emptyPoint(page);
  await page.mouse.click(point.x, point.y, { button: "right" });
  await expect(menu.getByRole("menuitem", { name: /^Paste/ })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /^(Delete|Copy|Cut|Duplicate)/ })).toHaveCount(0);
  await expect(selected(page)).toHaveCount(0);
});

test("calls items by their display names, numbering identical ones", async ({ page }) => {
  await openBlank(page);
  await addResource(page, "aws.aws-activate", "Activate");
  await addResource(page, "aws.aws-activate", "Activate");
  await dock(page, "Layers").click();
  const layers = page.getByRole("dialog", { name: "Layers", exact: true });
  await expect(layers.locator(".layer-select .layer-label")).toHaveText(["Activate (1)", "Activate (2)"]);
});

for (const [tool, title] of [
  ["Boundaries", "Boundaries"],
  ["Resources", "Resources"],
  ["Text", "Text"],
  ["Add note", "Note"],
  ["Layers", "Layers"],
  ["Source", "Source"],
] as const) {
  test(`closes the ${tool} panel with Escape`, async ({ page }) => {
    await openDiagram(page);
    await dock(page, tool).click();
    await expect(dock(page, tool)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".floating-panel, .studio-drawer, [role='dialog']").first()).toBeVisible();
    // A first press may only leave a field the panel focused.
    for (let press = 0; press < 2; press++) {
      if ((await dock(page, tool).getAttribute("aria-pressed")) === "false") break;
      await page.keyboard.press("Escape");
      await page.waitForTimeout(100);
    }
    await expect(dock(page, tool)).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("dialog", { name: title, exact: true })).toHaveCount(0);
  });
}

test("closes one thing for each Escape: the menu, then the panel, then the selection", async ({ page }) => {
  await addSource(page, PAIR);
  await dock(page, "Layers").click();
  const layers = page.getByRole("dialog", { name: "Layers", exact: true });
  await layers.locator(".layer-select").filter({ hasText: "API" }).click();
  await page.getByRole("button", { name: "File", exact: true }).click();
  await expect(page.getByRole("menu").first()).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(layers).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(layers).toHaveCount(0);
  await expect(selected(page).first()).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(selected(page)).toHaveCount(0);
});

test.describe("renaming a resource by double-clicking it", () => {
  const editor = (page: Page) => page.getByRole("textbox", { name: "Edit main label", exact: true });
  const api = (page: Page) => page.locator('[data-entity-kind="resource"][data-entity-id="api"]').first();
  const drawn = (page: Page) => page.locator("#res-api text").first();

  test("edits the label in place and saves it with Enter, as one undo step", async ({ page }) => {
    await addSource(page, PAIR);
    const original = (await drawn(page).textContent())!;
    await api(page).dblclick();
    await expect(editor(page)).toBeFocused();
    await expect(editor(page)).toHaveValue(original);
    await page.keyboard.type("Checkout");
    // Delete and tool shortcuts belong to the text while it is being typed.
    await page.keyboard.press("Backspace");
    await page.keyboard.type("t v");
    await page.keyboard.press("Enter");
    await expect(editor(page)).toHaveCount(0);
    await expect(drawn(page)).toHaveText("Checkout v");
    await expect(resources(page)).not.toHaveCount(0);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(drawn(page)).toHaveText(original);
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  });

  test("keeps the old label on Escape and saves on a click elsewhere", async ({ page }) => {
    await addSource(page, PAIR);
    const original = (await drawn(page).textContent())!;
    await api(page).dblclick();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type("Discarded");
    await page.keyboard.press("Escape");
    await expect(editor(page)).toHaveCount(0);
    await expect(drawn(page)).toHaveText(original);
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();

    await api(page).dblclick();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type("Billing");
    const point = await emptyPoint(page);
    await page.mouse.click(point.x, point.y);
    await expect(editor(page)).toHaveCount(0);
    await expect(drawn(page)).toHaveText("Billing");
  });

  test("leaves a locked resource alone", async ({ page }) => {
    await addSource(page, PAIR);
    await dock(page, "Layers").click();
    await page.locator('[data-layer-lock="api"]').click();
    await dock(page, "Layers").click();
    await api(page).dblclick({ force: true });
    await page.waitForTimeout(200);
    await expect(editor(page)).toHaveCount(0);
  });
});

test.describe("adding from the catalog", () => {
  const stage = (page: Page) => page.getByTestId("canvas-stage");

  test("takes a drag: clicking a card adds nothing and says what to do", async ({ page }) => {
    await openBlank(page);
    await dock(page, "Resources").click();
    const resourceCard = page.locator('[data-catalog-type="aws.aws-lambda"]');
    await page.getByRole("textbox", { name: "Search catalog", exact: true }).fill("Lambda");
    await resourceCard.locator(".palette-item").click();
    await expect(page.locator(".toast")).toContainText("Drag it onto the canvas");
    await expect(resources(page)).toHaveCount(0);
    await expect(resourceCard.getByRole("button", { name: "Add Lambda to canvas", exact: true })).toBeHidden();

    const box = (await stage(page).boundingBox())!;
    await resourceCard.locator(".palette-item").dragTo(stage(page), {
      targetPosition: { x: box.width * 0.6, y: box.height * 0.4 },
    });
    await expect.poll(async () => (await resourceBoxes(page)).length).toBe(1);

    await dock(page, "Boundaries").click();
    await page.getByRole("tab", { name: "Cloud", exact: true }).click();
    const blank = page.locator(".is-boundary-card .palette-item");
    await blank.click();
    await expect(groups(page)).toHaveCount(0);
    await blank.dragTo(stage(page), { targetPosition: { x: box.width * 0.55, y: box.height * 0.75 } });
    await expect(groups(page)).toHaveCount(1);
  });

  test("keeps adding into the selected boundary, one resource after another", async ({ page }) => {
    await openBlank(page);
    await dock(page, "Boundaries").click();
    await page.locator('[data-catalog-type="aws.region"] .palette-item').press("Enter");
    await expect(groups(page)).toHaveCount(1);
    for (let count = 1; count <= 3; count++) {
      await addResource(page, "aws.aws-lambda", "Lambda");
      await expect.poll(async () => (await resourceBoxes(page)).length).toBe(count);
    }
    const [region] = await groups(page).evaluateAll((items) => items.map((item) => item.getBoundingClientRect().toJSON()));
    const added = await resourceBoxes(page);
    for (const box of added) {
      expect(box.x).toBeGreaterThanOrEqual(region.x - 1);
      expect(box.x + box.width).toBeLessThanOrEqual(region.x + region.width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(region.y + region.height + 1);
    }
    expect(overlappingPairs(added)).toEqual([]);
  });

  test("offers an Add button on each card in a very narrow window", async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 800 });
    await openBlank(page);
    await dock(page, "Resources").click();
    await page.getByRole("textbox", { name: "Search catalog", exact: true }).fill("Lambda");
    await page.getByRole("button", { name: "Add Lambda to canvas", exact: true }).click();
    await expect.poll(async () => (await resourceBoxes(page)).length).toBe(1);
  });
});

test("says why nothing can be added or exported while the source has an error", async ({ page }) => {
  await openBlank(page);
  await addResource(page, "aws.aws-lambda", "Lambda");
  await dock(page, "Source").click();
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("broken");
  await expect(page.getByText(/Source error/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Canvas items" })).toContainText("1");
  await expect(page.getByRole("button", { name: "Export", exact: true })).toHaveAttribute("title", /source error/i);
  await addResource(page, "aws.aws-lambda", "Lambda");
  await expect(page.locator(".toast")).toContainText("Fix the source error");
  await page.keyboard.press(`${MOD}+s`);
  await expect(page.locator(".toast")).toContainText("Fix the source error before saving");
});

const zOf = async (page: Page, id: string) => {
  const line = new RegExp(`\\b${id}\\b[^\\n]*?\\bz\\s+(-?\\d+)`);
  const match = (await activeSource(page)).match(line);
  return match ? Number(match[1]) : undefined;
};

async function contextAction(page: Page, kind: "resource" | "group", id: string, action: string) {
  await entity(page, kind, id).click({ button: "right", position: kind === "group" ? { x: 12, y: 12 } : undefined });
  await page.getByRole("menu", { name: "Canvas context menu" }).locator(`[data-menu-item="${action}"]`).click();
}

test("deletes a boundary with its contents and restores both with one undo", async ({ page }) => {
  await openSourceDiagram(page, BOUNDED);
  await contextAction(page, "group", "box", "delete-group-and-contents");
  await expect(entity(page, "group", "box")).toHaveCount(0);
  await expect(entity(page, "resource", "api")).toHaveCount(0);
  await expect(entity(page, "edge", "e1")).toHaveCount(0);
  await expect(entity(page, "resource", "client")).toHaveCount(1);
  await expect.poll(() => activeSource(page)).not.toContain("api");

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(entity(page, "group", "box")).toHaveCount(1);
  await expect(entity(page, "resource", "api")).toHaveCount(1);
  await expect(entity(page, "edge", "e1")).toHaveCount(1);
});

test("deleting only the boundary keeps its contents and connector", async ({ page }) => {
  await openSourceDiagram(page, BOUNDED);
  await contextAction(page, "group", "box", "delete-group");
  await expect(entity(page, "group", "box")).toHaveCount(0);
  await expect(entity(page, "resource", "api")).toHaveCount(1);
  await expect(entity(page, "edge", "e1")).toHaveCount(1);
});

test("bring to front and send to back change the saved stacking order", async ({ page }) => {
  await openSourceDiagram(page, TWO_SERVICES);
  await contextAction(page, "resource", "client", "front");
  await expect.poll(() => zOf(page, "client")).toBeGreaterThan(0);
  const front = (await zOf(page, "client"))!;
  await contextAction(page, "resource", "client", "back");
  await expect.poll(() => zOf(page, "client")).toBeLessThan(front);
});

test("a locked resource does not move until it is unlocked", async ({ page }) => {
  await openSourceDiagram(page, TWO_SERVICES);
  const client = entity(page, "resource", "client");
  await contextAction(page, "resource", "client", "lock");
  await client.click();
  const before = (await client.boundingBox())!;
  await page.keyboard.press("Shift+ArrowDown");
  await page.waitForTimeout(500);
  expect((await client.boundingBox())!.y).toBeCloseTo(before.y, 0);

  await contextAction(page, "resource", "client", "lock");
  await client.click();
  await page.keyboard.press("Shift+ArrowDown");
  await expect.poll(async () => (await client.boundingBox())!.y).toBeGreaterThan(before.y + 5);
});
