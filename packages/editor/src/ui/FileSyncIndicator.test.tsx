import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { FileSyncIndicator, hoverCard, LIVE_SYNC_DOCS_URL } from "./FileSyncIndicator";

describe("hoverCard", () => {
  it("describes active live sync with the linked filename or fallback", () => {
    expect(hoverCard("watching", "payments.dgm", true)).toEqual({
      title: "Live sync is on",
      body: expect.stringContaining("payments.dgm"),
      hint: "Click to check for changes now.",
    });
    expect(hoverCard("watching", undefined, true)?.body).toContain("the linked .dgm file");
  });

  it("distinguishes browser-only copy with and without File System Access API support", () => {
    expect(hoverCard("browser-only", undefined, true)).toMatchObject({
      title: "Not saved to a file yet",
      hint: "Click to Save As.",
    });
    const unsupported = hoverCard("browser-only", undefined, false);
    expect(unsupported).toMatchObject({
      title: "Live sync isn’t available in this browser",
      hint: "Click to Save As.",
    });
    expect(unsupported?.body).toContain("File System Access API");
  });

  it.each(["saving", "connecting", "conflict", "unavailable", "unsaved", "save-error", "pending", "invalid"] as const)(
    "omits hover card for %s status",
    (status) => {
      expect(hoverCard(status, "demo.dgm", true)).toBeUndefined();
    },
  );
});

describe("FileSyncIndicator", () => {
  const render = (status: Parameters<typeof FileSyncIndicator>[0]["status"], filename?: string) =>
    renderToStaticMarkup(
      <FileSyncIndicator status={status} filename={filename} onReload={vi.fn()} onSave={vi.fn()} onSaveAs={vi.fn()} />,
    );

  it("renders tooltip copy and docs link for watching and browser-only states", () => {
    const watching = render("watching", "arch.dgm");
    expect(watching).toContain('aria-label="Reload from disk"');
    expect(watching).toContain('role="tooltip"');
    expect(watching).toContain("Live sync is on");
    expect(watching).toContain("arch.dgm");
    expect(watching).toContain(LIVE_SYNC_DOCS_URL);

    const browserOnly = render("browser-only");
    expect(browserOnly).toContain('aria-label="Save As"');
    expect(browserOnly).toContain('role="tooltip"');
    expect(browserOnly).toContain("Browser only");
  });

  it("marks saving and connecting states disabled and aria-busy", () => {
    for (const status of ["saving", "connecting"] as const) {
      const html = render(status);
      expect(html).toContain('disabled=""');
      expect(html).toContain('aria-busy="true"');
      expect(html).not.toContain('role="tooltip"');
    }
  });

  it("routes unsaved/save-error to Save and conflict/unavailable to Reload from disk", () => {
    expect(render("unsaved")).toContain('aria-label="Save"');
    expect(render("save-error")).toContain('aria-label="Save"');
    expect(render("conflict")).toContain('aria-label="Reload from disk"');
    expect(render("unavailable")).toContain('aria-label="Reload from disk"');
  });
});
