import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";

import { MIXED_CLOUDS_HINT, MIXED_CLOUDS_LABEL } from "../state/mixed-clouds";
import { CreditsNotice } from "./CreditsNotice";
import { IconCompass, IconLock, IconMonitor, IconTerminal } from "../ui/icons";
import { ConfirmModal, Modal } from "../ui/Modal";
import {
  BrowserCompatibilityMessage,
  BrowserCompatibilityNotice,
  dismissBrowserCompatibilityNotice,
  isCurrentBrowserStrictGoogleChrome,
} from "./BrowserCompatibilityNotice";

type PreferenceState = {
  welcomeDismissed: boolean;
  tourDismissed: boolean;
};

const PREFERENCES_KEY = "dumb-diagrams:hosted-preferences:v1";
const REPOSITORY_URL = "https://github.com/dumbdiagrams/dumb-diagrams";
const DOCS_URL = "https://dumbdiagrams.com/docs/quick-start/";
export const DOCS_HOME_URL = "https://dumbdiagrams.com/docs/";

type TourPlacement = "below" | "left" | "right";

type TourStep = {
  selector: string;
  title: string;
  body: string;
  /** Dock tool the step opens, by its accessible name. Omitted steps return to Select, which closes drawers. */
  tool?: "Resources" | "Boundaries" | "Layers" | "Source";
  placement?: TourPlacement;
  /** Shows a pointer that grabs a resource icon and drags it onto the canvas. */
  demo?: "grab";
  /** Selects the first boundary, or else the first resource, so the Inspector opens. */
  selectItem?: boolean;
  /** Spotlights this element instead of the whole target, such as the selected row. Falls back to the target. */
  highlight?: string;
};

const TOUR_STEPS: readonly TourStep[] = [
  {
    selector: '[aria-label="File"]',
    title: "Open a diagram",
    body: "Use File → Open .dgm to choose a local diagram file.",
  },
  {
    selector: ".tool-dock",
    title: "Explore the tools",
    body: "The dock switches tools. Select moves items and closes any open drawer. Click an open drawer’s icon again to close it.",
    placement: "right",
  },
  {
    selector: ".asset-sheet",
    title: "Resources drawer",
    body: "Resources holds provider icons, grouped by provider and category. Search, or pick a provider tab, to narrow the list.",
    tool: "Resources",
    placement: "right",
  },
  {
    selector: ".asset-sheet",
    title: "Grab an icon",
    body: "Drag an icon onto the canvas to add it, as the pointer shows. Star an icon to find it later under Favorites.",
    tool: "Resources",
    placement: "right",
    demo: "grab",
  },
  {
    selector: ".asset-sheet",
    title: "Boundaries drawer",
    body: "Boundaries are logical or infrastructure scopes, such as a region, a network, or a team. Add a blank one with Add boundary, or drag a preset onto the canvas.",
    tool: "Boundaries",
    placement: "right",
  },
  {
    selector: ".layers-sheet",
    title: "Layers drawer",
    body: "Layers shows every item as a tree. The highlighted row is selected here and on the canvas. Search, hide or lock items, group or ungroup a selection, and click any row to select it.",
    tool: "Layers",
    placement: "right",
    selectItem: true,
    highlight: '.layers-sheet .layer-row[aria-selected="true"]',
  },
  {
    selector: ".source-sheet",
    title: "Source drawer",
    body: "Source shows the .dgm text behind the diagram. Canvas changes update the text and text edits redraw the canvas, so you and your agent share one file.",
    tool: "Source",
    placement: "right",
  },
  {
    selector: ".inspector-sheet",
    title: "Customize a selection",
    body: "Select a boundary or icon to open the Inspector on the right. Change its line, fill, label position, icon size, or step number. Defaults work, so these are optional.",
    selectItem: true,
    placement: "left",
  },
  {
    selector: ".studio-tabbar-actions .top-menu-trigger",
    title: "Find examples",
    body: "Help → Browse examples opens bundled starting points. Open one to see every drawer and the Inspector working on a real diagram.",
  },
  {
    selector: '[aria-label="More export formats"], .topbar-group',
    title: "Save and export",
    body: "Save your .dgm file or export an image when you are ready.",
  },
];

/** Opens a dock tool the same way a click on its button does, so drawer rules stay in one place. */
function openTourTool(label: string): void {
  const button = document.querySelector<HTMLButtonElement>(`.tool-dock button[aria-label="${label}"]`);
  if (button && !button.classList.contains("is-active")) button.click();
}

