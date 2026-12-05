import { expect, test, type Page } from "@playwright/test";

import { readPersistedWorkspace, waitForStudioReady } from "./support/helpers";
import { linkMockFile } from "./support/mock-file";

const titleFor = (page: Page) => page.getByRole("textbox", { name: "Diagram name", exact: true });

async function openWorkspacePages(page: Page, second: Page) {
  await Promise.all([page.goto("/"), second.goto("/")]);
  await Promise.all([waitForStudioReady(page), waitForStudioReady(second)]);
  await expect(titleFor(page)).toHaveValue("Untitled Diagram");
  await expect(titleFor(second)).toHaveValue("Untitled Diagram");

  // Do not race the first edit against the initial workspace journal write.
  await expect
    .poll(async () => (await readPersistedWorkspace(page))?.tabs?.[0]?.source)
    .toContain("diagram untitled-diagram");
}

async function conflictDialog(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Workspace changed in another tab", exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function persistedSource(page: Page) {
  return (await readPersistedWorkspace(page))?.tabs?.[0]?.source ?? "";
}

async function sessionDraftSource(page: Page) {
  return page.evaluate(() => {
    const raw = sessionStorage.getItem("dumb-diagrams:workspace-tab-draft");
    if (!raw) return "";
    try {
      return (JSON.parse(raw) as { workspace?: { tabs?: Array<{ source?: string }> } }).workspace?.tabs?.[0]?.source ?? "";
    } catch {
      return "";
    }
  });
}

test("keeps a stale tab draft isolated while exposing workspace conflict review", async ({ page, context }) => {
  const second = await context.newPage();
  await openWorkspacePages(page, second);

  const publishedTitle = titleFor(page);
  await publishedTitle.fill("Published from first tab");
  await publishedTitle.press("Enter");
  await expect
    .poll(() => persistedSource(page))
    .toContain('title "Published from first tab"');

  await second.bringToFront();
  const dialog = await conflictDialog(second);
  await expect(dialog).toContainText("Workspace changed in another tab");
  await dialog.getByRole("button", { name: "Keep editing here", exact: true }).click();
  await expect(dialog).toBeHidden();

  // Only now create the stale local draft, after the clean tab has explicitly
  // acknowledged the newer workspace.
  const staleTitle = titleFor(second);
  await staleTitle.fill("Stale local draft");
  await staleTitle.press("Enter");
  await expect(staleTitle).toHaveValue("Stale local draft");

  // The newer snapshot must not be overwritten by the stale tab's dismissal.
  await expect
    .poll(() => persistedSource(page))
    .toContain('title "Published from first tab"');
  await expect(second.getByRole("button", { name: "Review workspace", exact: true })).toBeVisible();

  // Local draft recovery is part of the keep-editing path.
  second.on("dialog", (browserDialog) => browserDialog.accept());
  await second.reload();
  await waitForStudioReady(second);
  await expect(titleFor(second)).toHaveValue("Stale local draft");
  await second.close();
});

test("explicitly opens the newer workspace from a cross-tab conflict", async ({ page, context }) => {
  const second = await context.newPage();
  await openWorkspacePages(page, second);

  await titleFor(page).fill("Published from first tab");
  await titleFor(page).press("Enter");
  await expect
    .poll(() => persistedSource(page))
    .toContain('title "Published from first tab"');

  await second.bringToFront();
  const dialog = await conflictDialog(second);
  await dialog.getByRole("button", { name: "Keep editing here", exact: true }).click();
  await expect(dialog).toBeHidden();

  await titleFor(second).fill("Stale local draft");
  await titleFor(second).press("Enter");
  await expect(second.getByRole("button", { name: "Review workspace", exact: true })).toBeVisible();
  await second.getByRole("button", { name: "Review workspace", exact: true }).click();
  const review = await conflictDialog(second);
  await review.getByRole("button", { name: "Open newer workspace", exact: true }).click();
  await expect(review).toBeHidden();
  await expect(titleFor(second)).toHaveValue("Published from first tab");
  await expect(second.getByRole("button", { name: "Review workspace", exact: true })).toHaveCount(0);
  await expect
    .poll(() => persistedSource(page))
    .toContain('title "Published from first tab"');
  await second.close();
});

