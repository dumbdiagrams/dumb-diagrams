import { describe, expect, it } from "vitest";

import type { FileSystemHandleLike } from "./file-save";
import { mergeFileSyncStatuses, withHandleWrite } from "./use-file-actions";

function fakeHandle(name: string): FileSystemHandleLike {
  return {
    kind: "file",
    name,
    getFile: async () => new File([], name),
    createWritable: async () => ({
      write: async () => undefined,
      close: async () => undefined,
    }),
  };
}

describe("withHandleWrite", () => {
  it("serializes writes to the same handle, recovers from errors, and cleans up the queue", async () => {
    const queues = new Map<FileSystemHandleLike, Promise<void>>();
    const handle = fakeHandle("demo.dgm");
    const events: string[] = [];
    let firstStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      firstStarted = resolve;
    });
    let releaseFirst!: () => void;

    const first = withHandleWrite(queues, handle, async () => {
      events.push("first:start");
      firstStarted();
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      events.push("first:end");
      return "one";
    });
    const second = withHandleWrite(queues, handle, async () => {
      events.push("second:fail");
      throw new Error("disk full");
    });
    const third = withHandleWrite(queues, handle, async () => {
      events.push("third:run");
      return "three";
    });

    await started;
    expect(events).toEqual(["first:start"]);
    releaseFirst();

    await expect(first).resolves.toBe("one");
    await expect(second).rejects.toThrow("disk full");
    await expect(third).resolves.toBe("three");
    expect(events).toEqual(["first:start", "first:end", "second:fail", "third:run"]);
    expect(queues.size).toBe(0);
  });

  it("allows concurrent writes to distinct handles", async () => {
    const queues = new Map<FileSystemHandleLike, Promise<void>>();
    const a = fakeHandle("a.dgm");
    const b = fakeHandle("b.dgm");
    let releaseA!: () => void;
    const events: string[] = [];

    const writeA = withHandleWrite(queues, a, async () => {
      events.push("a:start");
      await new Promise<void>((resolve) => {
        releaseA = resolve;
      });
      events.push("a:end");
    });
    const writeB = withHandleWrite(queues, b, async () => {
      events.push("b:done");
    });

    await writeB;
    expect(events).toEqual(["a:start", "b:done"]);
    releaseA();
    await writeA;
    expect(queues.size).toBe(0);
  });
});

describe("mergeFileSyncStatuses", () => {
  it("overlays autosave status onto healthy tabs while preserving conflict and invalid precedence", () => {
    const merged = mergeFileSyncStatuses(
      {
        watching: { status: "watching", filename: "a.dgm" },
        conflict: { status: "conflict", filename: "b.dgm" },
        invalid: { status: "invalid", filename: "c.dgm" },
      },
      {
        watching: "saving",
        conflict: "unsaved",
        invalid: "save-error",
        orphan: "saving",
      },
    );

    expect(merged).toEqual({
      watching: { status: "saving", filename: "a.dgm" },
      conflict: { status: "conflict", filename: "b.dgm" },
      invalid: { status: "invalid", filename: "c.dgm" },
    });
  });
});
