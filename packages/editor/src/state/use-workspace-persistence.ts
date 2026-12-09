import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { DIAGRAM_LIMITS, utf8ByteLength } from "@dumb-diagrams/runtime/core";

import {
  isTabDirty,
  normalizeWorkspaceState,
  sameWorkspaceDocuments,
  serializeWorkspace,
  validateRestoredWorkspace,
  type WorkspaceState,
} from "./workspace-model";
import {
  createDefaultPersistencePlatform,
  loadWorkspace,
  PENDING_WORKSPACE_KEY,
  persistWorkspace,
  persistWorkspaceJournal,
  storageWarning,
  type WorkspacePersistencePlatform,
} from "./workspace-persistence";

const WRITE_LOCK = "dumb-diagrams:workspace-write";
const TAB_DRAFT_KEY = "dumb-diagrams:workspace-tab-draft";
const TAB_DRAFT_ENVELOPE_BYTES = 512;
const PERSIST_DEBOUNCE_MS = 350;

interface TabDraft {
  baseRevision: string | null;
  workspace: WorkspaceState;
}

interface PendingWrite {
  local: WorkspaceState;
  draft: TabDraft;
  serialized: string;
  journal?: ReturnType<typeof persistWorkspaceJournal>;
}

function readTabDraft(): TabDraft | null {
  try {
    const raw = sessionStorage.getItem(TAB_DRAFT_KEY);
    if (!raw || utf8ByteLength(raw) > DIAGRAM_LIMITS.workspaceBytes + TAB_DRAFT_ENVELOPE_BYTES) return null;
    const draft: Partial<TabDraft> | null = JSON.parse(raw);
    if (!draft || (draft.baseRevision !== null && typeof draft.baseRevision !== "string")) return null;
    const workspace = normalizeWorkspaceState(draft.workspace);
    const restored = workspace && validateRestoredWorkspace(workspace);
    return restored ? { baseRevision: draft.baseRevision, workspace: restored } : null;
  } catch {
    return null;
  }
}

function saveTabDraft(write: PendingWrite): boolean {
  try {
    // Use the canonical workspace serialization, which can omit oversized preview thumbnails.
    sessionStorage.setItem(
      TAB_DRAFT_KEY,
      `{"baseRevision":${JSON.stringify(write.draft.baseRevision)},"workspace":${write.serialized}}`,
    );
    return true;
  } catch {
    return false;
  }
}

function clearTabDraft(): boolean {
  try {
    sessionStorage.removeItem(TAB_DRAFT_KEY);
    return true;
  } catch {
    return false;
  }
}

