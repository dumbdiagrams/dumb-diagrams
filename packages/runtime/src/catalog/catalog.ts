import type { CatalogRule } from "../core/index.js";
import { loadRuntimeManifest } from "./generated/runtime-manifest.js";

export type UserCloudProvider = "aws" | "azure" | "gcp" | "sap" | "cloud-agnostic";
export type CatalogProviderFilter = UserCloudProvider | "all";
export type AssetKind = "resource" | "group" | "service" | "category";
export type IconSpecificity = "unique" | "shared-category" | "semantic-neutral";
export type ColumnRole = "edge" | "ingress" | "compute" | "queue" | "worker" | "data" | "observability" | "auth";

export interface CatalogIcon {
  sourceId: string;
  sourcePath: string;
  browserPath: string;
  sha256: string;
  specificity: IconSpecificity;
}

export interface CatalogEntry extends CatalogRule {
  type: string;
  provider: UserCloudProvider;
  assetKind: "resource" | "group";
  name: string;
  serviceName: string;
  categories: string[];
  category: string;
  aliases: string[];
  icon: CatalogIcon;
  /** Source path retained for `.dgm` and CLI compatibility. */
  iconPath: string;
  browserPath: string;
  specificity: IconSpecificity;
  column: ColumnRole;
  sizeTier: "primary" | "secondary";
  groupKind?: string;
  browsable: boolean;
}

const RULE_OVERRIDES: Partial<Record<string, Partial<CatalogEntry>>> = {
  "aws.elastic-load-balancing": {
    allowedParents: ["subnet-public", "subnet-private", "subnet", "az", "vpc", "logical", "region"],
  },
  "aws.elastic-container-service": {
    allowedParents: ["subnet-public", "subnet-private", "subnet", "az", "logical"],
  },
  "aws.ec2": {
    allowedParents: ["subnet-public", "subnet-private", "subnet", "az", "logical"],
  },
  "aws.internet-gateway": {
    allowedParents: ["vpc", "region"],
  },
};

function buildCatalog(): Record<string, CatalogEntry> {
  const packed = loadRuntimeManifest();
  const out: Record<string, CatalogEntry> = {};
  for (const row of packed.r) {
    const [
      type,
      providerIdx,
      isGroup,
      name,
      categoryIdx,
      aliases,
      sourceId,
      sourcePath,
      browserPath,
      specificityIdx,
      columnIdx,
      allowRoot,
      allowedParentsIdx,
      groupKind,
    ] = row;
    const provider = packed.p[providerIdx] as UserCloudProvider;
    const category = packed.c[categoryIdx]!;
    const specificity = packed.s[specificityIdx] as IconSpecificity;
    const column = packed.k[columnIdx] as ColumnRole;
    const allowedParents = packed.a[allowedParentsIdx] ?? undefined;
    const override = RULE_OVERRIDES[type];
    const entry: CatalogEntry = {
      type,
      provider,
      assetKind: isGroup === 1 ? "group" : "resource",
      name,
      serviceName: name,
      categories: [category],
      category,
      aliases,
      icon: {
        sourceId,
        sourcePath,
        browserPath,
        sha256: "",
        specificity,
      },
      iconPath: sourcePath,
      browserPath,
      specificity,
      column,
      sizeTier: "primary",
      allowRoot: allowRoot === 1,
      allowedParents: allowedParents ?? [],
      ...(groupKind ? { groupKind } : {}),
      browsable: true,
      ...override,
    };
    out[type] = entry;
  }

  return out;
}

let catalogCache: Record<string, CatalogEntry> | undefined;
let catalogEntriesCache: CatalogEntry[] | undefined;
let catalogMapCache: Map<string, CatalogRule> | undefined;
let catalogByBrowserPathCache: Map<string, CatalogEntry> | undefined;

function ensureCatalog(): Record<string, CatalogEntry> {
  if (!catalogCache) catalogCache = buildCatalog();
  return catalogCache;
}

function ensureCatalogEntries(): CatalogEntry[] {
  if (!catalogEntriesCache) catalogEntriesCache = Object.values(ensureCatalog());
  return catalogEntriesCache;
}

