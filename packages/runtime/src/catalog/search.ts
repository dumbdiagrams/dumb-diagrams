/**
 * Abbreviation-aware, relevance-ranked catalog search.
 *
 * Provider icon packs spell most services out ("Simple Queue Service"), while
 * people type the short form ("SQS"). The table below bridges the two. A rule
 * applies to the service it names (primary) and to every entry whose name starts
 * with that service name (its sub-resources).
 */

export type SearchableAsset = {
  type: string;
  provider: string;
  name: string;
  category: string;
  categories: string[];
  aliases: string[];
};

/** `[service name as shown in the catalog, space-separated abbreviations]`. */
type Rule = readonly [name: string, abbreviations: string];

export const ABBREVIATIONS: Readonly<Record<string, readonly Rule[]>> = {
  aws: [
    ["API Gateway", "apigw apig agw"],
    ["Application Discovery Service", "ads"],
    ["Application Migration Service", "mgn"],
    ["Application Recovery Controller", "arc"],
    ["Augmented AI A2I", "a2i"],
    ["Auto Scaling Group", "asg"],
    ["Availability Zone", "az"],
    ["B2B Data Interchange", "b2bi"],
    ["Certificate Manager", "acm"],
    ["Client VPN", "cvpn"],
    ["Cloud Control API", "ccapi"],
    ["Cloud Development Kit", "cdk"],
    ["Cloud WAN", "cwan"],
    ["CloudFormation", "cfn cf"],
    ["CloudFront", "cf"],
    ["CloudFront Functions", "cff"],
    ["CloudTrail", "ct"],
    ["CloudWatch", "cw"],
    ["CloudWatch Logs", "cwl"],
    ["Command Line Interface", "cli"],
    ["Cost and Usage Report", "cur"],
    ["Cost Explorer", "ce"],
    ["Data Firehose", "firehose kdf"],
    ["Direct Connect", "dx"],
    ["Directory Service", "ad"],
    ["Distro for OpenTelemetry", "adot otel"],
    ["DocumentDB", "docdb"],
    ["DynamoDB", "ddb dynamo"],
    ["DynamoDB Amazon DynamoDB Accelerator", "dax"],
    ["DynamoDB Global secondary index", "gsi"],
    ["EC2 AMI", "ami"],
    ["EC2 Auto Scaling", "asg"],
    ["EC2 Elastic IP Address", "eip"],
    ["Elastic Beanstalk", "eb"],
    ["Elastic Block Store", "ebs"],
    ["Elastic Disaster Recovery", "drs"],
    ["Elastic Fabric Adapter", "efa"],
    ["Elastic File System", "efs"],
    ["Elastic Inference", "ei"],
    ["Elastic VMware Service", "evs"],
    ["ElastiCache", "redis valkey memcached"],
    ["ELB Application Load Balancer", "alb"],
    ["ELB Classic Load Balancer", "clb"],
    ["ELB Gateway Load Balancer", "gwlb glb"],
    ["ELB Network Load Balancer", "nlb"],
    ["EventBridge", "eb evb"],
    ["Fault Injection Service", "fis"],
    ["Firewall Manager", "fms"],
    ["Global Accelerator", "aga"],
    ["GuardDuty", "gd"],
    ["Health Dashboard", "phd"],
    ["IAM Identity Center", "sso"],
    ["Identity Access Management", "iam"],
    ["Identity Access Management AWS STS", "sts"],
    ["Interactive Video Service", "ivs"],
    ["Key Management Service", "kms"],
    ["Kinesis Data Streams", "kds"],
    ["Kinesis Video Streams", "kvs"],
    ["Lake Formation", "lf"],
    ["Local Zones", "lz"],
    ["Mainframe Modernization", "m2"],
    ["Managed Grafana", "amg grafana"],
    ["Managed Service for Apache Flink", "msf kda flink"],
    ["Managed Service for Prometheus", "amp prometheus"],
    ["Managed Workflows for Apache Airflow", "mwaa airflow"],
    ["MSK", "kafka"],
    ["Network Firewall", "nfw anfw"],
    ["OpenSearch Service", "aos oss es elasticsearch"],
    ["Organizations Organizational Unit", "ou"],
    ["Parallel Computing Service", "pcs"],
    ["Private Certificate Authority", "pca acmpca"],
    ["QuickSight", "qs"],
    ["Red Hat OpenShift Service on AWS", "rosa"],
    ["Resource Access Manager", "ram"],
    ["Route 53", "r53"],
    ["SageMaker", "sm"],
    ["Secrets Manager", "sm"],
    ["Serverless Application Repository", "sar"],
    ["Simple Email Service", "ses"],
    ["Simple Notification Service", "sns"],
    ["Simple Queue Service", "sqs"],
    ["Site-to-Site VPN", "s2s"],
    ["Step Functions", "sfn"],
    ["AWS Step Functions Workflow", "sfn"],
    ["Systems Manager", "ssm"],
    ["Telco Network Builder", "tnb"],
    ["Transit Gateway", "tgw"],
    ["Trusted Advisor", "ta"],
    ["Verified Access", "ava"],
    ["Verified Permissions", "avp"],
    ["VPC Customer Gateway", "cgw"],
    ["VPC Elastic Network Adapter", "ena"],
    ["VPC Elastic Network Interface", "eni"],
    ["VPC Endpoints", "vpce"],
    ["VPC Internet Gateway", "igw"],
    ["VPC NAT Gateway", "nat natgw"],
    ["VPC Network Access Control List", "nacl acl"],
    ["VPC Peering Connection", "pcx"],
    ["VPC VPN Gateway", "vgw"],
    ["Well Architected Tool", "wat"],
  ],
  azure: [
    ["API Management Services", "apim"],
    ["App Configuration", "appcs"],
    ["App Service Environments", "ase"],
    ["App Service Plans", "asp"],
    ["Application Gateways", "agw appgw"],
    ["Application Insights", "appi"],
    ["Application Security Groups", "asg"],
    ["Azure AD B2C", "aadb2c"],
    ["Azure Communication Services", "acs"],
    ["Azure Compute Galleries", "acg"],
    ["Azure Cosmos DB", "cosmos"],
    ["Azure Data Explorer Clusters", "adx kusto"],
    ["Azure Database PostgreSQL Server", "postgres psql"],
    ["Azure Databricks", "adb"],
    ["Azure Machine Learning", "aml"],
    ["Azure Managed Redis", "amr"],
    ["Azure NetApp Files", "anf"],
    ["Azure OpenAI", "aoai"],
    ["Azure Service Bus", "asb sb"],
    ["Azure Virtual Desktop", "avd"],
    ["Azure VMware Solution", "avs"],
    ["Cache Redis", "redis"],
    ["Container Apps Environments", "aca cae"],
    ["Container Instances", "aci"],
    ["Container Registries", "acr"],
    ["Data Factories", "adf"],
    ["Data Lake Storage Gen1", "adls"],
    ["DDoS Protection Plans", "ddos"],
    ["Entra Managed Identities", "msi"],
    ["Entra Privleged Identity Management", "pim"],
    ["Event Grid Domains", "evgd aeg"],
    ["Event Grid Topics", "evgt aeg"],
    ["Event Hubs", "aeh evh"],
    ["ExpressRoute Circuits", "erc"],
    ["Firewalls", "afw"],
    ["Front Door and CDN Profiles", "afd"],
    ["Function Apps", "func"],
    ["HD Insight Clusters", "hdi"],
    ["Key Vaults", "kv akv"],
    ["Kubernetes Services", "aks"],
    ["Load Balancers", "alb"],
    ["Local Network Gateways", "lng"],
    ["Log Analytics Workspaces", "law"],
    ["Logic Apps", "la"],
    ["Managed Identities", "msi"],
    ["Management Groups", "mg"],
    ["Multi Factor Authentication", "mfa"],
    ["Network Interfaces", "nic"],
    ["Network Security Groups", "nsg"],
    ["Private Endpoints", "pe"],
    ["Public IP Addresses", "pip"],
    ["Recovery Services Vaults", "rsv asr"],
    ["Resource Group", "rg"],
    ["Resource Groups", "rg"],
    ["Route Tables", "udr rt"],
    ["SQL Database", "sqldb"],
    ["SQL Managed Instance", "sqlmi"],
    ["Storage Accounts", "sa blob"],
    ["Stream Analytics Jobs", "asa"],
    ["Traffic Manager Profiles", "atm"],
    ["Virtual Machine", "vm"],
    ["Virtual Network", "vnet"],
    ["Virtual Network Gateways", "vng vpngw"],
    ["Virtual Networks", "vnet"],
    ["Virtual WANs", "vwan"],
    ["VM Scale Sets", "vmss"],
    ["Web Application Firewall Policies(WAF)", "waf"],
    ["Worker Container App", "aca"],
  ],
  gcp: [
    ["BigQuery", "bq"],
    ["Cloud Functions", "gcf cf"],
    ["Cloud Load Balancing", "gclb"],
    ["Cloud Logging", "stackdriver"],
    ["Cloud Monitoring", "stackdriver"],
    ["Cloud Run", "cr"],
    ["Cloud SQL", "csql"],
    ["Cloud Storage", "gcs"],
    ["Compute Engine", "gce vm"],
    ["Pub/Sub", "ps"],
    ["Secret Manager", "sm"],
    ["Security Command Center", "scc"],
    ["Vertex AI", "vai"],
  ],
  sap: [
    ["SAP Authorization and Trust Management", "xsuaa uaa"],
    ["SAP Business Application Studio", "bas"],
    ["Cloud Connector", "scc"],
    ["Cloud Foundry Runtime", "cf"],
    ["Identity Authentication", "ias"],
    ["Identity Provisioning", "ips"],
    ["SAP HANA Cloud", "hdb"],
    ["SAP Integration Suite, API Management", "apim"],
    ["SAP Integration Suite, Cloud Integration", "cpi"],
  ],
};

