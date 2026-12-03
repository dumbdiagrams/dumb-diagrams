import type { Annotation, AnnotationStyle, TextFontFamily, TextAlign } from "@dumb-diagrams/runtime/core";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { DIAGRAM_LIMITS, normalizeMultilineText } from "@dumb-diagrams/runtime/core";
import { ANNOTATION_SIZE_RANGE } from "@dumb-diagrams/runtime/dsl";
import { annotationTextLayout, matchAnnotationTheme, themesForStyle } from "@dumb-diagrams/runtime/render";
import { ANNOTATION_STYLES } from "../editor-model";
import { NOTE_DRAG_MIME } from "../catalog-dnd";
import { Select } from "../ui/Select";
import "../styles/annotation-controls.css";

const FONT_LABELS: Record<TextFontFamily, string> = { sans: "Sans serif", serif: "Serif", mono: "Monospace" };

/** The exact font stack the canvas uses for a text font, so samples match what gets placed. */
export function fontStack(font: TextFontFamily): string {
  return annotationTextLayout({ id: "sample", text: "", style: "text", font }, 100).fontFamily;
}

function TextSample({
  value,
  font,
  fontSize,
  align,
}: {
  value: string;
  font: TextFontFamily;
  fontSize: number;
  align: TextAlign;
}) {
  const text = normalizeMultilineText(value) || "The quick brown fox jumps over the lazy dog";
  return (
    <div className="property-section text-sample">
      <span className="property-control-label">Preview</span>
      <div
        className="text-sample-body"
        data-testid="text-sample"
        style={{ fontFamily: fontStack(font), fontSize: Math.min(fontSize, 40), textAlign: align }}
      >
        {text}
      </div>
    </div>
  );
}

export function NoteComposer({
  style,
  theme,
  onStyleChange,
  onThemeChange,
  onCreate,
  onCancel,
}: {
  style: AnnotationStyle;
  theme: string;
  onStyleChange: (style: AnnotationStyle) => void;
  onThemeChange: (theme: string) => void;
  onCreate: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="note-composer">
      <div className="note-composer-scroll">
        <div className="property-section note-composer-section">
          <span className="property-control-label">Choose a note type</span>
          <NoteStyleOptions selectedStyle={style} onStyleChange={onStyleChange} showPreviews />
        </div>
        {themesForStyle(style).length > 0 && (
          <div className="property-section note-composer-section">
            <AnnotationThemeSwatches
              id="note-composer-theme"
              style={style}
              activeThemeId={theme}
              onChange={onThemeChange}
            />
          </div>
        )}
      </div>
      <div className="note-composer-footer">
        <button type="button" className="text-button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="primary-button note-create-button" onClick={onCreate}>
          Place note
        </button>
      </div>
    </div>
  );
}

/** What the text composer starts with; typing replaces it. */
export const DEFAULT_TEXT = "Text";

export function TextComposer({
  value,
  font,
  fontSize,
  align,
  onChange,
  onFontChange,
  onFontSizeChange,
  onAlignChange,
  onCreate,
  onCancel,
}: {
  value: string;
  font: TextFontFamily;
  fontSize: number;
  align: TextAlign;
  onChange: (value: string) => void;
  onFontChange: (font: TextFontFamily) => void;
  onFontSizeChange: (fontSize: number) => void;
  onAlignChange: (align: TextAlign) => void;
  onCreate: () => void;
  onCancel: () => void;
}) {
  const contentRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // Ready to type: the placeholder text is replaced by the first keystroke.
    contentRef.current?.focus({ preventScroll: true });
    contentRef.current?.select();
  }, []);

  return (
    <div
      className="text-composer"
      onKeyDown={(event) => {
        // Open menus (such as the size picker) handle their own Escape first.
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <div className="note-composer-scroll">
        <div className="property-section">
          <label htmlFor="text-composer-content">Text content</label>
          <textarea
            id="text-composer-content"
            ref={contentRef}
            value={value}
            maxLength={DIAGRAM_LIMITS.annotationCharacters}
            rows={5}
            placeholder="Type something…"
            onChange={(event) => onChange(event.target.value)}
            // The ready-made word is selected on every visit, so a click cannot leave typing appended to it.
            onFocus={(event) => {
              if (event.currentTarget.value === DEFAULT_TEXT) event.currentTarget.select();
            }}
            onMouseUp={(event) => {
              if (event.currentTarget.value !== DEFAULT_TEXT) return;
              event.preventDefault();
              event.currentTarget.select();
            }}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") onCreate();
            }}
            aria-describedby="text-composer-hint"
          />
          <p id="text-composer-hint" className="property-hint">
            Press ⌘Enter or Ctrl+Enter to place. You can edit or drag it afterward.
          </p>
        </div>
        <TextSample value={value} font={font} fontSize={fontSize} align={align} />
        <TextFormattingControls
          layout="composer"
          idPrefix="composer"
          font={font}
          fontSize={fontSize}
          align={align}
          onChange={({ font: nextFont, fontSize: nextSize, align: nextAlign }) => {
            if (nextFont !== undefined) onFontChange(nextFont);
            if (nextSize !== undefined) onFontSizeChange(nextSize);
            if (nextAlign !== undefined) onAlignChange(nextAlign);
          }}
        />
      </div>
      <div className="note-composer-footer">
        <button type="button" className="text-button" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="primary-button note-create-button"
          onClick={onCreate}
          disabled={!normalizeMultilineText(value)}
        >
          Add text
        </button>
      </div>
    </div>
  );
}

