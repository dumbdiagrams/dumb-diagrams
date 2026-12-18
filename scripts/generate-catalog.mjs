#!/usr/bin/env node

/**
 * Build the deterministic, canonical catalog.
 *
 * The generator only reads checked-in source trees. Upstream archives are
 * acquired and validated by `scripts/icon-workflow.mjs`; this keeps generation
 * machine-path-free and makes the browser manifest reproducible.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const OUT = join(ROOT, "packages/runtime/src/catalog/generated/manifest.json");
const RUNTIME_OUT = join(ROOT, "packages/runtime/src/catalog/generated/runtime-manifest.ts");
const CATALOG_ROOT = join(ROOT, "assets/catalog");
const LOCK_PATH = join(CATALOG_ROOT, "sources.lock.json");
const COLLISION_PATH = join(CATALOG_ROOT, "collisions.json");
const LEGACY_SOURCE_ROOTS = new Map([
  ["assets/catalog/sources/aws", "aws-icons"],
  ["assets/catalog/sources/azure", "azure-icons"],
  ["assets/catalog/sources/gcp", "gcp-icons"],
  ["assets/catalog/sources/cloud-agnostic", "neutral-icons"],
]);

const lock = JSON.parse(readFileSync(LOCK_PATH, "utf8"));
const collisionPolicy = JSON.parse(readFileSync(COLLISION_PATH, "utf8"));

const ALL_PARENT_KINDS = [
  "logical",
  "region",
  "account",
  "cloud",
  "subnet-public",
  "subnet-private",
  "subnet",
  "az",
  "vpc",
  "auto-scaling",
  "ec2-instance",
  "elastic-beanstalk",
  "spot-fleet",
  "step-functions",
];

const CATEGORY_COLUMN = {
  Databases: "data",
  Compute: "compute",
  Containers: "compute",
  Storage: "data",
  Networking: "ingress",
  Security: "auth",
  Analytics: "data",
  "Data Analytics": "data",
  Integration: "queue",
  "Integration Services": "queue",
  "Application Integration": "queue",
  "Management Tools": "observability",
  "Developer Tools": "compute",
  "AI & Machine Learning": "compute",
  "Artificial Intelligence": "compute",
  "Machine Learning": "compute",
  "Internet of Things": "compute",
  "Migration Modernization": "compute",
  "Cloud Financial Management": "observability",
  "End User Computing": "compute",
  "Front End Web Mobile": "ingress",
  "Media Services": "data",
  Blockchain: "data",
  Games: "compute",
  Satellite: "compute",
  "Quantum Technologies": "compute",
  "Customer Enablement": "observability",
  "General Icons": "edge",
  Actors: "edge",
  Clients: "edge",
  Data: "data",
  Network: "ingress",
  Observability: "observability",
  Operations: "observability",
  "Business Intelligence": "data",
  "Hybrid & Multicloud": "compute",
  "Security Identity": "auth",
  "Serverless Computing": "compute",
};

const GCP_PRODUCT_CATEGORIES = {
  "AI Hypercomputer": "Compute",
  AlloyDB: "Databases",
  Anthos: "Hybrid & Multicloud",
  Apigee: "Integration Services",
  BigQuery: "Data Analytics",
  "Cloud Run": "Serverless Computing",
  "Cloud SQL": "Databases",
  "Cloud Spanner": "Databases",
  "Cloud Storage": "Storage",
  "Compute Engine": "Compute",
  "Distributed Cloud": "Hybrid & Multicloud",
  GKE: "Containers",
  Hyperdisk: "Storage",
  Looker: "Business Intelligence",
  Mandiant: "Security Identity",
  "Security Command Center": "Security Identity",
  "Security Operations": "Operations",
  "Threat Intelligence": "Security Identity",
  "Vertex AI": "AI & Machine Learning",
};

const GCP_CATEGORY_ASSETS = [
  "AI _ Machine Learning",
  "Agents",
  "Business Intelligence",
  "Collaboration",
  "Compute",
  "Containers",
  "Data Analytics",
  "Databases",
  "DevOps",
  "Developer Tools",
  "Hybrid & Multicloud",
  "Integration Services",
  "Management Tools",
  "Maps & Geospatial",
  "Marketplace",
  "Media Services",
  "Migration",
  "Mixed Reality",
  "Networking",
  "Observability",
  "Operations",
  "Security Identity",
  "Serverless Computing",
  "Storage",
  "Web & Mobile",
  "Web3",
];

// Google publishes category artwork for products that do not have a distinct
// product glyph in the checked-in core package. These are semantic catalog
// entries, not claims that a unique service icon exists; each deliberately
// points at the reviewed shared category glyph.
const GCP_CURATED_PRODUCTS = [
  { type: "gcp.cloud-functions", name: "Cloud Functions", category: "Serverless Computing", column: "compute" },
  { type: "gcp.pub-sub", name: "Pub/Sub", category: "Integration Services", column: "queue" },
  { type: "gcp.dataflow", name: "Dataflow", category: "Data Analytics", column: "data" },
  { type: "gcp.cloud-logging", name: "Cloud Logging", category: "Observability", column: "observability" },
  { type: "gcp.cloud-monitoring", name: "Cloud Monitoring", category: "Observability", column: "observability" },
  { type: "gcp.iam", name: "IAM", category: "Security Identity", column: "auth" },
  { type: "gcp.cloud-load-balancing", name: "Cloud Load Balancing", category: "Networking", column: "ingress" },
  { type: "gcp.secret-manager", name: "Secret Manager", category: "Security Identity", column: "auth" },
];

const PROVIDER_GROUPS = [
  {
    type: "aws.cloud",
    provider: "aws",
    name: "AWS Cloud",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/AWS-Cloud_32.svg",
    kind: "cloud",
  },
  {
    type: "aws.account",
    provider: "aws",
    name: "AWS Account",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/AWS-Account_32.svg",
    kind: "account",
  },
  {
    type: "aws.region",
    provider: "aws",
    name: "Region",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/Region_32.svg",
    kind: "region",
  },
  {
    type: "aws.vpc",
    provider: "aws",
    name: "VPC",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/Virtual-private-cloud-VPC_32.svg",
    kind: "vpc",
  },
  {
    type: "aws.az",
    provider: "aws",
    name: "Availability Zone",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/Region_32.svg",
    kind: "az",
  },
  {
    type: "aws.subnet.public",
    provider: "aws",
    name: "Public Subnet",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/Public-subnet_32.svg",
    kind: "subnet-public",
  },
  {
    type: "aws.subnet.private",
    provider: "aws",
    name: "Private Subnet",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/Private-subnet_32.svg",
    kind: "subnet-private",
  },
  {
    type: "aws.auto-scaling-group",
    provider: "aws",
    name: "Auto Scaling Group",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/Auto-Scaling-group_32.svg",
    kind: "auto-scaling",
  },
  {
    type: "aws.ec2-instance-contents",
    provider: "aws",
    name: "EC2 Instance Contents",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/EC2-instance-contents_32.svg",
    kind: "ec2-instance",
  },
  {
    type: "aws.elastic-beanstalk-container",
    provider: "aws",
    name: "Elastic Beanstalk Container",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/Elastic-Beanstalk-container_32.svg",
    kind: "elastic-beanstalk",
  },
  {
    type: "aws.spot-fleet",
    provider: "aws",
    name: "Spot Fleet",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/Spot-Fleet_32.svg",
    kind: "spot-fleet",
  },
  {
    type: "aws.step-functions-workflow",
    provider: "aws",
    name: "AWS Step Functions Workflow",
    iconPath: "assets/catalog/sources/aws/Architecture-Group-Icons_07312026/AWS-Step-Functions-workflow_32.svg",
    kind: "step-functions",
  },
  {
    type: "azure.subscription",
    provider: "azure",
    name: "Subscription",
    iconPath: "assets/catalog/sources/azure/Icons/general/10002-icon-service-Subscriptions.svg",
    kind: "account",
  },
  {
    type: "azure.region",
    provider: "azure",
    name: "Region",
    iconPath: "assets/catalog/sources/azure/Icons/general/10116-icon-service-Region-Management.svg",
    kind: "region",
  },
  {
    type: "azure.vnet",
    provider: "azure",
    name: "Virtual Network",
    iconPath: "assets/catalog/sources/azure/Icons/networking/10061-icon-service-Virtual-Networks.svg",
    kind: "vpc",
  },
  {
    type: "azure.az",
    provider: "azure",
    name: "Availability Zone",
    iconPath: "assets/catalog/sources/azure/Icons/compute/10021-icon-service-Virtual-Machine.svg",
    kind: "az",
  },
  {
    type: "azure.subnet",
    provider: "azure",
    name: "Subnet",
    iconPath: "assets/catalog/sources/azure/Icons/networking/02742-icon-service-Subnet.svg",
    kind: "subnet",
  },
  {
    type: "azure.resource-group",
    provider: "azure",
    name: "Resource Group",
    iconPath: "assets/catalog/sources/azure/Icons/general/10007-icon-service-Resource-Groups.svg",
    kind: "logical",
  },
  {
    type: "gcp.organization",
    provider: "gcp",
    name: "Organization",
    iconPath: "assets/catalog/sources/gcp/Category Icons/Management Tools/SVG/ManagementTools-512-color.svg",
    kind: "cloud",
  },
  {
    type: "gcp.project",
    provider: "gcp",
    name: "Project",
    iconPath: "assets/catalog/sources/gcp/Category Icons/Management Tools/SVG/ManagementTools-512-color.svg",
    kind: "account",
  },
  {
    type: "gcp.region",
    provider: "gcp",
    name: "Region",
    iconPath: "assets/catalog/sources/gcp/Category Icons/Networking/SVG/Networking-512-color-rgb.svg",
    kind: "region",
  },
  {
    type: "gcp.zone",
    provider: "gcp",
    name: "Zone",
    iconPath: "assets/catalog/sources/gcp/Category Icons/Compute/SVG/Compute-512-color.svg",
    kind: "az",
  },
  {
    type: "gcp.vpc",
    provider: "gcp",
    name: "VPC Network",
    iconPath: "assets/catalog/sources/gcp/Category Icons/Networking/SVG/Networking-512-color-rgb.svg",
    kind: "vpc",
  },
  {
    type: "gcp.subnet",
    provider: "gcp",
    name: "Subnet",
    iconPath: "assets/catalog/sources/gcp/Category Icons/Networking/SVG/Networking-512-color-rgb.svg",
    kind: "subnet",
  },
  {
    type: "sap.btp",
    provider: "sap",
    name: "SAP BTP",
    iconPath: "assets/catalog/sources/sap/groups/sap-logo.svg",
    kind: "cloud",
    allowedParents: ["logical"],
    allowRoot: true,
  },
  {
    type: "sap.subaccount",
    provider: "sap",
    name: "Subaccount",
    iconPath: "assets/catalog/sources/sap/generic/generic-tree.svg",
    kind: "account",
    allowedParents: ["cloud", "logical"],
  },
  {
    type: "sap.region",
    provider: "sap",
    name: "Region",
    iconPath: "assets/catalog/sources/sap/generic/generic-cloud.svg",
    kind: "region",
    allowedParents: ["cloud", "account", "logical"],
  },
  {
    type: "sap.cloud-foundry-space",
    provider: "sap",
    name: "Cloud Foundry Space",
    iconPath: "assets/catalog/sources/sap/generic/generic-app.svg",
    kind: "logical",
    allowedParents: ["cloud", "account", "region", "logical"],
    allowRoot: true,
  },
  {
    type: "sap.kyma-namespace",
    provider: "sap",
    name: "Kyma Namespace",
    iconPath: "assets/catalog/sources/sap/generic/generic-feature.svg",
    kind: "logical",
    allowedParents: ["cloud", "account", "region", "logical"],
    allowRoot: true,
  },
  {
    type: "sap.cloud-solution",
    provider: "sap",
    name: "SAP Cloud Solution",
    iconPath: "assets/catalog/sources/sap/generic/generic-building.svg",
    kind: "logical",
    allowedParents: ["cloud", "account", "region", "logical"],
    allowRoot: true,
  },
  {
    type: "sap.s4hana",
    provider: "sap",
    name: "SAP S/4HANA On-Premise",
    iconPath: "assets/catalog/sources/sap/generic/non-sap-on-premise.svg",
    kind: "logical",
    allowedParents: ["cloud", "account", "region", "logical"],
    allowRoot: true,
  },
  {
    type: "sap.on-premise",
    provider: "sap",
    name: "On-Premise Network",
    iconPath: "assets/catalog/sources/sap/generic/non-sap-building.svg",
    kind: "logical",
    allowedParents: ["cloud", "account", "region", "logical"],
    allowRoot: true,
  },
  {
    type: "sap.internet",
    provider: "sap",
    name: "Internet",
    iconPath: "assets/catalog/sources/sap/generic/non-sap-web.svg",
    kind: "logical",
    allowedParents: ["cloud", "account", "region", "logical"],
    allowRoot: true,
  },
  {
    type: "sap.third-party",
    provider: "sap",
    name: "Third-Party Area",
    iconPath: "assets/catalog/sources/sap/generic/non-sap-third-party.svg",
    kind: "logical",
    allowedParents: ["cloud", "account", "region", "logical"],
    allowRoot: true,
  },
];

const CLOUD_GROUPS = [
  ["cloud-agnostic.cloud", "Cloud", "assets/catalog/sources/cloud-agnostic/cloud.svg", "cloud"],
  ["cloud-agnostic.account", "Account", "assets/catalog/sources/cloud-agnostic/tenant.svg", "account"],
  ["cloud-agnostic.region", "Region", "assets/catalog/sources/cloud-agnostic/region.svg", "region"],
  ["cloud-agnostic.zone", "Zone", "assets/catalog/sources/cloud-agnostic/zone.svg", "az"],
  ["cloud-agnostic.network", "Network", "assets/catalog/sources/cloud-agnostic/network.svg", "vpc"],
  ["cloud-agnostic.subnet", "Subnet", "assets/catalog/sources/cloud-agnostic/subnet.svg", "subnet"],
  [
    "cloud-agnostic.security-group",
    "Security Group",
    "assets/catalog/sources/cloud-agnostic/security-group.svg",
    "logical",
  ],
  ["cloud-agnostic.cluster", "Cluster", "assets/catalog/sources/cloud-agnostic/cluster.svg", "logical"],
  ["cloud-agnostic.datacenter", "Data Center", "assets/catalog/sources/cloud-agnostic/datacenter.svg", "logical"],
  ["cloud-agnostic.boundary", "Boundary", "assets/catalog/sources/cloud-agnostic/boundary.svg", "logical"],
  [
    "cloud-agnostic.trust-boundary",
    "Trust Boundary",
    "assets/catalog/sources/cloud-agnostic/trust-boundary.svg",
    "overlay",
  ],
];

const CLOUD_RESOURCES = [
  ["cloud-agnostic.actor", "Actor", "Actors", "assets/catalog/sources/cloud-agnostic/actor.svg", ["user", "users"]],
  [
    "cloud-agnostic.client",
    "Client",
    "Clients",
    "assets/catalog/sources/cloud-agnostic/client.svg",
    ["browser", "mobile client"],
  ],
  ["cloud-agnostic.server", "Server", "Compute", "assets/catalog/sources/cloud-agnostic/server.svg", ["host"]],
  [
    "cloud-agnostic.function",
    "Function",
    "Compute",
    "assets/catalog/sources/cloud-agnostic/function.svg",
    ["lambda", "serverless"],
  ],
  [
    "cloud-agnostic.container",
    "Container",
    "Compute",
    "assets/catalog/sources/cloud-agnostic/container.svg",
    ["service"],
  ],
  [
    "cloud-agnostic.cluster-node",
    "Cluster Node",
    "Compute",
    "assets/catalog/sources/cloud-agnostic/cluster-node.svg",
    ["node"],
  ],
  [
    "cloud-agnostic.gateway",
    "Gateway",
    "Network",
    "assets/catalog/sources/cloud-agnostic/gateway.svg",
    ["api gateway"],
  ],
  [
    "cloud-agnostic.load-balancer",
    "Load Balancer",
    "Network",
    "assets/catalog/sources/cloud-agnostic/load-balancer.svg",
    ["proxy"],
  ],
  ["cloud-agnostic.firewall", "Firewall", "Security", "assets/catalog/sources/cloud-agnostic/firewall.svg", ["waf"]],
  ["cloud-agnostic.vpn", "VPN", "Network", "assets/catalog/sources/cloud-agnostic/vpn.svg", ["tunnel"]],
  ["cloud-agnostic.dns", "DNS", "Network", "assets/catalog/sources/cloud-agnostic/dns.svg", ["domain"]],
  [
    "cloud-agnostic.database",
    "Database",
    "Data",
    "assets/catalog/sources/cloud-agnostic/database.svg",
    ["sql", "store"],
  ],
  ["cloud-agnostic.cache", "Cache", "Data", "assets/catalog/sources/cloud-agnostic/cache.svg", ["redis"]],
  [
    "cloud-agnostic.object-storage",
    "Object Storage",
    "Data",
    "assets/catalog/sources/cloud-agnostic/object-storage.svg",
    ["bucket", "blob"],
  ],
  ["cloud-agnostic.queue", "Queue", "Data", "assets/catalog/sources/cloud-agnostic/queue.svg", ["message queue"]],
  [
    "cloud-agnostic.event",
    "Event",
    "Data",
    "assets/catalog/sources/cloud-agnostic/event.svg",
    ["message", "notification"],
  ],
  ["cloud-agnostic.stream", "Stream", "Data", "assets/catalog/sources/cloud-agnostic/stream.svg", ["data stream"]],
  [
    "cloud-agnostic.identity",
    "Identity",
    "Security",
    "assets/catalog/sources/cloud-agnostic/identity.svg",
    ["iam", "principal"],
  ],
  ["cloud-agnostic.key", "Key", "Security", "assets/catalog/sources/cloud-agnostic/key.svg", ["encryption"]],
  [
    "cloud-agnostic.certificate",
    "Certificate",
    "Security",
    "assets/catalog/sources/cloud-agnostic/certificate.svg",
    ["tls", "ssl"],
  ],
  [
    "cloud-agnostic.observability",
    "Observability",
    "Observability",
    "assets/catalog/sources/cloud-agnostic/observability.svg",
    ["monitoring", "telemetry"],
  ],
  [
    "cloud-agnostic.repository",
    "Repository",
    "Delivery",
    "assets/catalog/sources/cloud-agnostic/repository.svg",
    ["source code", "git"],
  ],
  [
    "cloud-agnostic.pipeline",
    "CI/CD Pipeline",
    "Delivery",
    "assets/catalog/sources/cloud-agnostic/pipeline.svg",
    ["build", "deploy"],
  ],
  ["cloud-agnostic.device", "Device", "Actors", "assets/catalog/sources/cloud-agnostic/device.svg", ["edge"]],
  [
    "cloud-agnostic.cloud-resource",
    "Cloud Resource",
    "Network",
    "assets/catalog/sources/cloud-agnostic/cloud-resource.svg",
    ["cloud", "provider"],
  ],
];

function slug(value) {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const AWS_SHORT_NAMES = [
  [/^Amazon Simple Storage Service(?: Glacier)?\b/, (match) => (match.includes("Glacier") ? "S3 Glacier" : "S3")],
  [/^Amazon Elastic Compute Cloud\b/, "EC2"],
  [/^Amazon Elastic Container Service\b/, "ECS"],
  [/^Amazon Elastic Container Registry\b/, "ECR"],
  [/^Amazon Elastic Kubernetes Service\b/, "EKS"],
  [/^Amazon Managed Streaming for Apache Kafka\b/, "MSK"],
  [/^AWS Database Migration Service\b/, "DMS"],
  [/^AWS Identity and Access Management\b/, "IAM"],
  [/^AWS IAM Identity Center\b/, "IAM Identity Center"],
  [/^Elastic Load Balancing\b/, "ELB"],
  [/^Amazon API Gateway\b/, "API Gateway"],
  [/^Amazon Virtual Private Cloud\b/, "VPC"],
  [/^Amazon VPC\b/, "VPC"],
  [/^AWS Direct Connect\b/, "Direct Connect"],
  [/^AWS Site to Site VPN\b/, "Site-to-Site VPN"],
  [/^Amazon CloudFront\b/, "CloudFront"],
  [/^Amazon Cognito\b/, "Cognito"],
  [/^Amazon DataZone\b/, "DataZone"],
  [/^Amazon SageMaker(?: AI)?\b/, "SageMaker"],
  [/^Amazon Redshift\b/, "Redshift"],
  [/^Amazon Athena\b/, "Athena"],
  [/^Amazon Kinesis\b/, "Kinesis"],
  [/^Amazon AppFlow\b/, "AppFlow"],
  [/^Amazon Quick\b/, "QuickSight"],
  [/^AWS Glue\b/, "Glue"],
  [/^AWS IoT Core\b/, "IoT Core"],
  [/^AWS AppSync\b/, "AppSync"],
  [/^AWS CloudFormation\b/, "CloudFormation"],
  [/^AWS Step Functions\b/, "Step Functions"],
  [/^Amazon RDS\b/, "RDS"],
  [/^Amazon EC2\b/, "EC2"],
];

function awsShortName(value) {
  for (const [pattern, replacement] of AWS_SHORT_NAMES) {
    if (!pattern.test(value)) continue;
    return value.replace(pattern, replacement);
  }
  return value.replace(/^(?:Amazon|AWS)\s+/, "");
}

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir).sort((a, b) => a.localeCompare(b))) {
    const full = join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function pathHash(file) {
  const source = sourcePath(file);
  const [currentRoot, legacyRoot] =
    [...LEGACY_SOURCE_ROOTS].find(([root]) => source === root || source.startsWith(`${root}/`)) ?? [];
  const stablePath = currentRoot ? source.replace(currentRoot, legacyRoot) : source;
  return createHash("sha256").update(stablePath).digest("hex");
}

function validateSvg(file) {
  const content = readFileSync(file, "utf8");
  if (Buffer.byteLength(content) === 0 || !/^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(content)) {
    throw new Error(`Malformed SVG root: ${relative(ROOT, file)}`);
  }
  if (/<(?:script|foreignObject)\b|\bon[a-z]+\s*=|javascript:/i.test(content)) {
    throw new Error(`Unsafe SVG content: ${relative(ROOT, file)}`);
  }
  if (!/\bviewBox\s*=|\bwidth\s*=/.test(content)) {
    throw new Error(`SVG has no viewBox or width: ${relative(ROOT, file)}`);
  }
  return content;
}

function sourcePath(file) {
  return relative(ROOT, file).replaceAll("\\", "/");
}

function iconAsset(provider, kind, name, file, specificity) {
  validateSvg(file);
  const source = sourcePath(file);
  const hash = sha256(file);
  const sourceId = `${provider}-${kind}-${slug(name)}-${hash.slice(0, 8)}-${pathHash(file).slice(0, 8)}`;
  return {
    sourceId,
    sourcePath: source,
    browserPath: `catalog-icons/${provider}/${sourceId}.svg`,
    sha256: hash,
    specificity,
  };
}

function uniqueType(baseType, file, used, collisionLog) {
  if (!used.has(baseType)) {
    used.add(baseType);
    return baseType;
  }
  if (!collisionPolicy.allowHashSuffix) {
    throw new Error(`Unreviewed catalog collision for ${baseType}`);
  }
  const suffix = pathHash(file).slice(0, 10);
  const resolved = `${baseType}-${suffix}`;
  if (used.has(resolved)) throw new Error(`Unresolvable catalog collision for ${baseType}`);
  used.add(resolved);
  collisionLog.push({ baseType, resolvedType: resolved, sourcePath: sourcePath(file) });
  return resolved;
}

function entry({
  type,
  provider,
  assetKind,
  name,
  category,
  categories,
  aliases = [],
  file,
  specificity,
  groupKind,
  allowedParents = ALL_PARENT_KINDS,
  allowRoot = false,
  column,
}) {
  const icon = iconAsset(provider, assetKind, name, file, specificity);
  return {
    type,
    provider,
    assetKind,
    name,
    serviceName: name,
    categories: categories ?? [category],
    category: category ?? categories?.[0] ?? "General",
    aliases: [...new Set(aliases.filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    icon,
    iconPath: icon.sourcePath,
    browserPath: icon.browserPath,
    specificity,
    groupKind,
    allowedParents,
    allowRoot,
    column: column ?? CATEGORY_COLUMN[category ?? categories?.[0] ?? ""] ?? "edge",
    sizeTier: "primary",
    browsable: true,
  };
}

function scanAws(used, collisionLog) {
  const base = join(ROOT, "assets/catalog/sources/aws/Architecture-Service-Icons_07312026");
  const files = walk(base).filter((file) => file.endsWith("_64.svg"));
  return files.map((file) => {
    const rel = relative(base, file).replaceAll("\\", "/").split("/");
    const category = (rel[0] ?? "General").replace(/^Arch_/, "").replace(/-/g, " ");
    const display = basename(file, ".svg")
      .replace(/^Arch_/, "")
      .replace(/_\d+$/, "")
      .replace(/-/g, " ");
    const baseType = `aws.${slug(display.replace(/^Amazon /, "").replace(/^AWS /, "aws-"))}`;
    return entry({
      type: uniqueType(baseType, file, used, collisionLog),
      provider: "aws",
      assetKind: "resource",
      name: awsShortName(display),
      category,
      aliases: [display, baseType],
      file,
      specificity: "unique",
      allowedParents: ALL_PARENT_KINDS,
      allowRoot: false,
    });
  });
}

function scanAwsResourceIcons(used, collisionLog) {
  const base = join(ROOT, "assets/catalog/sources/aws/Resource-Icons_07312026");
  const files = walk(base).filter((file) => file.endsWith("_48.svg"));
  return files.map((file) => {
    const rel = relative(base, file).replaceAll("\\", "/").split("/");
    const category = (rel[0] ?? "General").replace(/^Res_/, "").replace(/-/g, " ");
    const display = basename(file, ".svg")
      .replace(/^Res_/, "")
      .replace(/_48$/, "")
      .replace(/_/g, " ")
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const baseType = `aws.${slug(display.replace(/^Amazon /, "").replace(/^AWS /, "aws-"))}`;
    return entry({
      type: uniqueType(baseType, file, used, collisionLog),
      provider: "aws",
      assetKind: "resource",
      name: awsShortName(display),
      category,
      aliases: [display, baseType, `AWS resource ${display}`],
      file,
      specificity: "unique",
      allowedParents: ALL_PARENT_KINDS,
      allowRoot: false,
    });
  });
}

function scanAzure(used, collisionLog) {
  const base = join(ROOT, "assets/catalog/sources/azure/Icons");
  const files = walk(base).filter((file) => file.endsWith(".svg"));
  return files.map((file) => {
    const rel = relative(base, file).replaceAll("\\", "/").split("/");
    const category = (rel[0] ?? "General").replace(/\+/g, " ");
    const display = basename(file, ".svg")
      // Azure has one legacy export with a space before `-icon-service-`.
      // Accept both spellings so source-file bookkeeping never leaks into UI labels.
      .replace(/^\d+\s*-?\s*icon-service-/i, "")
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const baseType = `azure.${slug(display)}`;
    return entry({
      type: uniqueType(baseType, file, used, collisionLog),
      provider: "azure",
      assetKind: "resource",
      name: display,
      category,
      aliases: [display, baseType],
      file,
      specificity: "unique",
      allowedParents: ALL_PARENT_KINDS,
      allowRoot: false,
    });
  });
}

function scanGcp(used, collisionLog) {
  const base = join(ROOT, "assets/catalog/sources/gcp/Unique Icons");
  const files = walk(base).filter((file) => file.endsWith(".svg"));
  return files.map((file) => {
    const rel = relative(base, file).replaceAll("\\", "/").split("/");
    const display = rel[0] ?? basename(file, ".svg");
    const category = GCP_PRODUCT_CATEGORIES[display] ?? "Other";
    const baseType = `gcp.${slug(display)}`;
    return entry({
      type: uniqueType(baseType, file, used, collisionLog),
      provider: "gcp",
      assetKind: "resource",
      name: display,
      category,
      aliases: [display, baseType],
      file,
      specificity: "unique",
      allowedParents: ALL_PARENT_KINDS,
      allowRoot: false,
    });
  });
}

function gcpCuratedEntries(used, _collisionLog) {
  const base = join(ROOT, "assets/catalog/sources/gcp/Category Icons");
  return GCP_CURATED_PRODUCTS.map((product) => {
    if (used.has(product.type)) throw new Error(`Duplicate curated GCP type: ${product.type}`);
    used.add(product.type);
    const files = walk(join(base, product.category)).filter((file) => file.endsWith(".svg"));
    const file = files[0];
    if (!file) throw new Error(`Missing GCP category glyph: ${product.category}`);
    return entry({
      ...product,
      provider: "gcp",
      assetKind: "resource",
      aliases: [product.name, product.type],
      file,
      specificity: "shared-category",
      allowedParents: ALL_PARENT_KINDS,
      allowRoot: false,
    });
  });
}

function gcpCategoryAssets() {
  const base = join(ROOT, "assets/catalog/sources/gcp/Category Icons");
  return GCP_CATEGORY_ASSETS.map((category) => {
    const files = walk(join(base, category)).filter((file) => file.endsWith(".svg"));
    const file = files[0];
    if (!file) throw new Error(`Missing GCP category glyph: ${category}`);
    const icon = iconAsset("gcp", "category", category, file, "shared-category");
    return { ...icon, name: category, browsable: false };
  });
}

function providerGroupEntries(used, _collisionLog) {
  const nestableGroupKinds = new Set([
    "auto-scaling",
    "ec2-instance",
    "elastic-beanstalk",
    "spot-fleet",
    "step-functions",
  ]);
  return PROVIDER_GROUPS.map((item) => {
    const file = join(ROOT, item.iconPath);
    if (!existsSync(file)) throw new Error(`Missing curated group icon: ${item.iconPath}`);
    if (used.has(item.type)) throw new Error(`Duplicate curated group type: ${item.type}`);
    used.add(item.type);
    return entry({
      type: item.type,
      provider: item.provider,
      assetKind: "group",
      name: item.name,
      category: "Groups",
      aliases: [item.name, item.type],
      file,
      specificity: item.provider === "gcp" ? "shared-category" : "unique",
      groupKind: item.kind,
      allowedParents:
        item.allowedParents ??
        (item.kind === "cloud"
          ? []
          : nestableGroupKinds.has(item.kind)
            ? ALL_PARENT_KINDS
            : ["cloud", "account", "region", "logical", "vpc", "az"]),
      allowRoot: item.allowRoot ?? ["cloud", "account", "region"].includes(item.kind),
    });
  });
}

/** SAP artwork is vendored by `scripts/import-sap-icons.mjs`, which also records names and categories. */
function sapEntries(used) {
  const base = join(ROOT, "assets/catalog/sources/sap");
  const icons = JSON.parse(readFileSync(join(base, "icons.json"), "utf8"));
  return icons.map((icon) => {
    if (used.has(icon.type)) throw new Error(`Duplicate SAP type: ${icon.type}`);
    used.add(icon.type);
    return entry({
      type: icon.type,
      provider: "sap",
      assetKind: "resource",
      name: icon.name,
      category: icon.category,
      aliases: [icon.name, icon.type, ...icon.aliases],
      column: icon.column,
      file: join(base, icon.file),
      specificity: "unique",
      allowedParents: ALL_PARENT_KINDS,
      // Users, devices and connectors often sit outside every boundary.
      allowRoot: true,
    });
  });
}

