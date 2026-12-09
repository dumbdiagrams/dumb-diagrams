import { useEffect, useRef, useState } from "react";
import type { NodeGeom, Point } from "@dumb-diagrams/runtime/core";
import { DIAGRAM_LIMITS } from "@dumb-diagrams/runtime/core";
import { GRAMMAR } from "@dumb-diagrams/runtime/grammar-aws";

const MIN_WIDTH = 72;
const MAX_WIDTH = 320;
const PADDING = 18;
/** Average glyph width as a share of the font size, to size the field to what is typed. */
const GLYPH_WIDTH = 0.62;

/** A text field over a resource's main label, in artboard coordinates. */
export function ResourceInlineEditor({
  node,
  canvasOrigin,
  initial,
  placeholder,
  onFinish,
  onCancel,
}: {
  node: NodeGeom;
  canvasOrigin: Point;
  initial: string;
  placeholder: string;
  onFinish: (value: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [length, setLength] = useState(initial.length);
  // Leaving the field removes it, which blurs it once more; only the first outcome counts.
  const settled = useRef(false);
  const settle = (outcome: () => void) => {
    if (settled.current) return;
    settled.current = true;
    outcome();
  };

  useEffect(() => {
    // Waits out the second click of the double-click, which would otherwise take the focus back.
    const frame = window.requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const typed = length * GRAMMAR.serviceFontSize * GLYPH_WIDTH;
  const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, node.label.w + PADDING, typed + PADDING));
  const height = Math.max(1, node.serviceLines?.length ?? 1) * GRAMMAR.labelLineHeight + 6;
  const labelBelowIcon = node.label.h === 0 || node.label.y >= node.icon.y + node.icon.h - 2;
  const top =
    (labelBelowIcon ? Math.max(node.label.y, node.icon.y + node.icon.h + 5) : node.label.y) - canvasOrigin.y - 2;

  return (
    <input
      ref={ref}
      className="resource-inline-editor"
      data-interactive="true"
      data-editing-resource-id={node.id}
      aria-label="Edit main label"
      defaultValue={initial}
      placeholder={placeholder}
      maxLength={DIAGRAM_LIMITS.labelCharacters}
      style={{
        left: node.icon.x + node.icon.w / 2 - width / 2 - canvasOrigin.x,
        top,
        width,
        height,
        fontSize: GRAMMAR.serviceFontSize,
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault();
          settle(onCancel);
        } else if (event.key === "Enter") {
          event.preventDefault();
          const { value } = event.currentTarget;
          settle(() => onFinish(value));
        }
      }}
      onChange={(event) => setLength(event.target.value.length)}
      onBlur={(event) => {
        const { value } = event.currentTarget;
        settle(() => onFinish(value));
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
    />
  );
}
