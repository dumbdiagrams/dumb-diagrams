#!/usr/bin/env node

/**
 * Vendor the vendor-agnostic "resources" artwork (Kafka, PostgreSQL, Kubernetes, ...)
 * from the pinned simple-icons npm tarball (CC0-1.0).
 *
 *   node scripts/import-resource-icons.mjs <path-to-simple-icons-tgz> [--out <dir>] [--lock <file>]
 *
 * Get the tarball with `npm pack simple-icons@<version>` (the version and SHA-256 are
 * pinned in assets/catalog/sources.lock.json). Each glyph is placed on a rounded tile
 * in its brand colour so it stays legible on light and dark canvases.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? resolve(args[args.indexOf(name) + 1]) : undefined);
const tarball = args.find((arg, index) => !arg.startsWith("--") && !args[index - 1]?.startsWith("--"));
if (!tarball)
  throw new Error("Usage: node scripts/import-resource-icons.mjs <simple-icons.tgz> [--out dir] [--lock file]");

const OUT = option("--out") ?? join(ROOT, "assets/catalog/sources/resources");
const LOCK = option("--lock") ?? join(ROOT, "assets/catalog/sources.lock.json");
const source = JSON.parse(readFileSync(LOCK, "utf8")).sources.find((item) => item.provider === "resources");
if (!source) throw new Error("sources.lock.json has no resources source");

const bytes = readFileSync(resolve(tarball));
const digest = createHash("sha256").update(bytes).digest("hex");
if (digest !== source.sha256) throw new Error(`Tarball hash ${digest} does not match pinned ${source.sha256}`);

/** [type slug, simple-icons slug, display name, category, column, aliases] */
const ICONS = [
  ["kafka", "apachekafka", "Apache Kafka", "Messaging & Streaming", "queue", ["kafka", "event streaming"]],
  ["rabbitmq", "rabbitmq", "RabbitMQ", "Messaging & Streaming", "queue", ["amqp", "message broker"]],
  ["pulsar", "apachepulsar", "Apache Pulsar", "Messaging & Streaming", "queue", ["pulsar"]],
  ["mosquitto", "eclipsemosquitto", "Eclipse Mosquitto", "Messaging & Streaming", "queue", ["mqtt"]],

  ["postgresql", "postgresql", "PostgreSQL", "Relational Databases", "data", ["postgres", "pg"]],
  ["mysql", "mysql", "MySQL", "Relational Databases", "data", ["sql"]],
  ["mariadb", "mariadb", "MariaDB", "Relational Databases", "data", ["sql"]],
  ["sqlite", "sqlite", "SQLite", "Relational Databases", "data", ["sql", "embedded"]],
  ["cockroachdb", "cockroachlabs", "CockroachDB", "Relational Databases", "data", ["cockroach", "sql"]],

  ["mongodb", "mongodb", "MongoDB", "NoSQL & Analytics Databases", "data", ["mongo", "document database"]],
  [
    "cassandra",
    "apachecassandra",
    "Apache Cassandra",
    "NoSQL & Analytics Databases",
    "data",
    ["cassandra", "wide column"],
  ],
  ["neo4j", "neo4j", "Neo4j", "NoSQL & Analytics Databases", "data", ["graph database"]],
  ["clickhouse", "clickhouse", "ClickHouse", "NoSQL & Analytics Databases", "data", ["olap", "analytics"]],
  ["influxdb", "influxdb", "InfluxDB", "NoSQL & Analytics Databases", "data", ["time series"]],
  ["couchbase", "couchbase", "Couchbase", "NoSQL & Analytics Databases", "data", ["document database"]],
  ["scylladb", "scylladb", "ScyllaDB", "NoSQL & Analytics Databases", "data", ["scylla", "wide column"]],

  ["redis", "redis", "Redis", "Caching & Search", "data", ["cache", "key value"]],
  ["elasticsearch", "elasticsearch", "Elasticsearch", "Caching & Search", "data", ["elastic", "search"]],
  ["opensearch", "opensearch", "OpenSearch", "Caching & Search", "data", ["search"]],
  ["solr", "apachesolr", "Apache Solr", "Caching & Search", "data", ["solr", "search"]],
  ["meilisearch", "meilisearch", "Meilisearch", "Caching & Search", "data", ["search"]],

  ["kubernetes", "kubernetes", "Kubernetes", "Orchestration & Infrastructure", "compute", ["k8s", "cluster"]],
  ["docker", "docker", "Docker", "Orchestration & Infrastructure", "compute", ["container"]],
  ["podman", "podman", "Podman", "Orchestration & Infrastructure", "compute", ["container"]],
  ["helm", "helm", "Helm", "Orchestration & Infrastructure", "compute", ["chart", "kubernetes"]],
  ["nomad", "nomad", "HashiCorp Nomad", "Orchestration & Infrastructure", "compute", ["scheduler"]],
  ["rancher", "rancher", "Rancher", "Orchestration & Infrastructure", "compute", ["kubernetes"]],
  ["argo", "argo", "Argo", "Orchestration & Infrastructure", "compute", ["argocd", "gitops"]],
  [
    "terraform",
    "terraform",
    "Terraform",
    "Orchestration & Infrastructure",
    "compute",
    ["iac", "infrastructure as code"],
  ],
  ["ansible", "ansible", "Ansible", "Orchestration & Infrastructure", "compute", ["automation"]],
  ["etcd", "etcd", "etcd", "Orchestration & Infrastructure", "data", ["key value", "coordination"]],

  ["nginx", "nginx", "NGINX", "Gateways & Service Mesh", "ingress", ["reverse proxy", "web server"]],
  ["envoy", "envoyproxy", "Envoy Proxy", "Gateways & Service Mesh", "ingress", ["envoy", "proxy"]],
  ["istio", "istio", "Istio", "Gateways & Service Mesh", "ingress", ["service mesh"]],
  ["linkerd", "linkerd", "Linkerd", "Gateways & Service Mesh", "ingress", ["service mesh"]],
  ["cilium", "cilium", "Cilium", "Gateways & Service Mesh", "ingress", ["ebpf", "cni"]],
  ["haproxy", "haproxy", "HAProxy", "Gateways & Service Mesh", "ingress", ["load balancer"]],
  ["traefik", "traefikproxy", "Traefik Proxy", "Gateways & Service Mesh", "ingress", ["traefik", "ingress"]],
  ["kong", "kong", "Kong", "Gateways & Service Mesh", "ingress", ["api gateway"]],
  ["consul", "consul", "HashiCorp Consul", "Gateways & Service Mesh", "ingress", ["service discovery"]],

  ["prometheus", "prometheus", "Prometheus", "Observability", "observability", ["metrics", "monitoring"]],
  ["grafana", "grafana", "Grafana", "Observability", "observability", ["dashboards"]],
  ["opentelemetry", "opentelemetry", "OpenTelemetry", "Observability", "observability", ["otel", "tracing"]],
  ["jaeger", "jaeger", "Jaeger", "Observability", "observability", ["tracing"]],
  ["kibana", "kibana", "Kibana", "Observability", "observability", ["logs", "dashboards"]],

  ["keycloak", "keycloak", "Keycloak", "Identity & Secrets", "auth", ["sso", "oidc", "identity"]],
  ["vault", "vault", "HashiCorp Vault", "Identity & Secrets", "auth", ["secrets"]],

  ["spark", "apachespark", "Apache Spark", "Data Processing & Storage", "compute", ["spark"]],
  ["flink", "apacheflink", "Apache Flink", "Data Processing & Storage", "compute", ["flink", "stream processing"]],
  ["airflow", "apacheairflow", "Apache Airflow", "Data Processing & Storage", "compute", ["airflow", "workflow"]],
  ["trino", "trino", "Trino", "Data Processing & Storage", "compute", ["presto", "sql engine"]],
  ["hadoop", "apachehadoop", "Apache Hadoop", "Data Processing & Storage", "data", ["hadoop", "hdfs"]],
  ["hive", "apachehive", "Apache Hive", "Data Processing & Storage", "data", ["hive"]],
  ["minio", "minio", "MinIO", "Data Processing & Storage", "data", ["object storage", "s3"]],
  ["ceph", "ceph", "Ceph", "Data Processing & Storage", "data", ["object storage", "block storage"]],
];

