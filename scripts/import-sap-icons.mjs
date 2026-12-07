#!/usr/bin/env node

/**
 * Vendor SAP artwork from a checkout of SAP/btp-solution-diagrams (Apache-2.0).
 *
 *   node scripts/import-sap-icons.mjs <path-to-checkout>
 *
 * The checkout must be at the commit pinned in assets/catalog/sources.lock.json.
 * Service icons ship upstream as SVG files; generic icons and the SAP logo only
 * ship inside draw.io libraries, so they are decoded from there.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = join(ROOT, "assets/catalog/sources/sap");
const checkout = process.argv[2] ? resolve(process.argv[2]) : undefined;
if (!checkout) throw new Error("Usage: node scripts/import-sap-icons.mjs <path-to-checkout>");

const lock = JSON.parse(readFileSync(join(ROOT, "assets/catalog/sources.lock.json"), "utf8"));
const pinned = lock.sources.find((source) => source.provider === "sap").packageVersion;
const head = execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (head !== pinned) throw new Error(`Checkout is at ${head}; sources.lock.json pins ${pinned}`);

const LIBRARIES = join(checkout, "assets/shape-libraries-and-editable-presets");
const SERVICE_SETS = [
  ["20-02-00-sap-btp-service-icons-foundational-set", "Foundational"],
  ["20-02-01-sap-btp-service-icons-integration-suite-set", "Integration Suite"],
  ["20-02-02-sap-btp-service-icons-app-dev-automation-set", "App Development & Automation"],
  ["20-02-04-sap-btp-service-icons-data-analytics-set", "Data & Analytics"],
  ["20-02-05-sap-btp-service-icons-ai-set", "AI"],
  ["20-02-06-sap-btp-service-icons-btp-saas-set", "SAP SaaS"],
];

// Upstream file names do not always carry a readable service name.
const NAMES = {
  10001: "SAP BTP Service",
  10004: "Document Information Extraction",
  10010: "Personalized Recommendation",
  10028: "SAP Feature Flags Service",
  10030: "SAP HTML5 Application Repository",
  10041: "SAP Print Service",
  10042: "SAP Private Link Service",
  20016: "ABAP Environment",
  20036: "SAP Landscape Management Cloud",
  20053: "SAP Cloud Management Service",
  20054: "Data Attribute Recommendation",
  20056: "Document Classification",
  20058: "SAP AI Core",
  20059: "SAP AI Launchpad",
  20064: "SAP BTP Bandwidth",
  20095: "SAP Translation Hub",
  20099: "Service Ticket Intelligence",
  31026: "SAP Document and Reporting Compliance",
  31037: "SAP Integration Suite, Event Mesh",
  31045: "SAP Solution Lifecycle Management",
  31047: "SAP Usage Data Management",
  31052: "Business Entity Recognition",
  31055: "Data Quality Services",
  31068: "SAP Build Work Zone",
  31075: "SAP Cloud Integration for Data Services",
  31103: "Invoice Object Recommendation",
  31114: "SAP Data Enrichment Service",
  31115: "SAP Digital Assistant",
  31120: "SAP SaaS Provisioning Service",
  32032: "SAP Integration Suite, Advanced Event Mesh",
  32087: "SAP Integration Suite, Graph",
  32124: "Document Grounding",
  32129: "SAP Cloud Identity Services",
  32133: "SAP Integration Suite, API Management",
  32134: "SAP Integration Suite, Cloud Integration",
  32135: "SAP Integration Suite, Data Space Integration",
  32138: "SAP Integration Suite, Integration Advisor",
  32139: "SAP Integration Suite, Integration Assessment",
  32140: "SAP Integration Suite, Migration Assessment",
  32141: "SAP Integration Suite, Open Connectors",
  32142: "SAP Integration Suite, Trading Partner Management",
  32150: "SAP Dynamic Forms",
  33122: "Extensibility Services for SAP BTP",
  33145: "SAP Process Visibility Service",
  33150: "Decentralized Identity Verification",
  34154: "Application Vulnerability Report",
  34155: "SAP Logistics Management",
  34157: "SAP Build",
  34159: "Customer Data Cloud",
  10017: "Cloud Foundry Runtime",
  20065: "Kyma Runtime",
  20069: "SAP Business Application Studio",
  20083: "SAP HANA Cloud",
  20098: "SAP Service Manager",
  32127: "SAP Authorization Management",
  32128: "Identity Directory",
  32148: "Cloud Connector",
  20077: "SAP Connectivity Service",
};
// Upstream publishes the same artwork under two ids; the newer id wins.
const SUPERSEDED = new Set(["31021", "32086-sap-integration-suite", "32087-graph"]);

const CATEGORY_FALLBACK = [
  [/integration suite|event mesh|event broker|integration for data/i, "Integration Suite"],
  [/\bai\b|document|recommendation|recognition|intelligence|assistant|joule|translation/i, "AI"],
  [/data|analytics|hana|datasphere/i, "Data & Analytics"],
  [/build|abap|application|html5|ui |forms|process|extensibility|feature/i, "App Development & Automation"],
];
const COLUMNS = [
  [/\bhana\b|datasphere|object store|persistence|data cloud|document management/i, "data"],
  [/identity|authorization|credential|keystore|oauth|pki|secure login|malware|vulnerability/i, "auth"],
  [/logging|monitoring|audit|alert|usage data|cloud alm|automation pilot/i, "observability"],
  [/event|job scheduling|integration/i, "queue"],
  [/api management|connectivity|destination|connector|private link|custom domain|work zone/i, "ingress"],
];
const GENERIC_EDGE = /^(User|Admin|Desktop|Mobile|Devices|Web)$/;
const GENERIC_NAMES = { AI: "AI", API: "API", DA: "Digital Assistant", "Detail View": "Detail View" };
const ALIASES = {
  20083: ["hdb"],
  31015: ["xsuaa", "uaa"],
  32134: ["cpi"],
  20069: ["bas"],
  32071: ["ias"],
  32072: ["ips"],
  32148: ["scc"],
  10017: ["cf"],
};

const slug = (value) =>
  value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/s\/4hana/g, "s4hana")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const typeSlug = (name) =>
  slug(
    name
      .replace(/ (for|on) SAP BTP$/, "")
      .replace(/ [Ss]ervice$/, "")
      .replace(/^SAP /, ""),
  );
// "sap.btp" is the boundary, so the placeholder service needs its own id.
const TYPES = { 10001: "sap.btp-service" };
const key = (value) =>
  value
    .toLowerCase()
    .replace(/sap|services?|for ?btp|btp/g, "")
    .replace(/[^a-z0-9]/g, "");

function decodeEntities(value) {
  return value.replace(/&(#x?[0-9a-f]+|lt|gt|quot|apos|amp);/gi, (match, name) => {
    if (name[0] === "#") {
      return String.fromCodePoint(Number.parseInt(name.slice(name[1] === "x" ? 2 : 1), name[1] === "x" ? 16 : 10));
    }
    return { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[name.toLowerCase()] ?? match;
  });
}

function readLibrary(file) {
  const raw = readFileSync(file, "utf8").replace(/<!--[\s\S]*?-->/g, "");
  return JSON.parse(raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1).replace(/,\s*\]$/, "]"));
}

function librarySvg(item) {
  const text = item.data ?? decodeEntities(item.xml);
  const match = /data:image\/svg\+xml(?:;base64)?,([A-Za-z0-9+/=%]+)/.exec(text);
  if (!match) return undefined;
  return Buffer.from(decodeURIComponent(match[1]), "base64").toString("utf8");
}

const officialNames = new Map();
const categories = new Map();
for (const [folder, category] of SERVICE_SETS) {
  const directory = join(LIBRARIES, "draw.io", folder);
  const library = readdirSync(directory).find((file) => /size-M.*\.xml$/i.test(file));
  if (!library) throw new Error(`No medium-size library in ${folder}`);
  for (const item of readLibrary(join(directory, library))) {
    const cell = decodeEntities(item.xml).split('<mxCell id="2"')[1] ?? "";
    const label = decodeEntities(/value="([^"]*)"/.exec(cell)?.[1] ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!label) continue;
    officialNames.set(key(label), label);
    categories.set(key(label), category);
  }
}

rmSync(OUT, { recursive: true, force: true });
for (const folder of ["services", "generic", "groups"]) mkdirSync(join(OUT, folder), { recursive: true });

const icons = [];
const types = new Set();
function add(file, svg, icon) {
  if (types.has(icon.type)) throw new Error(`Duplicate SAP type ${icon.type} (${file})`);
  types.add(icon.type);
  writeFileSync(join(OUT, file), svg);
  icons.push({ file, ...icon, aliases: icon.aliases ?? [] });
}

for (const file of readdirSync(join(LIBRARIES, "svg")).sort()) {
  if (!file.endsWith(".svg")) continue;
  const stem = file.slice(0, -4).replace(/_sd$/, "");
  const id = /^\d+/.exec(stem)[0];
  const rest = stem.slice(id.length + 1);
  if (SUPERSEDED.has(id) || SUPERSEDED.has(`${id}-${rest}`)) continue;
  const name = NAMES[id] ?? officialNames.get(key(rest));
  if (!name) throw new Error(`No readable name for ${file}; add it to NAMES`);
  const category =
    categories.get(key(name)) ??
    categories.get(key(rest)) ??
    CATEGORY_FALLBACK.find(([pattern]) => pattern.test(name))?.[1] ??
    "Foundational";
  const type = TYPES[id] ?? `sap.${typeSlug(name)}`;
  add(`services/${type.slice(4)}.svg`, readFileSync(join(LIBRARIES, "svg", file), "utf8"), {
    type,
    name,
    category,
    column: COLUMNS.find(([pattern]) => pattern.test(name))?.[1] ?? "compute",
    aliases: ALIASES[id],
  });
}

const generic = readLibrary(join(LIBRARIES, "draw.io/20-03-generic-icons/sap-generic-icons-size-M-200302.xml"));
for (const item of generic) {
  const match = /^(.*?)[ -]+(Non-SAP|SAP|Highlight)(?:[ -]+Size)?[ -]+[SM]$/.exec(item.title);
  if (!match || match[2] === "Highlight") continue;
  const [, rawName, variant] = match;
  const name = GENERIC_NAMES[rawName] ?? rawName;
  const neutral = variant === "Non-SAP";
  const base = slug(name);
  const type = neutral ? `sap.non-sap-${base}` : `sap.generic-${base}`;
  const svg = librarySvg(item);
  if (!svg) throw new Error(`No artwork for generic icon ${item.title}`);
  // The line glyphs fill their box, so pad them to sit level with the round service icons.
  const padded = svg.trim().replace('viewBox="0 0 24 24"', 'viewBox="-2 -2 28 28"');
  add(`generic/${type.slice(4)}.svg`, `${padded}\n`, {
    type,
    // Both colours share a name so diagram labels stay clean; the category tells them apart.
    name,
    category: neutral ? "Generic (non-SAP)" : "Generic",
    column: GENERIC_EDGE.test(name) ? "edge" : "compute",
    aliases: [
      ...(neutral ? ["non-SAP", "grey"] : []),
      ...(name === "On-Premise" ? ["house", "on premise"] : name === "Desktop" ? ["laptop"] : []),
    ],
  });
}

const brand = readLibrary(join(LIBRARIES, "draw.io/sap_brand_names.xml")).find(
  (item) => item.title === "SAP (Default)",
);
const logo = brand && librarySvg(brand);
const viewBox = logo && /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(logo);
if (!viewBox) throw new Error("SAP logo not found in sap_brand_names.xml");
// Group headers draw their icon in a square, so letterbox the wide logo.
const [width, height] = [Number(viewBox[1]), Number(viewBox[2])];
writeFileSync(
  join(OUT, "groups/sap-logo.svg"),
  `${logo
    .replace(/^<\?xml[^>]*>\s*/, "")
    .replace(viewBox[0], `width="64" height="64" viewBox="0 ${(height - width) / 2} ${width} ${width}"`)
    .trim()}\n`,
);

icons.sort((a, b) => a.type.localeCompare(b.type));
writeFileSync(join(OUT, "icons.json"), `${JSON.stringify(icons, null, 2)}\n`);
console.log(`Vendored ${icons.length} SAP icons and the SAP logo into ${OUT}`);
