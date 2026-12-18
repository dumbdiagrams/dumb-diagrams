# Icon source notices

The checked-in vendor artwork is kept locally so the editor, CLI, packaged build,
and exported diagrams do not require a runtime download.

- AWS artwork: AWS Architecture Icons, July 2026 package. Source and terms are
  recorded in `assets/catalog/sources.lock.json`.
- Azure artwork: Azure Public Service Icons V24. Source and terms are recorded in
  `assets/catalog/sources.lock.json`.
- Google Cloud artwork: Google Cloud core and category icon packages. The
  product-to-glyph mapping is explicit in `scripts/generate-catalog.mjs`.
- SAP artwork: service icons, generic icons, and the SAP logo from
  [SAP/btp-solution-diagrams](https://github.com/SAP/btp-solution-diagrams),
  licensed under Apache-2.0 (copyright SAP SE or an SAP affiliate company and
  btp-solution-diagrams contributors). `scripts/import-sap-icons.mjs` vendors
  them from the commit in `assets/catalog/sources.lock.json`; generic icons are
  decoded from the upstream draw.io libraries and the logo is letterboxed into a
  square. SAP and the SAP logo are trademarks of SAP SE; the license does not
  grant trademark rights, and Dumb Diagrams is not affiliated with SAP.
- Cloud-agnostic artwork: the local curated semantic collection is authored for
  this repository and intentionally contains no vendor-brand artwork. The lock
  file records the reviewed design/source reference used for this vocabulary.

- Resources artwork (Kafka, PostgreSQL, Kubernetes and similar open-source
  projects): glyphs from [Simple Icons](https://github.com/simple-icons/simple-icons)
  16.41.0, released under CC0-1.0. CC0 covers Simple Icons' packaging only; each
  logo remains the trademark and artwork of its owner and is used here solely to
  refer to that project or product. Dumb Diagrams is not affiliated with,
  sponsored by or endorsed by any of them. `scripts/import-resource-icons.mjs`
  vendors the pinned npm tarball from `assets/catalog/sources.lock.json` and
  places each glyph, recolored and scaled, on a rounded tile in the project's
  brand colour; that is a modification of the upstream artwork.
  - OpenTelemetry logo: © The Linux Foundation / CNCF, licensed CC BY 4.0
    (<https://creativecommons.org/licenses/by/4.0/>). Recolored and rescaled
    here.
  - Apache Kafka, Pulsar, Cassandra, Solr, Spark, Flink, Airflow, Hadoop and Hive
    names and logos are trademarks of The Apache Software Foundation; the logo
    artwork is Apache-2.0. See <https://www.apache.org/foundation/marks>.
  - Keycloak is a trademark of The Linux Foundation; see
    <https://www.linuxfoundation.org/legal/trademark-usage>.
  - Eclipse Mosquitto is a trademark of the Eclipse Foundation; see
    <https://www.eclipse.org/legal/logo-guidelines/>.
  - Kubernetes, Helm, Argo, etcd, Envoy, Istio, Linkerd, Cilium, Jaeger,
    Prometheus and OpenTelemetry are projects hosted by the Cloud Native
    Computing Foundation or The Linux Foundation; their names and logos are
    trademarks of The Linux Foundation. See
    <https://www.linuxfoundation.org/legal/trademark-usage>.
  - All other project and product names and logos in this set are trademarks or
    registered trademarks of their respective owners, including The Linux
    Foundation and its projects, HashiCorp, Red Hat, Elastic, Docker, Redis,
    MongoDB and the other companies and foundations behind them. Their use here
    is nominative: it identifies the technology a diagram describes and implies
    no affiliation, sponsorship or endorsement.
    Per-logo license data, brand guidelines and artwork sources, as recorded by
    Simple Icons, are listed below and in
    `assets/catalog/sources/resources/NOTICES.md`.

| Logo | Upstream license | Brand guidelines | Artwork source |
| --- | --- | --- | --- |
| Apache Kafka | Apache-2.0 | <https://www.apache.org/foundation/marks> | <https://apache.org/logos> |
| RabbitMQ | not recorded | <https://www.rabbitmq.com/trademark-guidelines.html> | <https://www.rabbitmq.com> |
| Apache Pulsar | Apache-2.0 | <https://www.apache.org/foundation/marks> | <https://apache.org/logos> |
| Eclipse Mosquitto | not recorded | none published | <https://github.com/eclipse/mosquitto/blob/75fc908bba90d4bd06e85efc1c4ed77952ec842c/logo/mosquitto-logo-only.svg> |
| PostgreSQL | not recorded | <https://www.postgresql.org/about/policies/trademarks/> | <https://wiki.postgresql.org/wiki/Logo> |
| MySQL | not recorded | <https://www.mysql.com/about/legal/logos.html> | <https://www.mysql.com/about/legal/logos.html> |
| MariaDB | not recorded | <https://mariadb.com/about-us/logos/> | <https://mariadb.com/about-us/logos/> |
| SQLite | not recorded | none published | <https://github.com/sqlite/sqlite/blob/43e862723ec680542ca6f608f9963c0993dd7324/art/sqlite370.eps> |
| CockroachDB | not recorded | none published | <https://www.cockroachlabs.com> |
| MongoDB | not recorded | none published | <https://www.mongodb.com/pressroom> |
| Apache Cassandra | Apache-2.0 | <https://www.apache.org/foundation/marks> | <https://www.apache.org/logos> |
| Neo4j | not recorded | <https://neo4j.com/brand/#logo> | <https://neo4j.com/brand/#logo> |
| ClickHouse | not recorded | none published | <https://github.com/ClickHouse/ClickHouse/blob/12bd453a43819176d25ecf247033f6cb1af54beb/website/images/logo-clickhouse.svg> |
| InfluxDB | not recorded | <https://influxdata.github.io/branding/logo/usage/> | <https://influxdata.github.io/branding/logo/downloads/> |
| Couchbase | not recorded | none published | <https://www.couchbase.com> |
| ScyllaDB | not recorded | <https://www.scylladb.com/media-kit> | <https://www.scylladb.com/media-kit> |
| Redis | not recorded | <https://redis.io/brand-guidelines> | <https://redis.io/brand-guidelines> |
| Elasticsearch | not recorded | none published | <https://www.elastic.co/brand> |
| OpenSearch | not recorded | <https://opensearch.org/trademark-brand-policy.html> | <https://opensearch.org/trademark-brand-policy.html> |
| Apache Solr | Apache-2.0 | <https://www.apache.org/foundation/marks> | <https://apache.org/logos> |
| Meilisearch | not recorded | none published | <https://www.meilisearch.com> |
| Kubernetes | not recorded | none published | <https://github.com/kubernetes/kubernetes/tree/cac53883f4714452f3084a22e4be20d042a9df33/logo> |
| Docker | not recorded | <https://www.docker.com/company/newsroom/media-resources/> | <https://www.docker.com/company/newsroom/media-resources/> |
| Podman | not recorded | none published | <https://podman.io> |
| Helm | not recorded | none published | <https://helm.sh> |
| HashiCorp Nomad | not recorded | <https://www.hashicorp.com/brand> | <https://www.hashicorp.com/brand> |
| Rancher | not recorded | <https://rancher.com/brand-guidelines/> | <https://rancher.com/brand-guidelines/> |
| Argo | not recorded | none published | <https://github.com/cncf/artwork/blob/c2e619cdf85e8bac090ceca7c0834c5cfedf9426/projects/argo/icon/black/argo-icon-black.svg> |
| Terraform | not recorded | <https://www.hashicorp.com/brand> | <https://www.hashicorp.com/brand> |
| Ansible | not recorded | none published | <https://www.ansible.com/logos> |
| etcd | not recorded | none published | <https://cncf-branding.netlify.app/projects/etcd/> |
| NGINX | not recorded | <https://www.nginx.com/press/> | <https://www.nginx.com/press/> |
| Envoy Proxy | not recorded | none published | <https://d33wubrfki0l68.cloudfront.net/6f16455dae972425b77c7e31642269b375ec250e/3bd11/img/envoy-logo.svg> |
| Istio | not recorded | none published | <https://github.com/istio/istio/blob/5a047251817eb2523af297607b7614120812e47a/logo/istio-bluelogo-whitebackground-unframed.svg> |
| Linkerd | not recorded | none published | <https://cncf-branding.netlify.app/projects/linkerd/> |
| Cilium | not recorded | none published | <https://github.com/cilium/cilium/blob/774a91f0e7497d9c9085234005ec81f1065c3783/Documentation/images/logo-solo.svg> |
| HAProxy | not recorded | none published | <https://github.com/simple-icons/simple-icons/pull/15025#issuecomment-5835041111> |
| Traefik Proxy | not recorded | none published | <https://traefik.io/traefik> |
| Kong | not recorded | <https://konghq.com/brand/> | <https://konghq.com/brand-assets/> |
| HashiCorp Consul | not recorded | <https://www.hashicorp.com/brand> | <https://www.hashicorp.com/brand> |
| Prometheus | not recorded | none published | <https://prometheus.io> |
| Grafana | not recorded | none published | <https://grafana.com> |
| OpenTelemetry | CC-BY-4.0 | <https://cncf-branding.netlify.app/projects/opentelemetry/> | <https://cncf-branding.netlify.app/projects/opentelemetry/> |
| Jaeger | not recorded | <https://github.com/cncf/artwork/blob/e7e09686c20db6ddac06e482cf3338b0c8b2e22d/projects/jaeger/jaeger-logo-guide.pdf> | <https://github.com/cncf/artwork/blob/e7e09686c20db6ddac06e482cf3338b0c8b2e22d/projects/jaeger/icon/black/jaeger-icon-black.svg> |
| Kibana | not recorded | none published | <https://www.elastic.co/brand> |
| Keycloak | custom | none published | <https://github.com/keycloak/keycloak-misc/blob/dee033f2d6d6b5c3a6ce8eb84e285f7e5626dbf6/logo/icon-black.svg> |
| HashiCorp Vault | not recorded | <https://www.hashicorp.com/brand> | <https://www.hashicorp.com/brand> |
| Apache Spark | Apache-2.0 | <https://www.apache.org/foundation/marks> | <https://apache.org/logos> |
| Apache Flink | Apache-2.0 | <https://www.apache.org/foundation/marks> | <https://apache.org/logos> |
| Apache Airflow | Apache-2.0 | <https://www.apache.org/foundation/marks> | <https://apache.org/logos> |
| Trino | not recorded | none published | <https://github.com/trinodb/docs.trino.io/blob/653a46f6bdc64b5f67302dc9ab8a0c432ca25e70/352/_static/trino.svg> |
| Apache Hadoop | Apache-2.0 | <https://www.apache.org/foundation/marks> | <https://apache.org/logos> |
| Apache Hive | Apache-2.0 | <https://www.apache.org/foundation/marks> | <https://apache.org/logos> |
| MinIO | not recorded | <https://min.io/logo> | <https://min.io> |
| Ceph | not recorded | none published | <https://github.com/ceph/ceph/blob/b106a03dcddaee80493825e85bc5e399ab4d8746/src/pybind/mgr/dashboard/frontend/src/assets/Ceph_Logo.svg> |

Trademark owners who would like a logo removed or changed can open an issue on
the project repository; remove it from `scripts/import-resource-icons.mjs` and
re-run the script. Review each owner's guidelines again whenever the pinned
Simple Icons version is updated.

Reviewed: 2026-12-18.
