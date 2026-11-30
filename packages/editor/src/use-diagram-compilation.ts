import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { catalogIconUrl } from "@dumb-diagrams/runtime/catalog";
import { renderSvg, validateEmbeddedAssets } from "@dumb-diagrams/runtime/render";

import {
  cacheDiagramCompilation,
  compileDiagramSource,
  compilationFailure,
  getCachedDiagramCompilation,
  getCommittedCompilationEpoch,
  isDeferredCompilation,
  type DiagramCompilation,
} from "./diagram-compiler";
import {
  DiagramCompilerWorkerClient,
  type CompilationRequest,
  type CompilationResponse,
} from "./diagram-compiler-worker-client";

export const COMPILATION_DEBOUNCE_MS = 75;

/** Stands in until a tab has a result of its own; it carries nothing to draw. */
export const AWAITING_COMPILATION: DiagramCompilation = {
  ok: false,
  issues: [],
  svg: null,
  layout: null,
  invariantFailures: [],
};

export type CompletedCompilation = {
  tabId: string;
  source: string;
  snapToGrid: boolean;
  compilation: DiagramCompilation;
};

export function shouldAcceptCompilationResponse(responseId: number, currentRequestId: number): boolean {
  return responseId === currentRequestId;
}

export function compilationDebounceMs(completedTabId: string, tabId: string, deferred: boolean): number {
  return completedTabId !== tabId || deferred ? 0 : COMPILATION_DEBOUNCE_MS;
}

export function resolveDiagramCompilationState(input: {
  tabId: string;
  source: string;
  snapToGrid: boolean;
  cached: DiagramCompilation | undefined;
  completed: CompletedCompilation;
}): { compilation: DiagramCompilation; pending: boolean; loading: boolean } {
  const current = input.completed.source === input.source && input.completed.snapToGrid === input.snapToGrid;
  // An older result may stay on screen while its own tab recompiles, but must
  // never be drawn under a different tab.
  const reusable = current || input.completed.tabId === input.tabId;
  return {
    compilation: input.cached ?? (reusable ? input.completed.compilation : AWAITING_COMPILATION),
    pending: !input.cached && !current,
    loading: !input.cached && !reusable,
  };
}

function compileForDisplay(source: string, snapToGrid: boolean): DiagramCompilation {
  try {
    return prepareForDisplay(compileDiagramSource(source, snapToGrid));
  } catch (error) {
    console.error("Synchronous diagram compilation failed", error);
    return compilationFailure([], error, "prepare");
  }
}

function prepareForDisplay(compilation: DiagramCompilation): DiagramCompilation {
  if (!compilation.ok) return compilation;
  try {
    const assetIssues = validateEmbeddedAssets(compilation.doc);
    if (assetIssues.length > 0) {
      return {
        ok: false,
        issues: [...compilation.issues, ...assetIssues],
        svg: null,
        layout: null,
        invariantFailures: [],
      };
    }
    return {
      ...compilation,
      // Workers do not share document.baseURI. Rendering this inexpensive final
      // string on the UI thread keeps catalog URLs correct for both `/` and
      // sub-path deployments while layout and routing remain off-thread.
      svg: renderSvg(compilation.doc, compilation.layout, {
        resolveIconHref: catalogIconUrl,
      }),
    };
  } catch (error) {
    return compilationFailure(compilation.issues, error, "render");
  }
}

