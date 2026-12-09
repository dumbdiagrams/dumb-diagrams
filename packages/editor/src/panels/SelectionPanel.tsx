import type {
  Annotation,
  DiagramDocument,
  Edge,
  EdgeKind,
  EdgeStyle,
  Group,
  LayoutResult,
  Resource,
} from "@dumb-diagrams/runtime/core";
import { GRAMMAR } from "@dumb-diagrams/runtime/grammar-aws";
import { useId } from "react";

import {
  annotationStyle,
  resourceIconSize,
  setAnnotationStyle,
  setBoundaryAppearance,
  setGroupIconHidden,
  setGroupLabelPosition,
  setResourceIconSize,
  setResourceLabelPosition,
  setResourcesMainLabelHidden,
  updateEdge,
  updateEdgePreservingLayout,
} from "../editor-model";
import { boundaryLabelPosition, boundaryLineStyle, canHideBoundaryIcon } from "../model/boundary-display";
import { alignableTargets, type AlignAxis, type DistributeAxis } from "../model/object-alignment";
import { hasMainLabel } from "../model/resource-display";
import { describeSelection, selectedItems, sharedValue, unselectedContents } from "../model/selection-summary";
import type { Selection } from "../model/types";
import { FloatingPanel } from "../ui/FloatingPanel";
import {
  IconAlignBottom,
  IconAlignCenter,
  IconAlignLeft,
  IconAlignMiddle,
  IconAlignRight,
  IconAlignTop,
  IconDistributeHorizontal,
  IconDistributeVertical,
} from "../ui/icons";
import { Keycaps } from "../ui/Keycaps";
import { NoteStyleOptions } from "./AnnotationControls";
import { ColorOptions } from "./ColorOptions";

type Change = (doc: DiagramDocument) => DiagramDocument;
type Apply = (change: Change) => void;

const ALIGN_GROUPS: ReadonlyArray<{
  key: "horizontal" | "vertical";
  label: string;
  align: ReadonlyArray<{ axis: AlignAxis; label: string; hint: string; Icon: typeof IconAlignLeft }>;
}> = [
  {
    key: "horizontal",
    label: "Horizontal",
    align: [
      { axis: "left", label: "Align left", hint: "Match left edges", Icon: IconAlignLeft },
      { axis: "center", label: "Align center", hint: "Match horizontal centers", Icon: IconAlignCenter },
      { axis: "right", label: "Align right", hint: "Match right edges", Icon: IconAlignRight },
    ],
  },
  {
    key: "vertical",
    label: "Vertical",
    align: [
      { axis: "top", label: "Align top", hint: "Match top edges", Icon: IconAlignTop },
      { axis: "middle", label: "Align middle", hint: "Match vertical centers", Icon: IconAlignMiddle },
      { axis: "bottom", label: "Align bottom", hint: "Match bottom edges", Icon: IconAlignBottom },
    ],
  },
];

const DISTRIBUTE_CONTROLS: ReadonlyArray<{
  axis: DistributeAxis;
  label: string;
  hint: string;
  Icon: typeof IconDistributeHorizontal;
}> = [
  {
    axis: "horizontal",
    label: "Distribute horizontally",
    hint: "Equal horizontal spacing",
    Icon: IconDistributeHorizontal,
  },
  {
    axis: "vertical",
    label: "Distribute vertically",
    hint: "Equal vertical spacing",
    Icon: IconDistributeVertical,
  },
];

/**
 * Properties of several selected items at once. It offers only settings that every item of a kind has,
 * and each choice edits all of them as one undoable change. Names and other per-item fields stay in the
 * single-item panels.
 */
