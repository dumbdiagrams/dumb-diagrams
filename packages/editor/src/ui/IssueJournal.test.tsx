import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { IssueJournal } from "./IssueJournal";

describe("Studio issue journal", () => {
  it("renders a non-interactive Valid status when there are no issues", () => {
    const html = renderToStaticMarkup(<IssueJournal issues={[]} onIssueSelect={vi.fn()} />);

    expect(html).toContain(">Valid</span>");
    expect(html).not.toContain("<button");
    expect(html).not.toContain('aria-controls="studio-issue-journal"');
  });

  it("renders an accessible issue count and severity summary", () => {
    const html = renderToStaticMarkup(
      <IssueJournal
        issues={[
          { severity: "error", message: "Source cannot be parsed" },
          { severity: "warning", message: "Edge crosses an icon", elementIds: ["e1", "node"] },
        ]}
        onIssueSelect={vi.fn()}
      />,
    );

    expect(html).toContain('type="button"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="studio-issue-journal"');
    expect(html).toContain('aria-label="1 error, 1 warning"');
    expect(html).toContain(">1 error, 1 warning</button>");
  });

  it("pluralizes homogeneous error and warning counts", () => {
    const oneWarning = renderToStaticMarkup(
      <IssueJournal issues={[{ severity: "warning", message: "Crossing" }]} onIssueSelect={vi.fn()} />,
    );
    expect(oneWarning).toContain('aria-label="1 warning"');
    expect(oneWarning).toContain(">1 warning</button>");

    const twoErrors = renderToStaticMarkup(
      <IssueJournal
        issues={[
          { severity: "error", message: "Missing target" },
          { severity: "error", message: "Duplicate id" },
        ]}
        onIssueSelect={vi.fn()}
      />,
    );
    expect(twoErrors).toContain('aria-label="2 errors"');
    expect(twoErrors).toContain(">2 errors</button>");
  });
});