/** Vendor-neutral open-source resources are vendored by `scripts/import-resource-icons.mjs`. */
function resourcesEntries(used) {
  const base = join(ROOT, "assets/catalog/sources/resources");
  const icons = JSON.parse(readFileSync(join(base, "icons.json"), "utf8"));
  return icons.map((icon) => {
    if (used.has(icon.type)) throw new Error(`Duplicate resources type: ${icon.type}`);
    used.add(icon.type);
    return entry({
      type: icon.type,
      provider: "resources",
      assetKind: "resource",
      name: icon.name,
      category: icon.category,
      aliases: [icon.name, icon.type, ...icon.aliases],
      column: icon.column,
      file: join(base, icon.file),
      specificity: "unique",
      allowedParents: ALL_PARENT_KINDS,
      allowRoot: true,
    });
  });
}

function cloudAgnosticEntries(used, collisionLog) {
  const groups = CLOUD_GROUPS.map(([type, name, relativeIcon, kind]) => {
    const file = join(ROOT, relativeIcon);
    if (used.has(type)) throw new Error(`Duplicate curated group type: ${type}`);
    used.add(type);
    return entry({
      type,
      provider: "cloud-agnostic",
      assetKind: "group",
      name,
      category: "Groups",
      aliases: [name],
      file,
      specificity: "semantic-neutral",
      groupKind: kind,
      allowedParents: kind === "cloud" ? [] : ["cloud", "account", "region", "logical", "vpc", "az"],
      // A general-purpose logical boundary may represent external systems or
      // data sources beside a provider cloud, so it is valid at diagram root.
      allowRoot: type === "cloud-agnostic.boundary" || ["cloud", "account", "region"].includes(kind),
    });
  });
  const resources = CLOUD_RESOURCES.map(([type, name, category, iconPath, aliases]) => {
    const file = join(ROOT, iconPath);
    return entry({
      type: uniqueType(type, file, used, collisionLog),
      provider: "cloud-agnostic",
      assetKind: "resource",
      name,
      category,
      aliases: [name, type, ...aliases],
      file,
      specificity: "semantic-neutral",
      allowedParents: ALL_PARENT_KINDS,
      allowRoot: true,
    });
  });
  return [...groups, ...resources];
}