function newRevision(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useWorkspacePersistence(
  initial: WorkspaceState,
  workspace: WorkspaceState,
  workspaceRef: RefObject<WorkspaceState>,
  restore: (state: WorkspaceState) => void,
  platform?: WorkspacePersistencePlatform,
) {
  const storage = useRef(platform ?? createDefaultPersistencePlatform());
  const base = useRef({ revision: null as string | null, workspace: initial });
  const pending = useRef<PendingWrite | null>(null);
  const published = useRef<WorkspaceState | null>(null);
  const publishing = useRef(false);
  const ownsWriteLock = useRef(false);
  const timer = useRef<number | null>(null);
  const stopped = useRef(false);
  const switching = useRef(false);
  const atRisk = useRef(false);
  const conflicted = useRef(false);
  const [ready, setReady] = useState(false);
  const [persistenceWarning, setPersistenceWarning] = useState<string | null>(null);
  const [workspaceConflict, setWorkspaceConflict] = useState<"open" | "dismissed" | null>(null);

  const warn = useCallback((warning: string | undefined) => {
    if (warning && !stopped.current) setPersistenceWarning((current) => current ?? warning);
  }, []);

  const reportConflict = useCallback(() => {
    if (stopped.current || switching.current || conflicted.current) return;
    conflicted.current = true;
    setWorkspaceConflict("open");
  }, []);

  const flush = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (stopped.current || switching.current) return;
    const local = workspaceRef.current;
    if (local === published.current) return;
    if (pending.current?.local !== local) {
      const revision = sameWorkspaceDocuments(local, base.current.workspace)
        ? (base.current.revision ?? undefined)
        : newRevision();
      const snapshot = { ...local, revision };
      const serialized = serializeWorkspace(snapshot);
      if (utf8ByteLength(serialized) > DIAGRAM_LIMITS.workspaceBytes) {
        pending.current = null;
        atRisk.current = true;
        warn("Workspace is too large to persist. Save your diagrams to disk before closing Studio.");
        return;
      }
      pending.current = { local, serialized, draft: { baseRevision: base.current.revision, workspace: snapshot } };
      // A reload can happen before the asynchronous shared write acquires the lock.
      if (!saveTabDraft(pending.current)) {
        atRisk.current = true;
        if (conflicted.current)
          warn("This tab could not keep a recovery copy. Download your diagrams before closing it.");
      }
      if (ownsWriteLock.current) {
        // Write the newest recovery snapshot even if this tab's earlier database commit is stalled.
        const journal = persistWorkspaceJournal(serialized, storage.current);
        if (journal.isErr()) warn(storageWarning(journal.error));
        pending.current.journal = journal;
      }
    }
    if (publishing.current || conflicted.current) return;
    if (!navigator.locks) {
      atRisk.current = true;
      warn(
        "Shared workspace recovery is unavailable in this browser. Save your diagrams to disk before closing Studio.",
      );
      return;
    }

    publishing.current = true;
    void navigator.locks
      .request(WRITE_LOCK, async () => {
        if (stopped.current || switching.current || conflicted.current) return;
        const latest = await loadWorkspace(storage.current);
        if (stopped.current || switching.current || conflicted.current) return;
        if (latest.isErr()) {
          atRisk.current = true;
          warn(storageWarning(latest.error));
          return;
        }
        const latestRevision = latest.value.workspace?.revision ?? null;
        const ownJournal =
          pending.current?.journal?.isOk() && pending.current.draft.workspace.revision === latestRevision;
        if (latestRevision !== base.current.revision && !ownJournal) {
          reportConflict();
          return;
        }

        // Hold the lock across both storage layers, including while IndexedDB commits.
        ownsWriteLock.current = true;
        try {
          let write = pending.current;
          while (write && !stopped.current && !switching.current) {
            const journal = (write.journal ??= persistWorkspaceJournal(write.serialized, storage.current));
            if (journal.isErr()) warn(storageWarning(journal.error));
            const result = await persistWorkspace(write.draft.workspace, write.serialized, storage.current, journal);
            if (stopped.current || switching.current) return;
            if (journal.isOk() || result.isOk()) {
              base.current = { revision: write.draft.workspace.revision ?? null, workspace: write.draft.workspace };
            }
            if (result.isErr()) {
              atRisk.current = true;
              warn(storageWarning(result.error));
              return;
            }
            published.current = write.local;
            atRisk.current = result.value.status !== "ok";
            warn(result.value.warning);
            if (pending.current === write) {
              pending.current = null;
              clearTabDraft();
            } else if (pending.current) {
              // The queued tab draft now follows this tab's freshly published revision.
              pending.current.draft.baseRevision = base.current.revision;
              if (!saveTabDraft(pending.current)) atRisk.current = true;
            }
            write = pending.current;
          }
        } finally {
          ownsWriteLock.current = false;
        }
      })
      .catch((cause: unknown) => {
        if (stopped.current) return;
        console.error("Workspace recovery failed unexpectedly", cause);
        atRisk.current = true;
        warn("Workspace recovery failed. Save your diagrams to disk before closing Studio.");
      })
      .finally(() => {
        publishing.current = false;
      });
  }, [reportConflict, warn, workspaceRef]);

  useEffect(() => {
    let cancelled = false;
    stopped.current = false;
    void (async () => {
      const result = await loadWorkspace(storage.current);
      if (cancelled) return;
      const shared = result.isOk() ? result.value.workspace : null;
      const sharedRevision = shared?.revision ?? null;
      if (result.isErr()) {
        atRisk.current = true;
        warn(storageWarning(result.error));
      } else {
        warn(result.value.warning);
      }
      const draft = readTabDraft();
      const stale =
        draft && draft.baseRevision !== sharedRevision && (draft.workspace.revision ?? null) !== sharedRevision;
      base.current = { revision: stale ? draft.baseRevision : sharedRevision, workspace: shared ?? initial };
      if (stale) reportConflict();
      const next = draft?.workspace ?? shared ?? initial;
      if (draft) pending.current = { local: next, draft, serialized: serializeWorkspace(next) };
      restore(next);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      stopped.current = true;
    };
  }, [initial, reportConflict, restore, warn]);

  useEffect(() => {
    if (!ready) return;
    timer.current = window.setTimeout(flush, PERSIST_DEBOUNCE_MS);
    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [flush, ready, workspace]);

  useEffect(() => {
    if (!ready) return;
    const checkForChanges = () => {
      if (stopped.current || switching.current || conflicted.current || publishing.current) return;
      const revision = base.current.revision;
      void loadWorkspace(storage.current).match(
        (result) => {
          if (
            !publishing.current &&
            base.current.revision === revision &&
            result.workspace &&
            (result.workspace.revision ?? null) !== revision
          )
            reportConflict();
        },
        () => undefined,
      );
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === PENDING_WORKSPACE_KEY && event.newValue && document.hasFocus()) checkForChanges();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
      else checkForChanges();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (switching.current) return;
      // Ctrl+W can't be intercepted by a page; confirm instead when closing would drop several tabs.
      if (workspaceRef.current.tabs.length > 1) {
        event.preventDefault();
        event.returnValue = "";
      }
      if (!workspaceRef.current.tabs.some(isTabDirty)) return;
      flush();
      const hasLocalDraft =
        !pending.current?.journal?.isOk() && !sameWorkspaceDocuments(workspaceRef.current, base.current.workspace);
      if (atRisk.current || hasLocalDraft) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", checkForChanges);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", checkForChanges);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [flush, ready, reportConflict, workspaceRef]);

  return {
    ready,
    persistenceWarning,
    workspaceConflict,
    dismissWorkspaceConflict: () => setWorkspaceConflict("dismissed"),
    reviewWorkspaceConflict: () => setWorkspaceConflict("open"),
    isSwitchingWorkspace: () => switching.current,
    openNewerWorkspace: () => {
      if (!clearTabDraft()) return false;
      switching.current = true;
      window.location.reload();
      return true;
    },
  };
}
