import type { ComponentType } from "react";

import { NOTE_DRAG_MIME } from "../catalog-dnd";
import { IconCode, IconGroups, IconLayers, IconNote, IconResources, IconSelect, IconText } from "./icons";

export type ToolId =
  | "select"
  | "resources"
  | "groups"
  /** @deprecated The legacy Connector dock mode is hidden; use direct icon quick-connect. */
  | "connector"
  | "code"
  | "layers"
  | "note"
  | "text";

const TOOLS: Array<{
  id: ToolId;
  label: string;
  shortcut?: string;
  Icon: ComponentType;
}> = [
  { id: "select", label: "Select", shortcut: "V", Icon: IconSelect },
  { id: "groups", label: "Boundaries", Icon: IconGroups },
  { id: "resources", label: "Resources", Icon: IconResources },
  { id: "text", label: "Text", shortcut: "T", Icon: IconText },
  { id: "note", label: "Add note", Icon: IconNote },
  { id: "layers", label: "Layers", Icon: IconLayers },
  { id: "code", label: "Source", Icon: IconCode },
];

export function ToolDock({ active, onChange }: { active: ToolId; onChange: (tool: ToolId) => void }) {
  return (
    <nav className="tool-dock" aria-label="Diagram tools">
      {TOOLS.map((tool) => (
        <button
          key={tool.id}
          type="button"
          className={active === tool.id ? "is-active" : ""}
          onClick={() => onChange(tool.id)}
          title={`${tool.label}${tool.shortcut ? ` (${tool.shortcut})` : ""}${tool.id === "text" ? " · Click, or drag onto the canvas" : ""}`}
          aria-label={tool.label}
          aria-pressed={active === tool.id}
          // Text can be dragged straight onto the canvas as a ready-to-edit text item.
          draggable={tool.id === "text"}
          onDragStart={
            tool.id === "text"
              ? (event) => {
                  event.dataTransfer.effectAllowed = "copy";
                  event.dataTransfer.setData(NOTE_DRAG_MIME, "text");
                  event.dataTransfer.setData("text/plain", "Text");
                }
              : undefined
          }
        >
          <tool.Icon />
          {tool.shortcut && (
            <span className="tool-key" aria-hidden="true">
              {tool.shortcut}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}
