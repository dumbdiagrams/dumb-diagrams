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

Reviewed: 2026-12-02.