/** Generic shorthands for any entry whose name contains the phrase. */
const GENERIC: ReadonlyArray<readonly [phrase: string, abbreviation: string]> = [
  ["kubernetes", "k8s"],
  ["gke", "k8s"],
  ["eks", "k8s"],
  ["load balanc", "lb"],
  ["elb", "lb"],
  ["database", "db"],
];

/** Short exact abbreviations skip mid-word noise: "ses" must not list every "Databases" entry. */
const STRICT_QUERY_LENGTH = 4;
const SPECIFIC = new Set(Object.values(ABBREVIATIONS).flatMap((rules) => rules.flatMap(([, list]) => list.split(" "))));

const PROVIDER_WORDS: Readonly<Record<string, string>> = {
  aws: "aws",
  amazon: "aws",
  azure: "azure",
  microsoft: "azure",
  gcp: "gcp",
  google: "gcp",
  sap: "sap",
};

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const compact = (value: string) => value.replaceAll(" ", "");

type Indexed = {
  name: string;
  nameCompact: string;
  longNames: string[];
  nameWords: string[];
  allWords: string[];
  primary: string[];
  family: string[];
  haystack: string;
};

const cache = new WeakMap<SearchableAsset, Indexed>();

function index(asset: SearchableAsset): Indexed {
  const cached = cache.get(asset);
  if (cached) return cached;
  const name = normalize(asset.name);
  // Catalog ids are matched through `type`; only human-readable aliases count as long names.
  const longNames = asset.aliases
    .filter((alias) => !alias.startsWith(`${asset.provider}.`))
    .map((alias) => normalize(alias.replace(/^AWS resource /, "")));
  const primary: string[] = [];
  const family: string[] = [];
  for (const [service, list] of ABBREVIATIONS[asset.provider] ?? []) {
    const target = normalize(service);
    if (name === target) primary.push(...list.split(" "));
    else if (name.startsWith(`${target} `)) family.push(...list.split(" "));
  }
  for (const [phrase, abbreviation] of GENERIC) {
    if (` ${name}`.includes(` ${phrase}`)) family.push(abbreviation);
  }
  const nameWords = [name, ...longNames].flatMap((value) => value.split(" "));
  const indexed: Indexed = {
    name,
    nameCompact: compact(name),
    longNames,
    nameWords,
    allWords: [...nameWords, ...normalize([asset.type, asset.category, ...asset.categories].join(" ")).split(" ")],
    primary,
    family,
    haystack: [asset.name, asset.type, asset.category, ...asset.categories, ...asset.aliases].join(" ").toLowerCase(),
  };
  cache.set(asset, indexed);
  return indexed;
}

