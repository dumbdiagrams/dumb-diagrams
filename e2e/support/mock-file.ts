import { expect, type Page } from "@playwright/test";

import { waitForStudioReady } from "./helpers";

export interface MockDiskOptions {
  source: string;
  filename?: string;
  installSavePicker?: boolean;
}

export async function installMockDisk(page: Page, options: MockDiskOptions) {
  const filename = options.filename ?? "mock.dgm";
  await page.addInitScript(
    ({ source, name, installSavePicker }) => {
      const state = {
        source,
        writes: [] as string[],
        reads: 0,
        staged: null as string | null,
        unreadable: false,
        failNextClose: false,
        permission: "granted" as PermissionState,
        permissionRequests: 0,
        permissionModes: [] as string[],
        denyPermission: false,
        createWritableCalls: 0,
        savePickerCalls: 0,
      };
      const handle = {
        kind: "file" as const,
        name,
        queryPermission: async () => state.permission,
        requestPermission: async (opts: { mode?: string }) => {
          state.permissionRequests += 1;
          state.permissionModes.push(opts.mode ?? "");
          if (state.denyPermission) return "denied";
          state.permission = "granted";
          return state.permission;
        },
        getFile: async () => {
          state.reads += 1;
          if (state.unreadable) throw new Error("mock disk read failed");
          return new File([state.source], name, {
            type: "text/plain",
            lastModified: 1,
          });
        },
        createWritable: async () => {
          state.createWritableCalls += 1;
          return {
            write: async (next: string) => {
              state.staged = next;
            },
            close: async () => {
              if (state.failNextClose) {
                state.failNextClose = false;
                state.staged = null;
                throw new Error("mock disk write failed");
              }
              if (state.staged !== null) {
                state.source = state.staged;
                state.writes.push(state.staged);
                state.staged = null;
              }
            },
            abort: async () => {
              state.staged = null;
            },
          };
        },
      };
      const api: Record<string, unknown> = {
        __mockDisk: state,
        showOpenFilePicker: async () => [handle],
      };
      if (installSavePicker) {
        api.showSaveFilePicker = async () => {
          state.savePickerCalls += 1;
          return handle;
        };
      }
      Object.assign(window, api);
    },
    { source: options.source, name: filename, installSavePicker: options.installSavePicker ?? false },
  );
}

export async function linkMockFile(page: Page, options: MockDiskOptions) {
  await installMockDisk(page, options);
  await page.goto("/");
  await page.getByRole("button", { name: "File", exact: true }).click();
  await page.getByRole("menuitem", { name: "Open .dgm", exact: true }).click();
  await waitForStudioReady(page);
  await expect(page.getByRole("button", { name: "Reload from disk", exact: true })).toBeVisible();
}

export async function setDiskSource(page: Page, source: string) {
  await page.evaluate((next) => {
    (window as Window & { __mockDisk: { source: string } }).__mockDisk.source = next;
  }, source);
}

export async function diskSource(page: Page) {
  return page.evaluate(() => (window as Window & { __mockDisk: { source: string } }).__mockDisk.source);
}

export async function setDiskUnreadable(page: Page, unreadable: boolean) {
  await page.evaluate((value) => {
    (window as Window & { __mockDisk: { unreadable: boolean } }).__mockDisk.unreadable = value;
  }, unreadable);
}
