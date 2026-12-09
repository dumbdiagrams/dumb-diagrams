import { expect, test, type Page } from "@playwright/test";

import { waitForStudioReady } from "./support/helpers";

const ALIGN_SOURCE = `dgm 1
diagram align_demo {
  grammar aws
  flow lr
  cloud-agnostic.server short_srv "API"
  cloud-agnostic.server long_srv "Very long multi-word service description" { label-position top }
  cloud-agnostic.server third_srv "Store"
  short_srv -> long_srv { id e1 label "calls" }
  long_srv -> third_srv { id e2 label "writes" }
}
view default {
  place short_srv { x 80 y 100 pin manual }
  place long_srv { x 290 y 250 pin manual }
  place third_srv { x 620 y 160 pin manual }
}
`;

const MESSY_FLOW_SOURCE = `dgm 1
diagram messy_flow {
  grammar cloud-agnostic
  flow lr
  cloud-agnostic.client client "Client"
  cloud-agnostic.server api "API Gateway"
  cloud-agnostic.server orders "Orders"
  cloud-agnostic.server billing "Billing"
  cloud-agnostic.database db "Database"
  client -> api { id e1 }
  api -> orders { id e2 }
  api -> billing { id e3 }
  orders -> db { id e4 }
  billing -> db { id e5 }
}
view default {
  place client { x 620 y 360 pin manual }
  place api { x 80 y 80 pin manual }
  place orders { x 520 y 90 pin manual }
  place billing { x 120 y 340 pin manual }
  place db { x 320 y 200 pin manual }
}
`;

async function openSource(page: Page, name: string, source: string, expectedResources: number) {
  await page.goto("/");
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(source) });
  await waitForStudioReady(page);
  await expect(page.locator('[data-entity-kind="resource"]')).toHaveCount(expectedResources);
}

const resource = (page: Page, id: string) => page.locator(`[data-entity-kind="resource"][data-entity-id="${id}"]`);

async function iconBox(page: Page, id: string) {
  let box: {
    x: number;
    y: number;
    w: number;
    h: number;
    cx: number;
    cy: number;
    right: number;
    bottom: number;
  } | null = null;
  await expect
    .poll(async () => {
      box = await page.evaluate((entityId) => {
        const icon = document.querySelector(`svg g#res-${entityId} :is(image, use)`);
        if (!icon) return null;
        const rect = icon.getBoundingClientRect();
        return {
          x: rect.x,
          y: rect.y,
          w: rect.width,
          h: rect.height,
          cx: rect.x + rect.width / 2,
          cy: rect.y + rect.height / 2,
          right: rect.x + rect.width,
          bottom: rect.y + rect.height,
        };
      }, id);
      return box !== null;
    })
    .toBe(true);
  return box!;
}

async function openContextSubmenu(page: Page, targetId: string, itemId: "align" | "distribute", label: string) {
  await resource(page, targetId).click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Canvas context menu" });
  await expect(menu).toBeVisible();
  const trigger = menu.locator(`[data-menu-item="${itemId}"]`);
  await expect(trigger).toBeVisible();
  await trigger.hover();
  const submenu = page.getByRole("menu", { name: `${label} submenu` });
  await expect(submenu).toBeVisible();
  return submenu;
}

const openAlignSubmenu = (page: Page, targetId: string) => openContextSubmenu(page, targetId, "align", "Align");
const openDistributeSubmenu = (page: Page, targetId: string) =>
  openContextSubmenu(page, targetId, "distribute", "Distribute");

const undo = (page: Page) => page.getByRole("button", { name: "Undo", exact: true }).click();