/** Higher is more relevant; zero means the asset does not match. */
function score(entry: Indexed, query: string, raw: string): number {
  const joined = compact(query);
  if (!joined) return entry.haystack.includes(raw) ? 1 : 0;
  if (entry.nameCompact === joined) return 100;
  if (entry.primary.includes(joined)) return 95;
  if (
    entry.longNames.some(
      (long) => compact(long) === joined || compact(long.replace(/^(?:amazon|aws|azure|google) /, "")) === joined,
    )
  )
    return 90;
  if (entry.name.startsWith(query) || entry.nameCompact.startsWith(joined)) return 80;
  if (entry.family.includes(joined)) return 70;

  const abbreviations = [...entry.primary, ...entry.family];
  const tokens = query.split(" ");
  const matches = (words: string[]) =>
    tokens.every(
      (token) => words.some((word) => word.startsWith(token)) || abbreviations.some((short) => short.startsWith(token)),
    );
  // "sqs queue": the service abbreviation plus words from the resource name.
  if (matches(entry.nameWords)) return tokens.some((token) => entry.primary.includes(token)) ? 65 : 60;
  if (joined.length <= STRICT_QUERY_LENGTH && SPECIFIC.has(joined)) return 0;
  // Across word boundaries only for longer queries: "db" is not inside "Load Balancer".
  const insideName = joined.length >= 4 ? entry.nameCompact : entry.name;
  if (insideName.includes(joined)) return 50;
  if (matches(entry.allWords)) return 40;
  // Mid-word hits in ids and categories are only meaningful for longer queries.
  return joined.length >= 4 && entry.haystack.includes(raw) ? 20 : 0;
}

/** Matching assets, most relevant first; ties go to the shorter (more fundamental) name. */
export function rankAssets<T extends SearchableAsset>(assets: readonly T[], query: string): T[] {
  const raw = query.trim().toLowerCase();
  const normalized = normalize(query);
  const [first = "", ...rest] = normalized.split(" ");
  // "aws sqs" means "sqs", limited to AWS.
  const provider = rest.length > 0 ? PROVIDER_WORDS[first] : undefined;

  return assets
    .map((asset) => {
      const entry = index(asset);
      const scoped = provider === asset.provider ? score(entry, rest.join(" "), rest.join(" ")) : 0;
      return { asset, score: Math.max(score(entry, normalized, raw), scoped) };
    })
    .filter((match) => match.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.asset.name.length - b.asset.name.length ||
        a.asset.name.localeCompare(b.asset.name, "en") ||
        a.asset.type.localeCompare(b.asset.type, "en"),
    )
    .map((match) => match.asset);
}