export function TextFormattingControls(props: {
  layout?: "stacked" | "composer";
  idPrefix: string;
  font: TextFontFamily;
  fontSize: number;
  align: TextAlign;
  noteStyle?: AnnotationStyle;
  themeSource?: Pick<Annotation, "background" | "color" | "style">;
  onChange: (format: { font?: TextFontFamily; fontSize?: number; align?: TextAlign; theme?: string }) => void;
}) {
  const { layout = "stacked", idPrefix, font, fontSize, align, noteStyle, themeSource, onChange } = props;
  const activeTheme = themeSource ? matchAnnotationTheme(themeSource) : null;
  if (layout === "composer") {
    return (
      <div className="property-section text-formatting is-composer">
        <div>
          <span className="property-control-label" id={`${idPrefix}-font-label`}>
            Font
          </span>
          <div className="segmented-control" role="group" aria-labelledby={`${idPrefix}-font-label`}>
            {(
              [
                ["sans", "Sans serif"],
                ["serif", "Serif"],
                ["mono", "Monospace"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={font === value ? "is-active" : ""}
                aria-pressed={font === value}
                style={{ fontFamily: fontStack(value) }}
                onClick={() => onChange({ font: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="text-formatting-row">
          <div>
            <label className="property-control-label" htmlFor={`${idPrefix}-text-font-size`}>
              Size
            </label>
            <FontSizeField
              id={`${idPrefix}-text-font-size`}
              value={fontSize}
              onChange={(size) => onChange({ fontSize: size })}
            />
          </div>
          <div>
            <span className="property-control-label" id={`${idPrefix}-align-label`}>
              Alignment
            </span>
            <div className="segmented-control" role="group" aria-labelledby={`${idPrefix}-align-label`}>
              {(["left", "center", "right"] as const).map((candidate) => (
                <button
                  key={candidate}
                  type="button"
                  className={align === candidate ? "is-active" : ""}
                  aria-pressed={align === candidate}
                  onClick={() => onChange({ align: candidate })}
                >
                  {candidate[0]!.toUpperCase() + candidate.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="property-section text-formatting">
      <div className="property-control-row">
        <label htmlFor={`${idPrefix}-text-font-family`}>Font</label>
        <Select<TextFontFamily>
          id={`${idPrefix}-text-font-family`}
          value={font}
          onChange={(next) => onChange({ font: next })}
          options={(["sans", "serif", "mono"] as const).map((value) => ({
            value,
            label: FONT_LABELS[value],
            style: { fontFamily: fontStack(value) },
          }))}
        />
      </div>
      <div className="property-control-row">
        <label htmlFor={`${idPrefix}-text-font-size`}>Size</label>
        <FontSizeField
          id={`${idPrefix}-text-font-size`}
          value={fontSize}
          onChange={(size) => onChange({ fontSize: size })}
        />
      </div>
      <div>
        <span className="property-control-label">Alignment</span>
        <div className="button-pair button-triplet" role="group" aria-label="Text alignment">
          {(["left", "center", "right"] as const).map((candidate) => (
            <button
              key={candidate}
              type="button"
              className={align === candidate ? "is-active" : ""}
              aria-pressed={align === candidate}
              onClick={() => onChange({ align: candidate })}
            >
              {candidate[0]!.toUpperCase() + candidate.slice(1)}
            </button>
          ))}
        </div>
      </div>
      {noteStyle && themesForStyle(noteStyle).length > 0 && (
        <AnnotationThemeSwatches
          id={`${idPrefix}-theme`}
          style={noteStyle}
          activeThemeId={activeTheme?.id ?? ""}
          onChange={(themeId) => onChange({ theme: themeId })}
        />
      )}
    </div>
  );
}

const FONT_SIZE_PRESETS = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 72, 96];

function FontSizeField({ id, value, onChange }: { id: string; value: number; onChange: (value: number) => void }) {
  const listId = `${id}-presets`;
  const hintId = `${id}-hint`;
  const [draft, setDraft] = useState(String(value));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const menu = useRef<HTMLDivElement>(null);
  const combo = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const lastValid = useRef(value);
  const root = useRef<HTMLDivElement>(null);
  const presets = FONT_SIZE_PRESETS.filter(
    (size) => size >= ANNOTATION_SIZE_RANGE.min && size <= ANNOTATION_SIZE_RANGE.max,
  );

  useEffect(() => {
    if (!focused.current) {
      lastValid.current = value;
      setDraft(String(value));
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    // Close only when the field actually moved: scroll events from bringing the field into view can arrive late.
    const anchor = combo.current?.getBoundingClientRect();
    const dismiss = (event: Event) => {
      if (menu.current?.contains(event.target as Node)) return;
      const now = combo.current?.getBoundingClientRect();
      if (
        event.type === "scroll" &&
        anchor &&
        now &&
        Math.abs(now.top - anchor.top) < 1 &&
        Math.abs(now.left - anchor.left) < 1
      )
        return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);

  useEffect(() => {
    // Scroll only the list itself; scrollIntoView could also scroll the inspector, which would dismiss it.
    const list = menu.current;
    const item = list?.querySelector<HTMLElement>(".is-active");
    if (!open || !list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop - 4;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight + 4;
  }, [open, active]);

  const parse = (raw: string) => {
    const normalized = raw.trim();
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
    const size = Number(normalized);
    return Number.isFinite(size) && size >= ANNOTATION_SIZE_RANGE.min && size <= ANNOTATION_SIZE_RANGE.max
      ? size
      : null;
  };

  const apply = (size: number) => {
    lastValid.current = size;
    onChange(size);
    setDraft(String(size));
  };

  const commit = (raw: string) => {
    const size = parse(raw);
    if (size !== null) apply(size);
    else setDraft(String(lastValid.current));
  };

  const openList = () => {
    // Fixed positioning lets the list escape the scrolling inspector, which would otherwise clip it.
    const rect = combo.current?.getBoundingClientRect();
    if (rect) {
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const openUp = below < 180 && above > below;
      setMenuStyle({
        left: rect.left,
        width: rect.width,
        maxHeight: Math.max(120, Math.min(224, openUp ? above : below)),
        ...(openUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
      });
    }
    setActive(Math.max(0, presets.indexOf(lastValid.current)));
    setOpen(true);
  };

  return (
    <div className="font-size-field" ref={root}>
      <div className="font-size-combo" ref={combo}>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="none"
          value={draft}
          aria-describedby={hintId}
          onFocus={() => {
            focused.current = true;
          }}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            const size = parse(next);
            if (size !== null) {
              lastValid.current = size;
              onChange(size);
            }
          }}
          onBlur={() => {
            focused.current = false;
            setDraft(String(lastValid.current));
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (!open) {
                openList();
                return;
              }
              const step = event.key === "ArrowDown" ? 1 : -1;
              setActive((index) => (index + step + presets.length) % presets.length);
            } else if (event.key === "Enter") {
              event.preventDefault();
              const chosen = open && active >= 0 ? presets[active] : undefined;
              if (chosen !== undefined) apply(chosen);
              else commit(draft);
              setOpen(false);
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              event.preventDefault();
              setOpen(false);
              setDraft(String(lastValid.current));
              event.currentTarget.blur();
            }
          }}
        />
        <button
          type="button"
          className="font-size-toggle"
          tabIndex={-1}
          aria-label="Show preset sizes"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (open ? setOpen(false) : openList())}
        >
          <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12">
            <path
              d="m3 4.5 3 3 3-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        {open && (
          <div
            className="font-size-menu"
            ref={menu}
            style={menuStyle}
            id={listId}
            role="listbox"
            aria-label="Preset sizes"
          >
            {presets.map((size, index) => (
              <div
                key={size}
                role="option"
                aria-selected={size === lastValid.current}
                className={`${size === lastValid.current ? "is-current" : ""}${index === active ? " is-active" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => {
                  apply(size);
                  setOpen(false);
                }}
              >
                {size}
              </div>
            ))}
          </div>
        )}
      </div>
      <span aria-hidden="true">px</span>
      <span className="sr-only" id={hintId}>
        Enter a size from {ANNOTATION_SIZE_RANGE.min} to {ANNOTATION_SIZE_RANGE.max} pixels, or pick a preset.
      </span>
    </div>
  );
}

function AnnotationThemeSwatches({
  id,
  style,
  activeThemeId,
  onChange,
}: {
  id: string;
  style: AnnotationStyle;
  activeThemeId: string;
  onChange: (themeId: string) => void;
}) {
  const options = themesForStyle(style);
  const usingDefault = activeThemeId === "";

  return (
    <div className="annotation-color-control">
      <span className="property-control-label" id={`${id}-label`}>
        Colour theme
      </span>
      <div className="annotation-color-swatches" role="group" aria-labelledby={`${id}-label`}>
        <button
          type="button"
          className={`annotation-color-swatch is-default${usingDefault ? " is-active" : ""}`}
          aria-label="Colour theme: Style default"
          aria-pressed={usingDefault}
          title="Style default"
          onClick={() => onChange("")}
        >
          <span aria-hidden="true" />
        </button>
        {options.map((theme) => {
          const selected = activeThemeId === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              className={`annotation-color-swatch annotation-theme-swatch${selected ? " is-active" : ""}`}
              style={
                {
                  "--swatch-color": theme.background,
                  "--swatch-ink": theme.color,
                } as CSSProperties
              }
              aria-label={`Colour theme: ${theme.label}`}
              aria-pressed={selected}
              title={theme.label}
              onClick={() => onChange(theme.id)}
            >
              <span aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function NoteStyleOptions({
  selectedStyle,
  onStyleChange,
  showPreviews = false,
  includeText = true,
}: {
  /** Undefined when several notes with different styles are selected. */
  selectedStyle: AnnotationStyle | undefined;
  onStyleChange: (style: AnnotationStyle) => void;
  showPreviews?: boolean;
  includeText?: boolean;
}) {
  const styles = includeText ? ANNOTATION_STYLES : ANNOTATION_STYLES.filter((candidate) => candidate.id !== "text");

  return (
    <div className={`note-style-grid${showPreviews ? " note-style-grid-with-previews" : ""}`}>
      {styles.map((candidate) => (
        <button
          key={candidate.id}
          type="button"
          className={`note-style-button${selectedStyle === candidate.id ? " is-active" : ""}`}
          aria-label={candidate.label}
          aria-pressed={selectedStyle === candidate.id}
          onClick={() => onStyleChange(candidate.id)}
          draggable={showPreviews}
          title={showPreviews ? `${candidate.label} · Select it, or drag it onto the canvas` : undefined}
          onDragStart={(event) => {
            if (!showPreviews) return;
            event.dataTransfer.effectAllowed = "copy";
            event.dataTransfer.setData(NOTE_DRAG_MIME, candidate.id);
            event.dataTransfer.setData("text/plain", candidate.label);
          }}
        >
          {showPreviews && <NoteStylePreview style={candidate.id} />}
          <strong>{candidate.label}</strong>
          <span className="note-style-description">{candidate.description}</span>
        </button>
      ))}
    </div>
  );
}

function NoteStylePreview({ style, className = "" }: { style: AnnotationStyle; className?: string }) {
  return (
    <span
      className={`note-style-preview note-style-preview-${style}${className ? ` ${className}` : ""}`}
      data-note-style-preview={style}
      aria-hidden="true"
    >
      {style === "paper" && (
        <>
          <span className="note-preview-fold" />
          <span className="note-preview-line note-preview-line-long" />
          <span className="note-preview-line note-preview-line-short" />
          <span className="note-preview-line note-preview-line-medium" />
        </>
      )}
      {style === "code" && (
        <>
          <span className="note-preview-code-line note-preview-code-line-long" />
          <span className="note-preview-code-line note-preview-code-line-medium" />
          <span className="note-preview-code-line note-preview-code-line-short" />
        </>
      )}
      {style === "text" && (
        <>
          <span className="note-preview-text-glyph">Aa</span>
          <span className="note-preview-text-caret" />
          <span className="note-preview-text-lines">
            <i />
            <i />
          </span>
        </>
      )}
      {style === "callout" && (
        <>
          <span className="note-preview-callout-mark">i</span>
          <span className="note-preview-callout-line note-preview-callout-line-long" />
          <span className="note-preview-callout-line note-preview-callout-line-short" />
        </>
      )}
      {style === "checklist" && (
        <>
          <span className="note-preview-check-row">
            <i>✓</i>
            <b />
          </span>
          <span className="note-preview-check-row">
            <i />
            <b />
          </span>
          <span className="note-preview-check-row">
            <i />
            <b />
          </span>
        </>
      )}
    </span>
  );
}
