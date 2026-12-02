# SAP conventions (Experimental)

SAP support is experimental. SAP diagrams follow the AWS layout, routing,
and composition conventions; only the catalog types and icons are SAP's own.

Use canonical `sap.*` types from `../catalog.md` or `../catalog.json` and obey
each entry's allowed parent boundaries. Show SAP BTP as `sap.btp`, adding
`sap.subaccount`, `sap.region`, `sap.cloud-foundry-space`, or
`sap.kyma-namespace` only when explicit, strongly implied, or necessary to show
placement. Show an S/4HANA system run on premise as `sap.s4hana`, other SAP
cloud products as `sap.cloud-solution`, and use `sap.on-premise`,
`sap.internet`, or `sap.third-party` for the surrounding areas. Never use
`cloud-agnostic.cloud`; validation rejects it.

BTP services have their own types (for example `sap.connectivity`,
`sap.destination`, `sap.hana-cloud`, `sap.cloud-connector`). Use
`sap.btp-service` for an unnamed BTP service. For general concepts use
`sap.generic-*` (SAP blue) inside SAP areas and `sap.non-sap-*` (grey) for
users, devices, and external systems, for example `sap.non-sap-user` and
`sap.non-sap-desktop`.

Preserve explicitly named SAP services and placement. Do not translate a
request into another provider's services or add unrequested best-practice
services. Put protocol names such as HTTPS or RFC in edge labels.