test("serializes concurrent tab drafts behind the workspace write lock", async ({ page, context }) => {
  const second = await context.newPage();
  await openWorkspacePages(page, second);

  // Keep the real write lock held from a same-origin page. Both editor tabs can
  // still create their session recovery journals, but neither can publish yet.
  const holder = await context.newPage();
  await holder.goto("/");
  await waitForStudioReady(holder);
  await holder.evaluate(() => {
    const state = window as Window & {
      __workspaceLockAcquired?: boolean;
      __releaseWorkspaceLock?: () => void;
    };
    state.__workspaceLockAcquired = false;
    void navigator.locks.request("dumb-diagrams:workspace-write", async () => {
      state.__workspaceLockAcquired = true;
      await new Promise<void>((resolve) => {
        state.__releaseWorkspaceLock = resolve;
      });
    });
  });
  await expect.poll(() => holder.evaluate(() => Boolean((window as Window & { __workspaceLockAcquired?: boolean }).__workspaceLockAcquired))).toBe(true);

  await titleFor(page).fill("First queued title");
  await titleFor(page).press("Enter");
  await expect.poll(() => sessionDraftSource(page)).toContain('title "First queued title"');

  await titleFor(second).fill("Second queued title");
  await titleFor(second).press("Enter");
  await expect.poll(() => sessionDraftSource(second)).toContain('title "Second queued title"');

  await holder.evaluate(() => {
    const state = window as Window & { __releaseWorkspaceLock?: () => void };
    state.__releaseWorkspaceLock?.();
  });

  await expect.poll(() => persistedSource(page)).toContain('title "First queued title"');
  await expect(titleFor(second)).toHaveValue("Second queued title");
  await expect(second.getByRole("dialog", { name: "Workspace changed in another tab", exact: true })).toBeVisible();

  await holder.close();
  await second.close();
});

test("switches to the newer workspace without writing a discarded linked draft", async ({ page, context }) => {
  const second = await context.newPage();
  const original = 'dgm 1\ndiagram linked {\n  grammar aws\n  title "Linked original"\n}\n';
  await linkMockFile(second, { source: original, filename: "linked.dgm" });
  await second.getByRole("button", { name: "File", exact: true }).click();
  await second.getByRole("menuitemcheckbox", { name: "Auto-save", exact: true }).click();
  await expect.poll(async () => (await readPersistedWorkspace(second))?.tabs?.some(
    (tab) => tab.source?.includes('title "Linked original"'),
  )).toBe(true);

  await page.goto("/");
  await waitForStudioReady(page);
  await expect(titleFor(page)).toHaveValue("Linked original");
  await titleFor(page).fill("Newer linked diagram");
  await titleFor(page).press("Enter");
  await expect.poll(async () => (await readPersistedWorkspace(page))?.tabs?.some(
    (tab) => tab.source?.includes('title "Newer linked diagram"'),
  )).toBe(true);

  await second.bringToFront();
  const dialog = await conflictDialog(second);
  await dialog.getByRole("button", { name: "Keep editing here", exact: true }).click();
  await titleFor(second).fill("Discarded linked draft");
  await titleFor(second).press("Enter");
  await second.getByRole("button", { name: "Review workspace", exact: true }).click();
  await second.evaluate(() => {
    window.addEventListener("pagehide", () => {
      const { writes } = (window as Window & { __mockDisk: { writes: string[] } }).__mockDisk;
      sessionStorage.setItem("test:workspace-switch-file-writes", JSON.stringify(writes));
    });
  });
  let unloadPrompts = 0;
  second.on("dialog", (browserDialog) => {
    if (browserDialog.type() === "beforeunload") unloadPrompts++;
    return browserDialog.accept();
  });
  await dialog.getByRole("button", { name: "Open newer workspace", exact: true }).click();
  await expect(titleFor(second)).toHaveValue("Newer linked diagram");
  expect(unloadPrompts).toBe(0);
  expect(await second.evaluate(() => sessionStorage.getItem("test:workspace-switch-file-writes"))).toBe("[]");
});