export function SelectionPanel({
  doc,
  layout,
  selection,
  onApply,
  onSelect,
  onAlign,
  onDistribute,
  onDelete,
  onClose,
}: {
  doc: DiagramDocument;
  layout: LayoutResult;
  selection: Selection;
  onApply: Apply;
  onSelect: (selection: Selection) => void;
  onAlign: (axis: AlignAxis) => void;
  onDistribute: (axis: DistributeAxis) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const alignGroupId = useId();
  const items = selectedItems(doc, selection);
  const inside = unselectedContents(doc, selection);
  const alignableCount = alignableTargets(doc, selection, layout).length;
  const sections = [
    {
      title: "Services",
      count: items.resources.length,
      settings: <ServiceSettings resources={items.resources} layout={layout} onApply={onApply} />,
    },
    {
      title: "Boundaries",
      count: items.groups.length,
      settings: <BoundarySettings groups={items.groups} onApply={onApply} />,
    },
    {
      title: "Connectors",
      count: items.edges.length,
      settings: <ConnectorSettings edges={items.edges} layout={layout} onApply={onApply} />,
    },
    {
      title: "Notes",
      count: items.annotations.length,
      settings: <NoteSettings annotations={items.annotations} doc={doc} onApply={onApply} />,
    },
  ].filter((section) => section.count > 0);
  return (
    <FloatingPanel
      className="inspector-sheet"
      title={`${selection.length} selected`}
      subtitle={describeSelection(items)}
      onClose={onClose}
      width={332}
    >
      {alignableCount >= 2 && (
        <section className="property-section align-section">
          <div className="align-panel-groups" role="group" aria-label="Align selection">
            <div className="align-axis-pair">
              {ALIGN_GROUPS.map((group) => {
                const labelId = `${alignGroupId}-${group.key}`;
                return (
                  <div key={group.key} className="align-axis-group">
                    <span className="property-control-label align-axis-label" id={labelId}>
                      {group.label}
                    </span>
                    <div className="align-toolbar" role="group" aria-labelledby={labelId}>
                      {group.align.map(({ axis, label, hint, Icon }) => {
                        const tooltipId = `${alignGroupId}-${axis}-tip`;
                        return (
                          <span key={axis} className="align-tooltip-control">
                            <button
                              type="button"
                              className="align-icon-button"
                              aria-label={label}
                              aria-describedby={tooltipId}
                              onClick={() => onAlign(axis)}
                            >
                              <Icon />
                            </button>
                            <span id={tooltipId} className="align-tooltip" role="tooltip">
                              <strong>{label}</strong>
                              <span>{hint}</span>
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            {alignableCount >= 3 && (
              <div className="align-distribute-row">
                <span className="property-control-label align-axis-label" id={`${alignGroupId}-distribute`}>
                  Distribute
                </span>
                <div className="align-toolbar" role="group" aria-labelledby={`${alignGroupId}-distribute`}>
                  {DISTRIBUTE_CONTROLS.map(({ axis, label, hint, Icon }) => {
                    const tooltipId = `${alignGroupId}-dist-${axis}-tip`;
                    return (
                      <span key={axis} className="align-tooltip-control">
                        <button
                          type="button"
                          className="align-icon-button"
                          aria-label={label}
                          aria-describedby={tooltipId}
                          onClick={() => onDistribute(axis)}
                        >
                          <Icon />
                        </button>
                        <span id={tooltipId} className="align-tooltip" role="tooltip">
                          <strong>{label}</strong>
                          <span>{hint}</span>
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
      {inside.length > 0 && (
        <section className="property-section">
          <p className="property-hint">
            {inside.length === 1 ? "1 item" : `${inside.length} items`} inside the selected boundaries{" "}
            {inside.length === 1 ? "is" : "are"} not selected.
          </p>
          <button className="secondary-button" type="button" onClick={() => onSelect([...selection, ...inside])}>
            Select contents too
          </button>
        </section>
      )}
      {sections.map((section, index) => (
        <KindSection key={section.title} title={section.title} count={section.count} open={index === 0}>
          {section.settings}
        </KindSection>
      ))}
      <div className="inspector-footer">
        <button className="danger-button" type="button" onClick={onDelete}>
          Delete {selection.length} items
        </button>
        <span className="inspector-footer-hint">
          <Keycaps shortcut="⌫" /> also deletes
        </span>
      </div>
    </FloatingPanel>
  );
}

/** One change applied to each item that needs it; nothing is recorded when none does. */
function applyToEach<Item extends { id: string }>(
  onApply: Apply,
  items: readonly Item[],
  differs: (item: Item) => boolean,
  change: (doc: DiagramDocument, id: string) => DiagramDocument,
) {
  const ids = items.filter(differs).map((item) => item.id);
  if (ids.length) onApply((doc) => ids.reduce(change, doc));
}

function ServiceSettings({
  resources,
  layout,
  onApply,
}: {
  resources: Resource[];
  layout: LayoutResult;
  onApply: Apply;
}) {
  const hidden = (resource: Resource) => Boolean(resource.label.hideService);
  const position = (resource: Resource) => resource.label.position ?? "bottom";
  // Unlabelled custom icons have nothing to show or hide, so they neither offer the choice nor mix it.
  const labelled = resources.filter(hasMainLabel);
  return (
    <>
      {labelled.length > 0 && (
        <Choices
          label="Main labels"
          value={sharedValue(labelled, hidden)}
          options={[
            [false, "Show all"],
            [true, "Hide all"],
          ]}
          onChange={(next) => {
            const ids = labelled.filter((resource) => hidden(resource) !== next).map((resource) => resource.id);
            if (ids.length) onApply((doc) => setResourcesMainLabelHidden(doc, ids, next, layout));
          }}
        />
      )}
      <Choices
        label="Label position"
        value={sharedValue(resources, position)}
        options={[
          ["bottom", "Below"],
          ["top", "Above"],
          ["left", "Left"],
          ["right", "Right"],
        ]}
        columns={4}
        onChange={(next) =>
          applyToEach(
            onApply,
            resources,
            (resource) => position(resource) !== next,
            (doc, id) => setResourceLabelPosition(doc, id, next, layout),
          )
        }
      />
      <Choices
        label="Icon size"
        value={sharedValue(resources, resourceIconSize)}
        options={[
          ["normal", `Normal (${GRAMMAR.iconPrimary}px)`],
          ["small", `Small (${GRAMMAR.iconSecondary}px)`],
        ]}
        onChange={(next) =>
          applyToEach(
            onApply,
            resources,
            (resource) => resourceIconSize(resource) !== next,
            (doc, id) => setResourceIconSize(doc, id, next),
          )
        }
      />
    </>
  );
}

function BoundarySettings({ groups, onApply }: { groups: Group[]; onApply: Apply }) {
  const style = sharedValue(groups, boundaryLineStyle);
  const color = sharedValue(groups, (group) => group.color ?? "default");
  return (
    <>
      <Choices
        label="Label position"
        value={sharedValue(groups, boundaryLabelPosition)}
        options={[
          ["top-left", "Top left"],
          ["top-right", "Top right"],
        ]}
        onChange={(next) =>
          applyToEach(
            onApply,
            groups,
            (group) => boundaryLabelPosition(group) !== next,
            (doc, id) => setGroupLabelPosition(doc, id, next),
          )
        }
      />
      <Choices
        label="Boundary line"
        value={style}
        options={[
          ["solid", "Solid"],
          ["dashed", "Dashed"],
          ["none", "None"],
        ]}
        onChange={(next) =>
          applyToEach(
            onApply,
            groups,
            (group) => boundaryLineStyle(group) !== next,
            (doc, id) => setBoundaryAppearance(doc, id, { style: next }),
          )
        }
      />
      {style !== "none" && (
        <>
          <ChoiceLabel label="Boundary color" mixed={color === null} />
          <ColorOptions
            label="Boundary color"
            value={color === "default" ? undefined : color}
            defaultTitle="Use each boundary type's default color"
            onChange={(next) =>
              applyToEach(
                onApply,
                groups,
                (group) => group.color !== next,
                (doc, id) => setBoundaryAppearance(doc, id, { color: next }),
              )
            }
          />
          <Choices
            label="Interior fill"
            value={sharedValue(groups, (group) => group.fill ?? "subtle")}
            options={[
              ["subtle", "Subtle"],
              ["none", "None"],
            ]}
            onChange={(next) =>
              applyToEach(
                onApply,
                groups,
                (group) => (group.fill ?? "subtle") !== next,
                (doc, id) => setBoundaryAppearance(doc, id, { fill: next }),
              )
            }
          />
        </>
      )}
      {groups.every(canHideBoundaryIcon) && (
        <Choices
          label="Boundary icons"
          value={sharedValue(groups, (group) => Boolean(group.hideIcon))}
          options={[
            [false, "Show all"],
            [true, "Hide all"],
          ]}
          onChange={(next) =>
            applyToEach(
              onApply,
              groups,
              (group) => Boolean(group.hideIcon) !== next,
              (doc, id) => setGroupIconHidden(doc, id, next),
            )
          }
        />
      )}
    </>
  );
}

function ConnectorSettings({ edges, layout, onApply }: { edges: Edge[]; layout: LayoutResult; onApply: Apply }) {
  const kind = (edge: Edge): EdgeKind => edge.kind ?? "flow";
  const color = sharedValue(edges, (edge) => edge.color ?? "default");
  return (
    <>
      <Choices<EdgeKind>
        label="Meaning"
        value={sharedValue(edges, kind)}
        options={[
          ["flow", "Flow"],
          ["bidirectional", "Bidirectional"],
          ["peer", "Peer"],
          ["fail", "Failure"],
        ]}
        onChange={(next) =>
          applyToEach(
            onApply,
            edges,
            (edge) => kind(edge) !== next,
            (doc, id) => updateEdgePreservingLayout(doc, id, { kind: next }, layout),
          )
        }
      />
      <Choices<EdgeStyle>
        label="Line"
        value={sharedValue(edges, (edge) => edge.style)}
        options={[
          ["solid", "Solid"],
          ["dashed", "Dashed"],
        ]}
        onChange={(next) =>
          applyToEach(
            onApply,
            edges,
            (edge) => edge.style !== next,
            (doc, id) => updateEdge(doc, id, { style: next }),
          )
        }
      />
      <ChoiceLabel label="Color" mixed={color === null} />
      <ColorOptions
        label="Connector color"
        value={color === "default" ? undefined : color}
        defaultTitle="Follow each connector's meaning"
        onChange={(next) =>
          applyToEach(
            onApply,
            edges,
            (edge) => edge.color !== next,
            (doc, id) => updateEdge(doc, id, { color: next }),
          )
        }
      />
    </>
  );
}

function NoteSettings({
  annotations,
  doc,
  onApply,
}: {
  annotations: Annotation[];
  doc: DiagramDocument;
  onApply: Apply;
}) {
  const style = sharedValue(annotations, annotationStyle);
  return (
    <>
      <ChoiceLabel label="Note style" mixed={style === null} />
      <NoteStyleOptions
        selectedStyle={style ?? undefined}
        onStyleChange={(next) =>
          applyToEach(
            onApply,
            annotations,
            (note) => annotationStyle(note) !== next && !doc.views[0]?.annotations?.[note.id]?.locked,
            (current, id) => setAnnotationStyle(current, id, next),
          )
        }
      />
    </>
  );
}

/** One kind of item. Only the first kind starts open, so the others are listed without scrolling. */
function KindSection({
  title,
  count,
  open,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="inspector-advanced selection-kind" open={open}>
      <summary>
        {title} · {count}
      </summary>
      <section className="property-section" aria-label={title}>
        {children}
      </section>
    </details>
  );
}

function ChoiceLabel({ id, label, mixed }: { id?: string; label: string; mixed: boolean }) {
  return (
    <div className="inspector-label-row">
      <span className="property-control-label" id={id}>
        {label}
      </span>
      {mixed && <span className="input-limit">Mixed</span>}
    </div>
  );
}

/** A segmented choice for several items; no segment is pressed while they differ. */
function Choices<Value extends string | boolean>({
  label,
  value,
  options,
  columns,
  onChange,
}: {
  label: string;
  value: Value | null;
  options: ReadonlyArray<readonly [Value, string]>;
  columns?: 3 | 4;
  onChange: (value: Value) => void;
}) {
  const id = useId();
  const columnClass = columns === 4 ? " button-quad" : columns === 3 || options.length === 3 ? " button-triplet" : "";
  return (
    <>
      <ChoiceLabel id={id} label={label} mixed={value === null} />
      <div className={`button-pair${columnClass}`} role="group" aria-labelledby={id}>
        {options.map(([option, text]) => (
          <button
            key={text}
            type="button"
            className={value === option ? "is-active" : ""}
            aria-pressed={value === option}
            onClick={() => onChange(option)}
          >
            {text}
          </button>
        ))}
      </div>
    </>
  );
}
