import type { Grammar } from "../core/index.js";

export interface GroupColorDefaults {
  stroke: string;
  fill: string;
  /** Replaces the group kind's dash pattern; `null` draws a solid line. */
  dash?: string | null;
}

const AZURE_GROUP_COLORS: Record<string, GroupColorDefaults> = {
  "azure.subscription": palette("#FF9300"),
  "azure.region": palette("#EF7100", 0.05),
  "azure.vnet": palette("#50E6FF", 0.05),
  "azure.az": palette("#50E6FF", 0.04),
  "azure.subnet": palette("#1490DF", 0.03),
  "azure.resource-group": palette("#949494", 0.03),
};

const GCP_GROUP_COLORS: Record<string, GroupColorDefaults> = {
  "gcp.organization": palette("#4285F4", 0.03),
  "gcp.project": palette("#4285F4", 0.04),
  "gcp.vpc": palette("#4285F4", 0.05),
  "gcp.region": palette("#9AA0A6", 0.05),
  "gcp.zone": palette("#2B80F8", 0.04),
  "gcp.subnet": palette("#9AA0A6", 0.03),
};

// SAP solution-diagram palette: blue for SAP areas, grey for everything else.
const SAP_BLUE = "#0070F2";
const SAP_GREY = "#475E75";
const SAP_TEAL = "#07838F";

const SAP_GROUP_COLORS: Record<string, GroupColorDefaults> = {
  "sap.btp": solid(SAP_BLUE, 0.04),
  "sap.subaccount": solid(SAP_BLUE, 0),
  "sap.region": palette(SAP_GREY, 0.02),
  "sap.cloud-foundry-space": palette(SAP_BLUE, 0.03),
  "sap.kyma-namespace": palette(SAP_BLUE, 0.03),
  "sap.cloud-solution": solid(SAP_BLUE, 0.04),
  "sap.s4hana": solid(SAP_TEAL, 0.03),
  "sap.on-premise": solid(SAP_GREY, 0.03),
  "sap.internet": palette(SAP_GREY, 0.02),
  "sap.third-party": solid(SAP_GREY, 0.05),
};

const PROVIDER_GROUP_COLORS: Partial<Record<Grammar, Record<string, GroupColorDefaults>>> = {
  azure: AZURE_GROUP_COLORS,
  gcp: GCP_GROUP_COLORS,
  sap: SAP_GROUP_COLORS,
};

export function resolveProviderGroupColors(grammar: Grammar, type: string | undefined): GroupColorDefaults | null {
  if (!type) return null;
  const own = PROVIDER_GROUP_COLORS[grammar]?.[type];
  if (own) return own;
  // A diagram that mixes clouds keeps each cloud's own boundary colors.
  for (const colors of Object.values(PROVIDER_GROUP_COLORS)) if (colors?.[type]) return colors[type]!;
  return null;
}

function palette(stroke: string, alpha = 0.04): GroupColorDefaults {
  return { stroke, fill: fillFromStroke(stroke, alpha) };
}

function solid(stroke: string, alpha: number): GroupColorDefaults {
  return { ...palette(stroke, alpha), dash: null };
}

function fillFromStroke(stroke: string, alpha: number): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(stroke);
  if (!match) return stroke;
  return `rgba(${Number.parseInt(match[1]!, 16)},${Number.parseInt(match[2]!, 16)},${Number.parseInt(match[3]!, 16)},${alpha})`;
}