test("right-click Align submenu aligns two icons with different labels across all 6 axes and undoes in one step", async ({
  page,
}) => {
  await openSource(page, "align.dgm", ALIGN_SOURCE, 3);
  const initialShort = await iconBox(page, "short_srv");
  const initialLong = await iconBox(page, "long_srv");

  await resource(page, "short_srv").click();
  await resource(page, "long_srv").click({ modifiers: ["Shift"] });

  const checks: Array<{
    item: string;
    assertAligned: (a: Awaited<ReturnType<typeof iconBox>>, b: Awaited<ReturnType<typeof iconBox>>) => void;
  }> = [
    { item: "align-middle", assertAligned: (a, b) => expect(Math.abs(a.cy - b.cy)).toBeLessThanOrEqual(1.5) },
    { item: "align-center", assertAligned: (a, b) => expect(Math.abs(a.cx - b.cx)).toBeLessThanOrEqual(1.5) },
    { item: "align-left", assertAligned: (a, b) => expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1.5) },
    { item: "align-right", assertAligned: (a, b) => expect(Math.abs(a.right - b.right)).toBeLessThanOrEqual(1.5) },
    { item: "align-top", assertAligned: (a, b) => expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1.5) },
    { item: "align-bottom", assertAligned: (a, b) => expect(Math.abs(a.bottom - b.bottom)).toBeLessThanOrEqual(1.5) },
  ];

  for (const { item, assertAligned } of checks) {
    const submenu = await openAlignSubmenu(page, "long_srv");
    await submenu.locator(`[data-menu-item="${item}"]`).click();
    await expect.poll(async () => {
      const a = await iconBox(page, "short_srv");
      const b = await iconBox(page, "long_srv");
      try {
        assertAligned(a, b);
        return true;
      } catch {
        return false;
      }
    }).toBe(true);

    await undo(page);
    await expect.poll(async () => Math.abs((await iconBox(page, "short_srv")).y - initialShort.y)).toBeLessThanOrEqual(
      1.5,
    );
    await expect.poll(async () => Math.abs((await iconBox(page, "long_srv")).y - initialLong.y)).toBeLessThanOrEqual(
      1.5,
    );
  }
});

test("distributes 3 icons evenly horizontally and vertically from the Distribute submenu", async ({ page }) => {
  await openSource(page, "align.dgm", ALIGN_SOURCE, 3);
  await resource(page, "short_srv").click();
  await resource(page, "long_srv").click({ modifiers: ["Shift"] });
  await resource(page, "third_srv").click({ modifiers: ["Shift"] });

  const submenu = await openDistributeSubmenu(page, "long_srv");
  await submenu.locator('[data-menu-item="distribute-horizontal"]').click();

  await expect.poll(async () => {
    const boxes = (await Promise.all(["short_srv", "long_srv", "third_srv"].map((id) => iconBox(page, id)))).sort(
      (a, b) => a.x - b.x,
    );
    const gap1 = boxes[1]!.x - boxes[0]!.right;
    const gap2 = boxes[2]!.x - boxes[1]!.right;
    return Math.abs(gap1 - gap2);
  }).toBeLessThanOrEqual(2);

  await undo(page);

  const submenuV = await openDistributeSubmenu(page, "long_srv");
  await submenuV.locator('[data-menu-item="distribute-vertical"]').click();

  await expect.poll(async () => {
    const boxes = (await Promise.all(["short_srv", "long_srv", "third_srv"].map((id) => iconBox(page, id)))).sort(
      (a, b) => a.y - b.y,
    );
    const gap1 = boxes[1]!.y - boxes[0]!.bottom;
    const gap2 = boxes[2]!.y - boxes[1]!.bottom;
    return Math.abs(gap1 - gap2);
  }).toBeLessThanOrEqual(2);
});