/** Places the tooltip beside a drawer for "right" and "left", otherwise below or above the target. */
export function placeTooltip(
  rect: Pick<DOMRect, "left" | "top" | "right" | "bottom"> | null,
  placement: TourPlacement,
  width: number,
  height: number,
  viewport: { width: number; height: number } = { width: window.innerWidth, height: window.innerHeight },
): { left: number; top: number; width: number } {
  const maxTop = Math.max(16, viewport.height - height - 16);
  const maxLeft = viewport.width - width - 16;
  const clampTop = (top: number) => Math.max(16, Math.min(top, maxTop));
  const clampLeft = (left: number) => Math.max(16, Math.min(left, maxLeft));
  if (!rect)
    return {
      width,
      left: clampLeft((viewport.width - width) / 2),
      top: clampTop((viewport.height - height) / 2),
    };
  if (placement === "right" && rect.right + 16 <= maxLeft) {
    return { width, left: rect.right + 16, top: clampTop(rect.top + 16) };
  }
  if (placement === "left" && rect.left - 16 - width >= 16) {
    return { width, left: rect.left - 16 - width, top: clampTop(rect.top + 16) };
  }
  const below = rect.bottom + 14;
  const preferredTop = below > maxTop ? rect.top - height - 14 : below;
  return { width, left: clampLeft(rect.left), top: clampTop(preferredTop) };
}

function readPreferences(): PreferenceState {
  try {
    const value = JSON.parse(localStorage.getItem(PREFERENCES_KEY) || "null") as Partial<PreferenceState> | null;
    return { welcomeDismissed: value?.welcomeDismissed === true, tourDismissed: value?.tourDismissed === true };
  } catch {
    return { welcomeDismissed: false, tourDismissed: false };
  }
}

function writePreferences(value: PreferenceState): void {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(value));
  } catch {
    // Private browsing and disabled storage must not prevent Studio from opening.
  }
}

export function HostedPrivacyTrigger({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="hosted-privacy-trigger" onClick={onOpen} title="Privacy and local-only commitment">
      Local-only
    </button>
  );
}

