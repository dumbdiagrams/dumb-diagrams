import { useEffect, useMemo, useRef, useState } from "react";
import type {
  DiagramDocument,
  LayoutResult,
  AnnotationStyle,
  BoundaryFill,
  BoundaryStyle,
  EdgeColor,
  ResourceLabelPosition,
  GroupLabelPosition,
  TextFontFamily,
  TextAlign,
} from "@dumb-diagrams/runtime/core";
import { DIAGRAM_LIMITS, characterLength, effectiveResourceLabel } from "@dumb-diagrams/runtime/core";
import { boundaryLabelPosition, boundaryLineStyle, canHideBoundaryIcon } from "../model/boundary-display";
import { customIconUrl, hasMainLabel, resourceName } from "../model/resource-display";
import {
  catalogIconUrl,
  getCatalogEntry,
  listBrowsableAssets,
  searchAssets,
  type CatalogProviderFilter,
  type UserCloudProvider,
} from "@dumb-diagrams/runtime/catalog";
import { GRAMMAR } from "@dumb-diagrams/runtime/grammar-aws";
import {
  primarySelection,
  annotationStyle,
  resourceIconSize,
  MAX_EDGE_STEP,
  type ResourceIconSize,
} from "../editor-model";
import type { Selection, SelectionItem } from "../model/types";
import { FloatingPanel } from "../ui/FloatingPanel";
import { Keycaps } from "../ui/Keycaps";
import { IconNote, IconResources } from "../ui/icons";
import { rejectOversizedPaste } from "../ui/text-input";
import { TextFormattingControls, NoteStyleOptions } from "./AnnotationControls";
import { ColorOptions } from "./ColorOptions";

const INSPECTOR_KIND_LABELS: Record<SelectionItem["kind"], string> = {
  resource: "Service",
  group: "Boundary",
  edge: "Connection",
  annotation: "Note",
};

const SWAP_PROVIDER_LABELS: ReadonlyArray<{ id: CatalogProviderFilter; label: string }> = [
  { id: "aws", label: "AWS" },
  { id: "gcp", label: "GCP" },
  { id: "azure", label: "Azure" },
  { id: "cloud-agnostic", label: "Cloud" },
  { id: "resources", label: "Resources" },
];

// Keep the inline swap grid light on 8 GB laptops (max 24 decoded SVGs mounted at once).
const SWAP_RESULTS_LIMIT = 24;