test("supports keyboard navigation into the Align submenu and aligns via SelectionPanel and Command Palette", async ({
  page,
}) => {
  await openSource(page, "align.dgm", ALIGN_SOURCE, 3);
  await resource(page, "short_srv").click();
  await resource(page, "long_srv").click({ modifiers: ["Shift"] });

  // Keyboard navigation into Align submenu
  await resource(page, "long_srv").click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Canvas context menu" });
  const alignTrigger = menu.locator('[data-menu-item="align"]');
  await alignTrigger.focus();
  await page.keyboard.press("ArrowRight");
  const submenu = page.getByRole("menu", { name: "Align submenu" });
  await expect(submenu).toBeVisible();
  await expect(submenu.locator('[data-menu-item="align-left"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(async () => Math.abs((await iconBox(page, "short_srv")).x - (await iconBox(page, "long_srv")).x)).toBeLessThanOrEqual(
    1.5,
  );
  await undo(page);

  // SelectionPanel button
  const panel = page.getByRole("dialog", { name: "2 selected", exact: true });
  await panel.getByRole("button", { name: "Align middle", exact: true }).click();
  await expect.poll(async () => Math.abs((await iconBox(page, "short_srv")).cy - (await iconBox(page, "long_srv")).cy)).toBeLessThanOrEqual(
    1.5,
  );
  await undo(page);

  // Command Palette
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await palette.getByRole("searchbox", { name: "Search commands" }).fill("Align center");
  await palette.getByRole("option", { name: /Align center/ }).click();
  await expect.poll(async () => Math.abs((await iconBox(page, "short_srv")).cx - (await iconBox(page, "long_srv")).cx)).toBeLessThanOrEqual(
    1.5,
  );
});

test("keeps a locked icon fixed as the alignment anchor for an unlocked peer", async ({ page }) => {
  const lockedSource = ALIGN_SOURCE.replace(
    "place short_srv { x 80 y 100 pin manual }",
    "place short_srv { x 80 y 100 pin manual locked }",
  );
  await openSource(page, "locked.dgm", lockedSource, 3);
  const lockedBefore = await iconBox(page, "short_srv");

  await resource(page, "short_srv").click();
  await resource(page, "long_srv").click({ modifiers: ["Shift"] });
  const submenu = await openAlignSubmenu(page, "long_srv");
  await submenu.locator('[data-menu-item="align-middle"]').click();

  await expect.poll(async () => Math.abs((await iconBox(page, "long_srv")).cy - lockedBefore.cy)).toBeLessThanOrEqual(
    1.5,
  );
  const lockedAfter = await iconBox(page, "short_srv");
  expect(Math.abs(lockedAfter.y - lockedBefore.y)).toBeLessThanOrEqual(0.5);
});

test("shows a passive alignment guide even with Snap to grid on when dragging onto a peer line", async ({ page }) => {
  const gridSource = `dgm 1
diagram grid_guides {
  grammar cloud-agnostic
  flow lr
  cloud-agnostic.server a "A"
  cloud-agnostic.server b "B"
}
view default {
  place a { x 96 y 96 pin manual }
  place b { x 288 y 240 pin manual }
}
`;
  await openSource(page, "grid-guides.dgm", gridSource, 2);
  // Snap to grid is ON by default.
  await expect(page.getByRole("button", { name: "Snap to grid", exact: true })).toHaveAttribute("aria-pressed", "true");

  const boxA = (await resource(page, "a").boundingBox())!;
  const boxB = (await resource(page, "b").boundingBox())!;
  const startX = boxA.x + boxA.width / 2;
  const startY = boxA.y + boxA.height / 2;
  const targetY = boxB.y + boxB.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX, targetY, { steps: 12 });

  await expect(page.locator('[data-alignment-guide="y"]')).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator("[data-alignment-guide]")).toHaveCount(0);
});

test("Arrange by flow orders a messy connected diagram left-to-right and top-to-bottom and undoes in one step", async ({
  page,
}) => {
  await openSource(page, "messy-flow.dgm", MESSY_FLOW_SOURCE, 5);
  const messyClient = await iconBox(page, "client");
  const messyApi = await iconBox(page, "api");
  expect(messyClient.x).toBeGreaterThan(messyApi.x);

  // Click topbar "Arrange by flow" (default flow: lr)
  await page.getByRole("button", { name: "Arrange by flow", exact: true }).click();
  await expect.poll(async () => {
    const client = await iconBox(page, "client");
    const api = await iconBox(page, "api");
    const orders = await iconBox(page, "orders");
    const billing = await iconBox(page, "billing");
    const db = await iconBox(page, "db");
    return (
      client.x < api.x &&
      api.x < orders.x &&
      Math.abs(orders.cx - billing.cx) <= 2 &&
      Math.abs(orders.cy - billing.cy) > 40 &&
      orders.x < db.x
    );
  }).toBe(true);

  // Undo restores the messy original positions
  await undo(page);
  await expect.poll(async () => Math.abs((await iconBox(page, "client")).x - messyClient.x)).toBeLessThanOrEqual(2);

  // Arrange top-to-bottom via Command Palette
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await palette.getByRole("searchbox", { name: "Search commands" }).fill("top to bottom");
  await palette.getByRole("option", { name: /Arrange by flow \(top to bottom\)/ }).click();

  await expect.poll(async () => {
    const client = await iconBox(page, "client");
    const api = await iconBox(page, "api");
    const orders = await iconBox(page, "orders");
    const billing = await iconBox(page, "billing");
    const db = await iconBox(page, "db");
    return (
      client.y < api.y &&
      api.y < orders.y &&
      Math.abs(orders.cy - billing.cy) <= 2 &&
      Math.abs(orders.cx - billing.cx) > 40 &&
      orders.y < db.y
    );
  }).toBe(true);
});