export const CATALOG: Record<string, CatalogEntry> = new Proxy({} as Record<string, CatalogEntry>, {
  get(_target, prop, receiver) {
    return Reflect.get(ensureCatalog(), prop, receiver);
  },
  has(_target, prop) {
    return Reflect.has(ensureCatalog(), prop);
  },
  ownKeys() {
    return Reflect.ownKeys(ensureCatalog());
  },
  getOwnPropertyDescriptor(_target, prop) {
    return Reflect.getOwnPropertyDescriptor(ensureCatalog(), prop);
  },
});

// Catalog rules are immutable after startup. Lazily building and reusing the
// index avoids startup cost on CLI commands that never touch the catalog and
// avoids rebuilding a 1.5k-entry Map on every validation/compile pass.
export function getCatalogMap(): Map<string, CatalogRule> {
  if (!catalogMapCache) {
    catalogMapCache = new Map<string, CatalogRule>(ensureCatalogEntries().map((entry) => [entry.type, entry]));
  }
  return catalogMapCache;
}

export function getCatalogEntry(type: string): CatalogEntry | undefined {
  return ensureCatalog()[type];
}

// Reversed so the first entry wins when several types share one icon.
export function getCatalogEntryByBrowserPath(browserPath: string): CatalogEntry | undefined {
  if (!catalogByBrowserPathCache) {
    const entries = ensureCatalogEntries();
    const map = new Map<string, CatalogEntry>();
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i]!;
      map.set(entry.icon.browserPath, entry);
    }
    catalogByBrowserPathCache = map;
  }
  return catalogByBrowserPathCache.get(browserPath);
}

export function listProviders(): UserCloudProvider[] {
  return ["aws", "azure", "gcp", "sap", "cloud-agnostic"];
}

const nameCollator = new Intl.Collator();
let searchHaystacksCache: Map<string, string> | undefined;

function ensureSearchHaystacks(): Map<string, string> {
  if (!searchHaystacksCache) {
    searchHaystacksCache = new Map();
    for (const entry of ensureCatalogEntries()) {
      searchHaystacksCache.set(
        entry.type,
        [entry.name, entry.serviceName, entry.type, entry.category, ...entry.categories, ...entry.aliases]
          .join(" ")
          .toLowerCase(),
      );
    }
  }
  return searchHaystacksCache;
}

export function listCategories(provider: CatalogProviderFilter, mode: "resources" | "groups" = "resources"): string[] {
  const assetKind = mode === "groups" ? "group" : "resource";
  const cats = new Set<string>();
  for (const entry of ensureCatalogEntries()) {
    if (!entry.browsable) continue;
    if ((provider !== "all" && entry.provider !== provider) || entry.assetKind !== assetKind) continue;
    for (const category of entry.categories) cats.add(category);
  }
  return [...cats].sort((a, b) => nameCollator.compare(a, b));
}

export function listAssets(
  provider: CatalogProviderFilter,
  options: { category?: string; assetKind?: AssetKind } = {},
): CatalogEntry[] {
  const normalized = provider === "all" ? undefined : provider;
  const kind =
    options.assetKind === "service" ? "resource" : options.assetKind === "category" ? "resource" : options.assetKind;
  return ensureCatalogEntries().filter((entry) => {
    if (!entry.browsable) return false;
    if (normalized && entry.provider !== normalized) return false;
    if (kind && entry.assetKind !== kind) return false;
    if (options.category && !entry.categories.includes(options.category)) return false;
    return true;
  });
}

export function searchAssets(query: string, provider?: CatalogProviderFilter): CatalogEntry[] {
  const needle = query.trim().toLowerCase();
  const normalized = provider && provider !== "all" ? provider : undefined;
  const haystacks = needle ? ensureSearchHaystacks() : undefined;
  return ensureCatalogEntries().filter((entry) => {
    if (!entry.browsable) return false;
    if (normalized && entry.provider !== normalized) return false;
    if (!needle) return entry.assetKind === "resource";
    return haystacks!.get(entry.type)?.includes(needle) ?? false;
  });
}

export function listBrowsableAssets(provider: CatalogProviderFilter, mode: "resources" | "groups"): CatalogEntry[] {
  return listAssets(provider, { assetKind: mode === "groups" ? "group" : "resource" }).sort((a, b) =>
    nameCollator.compare(a.name, b.name),
  );
}
