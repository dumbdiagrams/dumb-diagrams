import type { ClipboardEvent as ReactClipboardEvent } from "react";
import { describe, expect, it, vi } from "vitest";

import { rejectOversizedPaste } from "./text-input";

function pasteEvent(value: string, pasted: string, selectionStart?: number, selectionEnd?: number) {
  const preventDefault = vi.fn();
  const event = {
    currentTarget: {
      value,
      selectionStart: selectionStart ?? null,
      selectionEnd: selectionEnd ?? null,
    },
    clipboardData: {
      getData: () => pasted,
    },
    preventDefault,
  } as unknown as ReactClipboardEvent<HTMLInputElement>;
  return { event, preventDefault };
}

describe("rejectOversizedPaste", () => {
  it("allows pastes whose resulting character length stays within the limit", () => {
    const onReject = vi.fn();
    const { event, preventDefault } = pasteEvent("hello", " world", 5, 5);
    rejectOversizedPaste(event, 11, onReject);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();
  });

  it("accounts for selected text being replaced by the pasted string", () => {
    const onReject = vi.fn();
    const { event, preventDefault } = pasteEvent("abcdef", "1234", 1, 5); // "a" + "1234" + "f" = 6 chars
    rejectOversizedPaste(event, 6, onReject);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();
  });

  it("prevents default and notifies when the pasted result exceeds the limit", () => {
    const onReject = vi.fn();
    const { event, preventDefault } = pasteEvent("hello", "🚀🎉✨", 5, 5); // 5 + 3 = 8 characters
    rejectOversizedPaste(event, 7, onReject);
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(onReject).toHaveBeenCalledOnce();
  });
});
