import {
  lazy,
  memo,
  StrictMode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
} from "react";
import { createRoot } from "react-dom/client";

import type {
  AnnotationStyle,
  DiagramDocument,
  LayoutResult,
  Point,
  Side,
  TextAlign,
  TextFontFamily,
} from "@dumb-diagrams/runtime/core";
import {
  createEmptyDocument,
  characterLength,
  DIAGRAM_LIMITS,
  normalizeMultilineText,
  effectiveResourceLabel,
  normalizeSingleLineText,
} from "@dumb-diagrams/runtime/core";
import { catalogIconUrl, getCatalogEntry } from "@dumb-diagrams/runtime/catalog";
import { parseDgmResult, printDgm } from "@dumb-diagrams/runtime/dsl";
import { getAnnotationBounds, renderPortableSvg } from "@dumb-diagrams/runtime/render";
import { normalizeOrthogonalRoute } from "@dumb-diagrams/runtime/route";

import { serializeClipboardResult, duplicateSelectionResult } from "./model/clipboard";
import type { Selection, SelectionItem } from "./model/types";
import { readClipboardSelection, writeClipboardText } from "./state/clipboard-actions";
import { importDocumentFiles, validateImportedSource } from "./state/document-import";
import { useDocumentCommands } from "./state/use-document-commands";
import {
  editorValidationOptions,
  enforceSingleProvider,
  getAllowMixedClouds,
  MIXED_CLOUDS_HINT,
  MIXED_CLOUDS_LABEL,
  setAllowMixedClouds,
} from "./state/mixed-clouds";
import { createCatalogActions, lockedProvider, insertionPoint, SOURCE_BLOCKED } from "./state/catalog-actions";
import { createCustomIconActions } from "./state/custom-icon-actions";
import { describeChanges, describeRejected, isIconFile, readIconFiles } from "./state/icon-files";
import { documentIcons } from "./model/custom-icon-placement";
import { displayNames } from "./model/display-names";
import { pruneSelection } from "./model/prune-selection";
import { readableIssue } from "./model/readable-issue";
import { customIconUrl } from "./model/resource-display";
import { useEditorSelection } from "./state/use-editor-selection";
import { groupSelection, canGroupSelection, groupingBlocker, ungroupSelection, ungroupTargets } from "./model/grouping";
import { useFileActions, type FilePickerWindow } from "./state/use-file-actions";
import { FileSyncIndicator } from "./ui/FileSyncIndicator";
import { useStudioShortcuts } from "./interactions/use-studio-shortcuts";
import { AnnotationInlineEditor } from "./canvas/AnnotationInlineEditor";
import { ResourceInlineEditor } from "./canvas/ResourceInlineEditor";
import { Inspector } from "./panels/Inspector";
import { SelectionPanel } from "./panels/SelectionPanel";
import { DEFAULT_TEXT, NoteComposer, TextComposer } from "./panels/AnnotationControls";
import { buildContextMenuItems } from "./panels/canvas-context-menu";
import { rejectOversizedPaste } from "./ui/text-input";

import {
  addAnnotation,
  addText,
  ANNOTATION_STYLES,
  annotationSize,
  addEdge,
  arrangeByFlow,
  clearRoute,
  deleteSelection,
  fitGroupToContents,
  primarySelection,
  reconnectEdge,
  renameEdge,
  renameGroup,
  renameResource,
  updateGroupStep,
  setResourceIconSize,
  swapResourceType,
  setResourceLabelPosition,
  setGroupLabelPosition,
  setGroupIconHidden,
  setResourceMainLabel,
  setResourceMainLabelHidden,
  setBoundaryAppearance,
  setRoute,
  setSize,
  setTitle,
  setLocked,
  setAnnotationPlace,
  setVisible,
  sendToFront,
  sendToBack,
  setEdgeBadgePosition,
  setEdgeLabelPosition,
  swapEdgeDirection,
  updateEdge,
  updateEdgePreservingLayout,
  moveSelection,
  removeSelectionPreservingGroupContents,
  setGroupBounds,
  updateAnnotationText,
  updateTextFormat,
  setAnnotationStyle,
} from "./editor-model";
import { CanvasStage, clampZoom, defaultViewportForContent, type CanvasMarqueeGesture } from "./canvas/CanvasStage";
import { InteractionOverlay } from "./interactions/InteractionOverlay";
import { type SelectionMode } from "./interactions/selection-targeting";
import {
  CATALOG_DRAG_MIME,
  CUSTOM_ICON_DRAG_MIME,
  NOTE_DRAG_MIME,
  parseCatalogDragPayload,
  parseCustomIconDragPayload,
  parseNoteDragStyle,
} from "./catalog-dnd";
import { AssetBrowser } from "./panels/AssetBrowser";
import { ContextMenu, type ContextMenuItem } from "./panels/ContextMenu";
import { EdgePanel } from "./panels/EdgePanel";
import { EntityNavigator, type NavigableEntity } from "./panels/EntityNavigator";
import { SaveAsDialog, type SaveAsDialogHandle } from "./panels/SaveAsDialog";
import { ExportMenu } from "./panels/ExportMenu";
import { DOCS_HOME_URL, HostedExperience, HostedPrivacyTrigger } from "./panels/HostedExperience";
import { BrowserCompatibilityNotice } from "./panels/BrowserCompatibilityNotice";
import type { Command } from "./panels/CommandPalette";
import type { DiagramExample } from "./examples";
import { LayersPanel } from "./panels/LayersPanel";
import { WorkspaceTabs } from "./panels/WorkspaceTabs";
import { readFileHandles, type OpenFileEntry } from "./state/file-open";
import { exportDgmFileResult, filenameWithExtension, type ExportFormat } from "./state/export-actions";
import {
  isTabDirty,
  isDisposableTab,
  isProtectedDefaultTab,
  MAX_WORKSPACE_TABS,
  normalizeWorkspacePreview,
  useWorkspace,
  type WorkspacePreviewMap,
  type WorkspaceTab,
} from "./state/workspace";
import { FloatingPanel } from "./ui/FloatingPanel";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { IssueJournal, type StudioIssue } from "./ui/IssueJournal";
import { Modal } from "./ui/Modal";
import { TopMenu, type TopMenuItem } from "./ui/TopMenu";
import {
  IconEdit,
  IconFit,
  IconAlignGrid,
  IconArrangeFlow,
  IconGrid,
  IconHeart,
  IconHelp,
  IconLock,
  IconMagicWand,
  IconMenu,
  IconRedo,
  IconUndo,
} from "./ui/icons";
import { ThemeControl, useTheme } from "./ui/ThemeControl";
import { ToolDock, type ToolId } from "./ui/ToolDock";
import { initTheme } from "./ui/theme";
import { useDiagramCompilation } from "./use-diagram-compilation";
import { getCachedDiagramCompilation, type DiagramCompilation } from "./diagram-compiler";
import { GRID_SIZE, snapPoint } from "./grid.js";
import { viewportAtFullSize, visibleCanvasRect } from "./interactions/visible-canvas";
import { useUndoOffer } from "./state/use-undo-offer";
import { rootInsertionPoint } from "./state/insertion-point";
import { alignToGrid, gridAlignmentMoves, nudgeSelectionOnGrid } from "./model/grid-alignment";
import {
  alignObjects,
  alignableTargets,
  distributeObjects,
  objectAlignmentMoves,
  objectDistributionMoves,
  type AlignAxis,
  type DistributeAxis,
} from "./model/object-alignment";
import { MobileNote } from "./ui/MobileNote";
import "./styles.css";

initTheme();

const BLANK_SOURCE = printDgm(createEmptyDocument("untitled-diagram"));
const PROVIDER_LABELS: Record<"aws" | "azure" | "gcp" | "sap", string> = {
  aws: "AWS",
  azure: "Azure",
  gcp: "GCP",
  sap: "SAP",
};
const INITIAL_VIEWPORT = defaultViewportForContent(0, 0);
const TAB_CLOSE_FALLBACK_MS = 500;
const LEFT_DRAWER_CLOSE_FALLBACK_MS = 220;
const LEFT_DRAWER_WIDTH = 420;
const SOURCE_DRAWER_WIDTH = 540;

function endpointLabel(doc: DiagramDocument, id: string): string {
  return displayNames(doc).get(id) ?? id;
}

function endpointIcon(doc: DiagramDocument, id: string): string | undefined {
  const resource = doc.resources.find((candidate) => candidate.id === id);
  const custom = resource && customIconUrl(doc, resource);
  if (custom) return custom;
  const type = resource?.type ?? doc.groups.find((c) => c.id === id)?.type;
  const entry = type ? getCatalogEntry(type) : undefined;
  return entry ? catalogIconUrl(entry.browserPath) : undefined;
}

const HOSTED_STUDIO = typeof __DUMB_DIAGRAMS_HOSTED__ !== "undefined" && __DUMB_DIAGRAMS_HOSTED__;

const LEFT_DRAWER_TOOLS = new Set<ToolId>(["note", "text", "resources", "groups", "connector", "code", "layers"]);

/** Menus and lists that close themselves on Escape. */
const OPEN_POPUP =
  '[role="menu"], [aria-haspopup][aria-expanded="true"], [role="combobox"][aria-expanded="true"], .font-size-menu';

function isLeftDrawerTool(tool: ToolId): boolean {
  return LEFT_DRAWER_TOOLS.has(tool);
}

function providersOnCanvas(doc: DiagramDocument): Array<keyof typeof PROVIDER_LABELS> {
  const providers = new Set<keyof typeof PROVIDER_LABELS>();
  const collectProvider = (type: string | undefined) => {
    if (!type) return;
    const provider = getCatalogEntry(type)?.provider;
    if (provider && provider !== "cloud-agnostic" && provider !== "resources") providers.add(provider);
  };

  for (const resource of doc.resources) collectProvider(resource.type);
  for (const group of doc.groups) collectProvider(group.type);

  return (["aws", "azure", "gcp", "sap"] as const).filter((provider) => providers.has(provider));
}

const RenderedDiagram = memo(function RenderedDiagram({
  svg,
  editingAnnotationId,
}: {
  svg: string;
  editingAnnotationId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!editingAnnotationId) return;
    const annotation = Array.from(ref.current?.querySelectorAll<SVGGElement>("g.annotation") ?? []).find(
      (group) => group.id === `annotation-${editingAnnotationId}`,
    );
    const content = Array.from(annotation?.querySelectorAll<SVGTextElement>("[data-annotation-content]") ?? []);
    for (const text of content) text.style.visibility = "hidden";
    return () => {
      for (const text of content) text.style.removeProperty("visibility");
    };
  }, [svg, editingAnnotationId]);
  return <div ref={ref} className="diagram-svg" dangerouslySetInnerHTML={{ __html: svg }} />;
});

const SourceDrawer = lazy(() =>
  import("./panels/SourceDrawer").then((module) => ({
    default: module.SourceDrawer,
  })),
);
const ExamplesModal = lazy(() =>
  import("./panels/ExamplesModal").then((module) => ({
    default: module.ExamplesModal,
  })),
);
const CommandPalette = lazy(() =>
  import("./panels/CommandPalette").then((module) => ({
    default: module.CommandPalette,
  })),
);
const ExportDialog = lazy(() =>
  import("./panels/ExportDialog").then((module) => ({
    default: module.ExportDialog,
  })),
);
const HelpModal = lazy(() =>
  import("./panels/HelpModal").then((module) => ({
    default: module.HelpModal,
  })),
);
const SupportModal = lazy(() =>
  import("./panels/SupportModal").then((module) => ({
    default: module.SupportModal,
  })),
);
const RecycleBinModal = lazy(() =>
  import("./panels/RecycleBinModal").then((module) => ({
    default: module.RecycleBinModal,
  })),
);
type Tool = ToolId;
type PendingPort = { nodeId: string; side: Side; offset: number } | null;
type ContextMenuState = { x: number; y: number; selection: Selection; canvasPoint?: Point } | null;
type TabContextMenuState = { x: number; y: number; tabId: string } | null;
type BulkCloseRequest = {
  kind: "all" | "right";
  tabId: string;
  tabCount: number;
  dirtyCount: number;
  names: string[];
} | null;
type OperationState = {
  label: string;
  completed?: number;
  total?: number;
  blocking?: boolean;
  awaitSource?: string;
} | null;

function canvasInteractionTool(tool: Tool): Tool {
  // Drawers are non-modal: opening one should not turn off selection, movement,
  // or canvas gestures. Connector is the only tool with its own canvas mode.
  return tool === "connector" ? "connector" : "select";
}

function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => window.setTimeout(resolve, 0));
  });
}

function documentNameForDisplay(doc: DiagramDocument): string {
  const authoredTitle = doc.title?.trim();
  if (authoredTitle) return authoredTitle;
  const readableId = doc.id
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
  return readableId || "Untitled diagram";
}

