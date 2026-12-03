import { useEffect, useId, useMemo, useState } from "react";

import type { DiagramDocument, LayoutResult } from "@dumb-diagrams/runtime/core";
import type { PortableSvgError } from "@dumb-diagrams/runtime/render";
import type { ResultAsync } from "neverthrow";

import type { Selection } from "../model/types";
import {
  EXPORT_FORMATS,
  isExportFormatSupported,
  exportDiagramFile,
  exportFormatCapabilities,
  exportFormat,
  getExportBounds,
  isRasterExportFormat,
  prepareExportSvg,
  RASTER_EXPORT_LIMITS,
  type ExportAppearance,
  type ExportFormat,
  type ExportOptions,
  type ExportScope,
  type ExportSize,
} from "../state/export-actions";
import { Modal } from "../ui/Modal";
import { Select } from "../ui/Select";

const SUPPORT_URL = "https://ko-fi.com/P5P31WH7UZ";

export function ExportDialog({
  open,
  initialFormat,
  title,
  source,
  doc,
  layout,
  selection,
  getPortableSvg,
  onClose,
  onToast,
}: {
  open: boolean;
  initialFormat: ExportFormat;
  title: string;
  source: string;
  doc: DiagramDocument;
  layout: LayoutResult;
  selection: Selection;
  getPortableSvg: () => ResultAsync<string, PortableSvgError>;
  onClose: () => void;
  onToast: (message: string) => void;
}) {
  const hasSelection = selection.length > 0;
  const [format, setFormat] = useState<ExportFormat>(initialFormat);
  const [scope, setScope] = useState<ExportScope>(hasSelection ? "selection" : "all");
  const [size, setSize] = useState<ExportSize>(hasSelection ? "selection" : "diagram");
  const [appearance, setAppearance] = useState<ExportAppearance>("light");
  const [transparentBackground, setTransparentBackground] = useState(false);
  // Unset follows the scope: the copy holds the whole diagram, so a selection leaves it out unless asked.
  const [sourceChoice, setIncludeSource] = useState<boolean | null>(null);
  const [zoom, setZoom] = useState(100);
  const canvasWidth = layout.canvasBounds?.w ?? layout.width;
  const canvasHeight = layout.canvasBounds?.h ?? layout.height;
  const [customWidth, setCustomWidth] = useState(Math.ceil(canvasWidth));
  const [customHeight, setCustomHeight] = useState(Math.ceil(canvasHeight));
  const [dpi, setDpi] = useState(100);
  const [borderWidth, setBorderWidth] = useState(0);
  const [grid, setGrid] = useState(false);
  const [exporting, setExporting] = useState(false);
  const formatSelectId = useId();
  const sizeSelectId = useId();
  const dpiSelectId = useId();

  useEffect(() => {
    if (!open) return;
    const nextScope = selection.length > 0 ? "selection" : "all";
    setFormat(initialFormat);
    setScope(nextScope);
    setSize(nextScope === "selection" ? "selection" : "diagram");
    setAppearance("light");
    setTransparentBackground(false);
    setIncludeSource(null);
    setZoom(100);
    setCustomWidth(Math.ceil(canvasWidth));
    setCustomHeight(Math.ceil(canvasHeight));
    setDpi(100);
    setBorderWidth(0);
    setGrid(false);
  }, [canvasHeight, canvasWidth, initialFormat, open, selection.length]);

  const [portableSvg, setPortableSvg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPortableSvg(null);
    void getPortableSvg().match(
      (svg) => {
        if (!cancelled) setPortableSvg(svg);
      },
      () => {
        if (!cancelled) setPortableSvg(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, getPortableSvg]);

  // The preview goes through the same preparation as the file, so it shows what will be included.
  const previewHref = useMemo(() => {
    if (!portableSvg) return null;
    const svg = prepareExportSvg(portableSvg, doc, layout, selection, {
      format: "svg",
      scope: hasSelection ? scope : "all",
      size: "diagram",
      appearance,
      transparentBackground,
      includeSource: false,
      zoom: 100,
      width: 0,
      height: 0,
      dpi: 96,
      borderWidth,
      grid,
    });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [portableSvg, doc, layout, selection, hasSelection, scope, appearance, transparentBackground, borderWidth, grid]);

  const bounds = useMemo(() => getExportBounds(doc, layout, selection, scope), [doc, layout, scope, selection]);
  const automaticWidth = Math.max(1, Math.round((bounds.w * zoom) / 100));
  const automaticHeight = Math.max(1, Math.round((bounds.h * zoom) / 100));
  const width = size === "custom" ? customWidth : automaticWidth;
  const height = size === "custom" ? customHeight : automaticHeight;
  const formatDetails = exportFormat(format);
  const formatCapabilities = exportFormatCapabilities(format);
  const rasterFormat = isRasterExportFormat(format);
  const rasterLogicalAxisLimit = Math.max(1, Math.floor(RASTER_EXPORT_LIMITS.maxAxisPixels / Math.max(0.25, dpi / 96)));

  const setNumeric = (setter: (value: number) => void, value: string, minimum: number) => {
    const parsed = Number(value);
    setter(Number.isFinite(parsed) ? Math.max(minimum, Math.round(parsed)) : minimum);
  };

  const includeSource = sourceChoice ?? !(hasSelection && scope === "selection");

  const submit = async () => {
    if (exporting) return;
    const options: ExportOptions = {
      format,
      scope: hasSelection ? scope : "all",
      size,
      appearance,
      transparentBackground,
      includeSource: formatCapabilities.sourceOption && includeSource,
      zoom: Math.max(1, zoom),
      width: Math.max(1, width),
      height: Math.max(1, height),
      dpi: Math.max(36, dpi),
      borderWidth: Math.max(0, borderWidth),
      grid,
    };
    setExporting(true);
    try {
      const result = await exportDiagramFile({
        title: title || "diagram",
        source,
        doc,
        layout,
        selection,
        options,
        getPortableSvg,
      });
      result.match(
        (receipt) => {
          onToast(`Downloaded ${receipt.filename}`);
          onClose();
        },
        (error) => onToast(error.message),
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={`Export ${formatDetails.label}`}
      subtitle="Choose what to include, then tune the finish for your audience."
      onClose={onClose}
      className="export-dialog"
      width={920}
    >
      <form
        className="export-dialog-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="export-dialog-body">
          <aside className="export-preview" aria-label="Export preview">
            <div
              className={`export-preview-sheet${appearance === "dark" ? " is-dark" : ""}${transparentBackground ? " is-transparent" : ""}`}
            >
              {previewHref ? (
                <img src={previewHref} alt="Preview of the exported diagram" />
              ) : (
                <span className="export-preview-empty">Preparing preview…</span>
              )}
            </div>
            <div className="export-preview-caption">
              <span>Preview · {appearance === "dark" ? "Dark" : "Light"}</span>
              <span>
                {width} × {height} px
              </span>
            </div>
          </aside>
          <div className="export-controls">
            <section className="export-dialog-section export-format-section">
              <div className="export-section-heading">
                <div>
                  <h3>Export as</h3>
                  <p>Pick a format, then use the same export studio for every output.</p>
                </div>
                <span className="export-file-extension">.{formatDetails.extension}</span>
              </div>
              <label className="export-select-label" htmlFor={formatSelectId}>
                <span id={`${formatSelectId}-label`}>Format</span>
                <Select
                  id={formatSelectId}
                  aria-labelledby={`${formatSelectId}-label`}
                  className="export-select"
                  value={format}
                  onChange={setFormat}
                  options={EXPORT_FORMATS.filter((candidate) => isExportFormatSupported(candidate.value)).map(
                    (candidate) => ({
                      value: candidate.value,
                      label: candidate.label,
                      description: candidate.description,
                    }),
                  )}
                />
              </label>
            </section>

            {formatCapabilities.visual && (
              <section className="export-dialog-section">
                <div className="export-section-heading">
                  <div>
                    <h3>What to include</h3>
                    <p>Moving items updates the live artboard; these bounds are filled from that current layout.</p>
                  </div>
                </div>
                <div className="export-scope-grid">
                  <button
                    type="button"
                    className={`export-choice-card ${scope === "all" ? "selected" : ""}`}
                    onClick={() => {
                      setScope("all");
                      if (size !== "custom") setSize("diagram");
                    }}
                  >
                    <span className="export-choice-kicker">Canvas</span>
                    <strong>Entire diagram</strong>
                    <span>
                      {Math.ceil(canvasWidth)} × {Math.ceil(canvasHeight)} px
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`export-choice-card ${scope === "selection" ? "selected" : ""}`}
                    disabled={!hasSelection}
                    onClick={() => {
                      setScope("selection");
                      if (size !== "custom") setSize("selection");
                    }}
                  >
                    <span className="export-choice-kicker">Focused view</span>
                    <strong>Selection only</strong>
                    <span>
                      {hasSelection
                        ? `${selection.length} item${selection.length === 1 ? "" : "s"} selected`
                        : "Select items on the canvas first"}
                    </span>
                  </button>
                </div>
              </section>
            )}

            {formatCapabilities.visual && (
              <section className="export-dialog-section export-appearance-section">
                <div className="export-section-heading">
                  <div>
                    <h3>Appearance</h3>
                    <p>
                      {formatCapabilities.visual
                        ? "Make the exported canvas match the way you present it."
                        : "Appearance is applied when this format supports a visual canvas."}
                    </p>
                  </div>
                </div>
                <div className="export-appearance-row">
                  <div className="export-segmented" role="group" aria-label="Appearance">
                    {(["light", "dark"] as const).map((candidate) => (
                      <button
                        key={candidate}
                        type="button"
                        className={appearance === candidate ? "selected" : ""}
                        onClick={() => setAppearance(candidate)}
                      >
                        {candidate === "light" ? "Light" : "Dark"}
                      </button>
                    ))}
                  </div>
                  <label className="export-check-row">
                    <input
                      type="checkbox"
                      checked={transparentBackground}
                      onChange={(event) => setTransparentBackground(event.target.checked)}
                    />
                    <span>Transparent background</span>
                  </label>
                  {formatCapabilities.sourceOption && (
                    <label className="export-check-row">
                      <input
                        type="checkbox"
                        checked={includeSource}
                        onChange={(event) => setIncludeSource(event.target.checked)}
                      />
                      <span>
                        Include a copy of my diagram
                        {hasSelection && scope === "selection" ? " (all of it, not only the selection)" : ""}
                      </span>
                    </label>
                  )}
                </div>
              </section>
            )}

            {formatCapabilities.visual && (
              <details className="export-advanced">
                <summary>
                  <span>Advanced</span>
                  <span className="export-advanced-summary">
                    {width} × {height}px · {dpi} dpi
                  </span>
                </summary>
                <div className="export-advanced-grid">
                  <label className="export-input-label">
                    <span>Zoom</span>
                    <div className="export-input-with-suffix">
                      <input
                        type="number"
                        min={25}
                        max={400}
                        value={zoom}
                        onChange={(event) => setNumeric(setZoom, event.target.value, 25)}
                      />
                      <b>%</b>
                    </div>
                  </label>
                  <label className="export-input-label" htmlFor={sizeSelectId}>
                    <span>Size</span>
                    <Select<ExportSize>
                      id={sizeSelectId}
                      className="export-select"
                      value={size}
                      onChange={(next) => {
                        setSize(next);
                        if (next === "diagram") setScope("all");
                        if (next === "selection" && hasSelection) setScope("selection");
                      }}
                      options={[
                        { value: "diagram", label: "Entire diagram" },
                        { value: "selection", label: "Selection", disabled: !hasSelection },
                        { value: "custom", label: "Custom dimensions" },
                      ]}
                    />
                  </label>
                  <label className="export-input-label">
                    <span>Width</span>
                    <div className="export-input-with-suffix">
                      <input
                        type="number"
                        min={1}
                        max={rasterFormat ? rasterLogicalAxisLimit : undefined}
                        value={width}
                        readOnly={size !== "custom"}
                        onChange={(event) => {
                          setSize("custom");
                          setNumeric(setCustomWidth, event.target.value, 1);
                        }}
                      />
                      <b>px</b>
                    </div>
                  </label>
                  <label className="export-input-label">
                    <span>Height</span>
                    <div className="export-input-with-suffix">
                      <input
                        type="number"
                        min={1}
                        max={rasterFormat ? rasterLogicalAxisLimit : undefined}
                        value={height}
                        readOnly={size !== "custom"}
                        onChange={(event) => {
                          setSize("custom");
                          setNumeric(setCustomHeight, event.target.value, 1);
                        }}
                      />
                      <b>px</b>
                    </div>
                  </label>
                  <label className="export-input-label" htmlFor={dpiSelectId}>
                    <span>DPI</span>
                    <Select
                      id={dpiSelectId}
                      className="export-select"
                      value={String(dpi)}
                      onChange={(next) => setNumeric(setDpi, next, 36)}
                      options={[72, 100, 150, 300].map((value) => ({ value: String(value), label: `${value} dpi` }))}
                    />
                  </label>
                  <label className="export-input-label">
                    <span>Border width</span>
                    <div className="export-input-with-suffix">
                      <input
                        type="number"
                        min={0}
                        value={borderWidth}
                        onChange={(event) => setNumeric(setBorderWidth, event.target.value, 0)}
                      />
                      <b>px</b>
                    </div>
                  </label>
                </div>
                <div className="export-advanced-checks">
                  <label className="export-check-row">
                    <input type="checkbox" checked={grid} onChange={(event) => setGrid(event.target.checked)} />
                    <span>Grid</span>
                  </label>
                </div>
              </details>
            )}
          </div>
        </div>

        <div className="export-dialog-footer">
          <div className="export-footer-info">
            <div className="export-dimension-note">
              <span className="export-status-dot" />
              Auto-filled from {scope === "selection" ? "your selection" : "the full canvas"}:{" "}
              <strong>
                {width} × {height}px
              </strong>
              {rasterFormat && (
                <>
                  {" "}
                  · raster limit {rasterLogicalAxisLimit}px/axis at {dpi} dpi
                </>
              )}
            </div>
            <a className="export-support-link" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">
              Support Dumb Diagrams <span aria-hidden="true">↗</span>
            </a>
          </div>
          <div className="modal-actions">
            <button type="button" className="text-button" onClick={onClose} disabled={exporting}>
              Cancel
            </button>
            <button type="submit" className="primary-button" disabled={exporting}>
              {exporting ? "Preparing…" : `Export ${formatDetails.label}`}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
