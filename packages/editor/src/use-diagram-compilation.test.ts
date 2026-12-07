import { describe, expect, it } from "vitest";

import type { DiagramCompilation } from "./diagram-compiler";
import {
  AWAITING_COMPILATION,
  COMPILATION_DEBOUNCE_MS,
  compilationDebounceMs,
  resolveDiagramCompilationState,
  shouldAcceptCompilationResponse,
} from "./use-diagram-compilation";

const fakeCompilation = (svg: string): DiagramCompilation =>
  ({
    ok: true,
    issues: [],
    svg,
    invariantFailures: [],
    doc: {},
    layout: {},
  }) as unknown as DiagramCompilation;

describe("use-diagram-compilation pure state", () => {
  it("returns cached compilations immediately with pending=false and loading=false", () => {
    const cached = fakeCompilation("<svg>cached</svg>");
    const completed = {
      tabId: "tab-a",
      source: "old",
      snapToGrid: true,
      compilation: fakeCompilation("<svg>old</svg>"),
    };

    expect(
      resolveDiagramCompilationState({
        tabId: "tab-b",
        source: "new",
        snapToGrid: true,
        cached,
        completed,
      }),
    ).toEqual({
      compilation: cached,
      pending: false,
      loading: false,
    });
  });

  it("keeps the previous compilation visible while the same tab recompiles", () => {
    const stale = fakeCompilation("<svg>stale</svg>");
    expect(
      resolveDiagramCompilationState({
        tabId: "tab-a",
        source: "edited",
        snapToGrid: true,
        cached: undefined,
        completed: { tabId: "tab-a", source: "before", snapToGrid: true, compilation: stale },
      }),
    ).toEqual({
      compilation: stale,
      pending: true,
      loading: false,
    });
  });

  it("returns AWAITING_COMPILATION and loading=true when switching to an uncached tab", () => {
    const otherTab = fakeCompilation("<svg>tab-a</svg>");
    expect(
      resolveDiagramCompilationState({
        tabId: "tab-b",
        source: "diagram b {}",
        snapToGrid: true,
        cached: undefined,
        completed: { tabId: "tab-a", source: "diagram a {}", snapToGrid: true, compilation: otherTab },
      }),
    ).toEqual({
      compilation: AWAITING_COMPILATION,
      pending: true,
      loading: true,
    });
  });

  it("rejects stale worker responses and skips debounce on tab switches or deferred compiles", () => {
    expect(shouldAcceptCompilationResponse(4, 4)).toBe(true);
    expect(shouldAcceptCompilationResponse(3, 4)).toBe(false);

    expect(compilationDebounceMs("tab-a", "tab-a", false)).toBe(COMPILATION_DEBOUNCE_MS);
    expect(compilationDebounceMs("tab-a", "tab-b", false)).toBe(0);
    expect(compilationDebounceMs("tab-a", "tab-a", true)).toBe(0);
  });
});
