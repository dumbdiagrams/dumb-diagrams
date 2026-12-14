import { validateDocument, type ValidationOptions } from "@dumb-diagrams/runtime/core";
import { getCatalogMap } from "@dumb-diagrams/runtime/catalog";
import type { DiagramCompilation } from "../diagram-compiler";

const STORAGE_KEY = "dumb-diagrams:allow-mixed-clouds";

/** Shown with the setting, and wherever mixing is refused, so the way out is never a mystery. */
export const MIXED_CLOUDS_LABEL = "Allow mixing cloud providers in one diagram";
export const MIXED_CLOUDS_HINT =
  "A diagram normally uses one cloud provider plus cloud-agnostic items. Turn this on to combine AWS, Azure, GCP, and SAP items.";
export const MIXED_CLOUDS_SETTINGS_HINT = "You can allow mixing clouds in Settings.";

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

// Off unless the user turned it on. Held here so non-React code (catalog actions,
// paste, import) reads the same answer the Settings dialog shows.
let allowMixedClouds = readStored();

export function getAllowMixedClouds(): boolean {
  return allowMixedClouds;
}

export function setAllowMixedClouds(next: boolean): void {
  allowMixedClouds = next;
  try {
    localStorage.setItem(STORAGE_KEY, String(next));
  } catch {
    // Ignore storage failures in private/restricted browsers.
  }
}

/** Validation for edits made in the Studio: lenient about layout, strict about clouds unless allowed. */
export function editorValidationOptions(): ValidationOptions {
  return { enforceCatalogRules: false, allowMixedProviders: allowMixedClouds };
}

/**
 * The compiler accepts every provider so that flipping the setting needs no
 * recompile; this turns a mixed diagram back into the usual error while the
 * setting is off.
 */
export function enforceSingleProvider(compilation: DiagramCompilation): DiagramCompilation {
  if (!compilation.ok) return compilation;
  const mismatches = validateDocument(compilation.doc, getCatalogMap(), { enforceCatalogRules: false }).filter(
    (issue) => issue.code === "provider-mismatch",
  );
  if (!mismatches.length) return compilation;
  return {
    ok: false,
    issues: [
      ...compilation.issues,
      ...mismatches.map((issue) => ({ ...issue, message: `${issue.message}. ${MIXED_CLOUDS_SETTINGS_HINT}` })),
    ],
    svg: null,
    layout: null,
    invariantFailures: [],
  };
}