const BOUNDARY_MARQUEE_SOURCE = `dgm 1
diagram aws_static_site {
  grammar aws
  flow lr
  cloud-agnostic.client client "Website visitor"
  aws.cloud cloud "AWS Cloud" {
    aws.route-53 r53 "DNS"
    aws.cloudfront cf "Content delivery"
    aws.simple-storage-service s3 "Website files"
  }
  client -> r53 { id e1 step 1 label "site lookup" }
  r53 -> cf { id e2 step 2 label "resolve" }
  cf -> s3 { id e3 step 3 }
}
view default {
  place client { x 60 y 150 pin manual }
  place cloud { x 240 y 80 w 460 h 190 pin manual }
  place r53 { x 280 y 130 pin manual }
  place cf { x 430 y 225 pin manual }
  place s3 { x 600 y 130 pin manual }
}
`;

const group = (page: Page, id: string) => page.locator(`[data-entity-kind="group"][data-entity-id="${id}"]`);

async function groupBox(page: Page, id: string) {
  let box: { x: number; y: number; width: number; height: number } | null = null;
  await expect
    .poll(async () => {
      box = await page.locator(`.diagram-svg svg g#group-${id} rect.group-border`).boundingBox();
      return box !== null;
    })
    .toBe(true);
  return box!;
}