export function Inspector({
  doc,
  layout,
  selection,
  lockedProvider,
  onRename,
  onTextChange,
  onTextEditStart,
  onTextEditFinish,
  onTextEditCancel,
  onLimitError,
  onSetIconSize,
  onSwapResourceType,
  onSetResourceLabelPosition,
  onSetGroupLabelPosition,
  onSetGroupIconHidden,
  onSetResourceMainLabel,
  onSetResourceMainLabelHidden,
  onSetBoundaryAppearance,
  onSetAnnotationStyle,
  onSetTextFormat,
  onUpdateGroupStep,
  onDelete,
  onClose,
}: {
  doc: DiagramDocument;
  layout: LayoutResult;
  selection: Selection;
  lockedProvider?: UserCloudProvider;
  onRename: (label: string) => void;
  onTextChange: (label: string) => void;
  onTextEditStart: (item: SelectionItem, originalText: string) => void;
  onTextEditFinish: (text: string) => void;
  onTextEditCancel: (originalText: string) => void;
  onLimitError: (message: string) => void;
  onSetIconSize: (size: ResourceIconSize) => void;
  onSwapResourceType?: (nextType: string) => void;
  onSetResourceLabelPosition: (position: ResourceLabelPosition) => void;
  onSetGroupLabelPosition: (position: GroupLabelPosition) => void;
  onSetGroupIconHidden: (hidden: boolean) => void;
  onSetResourceMainLabel: (label: string) => void;
  onSetResourceMainLabelHidden: (hidden: boolean) => void;
  onSetBoundaryAppearance: (patch: { style?: BoundaryStyle; color?: EdgeColor; fill?: BoundaryFill }) => void;
  onSetAnnotationStyle: (style: AnnotationStyle) => void;
  onSetTextFormat: (format: { font?: TextFontFamily; fontSize?: number; align?: TextAlign; theme?: string }) => void;
  onUpdateGroupStep: (step?: number) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const item = primarySelection(selection);
  const resource = item?.kind === "resource" ? doc.resources.find((candidate) => candidate.id === item.id) : undefined;
  const group = item?.kind === "group" ? doc.groups.find((candidate) => candidate.id === item.id) : undefined;
  const canHideGroupIcon = Boolean(group && canHideBoundaryIcon(group));
  const annotation =
    item?.kind === "annotation" ? doc.annotations.find((candidate) => candidate.id === item.id) : undefined;

  const resourceServiceLabel = resource
    ? layout.nodes.find((candidate) => candidate.id === resource.id)?.serviceLabel
    : undefined;
  const isCustomResource = Boolean(resource?.props.iconAsset);
  const resourceLabel = resource ? effectiveResourceLabel(resource) : undefined;
  const canHideMainLabel = Boolean(resource && hasMainLabel(resource));
  const title = resource
    ? resourceName(resource, resourceServiceLabel ?? resource.id)
    : group
      ? group.label || "Group"
      : (annotation?.text ?? item?.id ?? "Selection");

  const editableLabel = resource ? (resourceLabel?.role ?? "") : group ? group.label : title;
  const [labelDraft, setLabelDraft] = useState(editableLabel);
  const [mainLabelDraft, setMainLabelDraft] = useState(resourceLabel?.service ?? "");
  const mainLabelTarget = resource?.id ?? "";
  const mainLabelSaved = resourceLabel?.service ?? "";
  useEffect(() => {
    setMainLabelDraft(mainLabelSaved);
  }, [mainLabelTarget, mainLabelSaved]);
  const annotationTextAtFocus = useRef(annotation?.text ?? "");
  const labelTextareaRef = useRef<HTMLTextAreaElement>(null);
  const draftTarget = item ? `${item.kind}:${item.id}` : "";
  const previousDraftTarget = useRef(draftTarget);
  useEffect(() => {
    const changedTarget = previousDraftTarget.current !== draftTarget;
    previousDraftTarget.current = draftTarget;
    // Worker results can lag behind the current keystroke. Keep the focused
    // field's draft authoritative until the edit finishes or selection changes.
    if (!changedTarget && annotation && document.activeElement === labelTextareaRef.current) return;
    setLabelDraft(editableLabel);
  }, [editableLabel, draftTarget, annotation?.id]);
  const authoredResourceLabelPosition: ResourceLabelPosition = resource?.label.position ?? "bottom";
  const [resourceLabelPositionDraft, setResourceLabelPositionDraft] =
    useState<ResourceLabelPosition>(authoredResourceLabelPosition);
  useEffect(() => {
    setResourceLabelPositionDraft(authoredResourceLabelPosition);
  }, [resource?.id, authoredResourceLabelPosition]);
  const authoredResourceIconSize = resource ? resourceIconSize(resource) : "normal";
  const [resourceIconSizeDraft, setResourceIconSizeDraft] = useState<ResourceIconSize>(authoredResourceIconSize);
  useEffect(() => {
    setResourceIconSizeDraft(authoredResourceIconSize);
  }, [resource?.id, authoredResourceIconSize]);
  const authoredGroupLabelPosition: GroupLabelPosition = group ? boundaryLabelPosition(group) : "top-left";
  const [groupLabelPositionDraft, setGroupLabelPositionDraft] =
    useState<GroupLabelPosition>(authoredGroupLabelPosition);
  useEffect(() => {
    setGroupLabelPositionDraft(authoredGroupLabelPosition);
  }, [group?.id, authoredGroupLabelPosition]);

  const catalogType = resource?.type ?? group?.type;
  // A custom icon only borrows a catalog type, so none of that type's name or picture applies.
  const catalogEntry = catalogType && !isCustomResource ? getCatalogEntry(catalogType) : undefined;
  const swapProviders = useMemo(
    () =>
      SWAP_PROVIDER_LABELS.filter(
        ({ id }) => !lockedProvider || id === lockedProvider || id === "cloud-agnostic" || id === "resources",
      ),
    [lockedProvider],
  );
  const defaultSwapProvider: CatalogProviderFilter =
    catalogEntry?.provider && swapProviders.some((item) => item.id === catalogEntry.provider)
      ? catalogEntry.provider
      : (lockedProvider ?? "aws");
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapQuery, setSwapQuery] = useState("");
  const [swapProvider, setSwapProvider] = useState<CatalogProviderFilter>(defaultSwapProvider);
  const swapInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSwapOpen(false);
    setSwapQuery("");
    setSwapProvider(defaultSwapProvider);
  }, [resource?.id, defaultSwapProvider]);

  useEffect(() => {
    if (swapOpen) swapInputRef.current?.focus();
  }, [swapOpen]);

  const swapMatches = useMemo(() => {
    if (!swapOpen || !resource) return { items: [], total: 0 };
    const trimmed = swapQuery.trim();
    const list = trimmed
      ? searchAssets(trimmed, swapProvider).filter((entry) => entry.assetKind === "resource")
      : listBrowsableAssets(swapProvider, "resources");
    return { items: list.slice(0, SWAP_RESULTS_LIMIT), total: list.length };
  }, [swapOpen, resource, swapQuery, swapProvider]);
  const customIcon = resource && customIconUrl(doc, resource);
  const headerIcon = customIcon ? (
    <img src={customIcon} alt="" draggable={false} width={28} height={28} />
  ) : catalogEntry ? (
    <img src={catalogIconUrl(catalogEntry.browserPath)} alt="" draggable={false} width={28} height={28} />
  ) : annotation ? (
    <IconNote aria-hidden="true" />
  ) : resource || group ? (
    <IconResources aria-hidden="true" />
  ) : undefined;

  return (
    <FloatingPanel
      className="inspector-sheet"
      icon={headerIcon}
      title={title}
      subtitle={
        item
          ? item.kind === "annotation" && annotation && annotationStyle(annotation) === "text"
            ? "Text"
            : INSPECTOR_KIND_LABELS[item.kind]
          : "Selection"
      }
      onClose={onClose}
      width={332}
    >
      {resource && (
        <div className="property-section inspector-label-section">
          <div className="inspector-label-row">
            <label htmlFor="inspector-main-label">Main label</label>
            <span className="input-limit" aria-live="polite">
              {characterLength(mainLabelDraft)} / {DIAGRAM_LIMITS.labelCharacters}
            </span>
          </div>
          <input
            id="inspector-main-label"
            value={mainLabelDraft}
            placeholder={
              isCustomResource ? "No label" : (catalogEntry?.serviceName ?? resourceServiceLabel ?? "Service name")
            }
            maxLength={DIAGRAM_LIMITS.labelCharacters}
            disabled={canHideMainLabel && Boolean(resource.label.hideService)}
            onChange={(event) => setMainLabelDraft(event.target.value)}
            onBlur={() => {
              if (mainLabelDraft.trim() !== mainLabelSaved) onSetResourceMainLabel(mainLabelDraft);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
          {canHideMainLabel && (
            <div className="button-pair" role="group" aria-label="Main label visibility">
              <button
                type="button"
                className={resource.label.hideService ? "" : "is-active"}
                aria-pressed={!resource.label.hideService}
                onClick={() => onSetResourceMainLabelHidden(false)}
              >
                Show main label
              </button>
              <button
                type="button"
                className={resource.label.hideService ? "is-active" : ""}
                aria-pressed={Boolean(resource.label.hideService)}
                onClick={() => onSetResourceMainLabelHidden(true)}
              >
                Hide main label
              </button>
            </div>
          )}
          <p className="property-hint">
            {isCustomResource
              ? "Optional. Custom icons have no label until you write one."
              : "Optional. Rename or hide the default service name; the secondary label below stays."}
          </p>
        </div>
      )}
      {(resource || group || annotation) && (
        <div className="property-section inspector-label-section">
          <div className="inspector-label-row">
            <label htmlFor="inspector-label">{annotation ? "Content" : "Secondary label"}</label>
            <span id="inspector-label-limit" className="input-limit" aria-live="polite">
              {characterLength(labelDraft)} /{" "}
              {annotation ? DIAGRAM_LIMITS.annotationCharacters : DIAGRAM_LIMITS.labelCharacters}
            </span>
          </div>
          {annotation ? (
            <textarea
              ref={labelTextareaRef}
              id="inspector-label"
              value={labelDraft}
              maxLength={DIAGRAM_LIMITS.annotationCharacters}
              rows={5}
              onFocus={() => {
                annotationTextAtFocus.current = annotation.text;
                if (item) onTextEditStart(item, annotation.text);
              }}
              onChange={(event) => {
                setLabelDraft(event.target.value);
                onTextChange(event.target.value);
              }}
              onPaste={(event) =>
                rejectOversizedPaste(event, DIAGRAM_LIMITS.annotationCharacters, () =>
                  onLimitError(`Notes are limited to ${DIAGRAM_LIMITS.annotationCharacters} characters`),
                )
              }
              onBlur={() => {
                onTextEditFinish(labelDraft);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  onTextEditCancel(annotationTextAtFocus.current);
                  setLabelDraft(annotationTextAtFocus.current);
                  event.currentTarget.blur();
                }
              }}
              aria-describedby="inspector-label-limit"
            />
          ) : (
            <input
              id="inspector-label"
              value={labelDraft}
              placeholder={resource ? "Optional label" : group ? "No label" : undefined}
              maxLength={DIAGRAM_LIMITS.labelCharacters}
              onChange={(event) => setLabelDraft(event.target.value)}
              onPaste={(event) =>
                rejectOversizedPaste(event, DIAGRAM_LIMITS.labelCharacters, () =>
                  onLimitError(`Labels are limited to ${DIAGRAM_LIMITS.labelCharacters} characters`),
                )
              }
              onBlur={() => onRename(labelDraft)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              aria-describedby="inspector-label-limit"
            />
          )}
        </div>
      )}
      {annotation && (
        <div className="property-section">
          <span className="property-control-label">Note style</span>
          <NoteStyleOptions selectedStyle={annotationStyle(annotation)} onStyleChange={onSetAnnotationStyle} />
        </div>
      )}
      {annotation && (
        <TextFormattingControls
          idPrefix="inspector"
          font={annotation.font ?? (annotationStyle(annotation) === "code" ? "mono" : "sans")}
          fontSize={
            annotation.fontSize ??
            (annotationStyle(annotation) === "text" ? 14 : annotationStyle(annotation) === "code" ? 13 : 12)
          }
          align={annotation.align ?? "left"}
          noteStyle={annotationStyle(annotation)}
          themeSource={annotation}
          onChange={onSetTextFormat}
        />
      )}
      {resource && onSwapResourceType && (
        <div className="property-section swap-icon-section">
          <span className="property-control-label">Icon</span>
          <div className="swap-icon-summary">
            <span className="swap-icon-current">
              {headerIcon}
              <span className="swap-icon-current-name">
                {catalogEntry?.serviceName ?? (isCustomResource ? "Custom icon" : resource.type)}
              </span>
            </span>
            <button
              type="button"
              className={`swap-icon-toggle${swapOpen ? " is-active" : ""}`}
              aria-expanded={swapOpen}
              onClick={() => setSwapOpen((open) => !open)}
            >
              {swapOpen ? "Done" : "Swap"}
            </button>
          </div>
          {swapOpen && (
            <div className="swap-icon-picker" role="region" aria-label="Swap resource icon">
              {swapProviders.length > 1 && (
                <div className="swap-icon-providers" role="tablist" aria-label="Icon provider">
                  {swapProviders.map((provider) => (
                    <button
                      key={provider.id}
                      type="button"
                      role="tab"
                      aria-selected={swapProvider === provider.id}
                      className={swapProvider === provider.id ? "is-active" : ""}
                      onClick={() => setSwapProvider(provider.id)}
                    >
                      {provider.label}
                    </button>
                  ))}
                </div>
              )}
              <input
                ref={swapInputRef}
                type="search"
                className="swap-icon-search"
                value={swapQuery}
                placeholder="Search icons (e.g. ECS, Lambda, RDS)…"
                aria-label="Search replacement icons"
                onChange={(event) => setSwapQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    setSwapOpen(false);
                  }
                }}
              />
              {swapMatches.items.length > 0 ? (
                <div className="swap-icon-grid" role="listbox" aria-label="Replacement icons">
                  {swapMatches.items.map((entry) => {
                    const isCurrent = !isCustomResource && entry.type === resource.type;
                    return (
                      <button
                        key={entry.type}
                        type="button"
                        role="option"
                        aria-selected={isCurrent}
                        className={`swap-icon-option${isCurrent ? " is-current" : ""}`}
                        title={entry.serviceName}
                        onClick={() => {
                          onSwapResourceType(entry.type);
                          setSwapOpen(false);
                        }}
                      >
                        <img
                          src={catalogIconUrl(entry.browserPath)}
                          alt=""
                          width={24}
                          height={24}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                        />
                        <span>{entry.serviceName}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="swap-icon-empty">No matching icons</p>
              )}
              {swapMatches.total > SWAP_RESULTS_LIMIT && (
                <p className="swap-icon-hint">
                  Showing {SWAP_RESULTS_LIMIT} of {swapMatches.total} — search to narrow
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {resource && (
        <div className="property-section">
          <span className="property-control-label">Icon size</span>
          <div className="button-pair">
            <button
              type="button"
              className={resourceIconSizeDraft === "normal" ? "is-active" : ""}
              onClick={() => {
                setResourceIconSizeDraft("normal");
                onSetIconSize("normal");
              }}
            >
              Normal ({GRAMMAR.iconPrimary}px)
            </button>
            <button
              type="button"
              className={resourceIconSizeDraft === "small" ? "is-active" : ""}
              onClick={() => {
                setResourceIconSizeDraft("small");
                onSetIconSize("small");
              }}
            >
              Small ({GRAMMAR.iconSecondary}px)
            </button>
          </div>
        </div>
      )}
      {resource && (
        <div className="property-section">
          <span className="property-control-label" id="resource-label-position-label">
            Display label position
          </span>
          <div className="button-pair button-quad" role="group" aria-labelledby="resource-label-position-label">
            {(
              [
                ["bottom", "Below"],
                ["top", "Above"],
                ["left", "Left"],
                ["right", "Right"],
              ] as const
            ).map(([position, text]) => (
              <button
                key={position}
                type="button"
                className={resourceLabelPositionDraft === position ? "is-active" : ""}
                aria-pressed={resourceLabelPositionDraft === position}
                onClick={() => {
                  setResourceLabelPositionDraft(position);
                  onSetResourceLabelPosition(position);
                }}
              >
                {text}
              </button>
            ))}
          </div>
          <p className="property-hint">
            Automatic connectors avoid the side occupied by the label unless a straight line to an aligned icon fits.
          </p>
        </div>
      )}
      {group && (
        <div className="property-section">
          <span className="property-control-label" id="group-label-position-label">
            Display label position
          </span>
          <div className="button-pair" role="group" aria-labelledby="group-label-position-label">
            {(
              [
                ["top-left", "Top left"],
                ["top-right", "Top right"],
              ] as const
            ).map(([position, text]) => (
              <button
                key={position}
                type="button"
                className={groupLabelPositionDraft === position ? "is-active" : ""}
                aria-pressed={groupLabelPositionDraft === position}
                onClick={() => {
                  setGroupLabelPositionDraft(position);
                  onSetGroupLabelPosition(position);
                }}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
      )}
      {group && (
        <div className="property-section boundary-appearance-section">
          <span className="property-control-label">Boundary line</span>
          <div className="button-pair button-triplet" role="radiogroup" aria-label="Boundary line style">
            {(["solid", "dashed", "none"] as BoundaryStyle[]).map((style) => {
              const selected = boundaryLineStyle(group) === style;
              return (
                <button
                  key={style}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={selected ? "is-active" : ""}
                  onClick={() => onSetBoundaryAppearance({ style })}
                >
                  {style === "solid" ? "Solid" : style === "dashed" ? "Dashed" : "None"}
                </button>
              );
            })}
          </div>
          {group.style === "none" ? (
            <p className="property-hint">No line or fill is drawn. The items stay grouped.</p>
          ) : (
            <>
              <span className="property-control-label">Boundary color</span>
              <ColorOptions
                label="Boundary color"
                value={group.color}
                defaultTitle="Use the boundary type's default color"
                onChange={(color) => onSetBoundaryAppearance({ color })}
              />
              <span className="property-control-label">Interior fill</span>
              <div className="button-pair" role="radiogroup" aria-label="Boundary fill">
                {(["subtle", "none"] as BoundaryFill[]).map((fill) => {
                  const selected = (group.fill ?? "subtle") === fill;
                  return (
                    <button
                      key={fill}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={selected ? "is-active" : ""}
                      onClick={() => onSetBoundaryAppearance({ fill })}
                    >
                      {fill === "subtle" ? "Subtle" : "None"}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
      {group && canHideGroupIcon && (
        <div className="property-section">
          <span className="property-control-label">Boundary icon</span>
          <div className="button-pair">
            <button
              type="button"
              className={group.hideIcon ? "" : "is-active"}
              onClick={() => onSetGroupIconHidden(false)}
            >
              Show icon
            </button>
            <button
              type="button"
              className={group.hideIcon ? "is-active" : ""}
              onClick={() => onSetGroupIconHidden(true)}
            >
              Hide icon
            </button>
          </div>
          <p className="property-hint">Hide the semantic icon while keeping this boundary type.</p>
        </div>
      )}
      {group && (
        <div className="property-section">
          <label htmlFor="group-step">Boundary number</label>
          <div className="edge-badge-editor">
            <input
              id="group-step"
              aria-label="Boundary number"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_EDGE_STEP}
              step={1}
              placeholder="Add number"
              value={group.step ?? ""}
              onChange={(event) => {
                const raw = event.target.value;
                if (!raw) return onUpdateGroupStep(undefined);
                if (!/^\d+$/.test(raw)) return;
                const value = Number(raw);
                if (Number.isSafeInteger(value) && value <= MAX_EDGE_STEP) onUpdateGroupStep(value);
              }}
            />
            <button
              className="text-button"
              type="button"
              onClick={() => onUpdateGroupStep(group.step === undefined ? 1 : undefined)}
            >
              {group.step === undefined ? "Add" : "Remove"}
            </button>
          </div>
          <p className="property-hint">Whole numbers only: 0–99.</p>
        </div>
      )}
      {group && (
        <details className="inspector-advanced">
          <summary>Advanced details</summary>
          <div className="inspector-advanced-body">
            <div className="inspector-detail">
              <span className="inspector-detail-label">Boundary kind</span>
              <div className="readonly-value">{group.kind}</div>
            </div>
            <div className="inspector-detail">
              <span className="inspector-detail-label">Children</span>
              <div className="readonly-value">{group.children.length}</div>
            </div>
          </div>
        </details>
      )}
      {resource && (
        <details className="inspector-advanced">
          <summary>Advanced details</summary>
          <div className="inspector-advanced-body">
            <div className="inspector-detail">
              <span className="inspector-detail-label">Resource type</span>
              <code className="readonly-value">{resource.type}</code>
            </div>
            <div className="inspector-detail">
              <span className="inspector-detail-label">Source id</span>
              <code className="readonly-value">{resource.id}</code>
            </div>
            <div className="inspector-detail">
              <span className="inspector-detail-label">Parent group</span>
              <div className="readonly-value">
                {resource.parent
                  ? doc.groups.find((candidate) => candidate.id === resource.parent)?.label || resource.parent
                  : "Canvas"}
              </div>
            </div>
          </div>
        </details>
      )}
      <div className="inspector-footer">
        <button className="danger-button" type="button" onClick={onDelete}>
          Delete
        </button>
        <span className="inspector-footer-hint">
          <Keycaps shortcut="⌫" /> also deletes
        </span>
      </div>
    </FloatingPanel>
  );
}
