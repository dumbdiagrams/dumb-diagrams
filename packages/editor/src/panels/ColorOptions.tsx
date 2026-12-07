import type { EdgeColor } from "@dumb-diagrams/runtime/core";
import { EDGE_COLOR_VALUES } from "@dumb-diagrams/runtime/core";

const BOUNDARY_COLOR_OPTIONS: Array<{ id: EdgeColor; label: string }> = [
  { id: "graphite", label: "Navy" },
  { id: "blue", label: "Slate" },
  { id: "teal", label: "Teal" },
  { id: "purple", label: "Purple" },
  { id: "amber", label: "Orange" },
  { id: "coral", label: "Coral" },
  { id: "red", label: "Red" },
  { id: "green", label: "Green" },
];

/** Color swatches with a "Default" choice. A null value means the selected items differ, so nothing is checked. */
export function ColorOptions({
  label,
  value,
  defaultTitle,
  onChange,
}: {
  label: string;
  value: EdgeColor | undefined | null;
  defaultTitle: string;
  onChange: (color: EdgeColor | undefined) => void;
}) {
  return (
    <div className="edge-color-options boundary-color-options" role="radiogroup" aria-label={label}>
      <button
        className={`edge-color-option edge-color-auto${value === undefined ? " is-active" : ""}`}
        type="button"
        role="radio"
        aria-checked={value === undefined}
        onClick={() => onChange(undefined)}
        title={defaultTitle}
      >
        <span className="edge-color-swatch is-auto" aria-hidden="true" />
        <span>Default</span>
      </button>
      {BOUNDARY_COLOR_OPTIONS.map((option) => (
        <button
          key={option.id}
          className={`edge-color-option${value === option.id ? " is-active" : ""}`}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          onClick={() => onChange(option.id)}
          title={option.label}
        >
          <span
            className="edge-color-swatch"
            style={{ backgroundColor: EDGE_COLOR_VALUES[option.id] }}
            aria-hidden="true"
          />
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}