const usedTypes = new Set();
const collisionLog = [];
const entries = [
  ...providerGroupEntries(usedTypes, collisionLog),
  ...cloudAgnosticEntries(usedTypes, collisionLog),
  ...scanAws(usedTypes, collisionLog),
  ...scanAwsResourceIcons(usedTypes, collisionLog),
  ...scanAzure(usedTypes, collisionLog),
  ...scanGcp(usedTypes, collisionLog),
  ...gcpCuratedEntries(usedTypes, collisionLog),
  ...sapEntries(usedTypes),
  ...resourcesEntries(usedTypes),
];

const iconFiles = new Map();
for (const item of entries.map((candidate) => candidate.icon)) {
  iconFiles.set(item.sourceId, item);
}
for (const item of gcpCategoryAssets()) iconFiles.set(item.sourceId, item);

const assetFiles = [...iconFiles.values()]
  .sort((a, b) => a.browserPath.localeCompare(b.browserPath))
  .map(({ sourceId, sourcePath, browserPath, sha256: hash, specificity, name, browsable }) => ({
    sourceId,
    sourcePath,
    browserPath,
    sha256: hash,
    specificity,
    ...(name ? { name } : {}),
    ...(browsable === false ? { browsable: false } : {}),
  }));

const manifest = {
  schemaVersion: 2,
  generationVersion: "2026-08-20",
  count: entries.length,
  sources: lock.sources.map((source) => source.provider),
  entries: entries.sort((a, b) => a.type.localeCompare(b.type)),
  collisions: collisionLog.sort((a, b) => a.resolvedType.localeCompare(b.resolvedType)),
  assetFiles,
};