export function useDiagramCompilation(
  tabId: string,
  source: string,
  snapToGrid: boolean,
): { compilation: DiagramCompilation; pending: boolean; loading: boolean } {
  // Keep the source key with its result even when that result is too large to
  // cache. A cache miss alone does not mean the active diagram is pending.
  const [completed, setCompleted] = useState(() => ({
    tabId,
    source,
    snapToGrid,
    compilation: compileForDisplay(source, snapToGrid),
  }));
  const workerClientRef = useRef<DiagramCompilerWorkerClient | null>(null);
  const requestIdRef = useRef(0);
  // Set together with the request id, so a result is filed under the tab that asked.
  const requestTabIdRef = useRef(tabId);
  const committedEpochRef = useRef(getCommittedCompilationEpoch());
  const committedEpoch = getCommittedCompilationEpoch();

  const invalidateInFlightCompilation = () => {
    requestIdRef.current += 1;
    if (workerClientRef.current?.isBusy()) workerClientRef.current.restart();
  };

  const compileSynchronously = (request: CompilationRequest) => {
    const prepared = compileForDisplay(request.source, request.snapToGrid);
    cacheDiagramCompilation(request.source, request.snapToGrid, prepared);
    if (request.id === requestIdRef.current) {
      setCompleted({
        tabId: requestTabIdRef.current,
        source: request.source,
        snapToGrid: request.snapToGrid,
        compilation: prepared,
      });
    }
  };

  useLayoutEffect(() => {
    if (committedEpoch === committedEpochRef.current) return;
    committedEpochRef.current = committedEpoch;
    invalidateInFlightCompilation();
    const cached = getCachedDiagramCompilation(source, snapToGrid);
    if (cached) setCompleted({ tabId, source, snapToGrid, compilation: cached });
  }, [committedEpoch, snapToGrid, source, tabId]);

  useEffect(() => {
    if (typeof Worker === "undefined") return;
    const workerClient = new DiagramCompilerWorkerClient({
      createWorker: () =>
        new Worker(new URL("./diagram-compiler.worker.ts", import.meta.url), {
          type: "module",
        }),
      onResponse: (response: CompilationResponse) => {
        if (!shouldAcceptCompilationResponse(response.id, requestIdRef.current)) return;
        const prepared = prepareForDisplay(response.compilation);
        cacheDiagramCompilation(response.source, response.snapToGrid, prepared);
        setCompleted({
          tabId: requestTabIdRef.current,
          source: response.source,
          snapToGrid: response.snapToGrid,
          compilation: prepared,
        });
      },
      onFailure: (request, failure) => {
        console.error("Diagram compiler worker failed", failure.kind, failure.error);
        if (request && shouldAcceptCompilationResponse(request.id, requestIdRef.current)) compileSynchronously(request);
      },
    });
    workerClientRef.current = workerClient;
    workerClient.start();
    return () => {
      workerClient.dispose();
      if (workerClientRef.current === workerClient) workerClientRef.current = null;
    };
  }, []);

  useEffect(() => {
    const cached = getCachedDiagramCompilation(source, snapToGrid);
    if (cached) {
      invalidateInFlightCompilation();
      setCompleted({ tabId, source, snapToGrid, compilation: cached });
      return;
    }
    if (completed.source === source && completed.snapToGrid === snapToGrid) {
      invalidateInFlightCompilation();
      if (completed.tabId !== tabId) setCompleted({ ...completed, tabId });
      return;
    }

    const id = requestIdRef.current + 1;
    requestIdRef.current = id;
    requestTabIdRef.current = tabId;
    const timer = window.setTimeout(
      () => {
        if (id !== requestIdRef.current) return;
        // A Worker cannot interrupt a route already in progress. Replacing a
        // busy instance keeps stale edits from forming an unbounded queue.
        const request = { id, source, snapToGrid };
        const workerClient = workerClientRef.current;
        if (workerClient) {
          if (workerClient.isBusy()) workerClient.restart();
          workerClient.request(request);
          return;
        }

        // Older embedded browsers still work; schedule the synchronous fallback
        // after the current interaction has painted.
        compileSynchronously(request);
      },
      // The debounce is for edits. A tab with nothing to show yet should not wait.
      compilationDebounceMs(completed.tabId, tabId, isDeferredCompilation(source, snapToGrid)),
    );
    return () => window.clearTimeout(timer);
  }, [snapToGrid, source, tabId]);

  const cached = getCachedDiagramCompilation(source, snapToGrid);
  return resolveDiagramCompilationState({ tabId, source, snapToGrid, cached, completed });
}