test("marquee-selecting a boundary and all icons inside keeps every icon selected and aligns/distributes them", async ({
  page,
}) => {
  await openSource(page, "aws-static.dgm", BOUNDARY_MARQUEE_SOURCE, 4);

  const cloudBefore = await groupBox(page, "cloud");
  const cfBefore = await iconBox(page, "cf");

  // Drag a marquee from empty canvas outside the boundary across the whole boundary and its 3 icons
  // (reproducing the case where an icon sticks slightly out of the boundary).
  const start = { x: cloudBefore.x - 24, y: cloudBefore.y - 24 };
  const finish = {
    x: cloudBefore.x + cloudBefore.width + 36,
    y: Math.max(cloudBefore.y + cloudBefore.height, cfBefore.bottom) + 40,
  };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(finish.x, finish.y, { steps: 10 });
  await page.mouse.up();

  // All 4 items (boundary + 3 icons inside) stay selected after releasing the marquee.
  await expect(group(page, "cloud")).toHaveAttribute("aria-selected", "true");
  await expect(resource(page, "r53")).toHaveAttribute("aria-selected", "true");
  await expect(resource(page, "cf")).toHaveAttribute("aria-selected", "true");
  await expect(resource(page, "s3")).toHaveAttribute("aria-selected", "true");
  const panel = page.getByRole("dialog", { name: "4 selected", exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: "Align middle", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Distribute horizontally", exact: true })).toBeVisible();

  // Right-clicking on an icon inside opens the Align submenu and aligns all 3 icons horizontally.
  const submenu = await openAlignSubmenu(page, "cf");
  await submenu.locator('[data-menu-item="align-middle"]').click();

  await expect.poll(async () => {
    const r53 = await iconBox(page, "r53");
    const cf = await iconBox(page, "cf");
    const s3 = await iconBox(page, "s3");
    return Math.abs(r53.cy - cf.cy) <= 1.5 && Math.abs(cf.cy - s3.cy) <= 1.5;
  }).toBe(true);

  // The enclosing boundary itself did not shift.
  const cloudAfterAlign = await groupBox(page, "cloud");
  expect(Math.abs(cloudAfterAlign.x - cloudBefore.x)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(cloudAfterAlign.y - cloudBefore.y)).toBeLessThanOrEqual(1.5);

  // Right-clicking on the boundary area itself also preserves the selection and can distribute the 3 icons evenly.
  await group(page, "cloud").click({
    button: "right",
    position: { x: cloudAfterAlign.width - 20, y: 14 },
  });
  const menu = page.getByRole("menu", { name: "Canvas context menu" });
  await menu.locator('[data-menu-item="distribute"]').hover();
  await page.getByRole("menu", { name: "Distribute submenu" }).locator('[data-menu-item="distribute-horizontal"]').click();

  await expect.poll(async () => {
    const boxes = (await Promise.all(["r53", "cf", "s3"].map((id) => iconBox(page, id)))).sort((a, b) => a.x - b.x);
    const gap1 = boxes[1]!.x - boxes[0]!.right;
    const gap2 = boxes[2]!.x - boxes[1]!.right;
    return Math.abs(gap1 - gap2);
  }).toBeLessThanOrEqual(2);

  // Dragging the marquee-selected boundary + icons moves them together once (not double-shifted).
  const r53BeforeDrag = await iconBox(page, "r53");
  const cloudBeforeDrag = await groupBox(page, "cloud");
  const dragStart = { x: cloudBeforeDrag.x + cloudBeforeDrag.width / 2, y: cloudBeforeDrag.y + 12 };
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  await page.mouse.move(dragStart.x, dragStart.y + 48, { steps: 6 });
  await page.mouse.up();

  await expect.poll(async () => {
    const cloudNow = await groupBox(page, "cloud");
    const r53Now = await iconBox(page, "r53");
    const cloudDy = cloudNow.y - cloudBeforeDrag.y;
    const r53Dy = r53Now.y - r53BeforeDrag.y;
    return cloudDy > 20 && Math.abs(r53Dy - cloudDy) <= 2;
  }).toBe(true);
});

test("handles edge cases: nested boundaries marquee, single icon inside boundary, outer peer + boundary, and icons across boundaries", async ({
  page,
}) => {
  const edgeCasesSource = `dgm 1
diagram align_edge_cases {
  grammar aws
  flow lr
  cloud-agnostic.client outside "Client"
  aws.cloud cloud "AWS Cloud" {
    aws.vpc vpc_a "VPC A" {
      aws.route-53 a1 "A1"
      aws.cloudfront a2 "A2"
      aws.simple-storage-service a3 "A3"
    }
  }
  aws.cloud cloud_b "AWS Cloud B" {
    aws.aws-lambda b1 "B1"
  }
}
view default {
  place outside { x 40 y 360 pin manual }
  place cloud { x 220 y 60 w 460 h 230 pin manual }
  place vpc_a { x 240 y 100 w 420 h 170 pin manual }
  place a1 { x 270 y 135 pin manual }
  place a2 { x 410 y 205 pin manual }
  place a3 { x 560 y 145 pin manual }
  place cloud_b { x 760 y 80 w 220 h 200 pin manual }
  place b1 { x 830 y 200 pin manual }
}
`;
  await openSource(page, "edge-cases.dgm", edgeCasesSource, 5);

  // 1. Marquee over nested boundaries (cloud > vpc_a > [a1, a2, a3]) aligns the 3 icons inside vpc_a.
  const cloudBox = await groupBox(page, "cloud");
  await page.mouse.move(cloudBox.x - 16, cloudBox.y - 16);
  await page.mouse.down();
  await page.mouse.move(cloudBox.x + cloudBox.width + 16, cloudBox.y + cloudBox.height + 16, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Align middle", exact: true }).click();
  await expect.poll(async () => {
    const a1 = await iconBox(page, "a1");
    const a2 = await iconBox(page, "a2");
    const a3 = await iconBox(page, "a3");
    return Math.abs(a1.cy - a2.cy) <= 1.5 && Math.abs(a2.cy - a3.cy) <= 1.5;
  }).toBe(true);
  await undo(page);

  // 2. Single icon + its enclosing boundary centers the icon inside the boundary without moving the boundary.
  await page.keyboard.press("Escape");
  const cloudBBefore = await groupBox(page, "cloud_b");
  await group(page, "cloud_b").click({ position: { x: 16, y: 12 } });
  await resource(page, "b1").click({ modifiers: ["Shift"] });
  await page.getByRole("button", { name: "Align center", exact: true }).click();
  await expect.poll(async () => {
    const b1 = await iconBox(page, "b1");
    const cloudB = await groupBox(page, "cloud_b");
    return Math.abs(b1.cx - (cloudB.x + cloudB.width / 2)) <= 2 && Math.abs(cloudB.x - cloudBBefore.x) <= 1.5;
  }).toBe(true);
  await undo(page);

  // 3. Icons inside two different boundaries align directly to each other.
  await page.keyboard.press("Escape");
  await resource(page, "a1").click();
  await resource(page, "b1").click({ modifiers: ["Shift"] });
  await page.getByRole("button", { name: "Align middle", exact: true }).click();
  await expect.poll(async () => Math.abs((await iconBox(page, "a1")).cy - (await iconBox(page, "b1")).cy)).toBeLessThanOrEqual(
    1.5,
  );
  await undo(page);

  // 4. Outer peer + boundary + its descendants unwraps the boundary so all selected icons align to the top.
  await page.keyboard.press("Escape");
  await resource(page, "outside").click();
  await group(page, "cloud").click({ modifiers: ["Shift"], position: { x: 16, y: 12 } });
  await resource(page, "a1").click({ modifiers: ["Shift"] });
  await resource(page, "a2").click({ modifiers: ["Shift"] });
  await page.getByRole("button", { name: "Align top", exact: true }).click();
  await expect.poll(async () => {
    const outsideNow = await iconBox(page, "outside");
    const a1Now = await iconBox(page, "a1");
    const a2Now = await iconBox(page, "a2");
    return Math.abs(outsideNow.y - a1Now.y) <= 2 && Math.abs(outsideNow.y - a2Now.y) <= 2;
  }).toBe(true);
});

test("converts a horizontal AWS row to a vertical column and back via Align + Distribute without leaving icons squashed", async ({
  page,
}) => {
  const source = `dgm 1
diagram aws_static_convert {
  grammar aws
  flow lr

  aws.cloud cloud "AWS Cloud" {
    aws.route-53 r53 "DNS"
    aws.cloudfront cf "Content delivery"
    aws.simple-storage-service-bucket s3 "Website files"
  }
  r53 -> cf { step 2 label "resolve" }
  cf -> s3 { step 3 label "fetch files" }
}
view default {
  place cloud { x 120 y 60 w 460 h 180 pin manual }
  place r53 { x 160 y 110 pin manual }
  place cf { x 300 y 130 pin manual }
  place s3 { x 460 y 110 pin manual }
}
`;
  await openSource(page, "aws-convert.dgm", source, 3);

  // Select the 3 horizontal icons inside AWS Cloud.
  await resource(page, "r53").click();
  await resource(page, "cf").click({ modifiers: ["Shift"] });
  await resource(page, "s3").click({ modifiers: ["Shift"] });
  const panel = page.getByRole("dialog", { name: "3 selected", exact: true });

  // Horizontal -> Vertical: Align center squashes X, then Distribute vertically de-squashes into an evenly spaced column
  // with enough vertical clearance for step badges + labels, and grows AWS Cloud to keep all 3 icons inside.
  await panel.getByRole("button", { name: "Align center", exact: true }).click();
  await expect.poll(async () => {
    const [r53, cf, s3] = await Promise.all(["r53", "cf", "s3"].map((id) => iconBox(page, id)));
    return Math.abs(r53!.cx - cf!.cx) <= 1.5 && Math.abs(cf!.cx - s3!.cx) <= 1.5;
  }).toBe(true);

  await panel.getByRole("button", { name: "Distribute vertically", exact: true }).click();
  await expect.poll(async () => {
    const boxes = (await Promise.all(["r53", "cf", "s3"].map((id) => iconBox(page, id)))).sort((a, b) => a.y - b.y);
    const cloudNow = await groupBox(page, "cloud");
    const gap1 = boxes[1]!.y - boxes[0]!.bottom;
    const gap2 = boxes[2]!.y - boxes[1]!.bottom;
    const allInsideCloud = boxes.every((box) => box.bottom <= cloudNow.y + cloudNow.height);
    return gap1 >= 60 && gap2 >= 60 && Math.abs(gap1 - gap2) <= 2 && allInsideCloud;
  }).toBe(true);

  // Move all 3 labels to the right of their icons in one click so vertical arrows don't pass through text,
  // while keeping every icon anchored at its exact position.
  const iconsBeforeLabelMove = await Promise.all(["r53", "cf", "s3"].map((id) => iconBox(page, id)));
  const labelPosition = panel.getByRole("group", { name: "Label position", exact: true });
  await labelPosition.getByRole("button", { name: "Right", exact: true }).click();
  await expect(labelPosition.getByRole("button", { name: "Right", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => {
    const iconsNow = await Promise.all(["r53", "cf", "s3"].map((id) => iconBox(page, id)));
    return iconsNow.every(
      (now, idx) =>
        Math.abs(now.x - iconsBeforeLabelMove[idx]!.x) <= 2 && Math.abs(now.y - iconsBeforeLabelMove[idx]!.y) <= 2,
    );
  }).toBe(true);
  // Confirm each label's text now sits to the right of its icon.
  const labelSideRight = await page.evaluate(() =>
    ["r53", "cf", "s3"].every((id) => {
      const g = document.querySelector(`svg g#res-${id}`);
      const icon = g?.querySelector("image, use, rect")?.getBoundingClientRect();
      const text = g?.querySelector("text")?.getBoundingClientRect();
      return Boolean(icon && text && text.left >= icon.right);
    }),
  );
  expect(labelSideRight).toBe(true);

  // Also test Left label position keeps icons anchored and puts text on the left.
  await labelPosition.getByRole("button", { name: "Left", exact: true }).click();
  await expect(labelPosition.getByRole("button", { name: "Left", exact: true })).toHaveAttribute("aria-pressed", "true");
  const labelSideLeft = await page.evaluate(() =>
    ["r53", "cf", "s3"].every((id) => {
      const g = document.querySelector(`svg g#res-${id}`);
      const icon = g?.querySelector("image, use, rect")?.getBoundingClientRect();
      const text = g?.querySelector("text")?.getBoundingClientRect();
      return Boolean(icon && text && text.right <= icon.left);
    }),
  );
  expect(labelSideLeft).toBe(true);

  // Switch back to Below and convert Vertical -> Horizontal via Align middle + Distribute horizontally.
  await labelPosition.getByRole("button", { name: "Below", exact: true }).click();
  await panel.getByRole("button", { name: "Align middle", exact: true }).click();
  await expect.poll(async () => {
    const [r53, cf, s3] = await Promise.all(["r53", "cf", "s3"].map((id) => iconBox(page, id)));
    return Math.abs(r53!.cy - cf!.cy) <= 1.5 && Math.abs(cf!.cy - s3!.cy) <= 1.5;
  }).toBe(true);

  await panel.getByRole("button", { name: "Distribute horizontally", exact: true }).click();
  await expect.poll(async () => {
    const boxes = (await Promise.all(["r53", "cf", "s3"].map((id) => iconBox(page, id)))).sort((a, b) => a.x - b.x);
    const gap1 = boxes[1]!.x - boxes[0]!.right;
    const gap2 = boxes[2]!.x - boxes[1]!.right;
    return gap1 >= 60 && gap2 >= 60 && Math.abs(gap1 - gap2) <= 2;
  }).toBe(true);
});