const missing = assetFiles.filter((asset) => !existsSync(join(ROOT, asset.sourcePath)));
if (missing.length) {
  throw new Error(`Missing referenced SVGs: ${missing.map((asset) => asset.sourcePath).join(", ")}`);
}

function encodeRuntimeManifest(entries) {
  const providers = [];
  const categories = [];
  const columns = [];
  const specificities = [];
  const allowedParentsTable = [];
  const intern = (list, value) => {
    const idx = list.indexOf(value);
    if (idx >= 0) return idx;
    list.push(value);
    return list.length - 1;
  };
  const internJson = (list, value) => {
    const key = JSON.stringify(value);
    const idx = list.findIndex((item) => JSON.stringify(item) === key);
    if (idx >= 0) return idx;
    list.push(value);
    return list.length - 1;
  };
  const rows = entries.map((e) => {
    const row = [
      e.type,
      intern(providers, e.provider),
      e.assetKind === "group" ? 1 : 0,
      e.name,
      intern(categories, e.category),
      e.aliases,
      e.icon.sourceId,
      e.icon.sourcePath,
      e.icon.browserPath,
      intern(specificities, e.specificity),
      intern(columns, e.column),
      e.allowRoot ? 1 : 0,
      internJson(allowedParentsTable, e.allowedParents ?? null),
    ];
    if (e.groupKind) row.push(e.groupKind);
    return row;
  });
  return {
    p: providers,
    c: categories,
    k: columns,
    s: specificities,
    a: allowedParentsTable,
    r: rows,
  };
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(manifest, null, 2)}\n`);
const runtimeManifest = JSON.stringify(encodeRuntimeManifest(manifest.entries));
writeFileSync(
  RUNTIME_OUT,
  `export interface CompactRuntimeManifest {\n` +
    `  p: string[];\n` +
    `  c: string[];\n` +
    `  k: string[];\n` +
    `  s: string[];\n` +
    `  a: Array<string[] | null>;\n` +
    `  r: Array<readonly [string, number, 0 | 1, string, number, string[], string, string, string, number, number, 0 | 1, number, string?]>;\n` +
    `}\n\n` +
    `const RAW_MANIFEST = ${JSON.stringify(runtimeManifest)};\n\n` +
    `export function loadRuntimeManifest(): CompactRuntimeManifest {\n` +
    `  return JSON.parse(RAW_MANIFEST) as CompactRuntimeManifest;\n` +
    `}\n`,
);
console.log(`Wrote ${entries.length} canonical catalog entries and ${assetFiles.length} browser assets to ${OUT}`);