export function HostedExperience({
  workspaceReady,
  welcomeOpen,
  onWelcomeOpenChange,
  privacyOpen,
  onPrivacyOpenChange,
  settingsOpen,
  onSettingsOpenChange,
  showAlignmentGuides,
  onShowAlignmentGuidesChange,
  showSpacingGuides,
  onShowSpacingGuidesChange,
  allowMixedClouds,
  onAllowMixedCloudsChange,
  onSelectTourItem,
  onSettingsSaved,
}: {
  workspaceReady: boolean;
  welcomeOpen: boolean;
  onWelcomeOpenChange: (open: boolean) => void;
  privacyOpen: boolean;
  onPrivacyOpenChange: (open: boolean) => void;
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  showAlignmentGuides: boolean;
  onShowAlignmentGuidesChange: (value: boolean) => void;
  showSpacingGuides: boolean;
  onShowSpacingGuidesChange: (value: boolean) => void;
  allowMixedClouds: boolean;
  onAllowMixedCloudsChange: (value: boolean) => void;
  onSelectTourItem?: () => boolean;
  onSettingsSaved?: () => void;
}) {
  const [preferences, setPreferences] = useState<PreferenceState>(() => readPreferences());
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [welcomeDontShow, setWelcomeDontShow] = useState(false);
  const [tourDontShow, setTourDontShow] = useState(false);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [tooltipStyle, setTooltipStyle] = useState<{ left: number; top: number; width: number }>();
  const [tourHasItem, setTourHasItem] = useState(true);
  const [demoPath, setDemoPath] = useState<{ from: { x: number; y: number }; to: { x: number; y: number } } | null>(
    null,
  );
  const [welcomeResolved, setWelcomeResolved] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const welcomePromptedRef = useRef(false);
  const tourContainerRef = useRef<HTMLDivElement>(null);
  const previousTourFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!workspaceReady) return;
    if (!preferences.welcomeDismissed && !welcomePromptedRef.current) {
      welcomePromptedRef.current = true;
      onWelcomeOpenChange(true);
    }
    setWelcomeResolved(true);
  }, [workspaceReady, preferences.welcomeDismissed, onWelcomeOpenChange]);

  const updatePreferences = (next: Partial<PreferenceState>) => {
    setPreferences((current) => {
      const value = { ...current, ...next };
      writePreferences(value);
      return value;
    });
  };

  // Settings edit a draft that is applied only on Save.
  type SettingsDraft = {
    showAlignmentGuides: boolean;
    showSpacingGuides: boolean;
    allowMixedClouds: boolean;
    welcomeDismissed: boolean;
    tourDismissed: boolean;
  };
  const committedSettings: SettingsDraft = {
    showAlignmentGuides,
    showSpacingGuides,
    allowMixedClouds,
    welcomeDismissed: preferences.welcomeDismissed,
    tourDismissed: preferences.tourDismissed,
  };
  const [settingsDraft, setSettingsDraft] = useState<SettingsDraft>(committedSettings);
  const [discardPrompt, setDiscardPrompt] = useState<(() => void) | null>(null);
  const settingsWasOpenRef = useRef(false);
  useEffect(() => {
    if (settingsOpen && !settingsWasOpenRef.current) setSettingsDraft(committedSettings);
    settingsWasOpenRef.current = settingsOpen;
    if (!settingsOpen) setDiscardPrompt(null);
  }, [settingsOpen]);
  const settingsDirty = (Object.keys(committedSettings) as (keyof SettingsDraft)[]).some(
    (key) => committedSettings[key] !== settingsDraft[key],
  );
  const patchDraft = (next: Partial<SettingsDraft>) => setSettingsDraft((current) => ({ ...current, ...next }));
  const guardSettingsLeave = (leave: () => void) => {
    if (settingsDirty) setDiscardPrompt(() => leave);
    else leave();
  };
  const closeSettings = () => guardSettingsLeave(() => onSettingsOpenChange(false));
  const saveSettings = () => {
    if (settingsDraft.showAlignmentGuides !== showAlignmentGuides)
      onShowAlignmentGuidesChange(settingsDraft.showAlignmentGuides);
    if (settingsDraft.showSpacingGuides !== showSpacingGuides)
      onShowSpacingGuidesChange(settingsDraft.showSpacingGuides);
    if (settingsDraft.allowMixedClouds !== allowMixedClouds) onAllowMixedCloudsChange(settingsDraft.allowMixedClouds);
    if (!settingsDirty) {
      onSettingsOpenChange(false);
      return;
    }
    updatePreferences({
      welcomeDismissed: settingsDraft.welcomeDismissed,
      tourDismissed: settingsDraft.tourDismissed,
    });
    onSettingsOpenChange(false);
    onSettingsSaved?.();
  };

  const startTour = () => {
    if (!isCurrentBrowserStrictGoogleChrome()) dismissBrowserCompatibilityNotice();
    if (welcomeDontShow) updatePreferences({ welcomeDismissed: true });
    previousTourFocusRef.current = document.activeElement as HTMLElement | null;
    onWelcomeOpenChange(false);
    onSettingsOpenChange(false);
    setTourStep(0);
  };

  const finishTour = () => {
    if (tourDontShow) updatePreferences({ tourDismissed: true });
    setTourStep(null);
    openTourTool("Select");
  };

  // Measure the step before paint so its text and position change together. Then keep measuring
  // for a few frames: drawers animate in and lazily loaded panels appear a moment later.
  useLayoutEffect(() => {
    if (tourStep === null) return;
    const step = TOUR_STEPS[tourStep];
    if (!step) return;
    let frame = 0;
    let animation = 0;
    const update = () => {
      const rect = document.querySelector<HTMLElement>(step.selector)?.getBoundingClientRect() ?? null;
      const highlighted = step.highlight
        ? document.querySelector<HTMLElement>(step.highlight)?.getBoundingClientRect()
        : undefined;
      setTargetRect(highlighted ?? rect);
      const source = step.demo
        ? document.querySelector<HTMLElement>(".asset-sheet .palette-item")?.getBoundingClientRect()
        : undefined;
      const canvas = step.demo
        ? document.querySelector<HTMLElement>('[data-testid="canvas-stage"]')?.getBoundingClientRect()
        : undefined;
      setDemoPath(
        source && canvas
          ? {
              from: { x: source.left + source.width / 2 - 14, y: source.top + source.height / 2 - 14 },
              to: { x: canvas.left + canvas.width / 2 - 14, y: canvas.top + canvas.height / 2 - 14 },
            }
          : null,
      );
      const width = Math.min(360, window.innerWidth - 32);
      const height = tooltipRef.current?.getBoundingClientRect().height ?? 0;
      setTooltipStyle(placeTooltip(rect, step.placement ?? "below", width, height));
    };
    update();
    const settle = () => {
      update();
      frame += 1;
      if (frame < 30) animation = window.requestAnimationFrame(settle);
    };
    animation = window.requestAnimationFrame(settle);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.cancelAnimationFrame(animation);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [tourStep]);

  useEffect(() => {
    if (tourStep !== null) {
      const focusTimer = window.setTimeout(() => {
        const first = tourContainerRef.current?.querySelector<HTMLElement>("button, input");
        first?.focus();
      }, 0);
      return () => window.clearTimeout(focusTimer);
    }
    previousTourFocusRef.current?.focus();
    previousTourFocusRef.current = null;
  }, [tourStep]);

  // Each step opens the drawer it describes, using the same dock buttons a person clicks.
  // Runs once per step change, so Back and Next reopen the right drawer.
  useEffect(() => {
    if (tourStep === null) return;
    const step = TOUR_STEPS[tourStep];
    if (!step) return;
    openTourTool(step.tool ?? "Select");
    if (step.selectItem) setTourHasItem(onSelectTourItem?.() ?? false);
  }, [tourStep]);

  const currentTour = tourStep === null ? null : TOUR_STEPS[tourStep];

  const closeWelcome = () => {
    if (!isCurrentBrowserStrictGoogleChrome()) dismissBrowserCompatibilityNotice();
    if (welcomeDontShow) updatePreferences({ welcomeDismissed: true });
    onWelcomeOpenChange(false);
  };

  return (
    <>
      <Modal
        open={welcomeOpen}
        title="Studio runs locally"
        subtitle="A browser editor for your local diagrams."
        onClose={closeWelcome}
        className="hosted-welcome-modal"
        width={900}
      >
        <div className="welcome-layout">
          <div className="welcome-main">
            <p className="welcome-eyebrow">
              <strong>Studio runs locally</strong>
              <span>A browser editor for your local diagrams</span>
            </p>
            <h3 className="welcome-title">
              Your diagrams stay
              <br />
              on your device.
            </h3>
            <p className="welcome-lead">
              Studio opens, edits, renders, and saves diagrams in your browser or files you choose. We never upload,
              collect, store, or process your diagram contents on our servers. Studio has no analytics or diagram
              telemetry.
            </p>
            <div className="welcome-point">
              <span className="welcome-point-icon" aria-hidden="true">
                <IconMonitor />
              </span>
              <div>
                <h4>Workspace recovery uses local browser storage</h4>
                <p>
                  Saving and exporting create files on your device. Clearing browser storage can remove browser-saved
                  work, so keep important diagrams in local <code>.dgm</code> files.
                </p>
              </div>
            </div>
            <div className="welcome-point">
              <span className="welcome-point-icon" aria-hidden="true">
                <IconLock />
              </span>
              <div>
                <h4>Hosting only delivers the app and icons</h4>
                <p>
                  Requests expose ordinary request metadata and requested icon paths, never your diagram source or
                  imported file contents.
                </p>
              </div>
            </div>
            <p className="welcome-links">
              <a href={DOCS_URL} target="_blank" rel="noreferrer">
                Read the setup guide
              </a>
              <a href={REPOSITORY_URL} target="_blank" rel="noreferrer">
                View the source code
              </a>
            </p>
          </div>
          <div className="welcome-side">
            <div className="welcome-agent">
              <h4>
                <IconTerminal aria-hidden="true" />
                Pair Studio with your coding agent
              </h4>
              <p>
                Dumb Diagrams is LLM-first: your agent writes the <code>.dgm</code>, Studio is where you review and
                refine it. Install the CLI and run init in your project.
              </p>
              <code className="welcome-command">
                <span aria-hidden="true">$</span> npm i -g create-dumb-diagrams && dumbdiagrams init
              </code>
              <p>You can still browse examples and open a local file here without setup.</p>
            </div>
            {!isCurrentBrowserStrictGoogleChrome() && (
              <div className="welcome-browser browser-compatibility-inline" role="note">
                <strong>Google Chrome is recommended.</strong>
                <BrowserCompatibilityMessage />
              </div>
            )}
            <label className="hosted-check welcome-check">
              <input
                type="checkbox"
                checked={welcomeDontShow}
                onChange={(event) => setWelcomeDontShow(event.target.checked)}
              />{" "}
              Don’t show this welcome again
            </label>
            <div className="welcome-actions">
              {!preferences.tourDismissed && (
                <button type="button" className="text-button" onClick={startTour}>
                  <IconCompass aria-hidden="true" />
                  Start quick tour
                </button>
              )}
              <button type="button" className="primary-button" onClick={closeWelcome}>
                Continue to Studio
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {welcomeResolved && !welcomeOpen && <BrowserCompatibilityNotice />}

      <Modal
        open={privacyOpen}
        title="Local-only Studio"
        subtitle="Your diagrams stay in your browser and files you choose."
        onClose={() => onPrivacyOpenChange(false)}
        width={620}
      >
        <div className="hosted-privacy-copy">
          <p className="hosted-privacy-lead">We do not upload your diagrams.</p>
          <p>
            Studio has no diagram API, account, analytics, or telemetry. The host delivers the application and bundled
            icons; it can see ordinary request metadata, but no diagram source or imported file contents are sent to our
            servers.
          </p>
          <p>
            Saving and exporting create files on your device. Keep important work in a local <code>.dgm</code> file
            because clearing browser storage removes browser-saved recovery data.
          </p>
          <p>
            Hosting requests deliver the application and bundled icons and expose ordinary request metadata and
            requested icon paths. They do not include your diagram source or imported file contents.
          </p>
          <p className="hosted-links">
            <a href={DOCS_URL} target="_blank" rel="noreferrer">
              Install the CLI and initialize a project
            </a>
            <span aria-hidden="true"> · </span>
            <a href={REPOSITORY_URL} target="_blank" rel="noreferrer">
              Review the repository
            </a>
          </p>
        </div>
      </Modal>

      <Modal
        open={settingsOpen}
        title="Hosted Studio settings"
        subtitle="These preferences are stored only in this browser."
        onClose={closeSettings}
        width={520}
      >
        <div className="hosted-settings">
          <label className="hosted-check">
            <input
              type="checkbox"
              checked={settingsDraft.showAlignmentGuides}
              onChange={(event) => patchDraft({ showAlignmentGuides: event.target.checked })}
            />{" "}
            Show alignment guide lines while dragging
          </label>
          <label className="hosted-check">
            <input
              type="checkbox"
              checked={settingsDraft.showAlignmentGuides && settingsDraft.showSpacingGuides}
              disabled={!settingsDraft.showAlignmentGuides}
              onChange={(event) => patchDraft({ showSpacingGuides: event.target.checked })}
            />{" "}
            Show pixel spacing guides while dragging
          </label>
          <label className="hosted-check">
            <input
              type="checkbox"
              checked={settingsDraft.allowMixedClouds}
              onChange={(event) => patchDraft({ allowMixedClouds: event.target.checked })}
            />{" "}
            {MIXED_CLOUDS_LABEL}
          </label>
          <p className="hosted-setting-hint">{MIXED_CLOUDS_HINT}</p>
          <label className="hosted-check">
            <input
              type="checkbox"
              checked={settingsDraft.welcomeDismissed}
              onChange={(event) => patchDraft({ welcomeDismissed: event.target.checked })}
            />{" "}
            Don’t show the welcome popup again
          </label>
          <label className="hosted-check">
            <input
              type="checkbox"
              checked={settingsDraft.tourDismissed}
              onChange={(event) => patchDraft({ tourDismissed: event.target.checked })}
            />{" "}
            Don’t offer the quick tour again
          </label>
          <section className="hosted-settings-docs" aria-labelledby="hosted-settings-docs-title">
            <h3 id="hosted-settings-docs-title">Studio documentation</h3>
            <p>Guides for getting started, opening diagrams, and working with .dgm files.</p>
            <a href={DOCS_HOME_URL} target="_blank" rel="noopener noreferrer">
              Browse documentation <span aria-hidden="true">↗</span>
            </a>
          </section>
          <section className="hosted-settings-credits" aria-labelledby="hosted-settings-credits-title">
            <h3 id="hosted-settings-credits-title">Credits and licenses</h3>
            <CreditsNotice />
          </section>
          <div className="modal-actions modal-actions-spread">
            <span className="hosted-settings-footer-left">
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  guardSettingsLeave(() => {
                    updatePreferences({ welcomeDismissed: false });
                    onWelcomeOpenChange(true);
                    onSettingsOpenChange(false);
                  })
                }
              >
                Show welcome
              </button>
              <button type="button" className="text-button" onClick={() => guardSettingsLeave(startTour)}>
                Start quick tour
              </button>
            </span>
            <button type="button" className="primary-button" onClick={saveSettings}>
              Save
            </button>
          </div>
          {settingsDirty && (
            <p className="hosted-setting-hint" role="status">
              You have unsaved changes.
            </p>
          )}
        </div>
      </Modal>

      <ConfirmModal
        className="discard-settings-dialog"
        open={discardPrompt !== null}
        title="Discard unsaved changes?"
        message="You changed settings but did not save them. If you leave now, those changes are lost."
        confirmLabel="Discard changes"
        confirmDanger
        onConfirm={() => {
          const leave = discardPrompt;
          setDiscardPrompt(null);
          setSettingsDraft(committedSettings);
          leave?.();
        }}
        onCancel={() => setDiscardPrompt(null)}
      />

      {tourStep !== null && currentTour && (
        <div
          className={`hosted-tour-layer${targetRect ? "" : " is-unanchored"}`}
          ref={tourContainerRef}
          role="dialog"
          aria-modal="true"
          aria-label={`Quick tour step ${tourStep + 1} of ${TOUR_STEPS.length}`}
          onKeyDownCapture={(event) => {
            const target = event.target as HTMLElement;
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              finishTour();
              return;
            }
            if (target.tagName === "INPUT") return;
            if (event.key === "ArrowRight") {
              event.preventDefault();
              event.stopPropagation();
              if (tourStep >= TOUR_STEPS.length - 1) finishTour();
              else setTourStep(tourStep + 1);
            } else if (event.key === "ArrowLeft") {
              event.preventDefault();
              event.stopPropagation();
              setTourStep(Math.max(0, tourStep - 1));
            } else if (event.key === "Tab") {
              const focusable = [
                ...(tourContainerRef.current?.querySelectorAll<HTMLElement>(
                  "button:not(:disabled), input:not(:disabled)",
                ) ?? []),
              ];
              if (!focusable.length) return;
              const current = focusable.indexOf(document.activeElement as HTMLElement);
              const next = (current + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
              event.preventDefault();
              event.stopPropagation();
              focusable[next]?.focus();
            }
          }}
        >
          {targetRect && (
            <div
              className="hosted-tour-spotlight"
              style={{
                left: targetRect.left - 6,
                top: targetRect.top - 6,
                width: targetRect.width + 12,
                height: targetRect.height + 12,
              }}
            />
          )}
          {demoPath && (
            <div
              className="hosted-tour-demo"
              aria-hidden="true"
              style={
                {
                  "--from-x": `${demoPath.from.x}px`,
                  "--from-y": `${demoPath.from.y}px`,
                  "--to-x": `${demoPath.to.x}px`,
                  "--to-y": `${demoPath.to.y}px`,
                } as CSSProperties
              }
            >
              <span className="hosted-tour-demo-pointer">
                <span className="hosted-tour-demo-label">Drag to canvas</span>
              </span>
            </div>
          )}
          <div
            ref={tooltipRef}
            className="hosted-tour-tooltip"
            style={{ ...tooltipStyle, width: "min(360px, calc(100vw - 32px))" }}
          >
            <div className="hosted-tour-progress">
              Step {tourStep + 1} of {TOUR_STEPS.length}
            </div>
            <h2>{currentTour.title}</h2>
            <p>
              {currentTour.body}
              {currentTour.selectItem &&
                !tourHasItem &&
                " This diagram has nothing to select yet. Open an example in the next step to try it."}
            </p>
            <label className="hosted-check">
              <input
                type="checkbox"
                checked={tourDontShow}
                onChange={(event) => setTourDontShow(event.target.checked)}
              />{" "}
              Don’t offer this tour again
            </label>
            <div className="modal-actions modal-actions-spread">
              <button type="button" className="text-button" onClick={finishTour}>
                Skip
              </button>
              <span>
                <button
                  type="button"
                  className="text-button"
                  disabled={tourStep === 0}
                  onClick={() => setTourStep((step) => (step === null ? null : Math.max(0, step - 1)))}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    if (tourStep >= TOUR_STEPS.length - 1) finishTour();
                    else setTourStep(tourStep + 1);
                  }}
                >
                  {tourStep >= TOUR_STEPS.length - 1 ? "Done" : "Next"}
                </button>
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