const temp = mkdtempSync(join(tmpdir(), "dumb-diagrams-resources-"));
try {
  const entries = execFileSync("tar", ["-tzf", resolve(tarball)], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split(/\r?\n/)
    .filter(Boolean);
  for (const name of entries) {
    if (name.startsWith("/") || name.split("/").includes("..")) throw new Error(`Unsafe tar path rejected: ${name}`);
  }
  execFileSync("tar", [
    "-xzf",
    resolve(tarball),
    "-C",
    temp,
    "package/data/simple-icons.json",
    "package/package.json",
    "package/LICENSE.md",
    ...ICONS.map(([, slug]) => `package/icons/${slug}.svg`),
  ]);
  const version = JSON.parse(readFileSync(join(temp, "package/package.json"), "utf8")).version;
  if (version !== source.packageVersion)
    throw new Error(`Tarball is ${version}; sources.lock.json pins ${source.packageVersion}`);
  const data = new Map(
    JSON.parse(readFileSync(join(temp, "package/data/simple-icons.json"), "utf8")).map((icon) => [icon.slug, icon]),
  );

  const luminance = (hex) => {
    const channel = (offset) => {
      const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  };

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, "icons"), { recursive: true });
  const manifest = [];
  const notices = [];
  for (const [id, slug, name, category, column, aliases] of ICONS) {
    const meta = data.get(slug);
    if (!meta) throw new Error(`simple-icons has no ${slug}`);
    const svg = readFileSync(join(temp, "package/icons", `${slug}.svg`), "utf8");
    const paths = [...svg.matchAll(/<path d="([^"]+)"\s*\/>/g)].map((match) => match[1]);
    if (paths.length !== 1) throw new Error(`${slug}: expected one path, found ${paths.length}`);
    const glyph = luminance(meta.hex) > 0.4 ? "#111827" : "#ffffff";
    const tile =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="64" height="64">` +
      `<rect width="32" height="32" rx="6" fill="#${meta.hex}"/>` +
      `<path transform="translate(5 5) scale(.9167)" fill="${glyph}" d="${paths[0]}"/>` +
      `</svg>\n`;
    writeFileSync(join(OUT, "icons", `${id}.svg`), tile);
    manifest.push({ file: `icons/${id}.svg`, type: `resources.${id}`, name, category, column, aliases });
    notices.push({
      name,
      license: meta.license?.type ?? "not recorded",
      guidelines: meta.guidelines,
      source: meta.source,
    });
  }
  const link = (url) => (url ? `<${url}>` : "none published");
  writeFileSync(
    join(OUT, "NOTICES.md"),
    [
      "| Logo | Upstream license | Brand guidelines | Artwork source |",
      "| --- | --- | --- | --- |",
      ...notices.map((n) => `| ${n.name} | ${n.license} | ${link(n.guidelines)} | ${link(n.source)} |`),
      "",
    ].join("\n"),
  );
  writeFileSync(join(OUT, "icons.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(
    join(OUT, "README.md"),
    `Generated by scripts/import-resource-icons.mjs from simple-icons ${version} (CC0-1.0).\n` +
      `Logos are trademarks of their respective owners; Dumb Diagrams is not affiliated with them.\n`,
  );
  console.log(`Vendored ${manifest.length} resource icons from simple-icons ${version} into ${OUT}`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