function App() {
  const {
    ready: workspaceReady,
    tabs,
    activeTab,
    activeTabId,
    recentlyClosed,
    source,
    viewport,
    replaceSource,
    editSourceDraft,
    commitSourceDraft,
    commitSource,
    applyExternalSource,
    resetActive,
    beginTransaction,
    endTransaction,
    cancelTransaction,
    undo,
    redo,
    canUndo,
    canRedo,
    setActiveTab,
    reorderTabs,
    openTab,
    newTab,
    closeTab,
    closeAllTabs,
    closeTabsToRight,
    reopenClosed,
    restoreClosed,
    removeClosed,
    clearRecentlyClosed,
    duplicateTab,
    updateViewport,
    markTabSaved,
    setTabFilename,
    persistenceWarning,
    workspaceConflict,
    dismissWorkspaceConflict,
    reviewWorkspaceConflict,
    isSwitchingWorkspace,
    openNewerWorkspace,
  } = useWorkspace({
    initialSource: BLANK_SOURCE,
    initialSavedSource: BLANK_SOURCE,
    initialOrigin: "new",
    initialViewport: INITIAL_VIEWPORT,
    blankSource: BLANK_SOURCE,
  });
  const [tool, setTool] = useState<Tool>("select");
  const interactionTool = canvasInteractionTool(tool);
  const editorSelection = useEditorSelection();
  const { selection, setSelection } = editorSelection;
  const [stageMarquee, setStageMarquee] = useState<CanvasMarqueeGesture | null>(null);
  const [textEditRequest, setTextEditRequest] = useState<SelectionItem | null>(null);
  const [editingAnnotation, setEditingAnnotation] = useState<{
    id: string;
    initialText: string;
    draft: string;
    mode: "inline" | "sidebar";
    tabId: string;
  } | null>(null);
  const editingAnnotationIdRef = useRef<string | null>(null);
  const [editingResource, setEditingResource] = useState<{ id: string; initial: string; tabId: string } | null>(null);
  const fileSyncPointerDownRef = useRef(false);
  const fileSyncEditingElementRef = useRef<Element | null>(null);
  useEffect(() => {
    const start = () => {
      fileSyncPointerDownRef.current = true;
    };
    const end = () => {
      fileSyncPointerDownRef.current = false;
    };
    const editing = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.closest(".document-name-field, .inspector-sheet, .source-sheet")) {
        fileSyncEditingElementRef.current = target;
      }
    };
    const finishEditing = (event: FocusEvent) => {
      if (event.target === fileSyncEditingElementRef.current) fileSyncEditingElementRef.current = null;
    };
    window.addEventListener("pointerdown", start, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("blur", end);
    window.addEventListener("input", editing, true);
    window.addEventListener("focusout", finishEditing, true);
    return () => {
      window.removeEventListener("pointerdown", start, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("blur", end);
      window.removeEventListener("input", editing, true);
      window.removeEventListener("focusout", finishEditing, true);
    };
  }, []);
  const inlineAnnotationRef = useRef<HTMLTextAreaElement>(null);
  const [pendingPort, setPendingPort] = useState<PendingPort>(null);
  // A framing request belongs to one tab and waits until that tab has a diagram to measure.
  const [defaultFrame, setDefaultFrame] = useState<{ key: number; tabId: string | null }>({ key: 0, tabId: null });
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showAlignmentGuides, setShowAlignmentGuides] = useState(() => {
    try {
      return localStorage.getItem("dumb-diagrams:show-alignment-guides") !== "false";
    } catch {
      return true;
    }
  });
  const [showSpacingGuides, setShowSpacingGuides] = useState(() => {
    try {
      return localStorage.getItem("dumb-diagrams:show-spacing-guides") !== "false";
    } catch {
      return true;
    }
  });
  const [allowMixedClouds, setAllowMixedCloudsState] = useState(getAllowMixedClouds);
  const updateAllowMixedClouds = (next: boolean) => {
    setAllowMixedClouds(next);
    setAllowMixedCloudsState(next);
  };
  const updateShowAlignmentGuides = (next: boolean) => {
    setShowAlignmentGuides(next);
    try {
      localStorage.setItem("dumb-diagrams:show-alignment-guides", String(next));
    } catch {
      // Ignore storage failures in private/restricted browsers.
    }
  };
  const updateShowSpacingGuides = (next: boolean) => {
    setShowSpacingGuides(next);
    try {
      localStorage.setItem("dumb-diagrams:show-spacing-guides", String(next));
    } catch {
      // Ignore storage failures in private/restricted browsers.
    }
  };
  const titleInputRef = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    const app = toolbar?.closest<HTMLElement>(".app");
    if (!toolbar || !app) return;
    const measure = () => {
      const bottom = Math.ceil(
        toolbar.getBoundingClientRect().bottom - app.getBoundingClientRect().top + app.scrollTop,
      );
      app.style.setProperty("--studio-chrome-height", `${bottom}px`);
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, []);
  const activeTabRef = useRef(activeTabId);
  activeTabRef.current = activeTabId;
  const fitRef = useRef<(() => void) | null>(null);
  const [layersQuery, setLayersQuery] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [noteComposerStyle, setNoteComposerStyle] = useState<AnnotationStyle>("paper");
  const [noteComposerTheme, setNoteComposerTheme] = useState("");
  const [textDraft, setTextDraft] = useState(DEFAULT_TEXT);
  const [textFont, setTextFont] = useState<TextFontFamily>("sans");
  const [textFontSize, setTextFontSize] = useState(14);
  const [textAlign, setTextAlign] = useState<TextAlign>("left");
  const [toast, setToastMessage] = useState<string | null>(null);
  const [toastNonce, setToastNonce] = useState(0);
  const themeControl = useTheme();
  const lastGoodRef = useRef<{
    tabId: string;
    compilation: { doc: DiagramDocument; layout: LayoutResult; svg: string };
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [tabContextMenu, setTabContextMenu] = useState<TabContextMenuState>(null);
  const [bulkCloseRequest, setBulkCloseRequest] = useState<BulkCloseRequest>(null);
  const [recycleBinOpen, setRecycleBinOpen] = useState(false);
  const internalClipboardRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [hostedWelcomeOpen, setHostedWelcomeOpen] = useState(false);
  const [hostedPrivacyOpen, setHostedPrivacyOpen] = useState(false);
  const [hostedSettingsOpen, setHostedSettingsOpen] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [openingExampleId, setOpeningExampleId] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [exportDialogFormat, setExportDialogFormat] = useState<ExportFormat | null>(null);
  const saveAsDialogRef = useRef<SaveAsDialogHandle>(null);
  const saveAsActionRef = useRef<(filename: string) => Promise<boolean>>(async () => false);
  const [fileConflictRequest, setFileConflictRequest] = useState<{
    tabId: string;
    filename: string;
    diskSource: string;
  } | null>(null);
  const [closeRequest, setCloseRequest] = useState<string | null>(null);
  const [resetExampleOpen, setResetExampleOpen] = useState(false);
  const [closingTabId, setClosingTabId] = useState<string | null>(null);
  const closeAnimationTimerRef = useRef<number | null>(null);
  const [closingLeftDrawer, setClosingLeftDrawer] = useState<ToolId | null>(null);
  const drawerCloseAnimationTimerRef = useRef<number | null>(null);
  const pendingClosePreviewsRef = useRef<WorkspacePreviewMap>({});
  const [operation, setOperation] = useState<OperationState>(null);

  useEffect(() => {
    return () => {
      if (closeAnimationTimerRef.current !== null) {
        window.clearTimeout(closeAnimationTimerRef.current);
      }
      if (drawerCloseAnimationTimerRef.current !== null) {
        window.clearTimeout(drawerCloseAnimationTimerRef.current);
      }
    };
  }, []);

  const { undoAvailable, offerUndo, clearUndo } = useUndoOffer(activeTabId, source);
  const setToast = (message: string | null) => {
    clearUndo();
    if (message !== null) setToastNonce((current) => current + 1);
    setToastMessage(message);
  };
  // Touch screens cannot drag out of the drawer; every card has an Add button instead.
  const showDragHint = () => {
    if (!window.matchMedia("(pointer: coarse), (max-width: 520px)").matches)
      setToast("Drag it onto the canvas to add it");
  };

  const documentCommands = useDocumentCommands({
    source,
    tabId: activeTabId,
    snapToGrid,
    commitSource,
    replaceSource,
    editSourceDraft,
    commitSourceDraft,
    notify: setToast,
  });
  const {
    sourceRef,
    committedCompilationKey,
    mutateCurrent,
    previewMutate,
    onSourceChange,
    onSourceCommit,
    clearDraftTimer,
    commitDocument: updateDocument,
  } = documentCommands;

  const lastValidTabLabels = useRef(new Map<string, string>());
  const tabLabel = useCallback((tab: WorkspaceTab): string => {
    const parsed = parseDgmResult(tab.source);
    if (parsed.isOk()) {
      const label = documentNameForDisplay(parsed.value);
      lastValidTabLabels.current.set(tab.id, label);
      return label;
    }
    // Unfinished source keeps the name the tab had a moment ago.
    return lastValidTabLabels.current.get(tab.id) ?? (tab.filename?.replace(/\.dgm$/i, "") || "Untitled diagram");
  }, []);

  const sourceIsValid = useCallback(
    (candidate: string): boolean => validateImportedSource(candidate, { enforceCatalogRules: false }).isOk(),
    [],
  );

  const { saveTabSource, attachFileHandle, fileSyncByTab, reloadTabFromDisk, autoSaveEnabled, setAutoSaveEnabled } =
    useFileActions({
      tabs,
      tabLabel,
      sourceIsValid,
      isSwitchingWorkspace,
      onMessage: setToast,
      onSaved: (tabId, savedSource, filename, options) => {
        markTabSaved(tabId, savedSource, filename, { commitDraft: !options?.automatic });
      },
      onConflict: setFileConflictRequest,
      canAutoSaveTab: (tabId) =>
        !isSwitchingWorkspace() && (tabId !== activeTabRef.current || !fileSyncPointerDownRef.current),
      canAutoReloadTab: (tabId) => {
        if (tabId !== activeTabRef.current) return true;
        return (
          !fileSyncPointerDownRef.current &&
          !editingAnnotationIdRef.current &&
          !document.activeElement?.matches(".resource-inline-editor") &&
          fileSyncEditingElementRef.current !== document.activeElement
        );
      },
      onExternalReload: (tabId, nextSource, filename) => {
        applyExternalSource(tabId, nextSource);
        if (tabId === activeTabRef.current) {
          clearDraftTimer();
          editorSelection.resetSelection();
          editingAnnotationIdRef.current = null;
          fileSyncEditingElementRef.current = null;
          setEditingAnnotation(null);
          setEditingResource(null);
          setTextEditRequest(null);
          setPendingPort(null);
          setContextMenu(null);
          setTabContextMenu(null);
        }
        setToast(`Updated ${filename} from disk`);
      },
    });
  const activeFileSync = fileSyncByTab[activeTab.id];

  saveAsActionRef.current = async (draft) => {
    const filename = normalizeSingleLineText(draft);
    if (!filename) {
      setToast("Filename cannot be empty");
      return false;
    }
    const result = await saveTabSource(activeTab.id, filename);
    return result.status === "saved";
  };
  const saveAs = useCallback((filename: string) => saveAsActionRef.current(filename), []);
  const notifySaveAsLimit = useCallback(
    () => setToast(`Filenames are limited to ${DIAGRAM_LIMITS.filenameCharacters} characters`),
    [],
  );

  const saveActive = () => {
    // Saving validates the source itself, so it need not wait for the first render.
    if (!currentSourceValid && !compilationLoading) return;
    void saveTabSource(activeTab.id);
  };

  const exportCurrentSource = () => {
    exportDgmFileResult(source, tabLabel(activeTab)).match(
      (receipt) => setToast(`Downloaded ${receipt.filename}`),
      (error) => setToast(`Source export failed: ${error.message}`),
    );
  };

  const openSaveAs = () => {
    if (!currentSourceValid) return;
    const picker = (window as FilePickerWindow).showSaveFilePicker;
    if (!picker) {
      saveAsDialogRef.current?.open(activeTab.filename || filenameWithExtension(tabLabel(activeTab), "dgm"));
      return;
    }
    void saveTabSource(activeTab.id, activeTab.filename || filenameWithExtension(tabLabel(activeTab), "dgm"));
  };

  const resetTransientState = () => {
    editorSelection.resetSelection();
    setEditingResource(null);
    setPendingPort(null);
    setContextMenu(null);
    setTabContextMenu(null);
    setTool("select");
  };

  const requestDefaultFrame = () => setDefaultFrame((current) => ({ key: current.key + 1, tabId: activeTabId }));

  const resetExample = () => {
    if (activeTab.origin !== "example") {
      setResetExampleOpen(false);
      return;
    }
    clearDraftTimer();
    resetActive(activeTab.initialSource, activeTab.initialSource, {
      initialSource: activeTab.initialSource,
      origin: "example",
      filename: activeTab.filename,
    });
    resetTransientState();
    requestDefaultFrame();
    setResetExampleOpen(false);
    setToast("Example reset");
  };

  const tabLimitMessage = `You can have up to ${MAX_WORKSPACE_TABS} open diagrams. Close a tab to create another.`;

  const renderTabPreview = useCallback(
    (tab: WorkspaceTab): string | undefined => {
      const compilation = getCachedDiagramCompilation(tab.source, snapToGrid);
      return compilation?.ok ? normalizeWorkspacePreview(compilation.svg) : undefined;
    },
    [snapToGrid],
  );

  const previewsForTabs = useCallback(
    (targetTabs: WorkspaceTab[]): WorkspacePreviewMap => {
      const previews: Record<string, string | undefined> = {};
      for (const tab of targetTabs) previews[tab.id] = renderTabPreview(tab);
      return previews;
    },
    [renderTabPreview],
  );

  const consumeClosingPreviews = () => {
    const previews = pendingClosePreviewsRef.current;
    pendingClosePreviewsRef.current = {};
    return previews;
  };

  const beginTabClose = (tabId: string, previewByTabId: WorkspacePreviewMap = {}) => {
    if (closingTabId || !tabs.some((tab) => tab.id === tabId)) return;
    pendingClosePreviewsRef.current = previewByTabId;
    if (tabId === activeTabId) {
      const closingIndex = tabs.findIndex((tab) => tab.id === tabId);
      const nextActiveTab = tabs[closingIndex - 1] ?? tabs[closingIndex + 1];
      if (nextActiveTab) setActiveTab(nextActiveTab.id);
    }
    setClosingTabId(tabId);
    resetTransientState();
    // Animation events are the precise path. This only protects against a
    // backgrounded page or a browser that suppresses animations entirely.
    closeAnimationTimerRef.current = window.setTimeout(() => {
      closeAnimationTimerRef.current = null;
      closeTab(tabId, consumeClosingPreviews());
      setClosingTabId(null);
    }, TAB_CLOSE_FALLBACK_MS);
  };

  const finishTabClose = (tabId: string) => {
    if (tabId !== closingTabId) return;
    if (closeAnimationTimerRef.current !== null) {
      window.clearTimeout(closeAnimationTimerRef.current);
      closeAnimationTimerRef.current = null;
    }
    window.requestAnimationFrame(() => {
      closeTab(tabId, consumeClosingPreviews());
      setClosingTabId(null);
    });
  };

  const clearLeftDrawerClose = () => {
    if (drawerCloseAnimationTimerRef.current !== null) {
      window.clearTimeout(drawerCloseAnimationTimerRef.current);
      drawerCloseAnimationTimerRef.current = null;
    }
    setClosingLeftDrawer(null);
  };

  const beginLeftDrawerClose = (drawerTool: ToolId) => {
    setClosingLeftDrawer(drawerTool);
    setTool("select");
    if (drawerTool === "connector") setPendingPort(null);
    if (drawerCloseAnimationTimerRef.current !== null) {
      window.clearTimeout(drawerCloseAnimationTimerRef.current);
    }
    drawerCloseAnimationTimerRef.current = window.setTimeout(() => {
      drawerCloseAnimationTimerRef.current = null;
      setClosingLeftDrawer((current) => (current === drawerTool ? null : current));
    }, LEFT_DRAWER_CLOSE_FALLBACK_MS);
  };

  const finishLeftDrawerClose = (drawerTool: ToolId) => {
    if (drawerCloseAnimationTimerRef.current !== null) {
      window.clearTimeout(drawerCloseAnimationTimerRef.current);
      drawerCloseAnimationTimerRef.current = null;
    }
    window.requestAnimationFrame(() => {
      setClosingLeftDrawer((current) => (current === drawerTool ? null : current));
    });
  };

  const requestLeftDrawerClose = (drawerTool: ToolId) => {
    if (closingLeftDrawer === drawerTool) return;
    beginLeftDrawerClose(drawerTool);
  };

  const handleNewTab = () => {
    if (!newTab()) {
      setToast(tabLimitMessage);
      return;
    }
    resetTransientState();
    setToast("New diagram created");
  };

  const handleSelectTab = (tabId: string) => {
    setActiveTab(tabId);
    resetTransientState();
  };

  const handleCloseTab = (tabId: string) => {
    if (closingTabId) return;
    const tab = tabs.find((candidate) => candidate.id === tabId);
    if (!tab) return;
    if (isProtectedDefaultTab(tabs, BLANK_SOURCE, tabId)) return;
    if (isTabDirty(tab)) {
      setCloseRequest(tabId);
      return;
    }
    beginTabClose(tabId, previewsForTabs([tab]));
  };

  const closeRequestedTab = () => {
    if (!closeRequest) return;
    const tabId = closeRequest;
    const tab = tabs.find((candidate) => candidate.id === tabId);
    setCloseRequest(null);
    beginTabClose(tabId, tab ? previewsForTabs([tab]) : {});
  };

  const saveAndCloseRequestedTab = async () => {
    if (!closeRequest) return;
    const tabId = closeRequest;
    const tab = tabs.find((candidate) => candidate.id === tabId);
    const result = await saveTabSource(tabId);
    if (result.status === "saved") {
      setCloseRequest(null);
      beginTabClose(tabId, tab ? previewsForTabs([tab]) : {});
    }
  };

  const reloadConflictingFile = async () => {
    const request = fileConflictRequest;
    if (!request) return;
    const tab = tabs.find((candidate) => candidate.id === request.tabId);
    if (!tab) {
      setFileConflictRequest(null);
      setToast("The conflicting diagram tab is no longer open.");
      return;
    }
    // Read again: the external editor may have written another version while
    // the conflict dialog was open. Invalid partial writes stay on disk only.
    const reloaded = await reloadTabFromDisk(request.tabId, { discardStudioEdits: true });
    if (!reloaded) return;
    setFileConflictRequest(null);
    if (closeRequest === request.tabId) {
      setCloseRequest(null);
      beginTabClose(request.tabId, previewsForTabs([tab]));
    }
  };

  const overwriteConflictingFile = async () => {
    const request = fileConflictRequest;
    if (!request) return;
    setFileConflictRequest(null);
    const result = await saveTabSource(request.tabId, undefined, { overwriteExisting: true });
    if (result.status === "saved" && closeRequest === request.tabId) {
      const tab = tabs.find((candidate) => candidate.id === request.tabId);
      setCloseRequest(null);
      beginTabClose(request.tabId, tab ? previewsForTabs([tab]) : {});
    }
  };

  const openFileEntries = async (entries: OpenFileEntry[], initiallyRejected: string[] = []) => {
    if (!entries.length && !initiallyRejected.length) return;
    // FileList is live and is cleared by the input after this handler returns.
    // Snapshot it before yielding so the browser can paint the progress state.
    const inputFiles = entries;
    setOperation({
      label: `Opening ${inputFiles.length} diagram${inputFiles.length === 1 ? "" : "s"}…`,
      blocking: true,
    });
    await waitForPaint();
    let openedAny = false;
    try {
      const { opened, rejected, unexpected, limitReached } = await importDocumentFiles(
        inputFiles,
        Math.max(0, MAX_WORKSPACE_TABS - tabs.length),
        ({ source: candidate, filename }, { handle }) => {
          const tabId = openTab(candidate, { filename, origin: "import" });
          if (!tabId) return false;
          if (handle) attachFileHandle(tabId, handle);
          setOperation((current) => (current ? { ...current, awaitSource: candidate } : current));
          openedAny = true;
          return true;
        },
        waitForPaint,
        initiallyRejected,
      );
      if (opened.length) {
        resetTransientState();
        setToast(`Opened ${opened.length} diagram${opened.length === 1 ? "" : "s"}`);
      }
      if (rejected.length) {
        setToast(
          `Rejected ${rejected.slice(0, 3).join(", ")}${rejected.length > 3 ? ` and ${rejected.length - 3} more` : ""}: unreadable or invalid .dgm source`,
        );
      }
      if (limitReached) setToast(tabLimitMessage);
      if (unexpected.length) {
        for (const failure of unexpected) {
          console.error(`Document import failed for ${failure.filename}`, failure.error.cause);
        }
        setToast(
          `Import failed unexpectedly for ${unexpected
            .slice(0, 3)
            .map((failure) => failure.filename)
            .join(
              ", ",
            )}${unexpected.length > 3 ? ` and ${unexpected.length - 3} more` : ""}. Previously opened diagrams were preserved.`,
        );
      }
    } catch (cause) {
      console.error("Document import failed", cause);
      setToast("Import failed unexpectedly. Previously opened diagrams were preserved.");
    } finally {
      if (!openedAny) setOperation(null);
    }
  };

  const handleOpenFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    await openFileEntries(Array.from(files).map((file) => ({ file })));
  };

  const openFromDisk = async () => {
    const picker = (window as FilePickerWindow).showOpenFilePicker;
    if (!picker) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const handles = await picker({
        multiple: true,
        types: [{ description: "Dumb Diagrams source", accept: { "text/plain": [".dgm"] } }],
      });
      const { entries, rejected } = await readFileHandles(handles);
      await openFileEntries(entries, rejected);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setToast(error instanceof Error ? error.message : "Unable to open the selected diagram.");
    }
  };

  const duplicateTabWithFeedback = (tabId: string) => {
    if (!duplicateTab(tabId)) {
      setToast(tabLimitMessage);
      return;
    }
    resetTransientState();
    setToast("Duplicated diagram in a new tab");
  };

  const duplicateActiveTab = () => duplicateTabWithFeedback(activeTab.id);

  const handleTabContextMenu = (tabId: string, x: number, y: number) => {
    setContextMenu(null);
    setTabContextMenu({ tabId, x, y });
  };

  const requestBulkClose = (kind: "all" | "right", tabId: string) => {
    const index = tabs.findIndex((tab) => tab.id === tabId);
    if (index < 0) return;
    const targets = kind === "all" ? tabs : tabs.slice(index + 1);
    if (!targets.length) return;
    setTabContextMenu(null);
    setBulkCloseRequest({
      kind,
      tabId,
      tabCount: targets.length,
      dirtyCount: targets.filter((tab) => isTabDirty(tab)).length,
      names: targets.map((tab) => tabLabel(tab)),
    });
  };

  const confirmBulkClose = async () => {
    if (!bulkCloseRequest) return;
    const request = bulkCloseRequest;
    const tabIndex = tabs.findIndex((tab) => tab.id === request.tabId);
    const targets = request.kind === "all" ? tabs : tabIndex < 0 ? [] : tabs.slice(tabIndex + 1);
    setOperation({ label: "Closing diagrams…", completed: 0, total: targets.length });
    setBulkCloseRequest(null);
    await waitForPaint();
    try {
      const previews: Record<string, string | undefined> = {};
      for (const [index, tab] of targets.entries()) {
        // Recycle-bin thumbnails are optional. Reuse work the editor has
        // already completed, but never block closing to lay out and route a
        // diagram again just to create a thumbnail.
        previews[tab.id] = renderTabPreview(tab);
        setOperation({ label: "Closing diagrams…", completed: index + 1, total: targets.length });
        await waitForPaint();
      }
      const closedCount = request.kind === "all" ? closeAllTabs(previews) : closeTabsToRight(request.tabId, previews);
      const recoverableCount = targets.filter((tab) => !isDisposableTab(tab, BLANK_SOURCE)).length;
      resetTransientState();
      if (closedCount) {
        setToast(
          recoverableCount
            ? `${recoverableCount} diagram${recoverableCount === 1 ? "" : "s"} moved to the recycle bin`
            : `${closedCount} diagram${closedCount === 1 ? "" : "s"} closed`,
        );
      }
    } finally {
      await waitForPaint();
      setOperation(null);
    }
  };

  const restoreFromRecycleBin = (tabId: string) => {
    const tab = recentlyClosed.find((candidate) => candidate.id === tabId);
    if (!restoreClosed(tabId)) {
      setToast(tabs.length >= MAX_WORKSPACE_TABS ? tabLimitMessage : "That diagram is no longer available");
      return;
    }
    setRecycleBinOpen(false);
    resetTransientState();
    setToast(`Restored ${tab ? tabLabel(tab) : "diagram"} from the recycle bin`);
  };

  const removeFromRecycleBin = (tabId: string) => {
    if (removeClosed(tabId)) setToast("Removed diagram from the recycle bin");
  };

  const emptyRecycleBin = () => {
    if (clearRecentlyClosed()) setToast("Recycle bin emptied");
  };

  const reopenLastTab = () => {
    if (reopenClosed()) {
      resetTransientState();
      setToast("Reopened diagram");
    } else if (tabs.length >= MAX_WORKSPACE_TABS) {
      setToast(tabLimitMessage);
    }
  };

  const openExampleInTab = async (example: DiagramExample) => {
    if (tabs.length >= MAX_WORKSPACE_TABS) {
      setToast(tabLimitMessage);
      return;
    }
    setOpeningExampleId(example.id);
    setOperation({ label: `Opening ${example.title}…`, blocking: true, awaitSource: example.source });
    let opened = false;
    await waitForPaint();
    try {
      if (
        !openTab(example.source, {
          initialSource: example.source,
          filename: `${example.id}.dgm`,
          origin: "example",
        })
      ) {
        setToast(tabLimitMessage);
        return;
      }
      setExamplesOpen(false);
      setHelpOpen(false);
      resetTransientState();
      setToast(`Opened ${example.title}`);
      opened = true;
    } finally {
      setOpeningExampleId(null);
      if (!opened) setOperation(null);
    }
  };

  const {
    compilation: rawCompiled,
    pending: compilationPending,
    loading: compilationLoading,
  } = useDiagramCompilation(activeTabId, source, snapToGrid);
  const compiledFromCache = useMemo(() => {
    void committedCompilationKey;
    const committed = getCachedDiagramCompilation(sourceRef.current, snapToGrid);
    const cached = committed ?? getCachedDiagramCompilation(source, snapToGrid) ?? rawCompiled;
    return allowMixedClouds ? cached : enforceSingleProvider(cached);
  }, [allowMixedClouds, committedCompilationKey, rawCompiled, snapToGrid, source]);

  const lastGood = lastGoodRef.current?.tabId === activeTabId ? lastGoodRef.current.compilation : null;
  const displayCompiled = compiledFromCache.ok ? compiledFromCache : lastGood;

  const parsedDoc = useMemo(() => parseDgmResult(source).unwrapOr(null), [source]);

  const compiled = useMemo((): DiagramCompilation => {
    if (compiledFromCache.ok) return compiledFromCache;
    if (!parsedDoc || !displayCompiled) return compiledFromCache;
    const message =
      ("parseError" in compiledFromCache && compiledFromCache.parseError) ||
      compiledFromCache.issues.find((issue) => issue.level === "error")?.message ||
      compiledFromCache.issues[0]?.message;
    return {
      ok: true as const,
      doc: parsedDoc,
      layout: displayCompiled.layout,
      svg: displayCompiled.svg,
      issues: message ? [{ level: "warning" as const, code: "render-degraded", message }] : [],
      invariantFailures: [],
    };
  }, [compiledFromCache, displayCompiled, parsedDoc]);
  // `compiled` may intentionally pair a parseable repair document with the
  // last good geometry. This flag is the only source of truth for actions
  // that require the current source to be valid.
  const currentCompilation = compiledFromCache.ok ? compiledFromCache : null;
  const currentSourceValid = currentCompilation !== null;
  const canvasProviders = useMemo(() => (parsedDoc ? providersOnCanvas(parsedDoc) : []), [parsedDoc]);
  const canvasIsEmpty =
    parsedDoc !== null &&
    parsedDoc.resources.length === 0 &&
    parsedDoc.groups.length === 0 &&
    parsedDoc.edges.length === 0 &&
    parsedDoc.annotations.length === 0;

  useEffect(() => {
    if (
      operation?.blocking &&
      operation.awaitSource !== undefined &&
      operation.awaitSource === source &&
      !compilationPending
    ) {
      setOperation(null);
    }
  }, [compilationPending, operation, source]);

  useEffect(() => {
    if (compiledFromCache.ok) lastGoodRef.current = { tabId: activeTabId, compilation: compiledFromCache };
  }, [activeTabId, compiledFromCache]);

  useEffect(() => {
    resetTransientState();
  }, [activeTabId]);

  useEffect(() => {
    if (parsedDoc) setSelection((current) => pruneSelection(parsedDoc, current));
  }, [parsedDoc]);

  useEffect(() => {
    if (!workspaceReady || activeTab.viewportCustomized) return;
    requestDefaultFrame();
  }, [activeTab.viewportCustomized, activeTabId, workspaceReady]);

  useEffect(() => {
    if (persistenceWarning) setToast(persistenceWarning);
  }, [persistenceWarning]);

  const displayCanvas = displayCompiled
    ? (displayCompiled.layout.canvasBounds ?? {
        x: 0,
        y: 0,
        w: displayCompiled.layout.width,
        h: displayCompiled.layout.height,
      })
    : null;

  useEffect(() => {
    if (!toast) return;
    // A message that offers Undo stays long enough to reach for it.
    const timer = window.setTimeout(() => setToast(null), undoAvailable ? 6000 : 2400);
    return () => window.clearTimeout(timer);
  }, [toast, toastNonce, undoAvailable]);

  // Read the parsed source so the name follows a tab switch before its diagram is rendered.
  useEffect(() => {
    if (parsedDoc) setTitleDraft(documentNameForDisplay(parsedDoc));
  }, [parsedDoc?.title, parsedDoc?.id, activeTabId]);

  const selectItem = (item: SelectionItem, mode: SelectionMode) => {
    if (item.kind === "edge") setPendingPort(null);
    editorSelection.selectItem(item, mode);
  };

  const requestTextEdit = (item: SelectionItem) => {
    setSelection([item]);
    if (item.kind === "annotation") {
      const annotation = compiled.ok ? compiled.doc.annotations.find((candidate) => candidate.id === item.id) : null;
      if (compiled.ok && annotation && !compiled.doc.views[0]?.annotations?.[item.id]?.locked) {
        beginTransaction(activeTabId);
        editingAnnotationIdRef.current = item.id;
        setEditingAnnotation({
          id: item.id,
          initialText: annotation.text,
          draft: annotation.text,
          mode: "inline",
          tabId: activeTabId,
        });
      }
    } else if (item.kind === "resource") startResourceEdit(item);
    else setTextEditRequest(item);
  };

  /** Edit a resource's main label where it is drawn; when that label is not drawn, go to the field for what is. */
  const startResourceEdit = (item: SelectionItem) => {
    if (!compiled.ok || compiled.doc.views[0]?.places[item.id]?.locked) return;
    const resource = compiled.doc.resources.find((candidate) => candidate.id === item.id);
    const node = compiled.layout.nodes.find((candidate) => candidate.id === item.id);
    if (!resource || !node) return;
    const label = effectiveResourceLabel(resource);
    if (label.hideService || compiled.doc.hideResourceLabels) {
      setTextEditRequest(item);
      return;
    }
    setEditingResource({
      id: item.id,
      initial: label.service ?? (node.serviceHidden ? "" : node.serviceLabel),
      tabId: activeTabId,
    });
  };

  const finishResourceEdit = (value: string) => {
    setEditingResource(null);
    if (!editingResource || editingResource.tabId !== activeTabId || !compiled.ok) return;
    const label = normalizeSingleLineText(value);
    if (label === editingResource.initial) return;
    mutateCurrent((doc) => setResourceMainLabel(doc, editingResource.id, label, compiled.layout));
  };

  useEffect(() => {
    if (!textEditRequest) return;
    const hidden =
      compiled.ok && compiled.doc.resources.find((item) => item.id === textEditRequest.id)?.label.hideService;
    const fieldId =
      textEditRequest.kind === "edge"
        ? "edge-panel-label"
        : textEditRequest.kind === "resource"
          ? hidden
            ? "inspector-label"
            : "inspector-main-label"
          : null;
    if (!fieldId) return;

    const frame = window.requestAnimationFrame(() => {
      const field = document.getElementById(fieldId);
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
        field.focus();
        field.select();
      }
      setTextEditRequest(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [textEditRequest]);

  useEffect(() => {
    if (!editingAnnotation || editingAnnotation.mode !== "inline") return;
    const frame = window.requestAnimationFrame(() => {
      inlineAnnotationRef.current?.focus();
      inlineAnnotationRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [editingAnnotation?.id, editingAnnotation?.mode]);

  useEffect(() => {
    if (!editingAnnotation || editingAnnotation.tabId === activeTabId) return;
    endTransaction(editingAnnotation.tabId);
    editingAnnotationIdRef.current = null;
    setEditingAnnotation(null);
  }, [activeTabId, editingAnnotation?.tabId, endTransaction]);

  const finishAnnotationEdit = (text?: string) => {
    if (!editingAnnotation || editingAnnotationIdRef.current !== editingAnnotation.id) return;
    if (editingAnnotation.tabId !== activeTabId) {
      endTransaction(editingAnnotation.tabId);
      editingAnnotationIdRef.current = null;
      setEditingAnnotation(null);
      return;
    }
    const current =
      text ??
      (compiled.ok
        ? (compiled.doc.annotations.find((candidate) => candidate.id === editingAnnotation.id)?.text ?? "")
        : "");
    const normalized = normalizeMultilineText(current);
    if (normalized !== current) previewMutate((doc) => updateAnnotationText(doc, editingAnnotation.id, normalized));
    endTransaction(editingAnnotation.tabId);
    editingAnnotationIdRef.current = null;
    setEditingAnnotation(null);
  };

  const cancelAnnotationEdit = (initialText = editingAnnotation?.initialText ?? "") => {
    if (!editingAnnotation) return;
    if (editingAnnotation.tabId === activeTabId) {
      previewMutate((doc) => updateAnnotationText(doc, editingAnnotation.id, initialText));
      cancelTransaction(editingAnnotation.tabId);
    } else endTransaction(editingAnnotation.tabId);
    editingAnnotationIdRef.current = null;
    setEditingAnnotation(null);
  };

  const changeAnnotationText = (id: string, value: string) => {
    if (
      !compiled.ok ||
      (editingAnnotation && editingAnnotation.tabId !== activeTabId) ||
      compiled.doc.views[0]?.annotations?.[id]?.locked
    )
      return;
    const text = value.slice(0, DIAGRAM_LIMITS.annotationCharacters);
    setEditingAnnotation((current) => (current?.id === id ? { ...current, draft: text } : current));
    previewMutate((doc) => updateAnnotationText(doc, id, text));
  };

  const journalIssues = useMemo<StudioIssue[]>(() => {
    const persistenceIssues: StudioIssue[] = persistenceWarning
      ? [{ severity: "warning", message: persistenceWarning }]
      : [];
    if (!compiledFromCache.ok) {
      if ("parseError" in compiledFromCache && compiledFromCache.parseError) {
        return [
          ...persistenceIssues,
          {
            severity: "error",
            message: compiledFromCache.parseError,
            location: compiledFromCache.parseErrorLocation,
          },
        ];
      }
      return [
        ...persistenceIssues,
        ...compiledFromCache.issues.map((issue) => ({
          severity: issue.level,
          message: issue.message,
          elementIds: issue.id ? [issue.id] : undefined,
        })),
      ];
    }
    if (!compiled.ok) {
      return [
        ...persistenceIssues,
        ...compiled.issues.map((issue) => ({ severity: "error" as const, message: issue.message })),
      ];
    }
    const active = compiled;
    const names = displayNames(active.doc);
    return [
      ...persistenceIssues,
      ...active.issues.map((issue) => ({
        severity: issue.level,
        message: issue.message,
        elementIds: issue.id ? [issue.id] : undefined,
      })),
      ...active.invariantFailures.map((failure) => ({
        severity: "warning" as const,
        message: readableIssue(failure.message, names),
        elementIds: "elementIds" in failure && Array.isArray(failure.elementIds) ? failure.elementIds : undefined,
      })),
    ];
  }, [compiled, compiledFromCache, parsedDoc, persistenceWarning]);
  // The Source panel only reports problems that block the canvas; warnings live in the status menu.
  const issues = useMemo(
    () =>
      journalIssues
        .filter((issue) => issue.severity === "error")
        .map(({ message, location }) => ({ message, location })),
    [journalIssues],
  );

  const navigableEntities = useMemo<NavigableEntity[]>(() => {
    // While the source has an error the canvas keeps the last valid diagram, and so does this list.
    const doc = compiled.ok ? compiled.doc : displayCompiled?.doc;
    if (!doc) return [];
    const names = displayNames(doc);
    const labelOf = (id: string) => names.get(id) ?? id;
    return [
      ...doc.groups.map((group) => ({
        kind: "group" as const,
        id: group.id,
        label: labelOf(group.id),
        iconType: group.type,
      })),
      ...doc.resources.map((resource) => ({
        kind: "resource" as const,
        id: resource.id,
        label: labelOf(resource.id),
        iconType: resource.type,
        iconSrc: customIconUrl(doc, resource),
      })),
      ...doc.edges.map((edge) => ({ kind: "edge" as const, id: edge.id, label: labelOf(edge.id) })),
      ...doc.annotations.map((annotation) => ({
        kind: "annotation" as const,
        id: annotation.id,
        label: labelOf(annotation.id),
      })),
    ];
  }, [compiled, displayCompiled]);

  const selectNavigatedEntity = (item: SelectionItem) => {
    setSelection([item]);
    setTool("select");
  };

  const focusCanvas = () => {
    document.querySelector<HTMLElement>('[data-testid="canvas-stage"]')?.focus();
  };

  const handleIssueSelect = (issue: StudioIssue) => {
    if (issue.severity === "error") {
      setTool("code");
      return;
    }
    if (!compiled.ok) return;
    const resourceIds = new Set(compiled.doc.resources.map((resource) => resource.id));
    const groupIds = new Set(compiled.doc.groups.map((group) => group.id));
    const edgeIds = new Set(compiled.doc.edges.map((edge) => edge.id));
    const nextSelection: Selection = [];
    for (const id of issue.elementIds ?? []) {
      if (resourceIds.has(id)) nextSelection.push({ kind: "resource", id });
      else if (groupIds.has(id)) nextSelection.push({ kind: "group", id });
      else if (edgeIds.has(id)) nextSelection.push({ kind: "edge", id });
    }
    if (!nextSelection.length) return;
    setSelection(nextSelection);
    if (tool !== "select") {
      setTool("select");
      setPendingPort(null);
    }
    fitRef.current?.();
  };

  const renameCurrent = () => {
    const title = normalizeSingleLineText(titleDraft);
    const prepared = documentCommands.mutate((doc) => setTitle(doc, title));
    if (!prepared) return;
    setTitleDraft(title);
    setTabFilename(activeTab.id, filenameWithExtension(documentNameForDisplay(prepared.doc), "dgm"));
  };

  const autoFix = () => {
    setPendingPort(null);
    void documentCommands.autoFix(compiled);
  };

  const selectMarquee = (rect: { x: number; y: number; w: number; h: number }, mode: SelectionMode) => {
    if (compiled.ok) editorSelection.selectMarquee(compiled.doc, compiled.layout, rect, mode);
  };
  const catalogActions = createCatalogActions({
    context: compiled.ok ? { doc: compiled.doc, layout: compiled.layout, selection, snapToGrid } : null,
    commit: updateDocument,
    // The drawer stays open so several items can be added in a row.
    selectInserted: editorSelection.selectInserted,
    visibleArea: visibleCanvasRect,
    notify: setToast,
  });
  const { addCatalogResource, addCatalogGroup, addBoundary } = catalogActions;
  const placeIcons = createCustomIconActions({
    context: compiled.ok ? { doc: compiled.doc, layout: compiled.layout, selection, snapToGrid } : null,
    commit: updateDocument,
    selectInserted: setSelection,
    visibleArea: visibleCanvasRect,
    notify: setToast,
  });

  /** Images dropped on the canvas become custom icons where they landed; other files open as diagrams. */
  const handleCanvasFileDrop = async (files: FileList, point: Point) => {
    const dropped = Array.from(files);
    const images = dropped.filter(isIconFile);
    const others = dropped.filter((file) => !isIconFile(file));
    if (!images.length) {
      await openFileEntries(others.map((file) => ({ file })));
      return;
    }
    if (!compiled.ok) {
      setToast("Fix the source errors before adding icons.");
      return;
    }
    const tabId = activeTabId;
    const originalSource = sourceRef.current;
    const read = await readIconFiles(images);
    if (activeTabRef.current !== tabId || sourceRef.current !== originalSource) return;
    placeIcons(read.icons, point);
    const notes = [...describeChanges(read), read.rejected.length ? `skipped ${describeRejected(read.rejected)}` : ""]
      .filter(Boolean)
      .join(" · ");
    if (notes) setToast(notes[0]!.toUpperCase() + notes.slice(1));
    if (others.length) await openFileEntries(others.map((file) => ({ file })));
  };

  const handleCatalogDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    const types = Array.from(event.dataTransfer.types);
    if (![CATALOG_DRAG_MIME, NOTE_DRAG_MIME, CUSTOM_ICON_DRAG_MIME].some((type) => types.includes(type))) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleCatalogDrop = (event: ReactDragEvent<HTMLDivElement>, point: Point) => {
    const noteStyle = parseNoteDragStyle(event.dataTransfer.getData(NOTE_DRAG_MIME));
    if (noteStyle && ANNOTATION_STYLES.some((candidate) => candidate.id === noteStyle)) {
      event.preventDefault();
      createNote(noteStyle as AnnotationStyle, point);
      return;
    }
    const customIcon = parseCustomIconDragPayload(event.dataTransfer.getData(CUSTOM_ICON_DRAG_MIME));
    if (customIcon) {
      event.preventDefault();
      placeIcons([customIcon], point);
      return;
    }
    const payload = event.dataTransfer.getData(CATALOG_DRAG_MIME);
    if (!parseCatalogDragPayload(payload)) return;
    event.preventDefault();
    catalogActions.drop(payload, point);
  };

  const openNoteComposer = () => {
    setNoteComposerStyle("paper");
    setNoteComposerTheme("");
    setPendingPort(null);
    setTool("note");
  };

  const createNote = (style: AnnotationStyle, dropPoint?: Point) => {
    if (!compiled.ok) return setToast(SOURCE_BLOCKED);
    const size = annotationSize(style);
    const at = dropPoint
      ? snapPoint({ x: dropPoint.x - size.w / 2, y: dropPoint.y - size.h / 2 }, snapToGrid)
      : snapPoint(rootInsertionPoint(compiled.doc, compiled.layout, size.w, size, visibleCanvasRect()), snapToGrid);
    const result =
      style === "text"
        ? addText(compiled.doc, "Text", at, { font: "sans", fontSize: 14, align: "left" })
        : addAnnotation(compiled.doc, "Note", at, undefined, style);
    const themed = noteComposerTheme
      ? updateTextFormat(result.doc, result.id, { theme: noteComposerTheme })
      : result.doc;
    if (!updateDocument(themed)) return;
    setSelection([{ kind: "annotation", id: result.id }]);
    // A dragged note keeps the drawer open so several can be dropped in a row.
    if (!dropPoint) setTool("select");
  };

  const openTextComposer = () => {
    setTextDraft(DEFAULT_TEXT);
    setTextFont("sans");
    setTextFontSize(14);
    setTextAlign("left");
    setPendingPort(null);
    setTool("text");
  };

  const createText = () => {
    if (!compiled.ok) return setToast(SOURCE_BLOCKED);
    const text = normalizeMultilineText(textDraft);
    if (!text) {
      setToast("Enter some text before placing it");
      return;
    }
    const at = snapPoint(
      rootInsertionPoint(compiled.doc, compiled.layout, 240, annotationSize("text"), visibleCanvasRect()),
      snapToGrid,
    );
    const result = addText(compiled.doc, text, at, {
      font: textFont,
      fontSize: textFontSize,
      align: textAlign,
    });
    if (!updateDocument(result.doc)) return;
    setSelection([{ kind: "annotation", id: result.id }]);
    setTool("select");
  };

  const connectPorts = (
    sourceNodeId: string,
    sourceSide: Side,
    sourceOffset: number,
    targetNodeId: string,
    targetSide: Side,
    targetOffset: number,
  ) => {
    if (!compiled.ok || sourceNodeId === targetNodeId) return;
    const result = addEdge(
      compiled.doc,
      sourceNodeId,
      targetNodeId,
      sourceSide,
      targetSide,
      sourceOffset,
      targetOffset,
    );
    if (!updateDocument(result.doc)) return;
    setPendingPort(null);
    setSelection([{ kind: "edge", id: result.id }]);
    setTool("select");
  };

  const choosePort = (nodeId: string, side: Side, offset: number) => {
    if (!compiled.ok) return;
    if (!pendingPort || pendingPort.nodeId === nodeId) {
      setPendingPort({ nodeId, side, offset });
      setSelection([{ kind: "resource", id: nodeId }]);
      return;
    }
    connectPorts(pendingPort.nodeId, pendingPort.side, pendingPort.offset, nodeId, side, offset);
  };

  const copySelection = async (items: Selection = selection, showToast = true): Promise<boolean> => {
    if (!compiled.ok || !items.length) return false;
    try {
      const payload = serializeClipboardResult(compiled.doc, items, compiled.layout);
      if (payload.isErr()) {
        setToast(payload.error.message);
        return false;
      }
      internalClipboardRef.current = payload.value;
      const written = await writeClipboardText(payload.value);
      if (showToast)
        setToast(
          written.isErr()
            ? "Copied selection internally; system clipboard access was unavailable."
            : "Copied selection",
        );
      return true;
    } catch (cause) {
      console.error("Clipboard copy failed", cause);
      setToast("Copy failed unexpectedly. Your diagram was not changed.");
      return false;
    }
  };

  const cutSelection = async (items: Selection = selection) => {
    if (!compiled.ok || !items.length) return;
    const tabId = activeTabId;
    const originalSource = sourceRef.current;
    if (!(await copySelection(items, false))) return;
    if (activeTabRef.current !== tabId || sourceRef.current !== originalSource) return;
    if (!mutateCurrent((doc) => deleteSelection(doc, items))) return;
    setSelection((current) =>
      current.filter((candidate) => !items.some((item) => item.kind === candidate.kind && item.id === candidate.id)),
    );
    setContextMenu(null);
    setToast("Cut selection");
    offerUndo();
  };

  const pasteSelection = async (requestedPoint?: Point) => {
    if (!compiled.ok) return;
    const tabId = activeTabId;
    const originalSource = sourceRef.current;
    const at = snapPoint(requestedPoint ?? insertionPoint(compiled.layout), snapToGrid);
    const result = await readClipboardSelection(compiled.doc, at, internalClipboardRef.current);
    if (activeTabRef.current !== tabId || sourceRef.current !== originalSource) return;
    if (result.isErr()) {
      if (result.error.code === "unexpected") console.error("Clipboard paste failed", result.error.cause);
      setToast(result.error.message);
      return;
    }
    if (!updateDocument(result.value.doc)) return;
    setSelection(result.value.selection);
    setContextMenu(null);
    setToast(
      result.value.kind === "image"
        ? "Pasted image"
        : result.value.usedFallback
          ? "Pasted selection from Studio clipboard; system clipboard access was unavailable."
          : "Pasted selection",
    );
  };

  const copySource = async () => {
    const result = await writeClipboardText(source);
    setToast(result.isErr() ? result.error.message : "Copied source");
  };

  const duplicateCurrentSelection = (items: Selection = selection) => {
    if (!compiled.ok || items.length === 0) return;
    const result = duplicateSelectionResult(compiled.doc, items, compiled.layout, undefined, editorValidationOptions());
    if (result.isErr()) {
      setToast(result.error.message);
      return;
    }
    if (!updateDocument(result.value.doc)) return;
    setSelection(result.value.selection);
    setContextMenu(null);
    setToast("Duplicated selection");
  };

  const removeCurrentSelection = (items: Selection = selection) => {
    if (!compiled.ok || items.length === 0) return;
    if (!mutateCurrent((doc) => removeSelectionPreservingGroupContents(doc, items, compiled.layout))) return;
    setSelection((current) =>
      current.filter((candidate) => !items.some((item) => item.kind === candidate.kind && item.id === candidate.id)),
    );
    setContextMenu(null);
    setToast("Deleted selection");
    offerUndo();
  };

  const fitCurrentGroup = (items: Selection = selection) => {
    if (!compiled.ok || items.length !== 1 || items[0]?.kind !== "group") return;
    const groupId = items[0].id;
    if (!mutateCurrent((doc) => fitGroupToContents(doc, groupId, compiled.layout))) return;
    setContextMenu(null);
    setToast("Fit group to contents");
  };

  const ungroupCurrentSelection = (items: Selection = selection) => {
    if (!compiled.ok) return;
    const result = ungroupSelection(compiled.doc, items, compiled.layout);
    if (!result || !updateDocument(result.doc)) return;
    setSelection(result.selection);
    setContextMenu(null);
    const { boundaries, released } = result;
    if (boundaries > 1) setToast(`Ungrouped ${boundaries} boundaries (${released} layers promoted)`);
    else setToast(released === 1 ? "Ungrouped selection" : `Ungrouped selection (${released} layers promoted)`);
  };

  const groupCurrentSelection = (items: Selection = selection) => {
    if (!compiled.ok) return;
    if (!canGroupSelection(compiled.doc, items, compiled.layout)) {
      const blocker = groupingBlocker(compiled.doc, items, compiled.layout);
      if (blocker) setToast(blocker);
      return;
    }
    const result = groupSelection(compiled.doc, items, compiled.layout);
    if (!result) {
      setToast("Those layers cannot be grouped together");
      return;
    }
    if (!updateDocument(result.doc)) return;
    setSelection([{ kind: "group", id: result.id }]);
    setToast("Grouped selection");
  };

  const deleteGroupAndContents = (items: Selection = selection) => {
    if (!compiled.ok || items.length !== 1 || items[0]?.kind !== "group") return;
    if (!mutateCurrent((doc) => deleteSelection(doc, items))) return;
    setSelection([]);
    setContextMenu(null);
    setToast("Deleted group and contents");
    offerUndo();
  };

  const toggleSelectedLocked = () => {
    if (!compiled.ok || selection.length !== 1) return;
    const item = selection[0]!;
    const view = compiled.doc.views[0];
    const place = item.kind === "annotation" ? view?.annotations?.[item.id] : view?.places[item.id];
    mutateCurrent((doc) => setLocked(doc, item.kind, item.id, !place?.locked));
  };

  const toggleSelectedVisible = () => {
    if (!compiled.ok || selection.length !== 1) return;
    const item = selection[0]!;
    const view = compiled.doc.views[0];
    const place = item.kind === "annotation" ? view?.annotations?.[item.id] : view?.places[item.id];
    mutateCurrent((doc) => setVisible(doc, item.kind, item.id, place?.visible === false));
  };

  const changeSelectedZIndex = (direction: "front" | "back") => {
    if (!compiled.ok || selection.length !== 1) return;
    const item = selection[0]!;
    mutateCurrent((doc) => (direction === "front" ? sendToFront(doc, item.id) : sendToBack(doc, item.id)));
  };

  const resetZoom = () => updateViewport(viewportAtFullSize(viewport));

  const fileMenuItems: TopMenuItem[] = [
    { id: "new", label: "New diagram", shortcut: "⌘N / Ctrl+N", onSelect: handleNewTab },
    { id: "open", label: "Open .dgm", shortcut: "⌘O / Ctrl+O", onSelect: () => void openFromDisk() },
    {
      id: "reload-from-disk",
      label: "Reload from disk",
      disabled: !activeFileSync,
      onSelect: () => void reloadTabFromDisk(activeTab.id),
    },
    {
      id: "recycle-bin",
      label: `Recycle bin${recentlyClosed.length ? ` (${recentlyClosed.length})` : ""}`,
      onSelect: () => setRecycleBinOpen(true),
    },
    { id: "file-divider-1", label: "", separator: true },
    { id: "save", label: "Save", shortcut: "⌘S / Ctrl+S", disabled: !currentSourceValid, onSelect: saveActive },
    {
      id: "auto-save",
      label: "Auto-save",
      hint: activeFileSync ? undefined : "Starts once this diagram is saved to a file",
      checked: autoSaveEnabled,
      onSelect: () => setAutoSaveEnabled(!autoSaveEnabled),
    },
    {
      id: "save-as",
      label: "Save As…",
      shortcut: "⌘⇧S / Ctrl+Shift+S",
      disabled: !currentSourceValid,
      onSelect: openSaveAs,
    },
    {
      id: "export",
      label: "Export",
      submenu: [
        {
          id: "export-studio",
          label: "Export…",
          disabled: !currentSourceValid,
          onSelect: () => setExportDialogFormat("svg"),
        },
        {
          id: "export-png",
          label: "PNG image…",
          disabled: !currentSourceValid,
          onSelect: () => setExportDialogFormat("png"),
        },
        {
          id: "export-pdf",
          label: "PDF document…",
          disabled: !currentSourceValid,
          onSelect: () => setExportDialogFormat("pdf"),
        },
        { id: "export-source", label: "Source (.dgm)", onSelect: exportCurrentSource },
      ],
    },
  ];

  const helpMenuItems: TopMenuItem[] = [
    {
      id: "documentation",
      label: "Documentation",
      onSelect: () => window.open(DOCS_HOME_URL, "_blank", "noopener,noreferrer"),
    },
    { id: "examples", label: "Browse examples", onSelect: () => setExamplesOpen(true) },
    { id: "shortcuts", label: "Keyboard shortcuts", onSelect: () => setHelpOpen(true) },
    { id: "help-guide", label: "Source and LLM workflow", onSelect: () => setHelpOpen(true) },
    {
      id: "support",
      label: "Support Dumb Diagrams",
      icon: <IconHeart width={16} height={16} />,
      onSelect: () => setSupportOpen(true),
    },
    { id: "help-divider", label: "", separator: true },
    { id: "hosted-settings", label: "Settings", onSelect: () => setHostedSettingsOpen(true) },
    { id: "about", label: "About Dumb Diagrams", onSelect: () => setHelpOpen(true) },
  ];

  // An edit rewrites the saved layout, so skip it when nothing would move.
  const alignItemsToGrid = (items: Selection) => {
    if (!compiled.ok) return;
    if (!gridAlignmentMoves(compiled.doc, compiled.layout, items).size) {
      setToast("Nothing to move: already on the grid or locked");
      return;
    }
    mutateCurrent((doc) => alignToGrid(doc, compiled.layout, items));
  };
  const canAlignToGrid = compiled.ok && (!selection.length || selection.some((item) => item.kind !== "edge"));
  const alignToGridLabel = selection.length ? "Align selection to grid" : "Align all to grid";

  const arrangeCurrentByFlow = (flow?: "lr" | "tb") => {
    if (!compiled.ok) return;
    const next = arrangeByFlow(compiled.doc, flow);
    if (documentCommands.commitDocument(next, undefined, false)) {
      setToast(
        flow === "tb" ? "Arranged top to bottom" : flow === "lr" ? "Arranged left to right" : "Arranged by flow",
      );
    }
  };
  const canArrangeByFlow = compiled.ok && (compiled.doc.resources.length > 0 || compiled.doc.groups.length > 0);

  const alignableSelectionCount = compiled.ok ? alignableTargets(compiled.doc, selection, compiled.layout).length : 0;
  const alignSelectionBy = (items: Selection, axis: AlignAxis) => {
    if (!compiled.ok) return;
    const targets = alignableTargets(compiled.doc, items, compiled.layout);
    if (targets.length < 2) return;
    if (!objectAlignmentMoves(compiled.doc, compiled.layout, items, axis).size) {
      setToast(targets.every((target) => target.locked) ? "Selected items are locked" : "Already aligned");
      return;
    }
    mutateCurrent((doc) => alignObjects(doc, compiled.layout, items, axis));
  };
  const distributeSelectionBy = (items: Selection, axis: DistributeAxis) => {
    if (!compiled.ok) return;
    const targets = alignableTargets(compiled.doc, items, compiled.layout);
    if (targets.length < 2) return;
    if (!objectDistributionMoves(compiled.doc, compiled.layout, items, axis).size) {
      setToast(targets.every((target) => target.locked) ? "Selected items are locked" : "Already evenly spaced");
      return;
    }
    mutateCurrent((doc) => distributeObjects(doc, compiled.layout, items, axis));
  };

  const commands: Command[] = [
    { id: "command-select", label: "Select tool", section: "Tools", shortcut: "V", onSelect: () => setTool("select") },
    {
      id: "command-group",
      label: "Group selection",
      section: "Arrange",
      shortcut: "Cmd/Ctrl+G",
      disabled: !compiled.ok || !canGroupSelection(compiled.doc, selection, compiled.layout),
      onSelect: groupCurrentSelection,
    },
    {
      id: "command-ungroup",
      label: "Ungroup selection",
      section: "Arrange",
      shortcut: "Cmd/Ctrl+Shift+G",
      disabled: !compiled.ok || ungroupTargets(compiled.doc, selection).length === 0,
      onSelect: ungroupCurrentSelection,
    },
    {
      id: "command-select-all",
      label: "Select all",
      section: "Edit",
      shortcut: "Cmd/Ctrl+A",
      disabled: !compiled.ok,
      onSelect: () => {
        if (!compiled.ok) return;
        setSelection([
          ...compiled.doc.resources.map(({ id }) => ({ kind: "resource" as const, id })),
          ...compiled.doc.groups.map(({ id }) => ({ kind: "group" as const, id })),
          ...compiled.doc.edges.map(({ id }) => ({ kind: "edge" as const, id })),
          ...compiled.doc.annotations.map(({ id }) => ({ kind: "annotation" as const, id })),
        ]);
      },
    },
    { id: "command-new", label: "New diagram", section: "File", shortcut: "⌘N / Ctrl+N", onSelect: handleNewTab },
    {
      id: "command-open",
      label: "Open .dgm",
      section: "File",
      shortcut: "⌘O / Ctrl+O",
      onSelect: () => void openFromDisk(),
    },
    {
      id: "command-reload-from-disk",
      label: "Reload from disk",
      section: "File",
      disabled: !activeFileSync,
      onSelect: () => void reloadTabFromDisk(activeTab.id),
    },
    {
      id: "command-save",
      label: "Save",
      section: "File",
      shortcut: "⌘S / Ctrl+S",
      disabled: !currentSourceValid,
      onBlocked: () => setToast("Fix the source error before saving"),
      onSelect: saveActive,
    },
    {
      id: "command-save-as",
      label: "Save As",
      section: "File",
      shortcut: "⌘⇧S / Ctrl+Shift+S",
      disabled: !currentSourceValid,
      onBlocked: () => setToast("Fix the source error before saving"),
      onSelect: openSaveAs,
    },
    { id: "command-duplicate-tab", label: "Duplicate tab", section: "Workspace", onSelect: duplicateActiveTab },
    {
      id: "command-close-tab",
      label: "Close tab",
      section: "Workspace",
      shortcut: "⌘W / Ctrl+W",
      disabled: isProtectedDefaultTab(tabs, BLANK_SOURCE, activeTab.id),
      onSelect: () => handleCloseTab(activeTab.id),
    },
    {
      id: "command-reopen-tab",
      label: "Reopen closed tab",
      section: "Workspace",
      disabled: recentlyClosed.length === 0,
      onSelect: reopenLastTab,
    },
    {
      id: "command-recycle-bin",
      label: `Open recycle bin${recentlyClosed.length ? ` (${recentlyClosed.length})` : ""}`,
      section: "Workspace",
      onSelect: () => setRecycleBinOpen(true),
    },
    {
      id: "command-export",
      label: "Export…",
      section: "File",
      disabled: !currentSourceValid,
      onSelect: () => setExportDialogFormat("svg"),
    },
    { id: "command-examples", label: "Browse examples", section: "Help", onSelect: () => setExamplesOpen(true) },
    { id: "command-shortcuts", label: "Keyboard shortcuts", section: "Help", onSelect: () => setHelpOpen(true) },
    { id: "command-support", label: "Support Dumb Diagrams", section: "Help", onSelect: () => setSupportOpen(true) },
    { id: "command-help", label: "Open help", section: "Help", onSelect: () => setHelpOpen(true) },
    { id: "command-undo", label: "Undo", section: "Edit", shortcut: "⌘Z / Ctrl+Z", disabled: !canUndo, onSelect: undo },
    {
      id: "command-redo",
      label: "Redo",
      section: "Edit",
      shortcut: "⌘⇧Z / Ctrl+Shift+Z",
      disabled: !canRedo,
      onSelect: redo,
    },
    {
      id: "command-copy",
      label: "Copy selection",
      section: "Edit",
      shortcut: "⌘C / Ctrl+C",
      disabled: selection.length === 0,
      onSelect: () => void copySelection(),
    },
    {
      id: "command-cut",
      label: "Cut selection",
      section: "Edit",
      shortcut: "⌘X / Ctrl+X",
      disabled: selection.length === 0,
      onSelect: () => void cutSelection(),
    },
    {
      id: "command-paste",
      label: "Paste selection",
      section: "Edit",
      shortcut: "⌘V / Ctrl+V",
      disabled: !compiled.ok,
      onSelect: () => void pasteSelection(),
    },
    {
      id: "command-duplicate-selection",
      label: "Duplicate selection",
      section: "Edit",
      shortcut: "⌘D / Ctrl+D",
      disabled: selection.length === 0,
      onSelect: () => duplicateCurrentSelection(),
    },
    {
      id: "command-delete-selection",
      label: "Delete selection",
      section: "Edit",
      shortcut: "Delete",
      disabled: selection.length === 0,
      onSelect: () => removeCurrentSelection(),
    },
    {
      id: "command-align-grid",
      label: alignToGridLabel,
      section: "Arrange",
      disabled: !canAlignToGrid,
      onSelect: () => alignItemsToGrid(selection),
    },
    {
      id: "command-arrange-flow",
      label: "Arrange by flow",
      section: "Arrange",
      disabled: !canArrangeByFlow,
      onSelect: () => arrangeCurrentByFlow(),
    },
    {
      id: "command-arrange-flow-lr",
      label: "Arrange by flow (left to right)",
      section: "Arrange",
      disabled: !canArrangeByFlow,
      onSelect: () => arrangeCurrentByFlow("lr"),
    },
    {
      id: "command-arrange-flow-tb",
      label: "Arrange by flow (top to bottom)",
      section: "Arrange",
      disabled: !canArrangeByFlow,
      onSelect: () => arrangeCurrentByFlow("tb"),
    },
    {
      id: "command-align-left",
      label: "Align left",
      section: "Arrange",
      disabled: alignableSelectionCount < 2,
      onSelect: () => alignSelectionBy(selection, "left"),
    },
    {
      id: "command-align-center",
      label: "Align center",
      section: "Arrange",
      disabled: alignableSelectionCount < 2,
      onSelect: () => alignSelectionBy(selection, "center"),
    },
    {
      id: "command-align-right",
      label: "Align right",
      section: "Arrange",
      disabled: alignableSelectionCount < 2,
      onSelect: () => alignSelectionBy(selection, "right"),
    },
    {
      id: "command-align-top",
      label: "Align top",
      section: "Arrange",
      disabled: alignableSelectionCount < 2,
      onSelect: () => alignSelectionBy(selection, "top"),
    },
    {
      id: "command-align-middle",
      label: "Align middle",
      section: "Arrange",
      disabled: alignableSelectionCount < 2,
      onSelect: () => alignSelectionBy(selection, "middle"),
    },
    {
      id: "command-align-bottom",
      label: "Align bottom",
      section: "Arrange",
      disabled: alignableSelectionCount < 2,
      onSelect: () => alignSelectionBy(selection, "bottom"),
    },
    {
      id: "command-distribute-horizontal",
      label: "Distribute horizontally",
      section: "Arrange",
      disabled: alignableSelectionCount < 2,
      onSelect: () => distributeSelectionBy(selection, "horizontal"),
    },
    {
      id: "command-distribute-vertical",
      label: "Distribute vertically",
      section: "Arrange",
      disabled: alignableSelectionCount < 2,
      onSelect: () => distributeSelectionBy(selection, "vertical"),
    },
    {
      id: "command-bring-front",
      label: "Bring to front",
      section: "Arrange",
      disabled: selection.length !== 1 || !compiled.ok,
      onSelect: () => changeSelectedZIndex("front"),
    },
    {
      id: "command-send-back",
      label: "Send to back",
      section: "Arrange",
      disabled: selection.length !== 1 || !compiled.ok,
      onSelect: () => changeSelectedZIndex("back"),
    },
    {
      id: "command-toggle-lock",
      label: "Toggle lock",
      section: "Arrange",
      disabled: selection.length !== 1 || !compiled.ok,
      onSelect: toggleSelectedLocked,
    },
    {
      id: "command-toggle-visibility",
      label: "Toggle visibility",
      section: "Arrange",
      disabled: selection.length !== 1 || !compiled.ok,
      onSelect: toggleSelectedVisible,
    },
    {
      id: "command-auto-fix",
      label: "Auto-fix diagram",
      section: "View",
      disabled: documentCommands.autoFixing,
      onSelect: autoFix,
    },
    {
      id: "command-theme",
      label: `Switch to ${themeControl.nextTheme} theme`,
      section: "View",
      onSelect: themeControl.toggleTheme,
    },
    { id: "command-fit", label: "Fit to screen", section: "View", onSelect: () => fitRef.current?.() },
    {
      id: "command-zoom-in",
      label: "Zoom in",
      section: "View",
      onSelect: () => updateViewport({ ...viewport, zoom: clampZoom(viewport.zoom + 0.1) }),
    },
    {
      id: "command-zoom-out",
      label: "Zoom out",
      section: "View",
      onSelect: () => updateViewport({ ...viewport, zoom: clampZoom(viewport.zoom - 0.1) }),
    },
    {
      id: "command-reset-zoom",
      label: "Reset zoom",
      section: "View",
      onSelect: resetZoom,
    },
    {
      id: "command-grid",
      label: snapToGrid ? "Disable snap to grid" : "Enable snap to grid",
      section: "View",
      onSelect: () => setSnapToGrid((current) => !current),
    },
    {
      id: "command-alignment-guides",
      label: showAlignmentGuides ? "Hide alignment guide lines" : "Show alignment guide lines",
      section: "View",
      onSelect: () => updateShowAlignmentGuides(!showAlignmentGuides),
    },
    {
      id: "command-spacing-guides",
      label: showSpacingGuides ? "Hide pixel spacing guides" : "Show pixel spacing guides",
      section: "View",
      onSelect: () => updateShowSpacingGuides(!showSpacingGuides),
    },
    { id: "command-source", label: "Open source editor", section: "Tools", onSelect: () => setTool("code") },
    { id: "command-layers", label: "Open layers", section: "Tools", onSelect: () => setTool("layers") },
    { id: "command-resources", label: "Browse resources", section: "Tools", onSelect: () => setTool("resources") },
    { id: "command-text", label: "Add text", section: "Tools", shortcut: "T", onSelect: openTextComposer },
  ];
  useStudioShortcuts({
    ready: workspaceReady && !operation?.blocking,
    commands,
    onOpenPalette: () => setCommandPaletteOpen(true),
    // One press closes one thing: an open menu, a half-made connection, the left panel, then the selection.
    onEscape: () => {
      const popupOpen = Boolean(document.querySelector(OPEN_POPUP));
      setContextMenu(null);
      if (popupOpen) return;
      if (pendingPort) setPendingPort(null);
      else if (isLeftDrawerTool(tool)) requestLeftDrawerClose(tool);
      else setSelection([]);
    },
    onNudge: (dx, dy) => {
      if (!selection.length || !compiled.ok) return;
      mutateCurrent((doc) =>
        snapToGrid
          ? nudgeSelectionOnGrid(doc, selection, compiled.layout, dx, dy)
          : moveSelection(doc, selection, dx, dy, compiled.layout),
      );
    },
  });
  const requestedCloseTab = closeRequest ? tabs.find((tab) => tab.id === closeRequest) : undefined;
  const tabContextTarget = tabContextMenu ? tabs.find((tab) => tab.id === tabContextMenu.tabId) : undefined;
  const isProtectedBlankTab = (tab: WorkspaceTab | undefined) =>
    Boolean(tab && isProtectedDefaultTab(tabs, BLANK_SOURCE, tab.id));
  const tabContextMenuItems: ContextMenuItem[] = tabContextTarget
    ? [
        {
          id: "duplicate-tab",
          label: "Duplicate tab",
          onSelect: () => duplicateTabWithFeedback(tabContextTarget.id),
        },
        ...(!isProtectedBlankTab(tabContextTarget)
          ? [
              {
                id: "close-tab",
                label: "Close tab",
                shortcut: "⌘W / Ctrl+W",
                danger: true,
                onSelect: () => handleCloseTab(tabContextTarget.id),
              },
              { id: "tab-context-divider", label: "", separator: true },
              {
                id: "close-tabs-right",
                label: "Close all to the right",
                danger: true,
                disabled: tabs.findIndex((tab) => tab.id === tabContextTarget.id) >= tabs.length - 1,
                onSelect: () => requestBulkClose("right", tabContextTarget.id),
              },
              {
                id: "close-all-tabs",
                label: "Close all",
                danger: true,
                onSelect: () => requestBulkClose("all", tabContextTarget.id),
              },
            ]
          : []),
      ]
    : [];

  const stageDiagramBounds = useMemo(
    () =>
      displayCanvas
        ? {
            x: displayCanvas.x,
            y: displayCanvas.y,
            width: displayCanvas.w,
            height: displayCanvas.h,
          }
        : undefined,
    [displayCanvas?.x, displayCanvas?.y, displayCanvas?.w, displayCanvas?.h],
  );
  const stageContentSize = useMemo(
    () => (stageDiagramBounds && defaultFrame.tabId === activeTabId ? stageDiagramBounds : undefined),
    [stageDiagramBounds, defaultFrame.tabId, activeTabId],
  );
  const handleFitRequest = useCallback((fit: () => void) => {
    fitRef.current = fit;
  }, []);
  const getPortableSvg = useMemo(
    () => (currentCompilation ? () => renderPortableSvg(currentCompilation.doc, currentCompilation.layout) : undefined),
    [currentCompilation],
  );

  return (
    <div className="app" aria-busy={!workspaceReady || Boolean(operation)}>
      <MobileNote />
      <section className="canvas-pane">
        <CanvasStage
          id="diagram-canvas"
          viewport={viewport}
          onViewportChange={updateViewport}
          contentSize={stageContentSize}
          contentBounds={stageDiagramBounds}
          defaultFrameKey={defaultFrame.key}
          onFitRequest={handleFitRequest}
          onCatalogDragOver={handleCatalogDragOver}
          onCatalogDrop={handleCatalogDrop}
          onFileDrop={(files, point) => {
            void handleCanvasFileDrop(files, point);
          }}
          onContextMenu={(clientX, clientY, point) => {
            const layout = compiled.ok ? compiled.layout : displayCompiled?.layout;
            if (!layout) return;
            const canvasPoint =
              Number.isFinite(point.x) && Number.isFinite(point.y)
                ? snapPoint(point, snapToGrid)
                : snapPoint(insertionPoint(layout), snapToGrid);
            // Nothing was under the pointer, so the menu is about the canvas, not what was selected before.
            setSelection([]);
            setContextMenu({
              x: clientX,
              y: clientY,
              selection: [],
              canvasPoint,
            });
          }}
          marqueeEnabled={compiled.ok && interactionTool === "select"}
          onMarqueePreview={setStageMarquee}
          onMarqueeCommit={selectMarquee}
          onBackgroundClick={() => {
            setSelection([]);
            if (tool !== "connector") setPendingPort(null);
          }}
        >
          {displayCompiled?.svg ? (
            <div
              className="canvas-artboard"
              style={
                {
                  left: displayCanvas?.x ?? 0,
                  top: displayCanvas?.y ?? 0,
                  width: displayCanvas?.w ?? displayCompiled.layout.width,
                  height: displayCanvas?.h ?? displayCompiled.layout.height,
                  // Draw the grid lines at diagram coordinates, where objects snap.
                  "--grid-origin": `${-(displayCanvas?.x ?? 0)}px ${-(displayCanvas?.y ?? 0)}px`,
                } as React.CSSProperties
              }
            >
              <RenderedDiagram
                svg={displayCompiled.svg}
                editingAnnotationId={editingAnnotation?.mode === "inline" ? editingAnnotation.id : undefined}
              />
              {compiled.ok && (
                <InteractionOverlay
                  key={activeTabId}
                  doc={compiled.doc}
                  layout={compiled.layout}
                  tool={interactionTool}
                  zoom={viewport.zoom}
                  snapToGrid={snapToGrid}
                  showAlignmentGuides={showAlignmentGuides}
                  showSpacingGuides={showSpacingGuides}
                  selection={selection}
                  externalMarquee={stageMarquee}
                  pendingPort={pendingPort}
                  onSelect={selectItem}
                  onEditText={requestTextEdit}
                  onChoosePort={choosePort}
                  onClearPendingPort={() => setPendingPort(null)}
                  onConnectPorts={connectPorts}
                  onReconnect={(edgeId, endpoint, nodeId, side, offset) => {
                    mutateCurrent((doc) =>
                      reconnectEdge(
                        doc,
                        edgeId,
                        endpoint === "source"
                          ? { source: nodeId, sourcePort: side, sourcePortOffset: offset }
                          : { target: nodeId, targetPort: side, targetPortOffset: offset },
                      ),
                    );
                  }}
                  onGestureBegin={() => beginTransaction(activeTabId)}
                  onGestureEnd={() => endTransaction(activeTabId)}
                  onGestureCancel={() => cancelTransaction(activeTabId)}
                  onMove={(moving, dx, dy) =>
                    previewMutate((doc) => moveSelection(doc, moving, dx, dy, compiled.layout))
                  }
                  onDuplicateMove={(moving, dx, dy) => {
                    const result = duplicateSelectionResult(
                      compiled.doc,
                      moving,
                      compiled.layout,
                      { x: dx, y: dy },
                      editorValidationOptions(),
                    );
                    if (result.isErr()) {
                      setToast(result.error.message);
                      return false;
                    }
                    const applied = previewMutate(() => result.value.doc);
                    if (applied) setSelection(result.value.selection);
                    return applied;
                  }}
                  onResize={(kind, id, bounds, unlockAspect) => {
                    return previewMutate((doc) =>
                      kind === "group"
                        ? setGroupBounds(doc, id, bounds)
                        : kind === "annotation"
                          ? setAnnotationPlace(
                              setSize(doc, id, bounds.w, bounds.h, { unlockAspect }),
                              id,
                              bounds.x,
                              bounds.y,
                            )
                          : setSize(doc, id, bounds.w, bounds.h, { unlockAspect }),
                    );
                  }}
                  onRoute={(edgeId, points) => previewMutate((doc) => setRoute(doc, edgeId, points))}
                  onBadgeMove={(edgeId, t, side) => previewMutate((doc) => setEdgeBadgePosition(doc, edgeId, t, side))}
                  onLabelMove={(edgeId, t, side) => previewMutate((doc) => setEdgeLabelPosition(doc, edgeId, t, side))}
                  onContextMenu={(clientX, clientY, item) => {
                    const itemIsSelected = Boolean(
                      item && selection.some((candidate) => candidate.kind === item.kind && candidate.id === item.id),
                    );
                    const nextSelection = item ? (itemIsSelected ? selection : [item]) : selection;
                    if (item && !itemIsSelected) setSelection([item]);
                    setContextMenu({
                      x: clientX,
                      y: clientY,
                      selection: nextSelection,
                    });
                  }}
                />
              )}
              {compiled.ok &&
                editingResource &&
                (() => {
                  const resource = compiled.doc.resources.find((candidate) => candidate.id === editingResource.id);
                  const node = compiled.layout.nodes.find((candidate) => candidate.id === editingResource.id);
                  if (!resource || !node) return null;
                  return (
                    <ResourceInlineEditor
                      key={editingResource.id}
                      node={node}
                      canvasOrigin={{ x: displayCanvas?.x ?? 0, y: displayCanvas?.y ?? 0 }}
                      initial={editingResource.initial}
                      placeholder={
                        resource.props.iconAsset ? "No label" : (getCatalogEntry(resource.type)?.serviceName ?? "Label")
                      }
                      onFinish={finishResourceEdit}
                      onCancel={() => setEditingResource(null)}
                    />
                  );
                })()}
              {compiled.ok &&
                editingAnnotation?.mode === "inline" &&
                (() => {
                  const annotation = compiled.doc.annotations.find(
                    (candidate) => candidate.id === editingAnnotation.id,
                  );
                  const bounds = getAnnotationBounds(compiled.doc, compiled.layout, editingAnnotation.id);
                  if (!annotation || !bounds) return null;
                  return (
                    <AnnotationInlineEditor
                      annotation={annotation}
                      bounds={bounds}
                      canvasOrigin={{ x: displayCanvas?.x ?? 0, y: displayCanvas?.y ?? 0 }}
                      value={editingAnnotation.draft}
                      inputRef={inlineAnnotationRef}
                      onChange={(value) => changeAnnotationText(editingAnnotation.id, value)}
                      onFinish={finishAnnotationEdit}
                      onCancel={() => cancelAnnotationEdit()}
                    />
                  );
                })()}
            </div>
          ) : compilationLoading ? null : (
            <div className="empty-canvas">No valid diagram to preview yet.</div>
          )}
        </CanvasStage>
        {compilationLoading && !displayCompiled && (
          <div className="canvas-loading" role="status">
            Rendering diagram…
          </div>
        )}
        {!compiledFromCache.ok && displayCompiled && (
          <div className="source-error-banner" role="alert">
            <strong>
              {parsedDoc
                ? "Diagram error — repair the source to save or export."
                : "Source error — showing the last valid diagram."}
            </strong>
            <span>{issues[0]?.message}</span>
          </div>
        )}
        <header ref={toolbarRef} className="floating-topbar">
          <div className="topbar-left">
            <div className="document-name-field">
              <input
                ref={titleInputRef}
                className="title-input"
                value={titleDraft}
                // An edit during the first render would strand the "Opening" overlay.
                readOnly={compilationLoading}
                maxLength={DIAGRAM_LIMITS.titleCharacters}
                placeholder="Untitled diagram"
                title="Rename diagram"
                onChange={(event) => setTitleDraft(event.target.value)}
                onPaste={(event) =>
                  rejectOversizedPaste(event, DIAGRAM_LIMITS.titleCharacters, () =>
                    setToast(`Diagram names are limited to ${DIAGRAM_LIMITS.titleCharacters} characters`),
                  )
                }
                onBlur={() => {
                  if (!compiled.ok) return;
                  renameCurrent();
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                aria-label="Diagram name"
                aria-describedby="diagram-name-limit"
              />
              <span id="diagram-name-limit" className="sr-only" aria-live="polite">
                {characterLength(titleDraft)} of {DIAGRAM_LIMITS.titleCharacters} characters
              </span>
              <button
                type="button"
                className="document-name-edit"
                aria-label="Edit diagram name"
                title="Edit diagram name"
                onClick={() => {
                  titleInputRef.current?.focus();
                  titleInputRef.current?.select();
                }}
              >
                <IconEdit />
              </button>
            </div>
            <span className="file-name">{activeTab.filename ?? ".dgm"}</span>
            {(activeFileSync || activeTab.filename || isTabDirty(activeTab)) && (
              <FileSyncIndicator
                status={activeFileSync?.status ?? "browser-only"}
                filename={activeTab.filename}
                onReload={() => void reloadTabFromDisk(activeTab.id)}
                onSave={saveActive}
                onSaveAs={openSaveAs}
              />
            )}
          </div>
          <div className="topbar-center">
            <button
              type="button"
              className="auto-fix-button"
              aria-label="Auto-fix"
              aria-busy={documentCommands.autoFixing}
              disabled={documentCommands.autoFixing}
              title="Repair overlaps and crossings in the current diagram. Undo restores the previous layout."
              onClick={autoFix}
            >
              {documentCommands.autoFixing ? (
                <span className="loading-spinner is-small" aria-hidden="true" />
              ) : (
                <IconMagicWand />
              )}
              <span>{documentCommands.autoFixing ? "Fixing…" : "Auto-fix"}</span>
            </button>
            <button
              type="button"
              className={`snap-toggle${snapToGrid ? " is-active" : ""}`}
              aria-label="Snap to grid"
              aria-pressed={snapToGrid}
              title={`Snap moved objects to the ${GRID_SIZE}px grid`}
              onClick={() => setSnapToGrid((current) => !current)}
            >
              <IconGrid />
              <span>Snap to grid</span>
            </button>
            <span className="toolbar-tooltip-control">
              <button
                type="button"
                className="snap-toggle align-grid-button"
                aria-label="Align to grid"
                aria-describedby="align-grid-tooltip"
                disabled={!canAlignToGrid}
                onClick={() => alignItemsToGrid(selection)}
              >
                <IconAlignGrid />
              </button>
              <span id="align-grid-tooltip" className="toolbar-tooltip" role="tooltip">
                <strong>{alignToGridLabel}</strong>
                <span>
                  {selection.length
                    ? "Moves the selected items onto the grid. Undo restores them."
                    : "Moves everything onto the grid. Select items first to align only those."}
                </span>
              </span>
            </span>
            <span className="toolbar-tooltip-control">
              <button
                type="button"
                className="snap-toggle arrange-flow-button"
                aria-label="Arrange by flow"
                aria-describedby="arrange-flow-tooltip"
                disabled={!canArrangeByFlow}
                onClick={() => arrangeCurrentByFlow()}
              >
                <IconArrangeFlow />
              </button>
              <span id="arrange-flow-tooltip" className="toolbar-tooltip" role="tooltip">
                <strong>Arrange by flow</strong>
                <span>Spaces and orders unlocked items cleanly along connectors. Undo restores them.</span>
              </span>
            </span>
          </div>
          <div className="topbar-right">
            <EntityNavigator
              entities={navigableEntities}
              selected={selection}
              onSelect={selectNavigatedEntity}
              onDelete={(item) => removeCurrentSelection([item])}
              onFocusCanvas={focusCanvas}
            />
            <IssueJournal issues={journalIssues} onIssueSelect={handleIssueSelect} />
            {parsedDoc && (
              <>
                {canvasProviders.map((provider) => (
                  <span
                    key={provider}
                    className="diagram-context-pill"
                    title={`${PROVIDER_LABELS[provider]} items on canvas`}
                  >
                    {PROVIDER_LABELS[provider]}
                  </span>
                ))}
                {canvasIsEmpty && (
                  <span className="diagram-context-pill is-empty" title="The canvas has no diagram elements">
                    Empty
                  </span>
                )}
              </>
            )}
            {workspaceConflict === "dismissed" && (
              <button type="button" className="text-button" onClick={reviewWorkspaceConflict}>
                Review workspace
              </button>
            )}
            {persistenceWarning && (
              <button
                type="button"
                className="text-button"
                onClick={exportCurrentSource}
                title="Keep a local copy of this tab, including unfinished source"
              >
                Download source
              </button>
            )}
            {isTabDirty(activeTab) && (
              <span
                className="dirty-pill"
                title={activeFileSync ? "Changes not yet in the file" : "Not in a file yet. Save to keep a .dgm copy."}
              >
                Unsaved
              </span>
            )}
            <div className="history-controls">
              <button
                type="button"
                className="icon-button"
                onClick={undo}
                disabled={!canUndo}
                title="Undo (⌘Z)"
                aria-label="Undo"
              >
                <IconUndo />
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={redo}
                disabled={!canRedo}
                title="Redo (⌘⇧Z)"
                aria-label="Redo"
              >
                <IconRedo />
              </button>
            </div>
            <div className="topbar-group">
              <input
                ref={fileInputRef}
                type="file"
                accept=".dgm,text/plain"
                multiple
                hidden
                onChange={(event) => {
                  const files = event.currentTarget.files;
                  void handleOpenFiles(files);
                  event.currentTarget.value = "";
                }}
              />
              {currentSourceValid ? (
                <ExportMenu selectionCount={selection.length} onOpenExport={setExportDialogFormat} />
              ) : (
                <button type="button" className="primary-button" disabled title="Fix the source error to export">
                  Export
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="studio-tabbar">
          <nav className="studio-tabbar-leading" aria-label="File menu">
            <TopMenu label="File" Icon={IconMenu} iconOnly items={fileMenuItems} />
            <div className="studio-brand" role="img" aria-label="Dumb Diagrams">
              <img
                className="brand-logo"
                src="./logo_dumbdiagrams.png"
                alt=""
                draggable={false}
                width="128"
                height="77"
              />
              <span className="dd-wordmark" aria-hidden="true">
                dumb<span className="dd-wordmark__light">diagrams</span>
                <span className="dd-wordmark__dot">.</span>
              </span>
            </div>
          </nav>
          <WorkspaceTabs
            tabs={tabs}
            activeTabId={activeTabId}
            closingTabId={closingTabId}
            tabLimit={MAX_WORKSPACE_TABS}
            getLabel={tabLabel}
            onSelect={handleSelectTab}
            onClose={handleCloseTab}
            onCloseAnimationEnd={finishTabClose}
            onNew={handleNewTab}
            onReorder={reorderTabs}
            onContextMenu={handleTabContextMenu}
            canCloseTab={(tab) => !isProtectedDefaultTab(tabs, BLANK_SOURCE, tab.id)}
          />
          <nav className="studio-tabbar-actions" aria-label="Studio menu">
            <ThemeControl {...themeControl} />
            {HOSTED_STUDIO && <HostedPrivacyTrigger onOpen={() => setHostedPrivacyOpen(true)} />}
            <TopMenu label="Help" Icon={IconHelp} items={helpMenuItems} />
          </nav>
        </div>

        <ToolDock
          active={tool}
          onChange={(next) => {
            // One click on the open drawer's own icon closes it.
            if (next === tool && isLeftDrawerTool(next)) {
              beginLeftDrawerClose(next);
              return;
            }
            clearLeftDrawerClose();
            if (next === "note") {
              openNoteComposer();
              return;
            }
            if (next === "text") {
              openTextComposer();
              return;
            }
            if (isLeftDrawerTool(tool) && next === "select") {
              beginLeftDrawerClose(tool);
              return;
            }
            setTool(next);
            if (next !== "connector") setPendingPort(null);
          }}
        />
        {isLeftDrawerTool(tool) && (
          <div className="sheet-scrim" aria-hidden="true" onClick={() => requestLeftDrawerClose(tool)} />
        )}

        {(tool === "note" || closingLeftDrawer === "note") && (
          <FloatingPanel
            className="drawer-sheet"
            title="Choose note style"
            subtitle="Pick a format before placing it on the canvas"
            onClose={() => requestLeftDrawerClose("note")}
            onCloseAnimationEnd={() => finishLeftDrawerClose("note")}
            closing={closingLeftDrawer === "note"}
            width={LEFT_DRAWER_WIDTH}
          >
            <NoteComposer
              style={noteComposerStyle}
              theme={noteComposerTheme}
              onStyleChange={(next) => {
                setNoteComposerStyle(next);
                setNoteComposerTheme("");
              }}
              onThemeChange={setNoteComposerTheme}
              onCreate={() => createNote(noteComposerStyle)}
              onCancel={() => requestLeftDrawerClose("note")}
            />
          </FloatingPanel>
        )}

        {(tool === "text" || closingLeftDrawer === "text") && (
          <FloatingPanel
            className="drawer-sheet text-composer-sheet"
            title="Add text"
            subtitle="Place editable text on the canvas"
            onClose={() => requestLeftDrawerClose("text")}
            onCloseAnimationEnd={() => finishLeftDrawerClose("text")}
            closing={closingLeftDrawer === "text"}
            width={LEFT_DRAWER_WIDTH}
          >
            <TextComposer
              value={textDraft}
              onChange={setTextDraft}
              font={textFont}
              fontSize={textFontSize}
              align={textAlign}
              onFontChange={setTextFont}
              onFontSizeChange={setTextFontSize}
              onAlignChange={setTextAlign}
              onCreate={createText}
              onCancel={() => requestLeftDrawerClose("text")}
            />
          </FloatingPanel>
        )}

        {(tool === "resources" || closingLeftDrawer === "resources") && (
          <FloatingPanel
            className="drawer-sheet asset-sheet"
            title="Resources"
            subtitle="Browse services by provider and category"
            onClose={() => requestLeftDrawerClose("resources")}
            onCloseAnimationEnd={() => finishLeftDrawerClose("resources")}
            closing={closingLeftDrawer === "resources"}
            width={LEFT_DRAWER_WIDTH}
          >
            <AssetBrowser
              mode="resources"
              onDragHint={showDragHint}
              lockedProvider={compiled.ok ? lockedProvider(compiled.doc) : undefined}
              onAddService={addCatalogResource}
              onAddGroup={() => {}}
              custom={{
                embedded: compiled.ok ? documentIcons(compiled.doc) : [],
                onPlace: placeIcons,
                onNotify: setToast,
              }}
            />
          </FloatingPanel>
        )}

        {(tool === "groups" || closingLeftDrawer === "groups") && (
          <FloatingPanel
            className="drawer-sheet asset-sheet"
            title="Boundaries"
            subtitle="Logical and infrastructure scopes by provider"
            onClose={() => requestLeftDrawerClose("groups")}
            onCloseAnimationEnd={() => finishLeftDrawerClose("groups")}
            closing={closingLeftDrawer === "groups"}
            width={LEFT_DRAWER_WIDTH}
          >
            <AssetBrowser
              mode="groups"
              onDragHint={showDragHint}
              lockedProvider={compiled.ok ? lockedProvider(compiled.doc) : undefined}
              onAddService={() => {}}
              onAddGroup={addCatalogGroup}
              onAddBoundary={addBoundary}
            />
          </FloatingPanel>
        )}

        {(tool === "connector" || closingLeftDrawer === "connector") && (
          <FloatingPanel
            className="drawer-sheet"
            title="Connector"
            subtitle="Pick ports on two icons"
            onClose={() => requestLeftDrawerClose("connector")}
            onCloseAnimationEnd={() => finishLeftDrawerClose("connector")}
            closing={closingLeftDrawer === "connector"}
            width={LEFT_DRAWER_WIDTH}
          >
            <ConnectorDrawer
              pendingName={pendingPort && compiled.ok ? endpointLabel(compiled.doc, pendingPort.nodeId) : undefined}
              pendingPort={pendingPort}
            />
          </FloatingPanel>
        )}

        {compiled.ok && selection.length === 1 && selection[0]!.kind === "edge" && (
          <FloatingPanel
            className="drawer-sheet edge-sheet"
            title="Connector"
            subtitle="Meaning, appearance, and routing"
            onClose={() => setSelection((current) => current.filter((item) => item.kind !== "edge"))}
            width={360}
          >
            {(() => {
              const edgeItem = selection.find((item) => item.kind === "edge");
              const edge = edgeItem ? compiled.doc.edges.find((candidate) => candidate.id === edgeItem.id) : undefined;
              if (!edge || !edgeItem) return null;
              const routePinned = Boolean(compiled.doc.views[0]?.routes[edge.id]?.pin);
              return (
                <EdgePanel
                  edge={edge}
                  routePinned={routePinned}
                  sourceLabel={endpointLabel(compiled.doc, edge.source)}
                  targetLabel={endpointLabel(compiled.doc, edge.target)}
                  sourceIconUrl={endpointIcon(compiled.doc, edge.source)}
                  targetIconUrl={endpointIcon(compiled.doc, edge.target)}
                  onUpdateLabel={(label) =>
                    mutateCurrent((doc) => renameEdge(doc, edge.id, normalizeSingleLineText(label)))
                  }
                  onUpdateEdge={(patch) =>
                    mutateCurrent((doc) => updateEdgePreservingLayout(doc, edge.id, patch, compiled.layout))
                  }
                  onUpdateColor={(color) => mutateCurrent((doc) => updateEdge(doc, edge.id, { color }))}
                  onUpdateStep={(step) => mutateCurrent((doc) => updateEdge(doc, edge.id, { step }))}
                  onPinRoute={() => {
                    const edgeGeom = compiled.layout.edges.find((candidate) => candidate.id === edge.id);
                    if (!edgeGeom) return;
                    const routePoints = edgeGeom.points.map((point) => snapPoint(point, snapToGrid));
                    mutateCurrent((doc) => setRoute(doc, edge.id, normalizeOrthogonalRoute(routePoints)));
                  }}
                  onAutoRoute={() => mutateCurrent((doc) => clearRoute(doc, edge.id))}
                  onSwapDirection={() => mutateCurrent((doc) => swapEdgeDirection(doc, edge.id))}
                  onDelete={() => {
                    if (!mutateCurrent((doc) => deleteSelection(doc, [edgeItem]))) return;
                    setSelection((current) => current.filter((item) => item.kind !== "edge"));
                  }}
                />
              );
            })()}
          </FloatingPanel>
        )}

        {(tool === "code" || closingLeftDrawer === "code") && (
          <FloatingPanel
            className="drawer-sheet source-sheet"
            title="Source"
            subtitle="Valid edits sync to the canvas as you type"
            onClose={() => requestLeftDrawerClose("code")}
            onCloseAnimationEnd={() => finishLeftDrawerClose("code")}
            closing={closingLeftDrawer === "code"}
            width={SOURCE_DRAWER_WIDTH}
          >
            <Suspense
              fallback={
                <div className="source-drawer">
                  <div className="source-editor-shell source-drawer-loading">Loading source editor…</div>
                </div>
              }
            >
              <SourceDrawer
                source={source}
                issues={issues}
                onChange={onSourceChange}
                onCommit={onSourceCommit}
                onCopy={() => void copySource()}
                canFormat={currentSourceValid}
                onFormat={() => {
                  const parsed = parseDgmResult(source);
                  if (parsed.isErr()) setToast("Cannot format invalid source");
                  else if (updateDocument(parsed.value)) setToast("Formatted source");
                }}
                onReset={activeTab.origin === "example" ? () => setResetExampleOpen(true) : undefined}
              />
            </Suspense>
          </FloatingPanel>
        )}

        {compiled.ok && (tool === "layers" || closingLeftDrawer === "layers") && (
          <FloatingPanel
            className="drawer-sheet layers-sheet"
            title="Layers"
            subtitle="Hierarchy, visibility, and lock"
            onClose={() => requestLeftDrawerClose("layers")}
            onCloseAnimationEnd={() => finishLeftDrawerClose("layers")}
            closing={closingLeftDrawer === "layers"}
            width={LEFT_DRAWER_WIDTH}
          >
            <LayersPanel
              doc={compiled.doc}
              selection={selection}
              query={layersQuery}
              onQuery={setLayersQuery}
              onSelect={selectItem}
              canGroup={canGroupSelection(compiled.doc, selection, compiled.layout)}
              canUngroup={ungroupTargets(compiled.doc, selection).length > 0}
              onGroup={() => groupCurrentSelection()}
              onUngroup={() => ungroupCurrentSelection()}
              onToggleVisible={(item) => {
                mutateCurrent((doc) => {
                  const view = doc.views[0]!;
                  const place = item.kind === "annotation" ? view.annotations?.[item.id] : view.places[item.id];
                  return setVisible(doc, item.kind, item.id, place?.visible === false);
                });
              }}
              onToggleLocked={(item) => {
                mutateCurrent((doc) => {
                  const view = doc.views[0]!;
                  const place = item.kind === "annotation" ? view.annotations?.[item.id] : view.places[item.id];
                  return setLocked(doc, item.kind, item.id, !place?.locked);
                });
              }}
            />
          </FloatingPanel>
        )}

        {compiled.ok && selection.length > 1 && (
          <SelectionPanel
            doc={compiled.doc}
            layout={compiled.layout}
            selection={selection}
            onApply={mutateCurrent}
            onSelect={setSelection}
            onAlign={(axis) => alignSelectionBy(selection, axis)}
            onDistribute={(axis) => distributeSelectionBy(selection, axis)}
            onDelete={() => removeCurrentSelection(selection)}
            onClose={() => setSelection([])}
          />
        )}

        {compiled.ok && selection.length === 1 && selection[0]!.kind !== "edge" && (
          <Inspector
            doc={compiled.doc}
            layout={compiled.layout}
            selection={selection}
            lockedProvider={lockedProvider(compiled.doc)}
            onRename={(label) => {
              const item = primarySelection(selection);
              if (!item) return;
              const normalized =
                item.kind === "annotation" ? normalizeMultilineText(label) : normalizeSingleLineText(label);
              mutateCurrent((doc) => {
                if (item.kind === "resource")
                  return renameResource(doc, item.id, normalized, compiled.layout ?? undefined);
                if (item.kind === "group") return renameGroup(doc, item.id, normalized);
                if (item.kind === "annotation") return updateAnnotationText(doc, item.id, normalized);
                return doc;
              });
            }}
            onTextChange={(label) => {
              const annotation = selection.find((item) => item.kind === "annotation");
              if (annotation) changeAnnotationText(annotation.id, label);
            }}
            onTextEditStart={(item, originalText) => {
              if (item.kind !== "annotation" || editingAnnotationIdRef.current === item.id) return;
              editingAnnotationIdRef.current = item.id;
              beginTransaction(activeTabId);
              setEditingAnnotation({
                id: item.id,
                initialText: originalText,
                draft: originalText,
                mode: "sidebar",
                tabId: activeTabId,
              });
            }}
            onTextEditFinish={(text) => finishAnnotationEdit(text)}
            onTextEditCancel={(originalText) => cancelAnnotationEdit(originalText)}
            onLimitError={setToast}
            onSetIconSize={(size) => {
              const resource = selection.find((item) => item.kind === "resource");
              if (!resource) return;
              mutateCurrent((doc) => setResourceIconSize(doc, resource.id, size));
            }}
            onSwapResourceType={(nextType) => {
              const resource = selection.find((item) => item.kind === "resource");
              if (!resource) return;
              mutateCurrent((doc) => swapResourceType(doc, resource.id, nextType));
            }}
            onSetResourceLabelPosition={(position) => {
              const resource = selection.find((item) => item.kind === "resource");
              if (!resource) return;
              mutateCurrent((doc) =>
                setResourceLabelPosition(doc, resource.id, position, compiled.layout ?? undefined),
              );
            }}
            onSetGroupLabelPosition={(position) => {
              const group = selection.find((item) => item.kind === "group");
              if (!group) return;
              mutateCurrent((doc) => setGroupLabelPosition(doc, group.id, position));
            }}
            onSetGroupIconHidden={(hidden) => {
              const group = selection.find((item) => item.kind === "group");
              if (!group) return;
              mutateCurrent((doc) => setGroupIconHidden(doc, group.id, hidden));
            }}
            onSetResourceMainLabel={(label) => {
              const resource = selection.find((item) => item.kind === "resource");
              if (!resource) return;
              mutateCurrent((doc) => setResourceMainLabel(doc, resource.id, label, compiled.layout ?? undefined));
            }}
            onSetResourceMainLabelHidden={(hidden) => {
              const resource = selection.find((item) => item.kind === "resource");
              if (!resource) return;
              mutateCurrent((doc) =>
                setResourceMainLabelHidden(doc, resource.id, hidden, compiled.layout ?? undefined),
              );
            }}
            onSetBoundaryAppearance={(patch) => {
              const group = selection.find((item) => item.kind === "group");
              if (!group) return;
              mutateCurrent((doc) => setBoundaryAppearance(doc, group.id, patch));
            }}
            onSetAnnotationStyle={(style) => {
              const annotation = selection.find((item) => item.kind === "annotation");
              if (!annotation || compiled.doc.views[0]?.annotations?.[annotation.id]?.locked) return;
              mutateCurrent((doc) => setAnnotationStyle(doc, annotation.id, style));
            }}
            onSetTextFormat={(format) => {
              const annotation = selection.find((item) => item.kind === "annotation");
              if (!annotation || compiled.doc.views[0]?.annotations?.[annotation.id]?.locked) return;
              mutateCurrent((doc) => updateTextFormat(doc, annotation.id, format));
            }}
            onUpdateGroupStep={(step) => {
              const group = selection.find((item) => item.kind === "group");
              if (!group) return;
              mutateCurrent((doc) => updateGroupStep(doc, group.id, step));
            }}
            onDelete={() => {
              removeCurrentSelection(selection);
            }}
            onClose={() => setSelection([])}
          />
        )}

        <div className="status-capsule" role="toolbar" aria-label="Canvas view controls">
          <button
            type="button"
            className="status-capsule-button status-capsule-fit"
            onClick={() => fitRef.current?.()}
            title="Fit to screen"
            aria-label="Fit to screen"
          >
            <IconFit />
          </button>
          <div className="status-capsule-zoom" role="group" aria-label="Zoom controls">
            <button
              type="button"
              className="status-capsule-button status-capsule-step"
              onClick={() => updateViewport({ ...viewport, zoom: clampZoom(viewport.zoom - 0.1) })}
              aria-label="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              className="status-capsule-button status-capsule-reset"
              onClick={resetZoom}
              aria-label="Reset zoom"
              title="Reset zoom to 100%"
            >
              <span className="status-capsule-readout">{Math.round(viewport.zoom * 100)}%</span>
            </button>
            <button
              type="button"
              className="status-capsule-button status-capsule-step"
              onClick={() => updateViewport({ ...viewport, zoom: clampZoom(viewport.zoom + 0.1) })}
              aria-label="Zoom in"
            >
              +
            </button>
          </div>
        </div>

        <footer
          className="privacy-footer"
          aria-label="Privacy notice"
          title="Your diagrams stay on this device. Dumb Diagrams does not upload or store them on our servers."
        >
          <span className="privacy-footer-brand">© 2026 Dumb Diagrams</span>
          <span aria-label={`Studio version ${__DUMB_DIAGRAMS_VERSION__}`}>v{__DUMB_DIAGRAMS_VERSION__}</span>
          <span className="privacy-footer-divider" aria-hidden="true">
            |
          </span>
          <a
            className="privacy-footer-link"
            href="https://github.com/dumbdiagrams/dumb-diagrams"
            target="_blank"
            rel="noopener noreferrer"
          >
            AGPL-3.0 · Source
          </a>
          <span className="privacy-footer-divider" aria-hidden="true">
            |
          </span>
          <span className="privacy-footer-message">
            <IconLock />
            <span>Your data stays on your device · nothing is uploaded.</span>
          </span>
        </footer>

        {toast && (
          <div key={`${toast}-${toastNonce}`} className={`toast${undoAvailable ? " has-action" : ""}`} role="status">
            {toast}
            {undoAvailable && (
              <button
                type="button"
                className="toast-action"
                aria-label="Undo that change"
                onClick={() => {
                  setToast(null);
                  undo();
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
        {operation && !operation.blocking && (
          <div className="operation-status" role="status" aria-live="polite">
            <span className="loading-spinner is-small" aria-hidden="true" />
            <span>{operation.label}</span>
            {operation.total !== undefined && operation.completed !== undefined && (
              <>
                <progress value={operation.completed} max={Math.max(1, operation.total)} aria-label={operation.label} />
                <span className="mono">
                  {operation.completed}/{operation.total}
                </span>
              </>
            )}
          </div>
        )}
        {operation?.blocking && (
          <div className="workspace-loading operation-loading" role="status" aria-live="polite">
            <span className="loading-spinner" aria-hidden="true" />
            <strong>{operation.label}</strong>
            <span>Preparing the canvas and diagram layout</span>
          </div>
        )}
        {!workspaceReady && (
          <div className="workspace-loading" role="status" aria-live="polite">
            <span className="loading-spinner" aria-hidden="true" />
            <strong>Restoring your workspace…</strong>
            <span>Loading local diagrams and view settings</span>
          </div>
        )}

        {examplesOpen && (
          <Suspense
            fallback={
              <Modal
                open
                title="Browse examples"
                subtitle="Loading the example gallery…"
                onClose={() => setExamplesOpen(false)}
                className="examples-modal"
                width={820}
              >
                <div className="examples-loading" role="status">
                  <span className="loading-spinner" aria-hidden="true" />
                  <span>Loading examples…</span>
                </div>
              </Modal>
            }
          >
            <ExamplesModal
              open
              onClose={() => setExamplesOpen(false)}
              onOpen={openExampleInTab}
              openingExampleId={openingExampleId}
            />
          </Suspense>
        )}

        {helpOpen && (
          <Suspense fallback={null}>
            <HelpModal
              open={helpOpen}
              onClose={() => setHelpOpen(false)}
              onExamples={() => {
                setHelpOpen(false);
                setExamplesOpen(true);
              }}
            />
          </Suspense>
        )}

        {supportOpen && (
          <Suspense fallback={null}>
            <SupportModal open={supportOpen} onClose={() => setSupportOpen(false)} />
          </Suspense>
        )}

        {HOSTED_STUDIO && (
          <HostedExperience
            workspaceReady={workspaceReady}
            welcomeOpen={hostedWelcomeOpen}
            onWelcomeOpenChange={setHostedWelcomeOpen}
            privacyOpen={hostedPrivacyOpen}
            onPrivacyOpenChange={setHostedPrivacyOpen}
            settingsOpen={hostedSettingsOpen}
            onSettingsOpenChange={setHostedSettingsOpen}
            showAlignmentGuides={showAlignmentGuides}
            onShowAlignmentGuidesChange={updateShowAlignmentGuides}
            showSpacingGuides={showSpacingGuides}
            onShowSpacingGuidesChange={updateShowSpacingGuides}
            allowMixedClouds={allowMixedClouds}
            onAllowMixedCloudsChange={updateAllowMixedClouds}
            onSettingsSaved={() => setToast("Your settings were saved")}
            onSelectTourItem={() => {
              const target =
                navigableEntities.find((entity) => entity.kind === "group") ??
                navigableEntities.find((entity) => entity.kind === "resource");
              if (!target) return false;
              // Same path as a Layers row click: selects without changing the open drawer.
              selectItem(target, "replace");
              return true;
            }}
          />
        )}

        {!HOSTED_STUDIO && (
          <Modal
            open={hostedSettingsOpen}
            title="Studio settings"
            subtitle="These preferences are stored only in this browser."
            onClose={() => setHostedSettingsOpen(false)}
            width={440}
          >
            <div className="hosted-settings">
              <label className="hosted-check">
                <input
                  type="checkbox"
                  checked={showAlignmentGuides}
                  onChange={(event) => updateShowAlignmentGuides(event.target.checked)}
                />{" "}
                Show alignment guide lines while dragging
              </label>
              <label className="hosted-check">
                <input
                  type="checkbox"
                  checked={showAlignmentGuides && showSpacingGuides}
                  disabled={!showAlignmentGuides}
                  onChange={(event) => updateShowSpacingGuides(event.target.checked)}
                />{" "}
                Show pixel spacing guides while dragging
              </label>
              <label className="hosted-check">
                <input
                  type="checkbox"
                  checked={allowMixedClouds}
                  onChange={(event) => updateAllowMixedClouds(event.target.checked)}
                />{" "}
                {MIXED_CLOUDS_LABEL}
              </label>
              <p className="hosted-setting-hint">{MIXED_CLOUDS_HINT}</p>
            </div>
          </Modal>
        )}

        {!HOSTED_STUDIO && workspaceReady && <BrowserCompatibilityNotice />}

        {commandPaletteOpen && (
          <Suspense fallback={null}>
            <CommandPalette
              open={commandPaletteOpen}
              commands={commands}
              onClose={() => setCommandPaletteOpen(false)}
            />
          </Suspense>
        )}

        {currentCompilation && getPortableSvg && exportDialogFormat !== null && (
          <Suspense fallback={null}>
            <ExportDialog
              open
              initialFormat={exportDialogFormat}
              title={documentNameForDisplay(currentCompilation.doc)}
              source={source}
              doc={currentCompilation.doc}
              layout={currentCompilation.layout}
              selection={selection}
              getPortableSvg={getPortableSvg}
              onClose={() => setExportDialogFormat(null)}
              onToast={setToast}
            />
          </Suspense>
        )}

        <SaveAsDialog ref={saveAsDialogRef} onSave={saveAs} onLimitExceeded={notifySaveAsLimit} />

        <Modal
          open={workspaceConflict === "open"}
          title="Workspace changed in another tab"
          onClose={dismissWorkspaceConflict}
          className="confirm-dialog workspace-conflict-dialog"
          width={500}
        >
          <div className="confirm-modal">
            <p>
              Another browser tab saved a newer workspace. You can continue with the drafts in this tab or replace them
              with the newer workspace. Download any drafts you want to keep before switching or closing this tab.
            </p>
            <div className="modal-actions modal-actions-spread">
              <button type="button" className="text-button" onClick={exportCurrentSource}>
                Download current diagram
              </button>
              <button type="button" className="secondary-button" data-autofocus onClick={dismissWorkspaceConflict}>
                Keep editing here
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  if (!openNewerWorkspace()) setToast("Could not clear this tab’s recovery copy.");
                }}
              >
                Open newer workspace
              </button>
            </div>
          </div>
        </Modal>

        <Modal
          open={Boolean(requestedCloseTab)}
          title="Unsaved changes"
          subtitle={requestedCloseTab ? tabLabel(requestedCloseTab) : undefined}
          onClose={() => setCloseRequest(null)}
          className="confirm-dialog"
          width={440}
        >
          <div className="confirm-modal">
            <p>Save your changes before closing this diagram?</p>
            <div className="modal-actions modal-actions-spread">
              <button type="button" className="text-button" onClick={() => setCloseRequest(null)}>
                Cancel
              </button>
              <button type="button" className="danger-button" onClick={closeRequestedTab}>
                Discard
              </button>
              <button type="button" className="primary-button" onClick={saveAndCloseRequestedTab}>
                Save and close
              </button>
            </div>
          </div>
        </Modal>

        <Modal
          open={Boolean(fileConflictRequest)}
          title="File changed on disk"
          subtitle={fileConflictRequest?.filename}
          onClose={() => setFileConflictRequest(null)}
          className="confirm-dialog"
          width={500}
        >
          <div className="confirm-modal">
            <p>
              Another editor changed or replaced this file after Studio opened it. Choose whether to keep the external
              source or replace it with your Studio edits.
            </p>
            <div className="modal-actions modal-actions-spread">
              <button type="button" className="text-button" onClick={() => setFileConflictRequest(null)}>
                Cancel
              </button>
              <button type="button" className="secondary-button" onClick={() => void reloadConflictingFile()}>
                Reload from disk
              </button>
              <button type="button" className="danger-button" onClick={() => void overwriteConflictingFile()}>
                Overwrite anyway
              </button>
            </div>
          </div>
        </Modal>

        <Modal
          open={Boolean(bulkCloseRequest)}
          title={bulkCloseRequest?.kind === "right" ? "Close tabs to the right?" : "Close all tabs?"}
          subtitle={
            bulkCloseRequest
              ? `${bulkCloseRequest.tabCount} tab${bulkCloseRequest.tabCount === 1 ? "" : "s"} will be closed`
              : undefined
          }
          onClose={() => setBulkCloseRequest(null)}
          className="confirm-dialog"
          width={460}
        >
          <div className="confirm-modal">
            {bulkCloseRequest?.dirtyCount ? (
              <p>
                {bulkCloseRequest.dirtyCount} unsaved diagram{bulkCloseRequest.dirtyCount === 1 ? "" : "s"} will be
                discarded. Closed diagrams remain in the recycle bin for recovery.
              </p>
            ) : (
              <p>These diagrams have no unsaved changes and will be closed.</p>
            )}
            <ul className="confirm-list" aria-label="Diagrams that will be closed">
              {bulkCloseRequest?.names.map((name, index) => (
                <li key={`${index}-${name}`}>{name}</li>
              ))}
            </ul>
            <p className="confirm-note">The recycle bin keeps the latest 10 closed diagrams.</p>
            <div className="modal-actions modal-actions-spread">
              <button type="button" className="text-button" onClick={() => setBulkCloseRequest(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={bulkCloseRequest?.dirtyCount ? "danger-button" : "primary-button"}
                onClick={() => void confirmBulkClose()}
              >
                {bulkCloseRequest?.dirtyCount
                  ? "Discard and close"
                  : `Close ${bulkCloseRequest?.tabCount ?? 0} tab${bulkCloseRequest?.tabCount === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
        </Modal>

        <Modal
          open={resetExampleOpen}
          title="Reset example?"
          subtitle="Restore the original example diagram"
          onClose={() => setResetExampleOpen(false)}
          className="confirm-dialog"
          width={440}
        >
          <div className="confirm-modal">
            <p>
              Your current source will be replaced with the original example from the repository. Any unsaved edits will
              be discarded.
            </p>
            <div className="modal-actions modal-actions-spread">
              <button type="button" className="text-button" onClick={() => setResetExampleOpen(false)}>
                Cancel
              </button>
              <button type="button" className="danger-button" data-autofocus onClick={resetExample}>
                Reset example
              </button>
            </div>
          </div>
        </Modal>

        {recycleBinOpen && (
          <Suspense fallback={null}>
            <RecycleBinModal
              open
              tabs={recentlyClosed}
              getLabel={tabLabel}
              onClose={() => setRecycleBinOpen(false)}
              onRestore={restoreFromRecycleBin}
              onRemove={removeFromRecycleBin}
              onClear={emptyRecycleBin}
            />
          </Suspense>
        )}

        {tabContextMenu && tabContextTarget && (
          <ContextMenu
            x={tabContextMenu.x}
            y={tabContextMenu.y}
            ariaLabel="Tab context menu"
            onClose={() => setTabContextMenu(null)}
            items={tabContextMenuItems}
          />
        )}

        {contextMenu && compiled.ok && (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            onClose={() => setContextMenu(null)}
            items={buildContextMenuItems(
              contextMenu.selection,
              compiled.doc,
              {
                onCopy: () => void copySelection(contextMenu.selection),
                onCut: () => void cutSelection(contextMenu.selection),
                onPaste: () => void pasteSelection(contextMenu.canvasPoint),
                onDuplicate: () => duplicateCurrentSelection(contextMenu.selection),
                onDelete: () => removeCurrentSelection(contextMenu.selection),
                onGroup: () => groupCurrentSelection(contextMenu.selection),
                onDeleteGroup: () => removeCurrentSelection(contextMenu.selection),
                onFitGroup: () => fitCurrentGroup(contextMenu.selection),
                onUngroup: () => ungroupCurrentSelection(contextMenu.selection),
                onDeleteGroupAndContents: () => deleteGroupAndContents(contextMenu.selection),
                onMutate: (change) => mutateCurrent(change),
                onAlignToGrid: () => alignItemsToGrid(contextMenu.selection),
                onAlign: (axis) => alignSelectionBy(contextMenu.selection, axis),
                onDistribute: (axis) => distributeSelectionBy(contextMenu.selection, axis),
                onArrangeByFlow: () => arrangeCurrentByFlow(),
              },
              compiled.layout,
            )}
          />
        )}
      </section>
    </div>
  );
}

function ConnectorDrawer({ pendingPort, pendingName }: { pendingPort: PendingPort; pendingName?: string }) {
  return (
    <div className="callout">
      {pendingPort ? (
        <>
          Starting at <strong>{pendingName ?? pendingPort.nodeId}</strong> · {pendingPort.side.toUpperCase()}{" "}
          {Math.round(pendingPort.offset * 100)}%. Pick a target port.
        </>
      ) : (
        <>Select a source port, then a target port on another icon.</>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
