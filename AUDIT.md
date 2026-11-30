# Repository Audit — `dumb-diagrams`

- **Audit date:** 2026-11-30
- **Branch / Commit:** `feat/style-revamp-and-UI-bug-fixes` @ `f1e277a` (`165 files changed, +12,160 / -1,806` vs `main`)
- **Scope:** Security & local-only / zero-diagram-tracking compliance, git artifact tracking, recent branch changes, open-source readiness, and code quality / build DX.

---

## Executive Summary

| Area | Rating | Bottom Line |
| --- | --- | --- |
| **Diagram telemetry / local-only principle** | **Strong (with minor gaps)** | **No diagram data is ever tracked or uploaded.** Studio (local and hosted) has zero analytics, persists strictly locally (`IndexedDB` / `localStorage` / user files), and runs on an isolated origin. Fix a broken Cloudflare `<script type="module">` embed, add Cloudflare to the hosted-Studio leak check, and disclose the CLI's optional npm version check in root docs. |
| **Git diagram & artifact tracking** | **Clean on user diagrams; minor clutter** | **No user/private `.dgm` files or secrets are tracked.** However, a docs screenshot leaks a local macOS username + machine serial (`asado@GHXKY0JLYX`), `article-assets/` adds 1.2 MB of unreferenced files, 4 tracked SVGs carry Anthropic C2PA manifests (causing `pnpm build:website` to dirty git), and 4,879 raw vendor files (including `.ai` and `.pdf`) are tracked and bundled into npm. |
| **Application security** | **Needs fix (1 High, 3 Medium)** | Strong CSP and loopback server hardening, **but `sanitizeSvgResult` has a verified XML-vs-HTML parser differential (mXSS) bypass and an uncaught `RangeError` DoS crash**. In Studio this allows CSS/HTML injection; in standalone HTML export it allows **full Stored XSS**. |
| **Recent changes (`feat/style-revamp-and-UI-bug-fixes`)** | **High test coverage; hygiene issues** | Runtime/editor logic is well-tested (1,482 unit tests pass), **but commit `f1e277a` violated the frozen `tests/compat/v1/` policy**, bundled unrelated E2E/budget/compat edits into a website analytics commit, and left an unexported cross-package import in `404.astro`. |
| **Open-source readiness** | **Mostly ready (1 Legal Risk, 2 Medium)** | AGPL-3.0-only licensing, SHA-pinned CI actions, OIDC npm publishing, Dependabot, and `SECURITY.md` are solid. Address vendor icon redistribution terms (especially Microsoft Azure), add missing website/brand files to the AGPL `SOURCE_MANIFEST`, and upgrade `astro` (`7.4.5` → `7.4.7`, 1 moderate CVE). |
| **Code quality & maintainability** | **Solid engine; growing UI/CSS debt** | Strict Result-based error handling and deterministic routing invariants are standout strengths. Technical debt is concentrated in 11 stacked `*-parity.css` override sheets (11,749 total editor CSS lines), monolithic files (`router.ts` 4,465 LOC, `main.tsx` 3,045 LOC), a duplicated ~1.8 MB catalog chunk in Studio, and a missing `pretypecheck` runtime build. |

---

## Verification Matrix

| Check | Result | Notes |
| --- | --- | --- |
| `pnpm test` | **PASS** | 99 test files, 1,482 tests passed. |
| `pnpm check:pr` (initial run) | **FAIL** | Editor typecheck failed on stale `packages/runtime/dist` (missing `BoundaryStyle`). |
| `pnpm check:pr` (after building runtime) | **PASS (with warnings)** | Typecheck, versions, deps, and `check:results` passed; Biome emitted 2 warnings + 1 info. |
| `pnpm check:studio:hosted` | **PASS** | Built and verified `packages/editor/dist-hosted` + `_headers`. |
| `pnpm check:website` & `pnpm check:website:ci` | **PASS (side effect)** | 0 Astro diagnostics, 41/41 tests passed. **Dirtied tracked `social-card.svg` and `social-card.png`** (restored afterward). |
| `pnpm icons:check` / `check:routing` / `check:readability` / `check:performance` | **PASS** | All engine quality and performance gates passed. |
| `node scripts/check-engine-determinism.mjs` | **PASS** | 68 fixtures matched across same-process and fresh-process runs. |
| `pnpm check:advisories` (`--audit-level high`) | **PASS** | 0 high/critical vulnerabilities. |
| `pnpm audit --audit-level low` | **1 Moderate CVE** | `astro@7.4.5` — `GHSA-r3h5-4585-7x3w` (fixed in `7.4.7`). |
| Playwright browser E2E (`test:e2e`, `test:e2e:hosted`, `test:packed`) | *Not run* | Not executed during this static/unit audit. |

---

## 1. Security & Local-Only / Zero-Diagram-Tracking Audit

### Confirmed Local-Only Guarantees
- **Studio (`packages/editor/src`) makes zero third-party network calls.** It has no telemetry, no analytics SDK, and no backend API. The only network fetch in the editor is same-origin `catalog-icons/*.svg` during portable SVG export (`packages/runtime/src/render/assets.ts:120`).
- **Workspace storage is strictly local.** Recovery tabs live in browser `IndexedDB` / `localStorage` (`packages/editor/src/state/workspace-persistence.ts`), and disk saves use the browser File System Access API with conflict/stale-source checks (`packages/editor/src/state/file-save.ts`).
- **Hosted Studio origin isolation is real.** `studio.dumbdiagrams.com` is built and deployed separately (`scripts/build-hosted-studio.mjs`), ships zero analytics code, and enforces `script-src 'self'`, `connect-src https://studio.dumbdiagrams.com/catalog-icons/`, `frame-ancestors 'none'`, and `form-action 'none'`.
- **Passive CDN icon metadata is transparently disclosed.** In hosted Studio, rendering a diagram fetches static `catalog-icons/<provider>/<service>.svg` assets from Cloudflare Pages, which reveals which catalog icon filenames are loaded (not diagram source, labels, or edges). `packages/website/src/pages/privacy.astro:57` explicitly documents this; local `dumbdiagrams studio` serves icons from `127.0.0.1` so even icon requests stay local.
- **Website analytics is strictly opt-in and docs-only.** Neither GA4 nor Cloudflare Web Analytics loads until explicit consent (`packages/website/src/scripts/analytics.ts`), and the only custom event (`studio_open`) records only `header` / `footer` / `content` (`analytics.ts:30-31`).
- **Local CLI Studio server (`packages/cli/src/studio-server.ts`) is well-hardened.** It binds strictly to `127.0.0.1`, canonicalizes paths with `realpathSync` + containment checks to prevent traversal/symlink escapes, rejects `/api/*` and non-GET/HEAD requests, and sends strict CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, and `Referrer-Policy: no-referrer`.

---

### Findings

#### [HIGH] H-1: XML-vs-HTML Parser Differential (mXSS) in `sanitizeSvgResult`
- **Locations:**
  - `packages/runtime/src/render/sanitize-svg.ts:185-195` (comment & CDATA handling)
  - `packages/editor/src/main.tsx:222`, `packages/editor/src/panels/RecycleBinModal.tsx:84`, `packages/editor/src/panels/ExamplesModal.tsx:183` (`dangerouslySetInnerHTML` into HTML `<div>`s)
  - `packages/editor/src/state/export-actions.ts:746-751` (`toStandaloneHtml` embeds SVG directly into an HTML5 document with no CSP)
- **Root cause:** `sanitizeSvgResult` validates SVG strings using XML rules (`DOMParser(..., "image/svg+xml")` in browsers, custom XML-like scanner in Node), but the sanitized output is embedded inside **HTML5** contexts (`innerHTML` / `dangerouslySetInnerHTML` / standalone `.html` exports). Two XML constructs parse differently in HTML5:
  1. **CDATA inside `<title>` or `<desc>`:** `ALLOWED_TAGS` permits `title` and `desc`, and `validateMarkupSafety` (lines 191–195) skips `<![CDATA[...]]>` without inspecting its body. In HTML5, `<svg><title>` and `<svg><desc>` are HTML integration points where `<![CDATA[` is *not* CDATA — it parses as a bogus comment ending at the first `>`, so everything after `>` becomes live HTML.
  2. **Abrupt HTML5 comments (`<!-->` / `<!--->`):** `validateMarkupSafety` (lines 185–189) searches `indexOf("-->", open + 4)`, treating `<!-->...-->` as one XML comment. In HTML5, `<!-->` terminates immediately as an empty comment, exposing the body as live DOM elements.
- **Verified reproduction (run against `packages/runtime/dist/render/index.js`):**
  ```js
  sanitizeSvgResult('<svg><title><![CDATA[><style>body{display:none}</style><img src=x onerror=alert(1)>]]></title></svg>').isOk() // => true
  sanitizeSvgResult('<svg><!--><style>body{display:none}</style><img src=x onerror=alert(1)>--></svg>').isOk() // => true
  ```
- **Impact:**
  - **In Studio:** Strict `script-src 'self'` CSP blocks inline JavaScript execution, **but `style-src 'self' 'unsafe-inline'` is permitted**, allowing an untrusted `.dgm` file with an embedded custom SVG asset to inject arbitrary CSS/HTML overlays (UI redressing / phishing inside Studio).
  - **In Exported HTML (`toStandaloneHtml`):** Exported HTML files include **no CSP `<meta>` tag**. Opening an HTML export of an untrusted `.dgm` file executes arbitrary JavaScript (**Stored XSS**).
- **Remediation:**
  1. Reject `<![CDATA[` outright in `sanitizeSvgResult` (no valid icon needs CDATA), and strip comments completely instead of passing them through (or reject `<!-->` / `<!--->` and disallow any `<` inside comments).
  2. Better yet, rebuild sanitized output exclusively from an allowlisted AST/DOM tree emitting only escaped text nodes and allowlisted element/attribute pairs — never pass raw comment or CDATA slices through.
  3. Add a restrictive CSP `<meta>` (`default-src 'none'; style-src 'unsafe-inline'; img-src data:`) to `toStandaloneHtml` in `packages/editor/src/state/export-actions.ts:750`, and add regression tests for both bypass payloads in `sanitize-svg.test.ts`.

#### [MEDIUM] M-1: Uncaught `RangeError` DoS in `decodeReferenceEscapes`
- **Location:** `packages/runtime/src/render/sanitize-svg.ts:297-315`
- **Details:** `String.fromCodePoint(Number.parseInt(...))` is called on untrusted numeric XML entities (`&#...;`, `&#x...;`) and CSS hex escapes (`\hhhhhh`) without checking `0 <= cp <= 0x10FFFF`.
- **Verified reproduction:**
  ```js
  sanitizeSvgResult('<svg><rect fill="&#999999999;"/></svg>')
  // Throws uncaught: RangeError: Invalid code point 999999999
  ```
- **Impact:** Violates the documented `Result` error boundary (`sanitizeSvgResult` is expected never to throw) and can crash CLI/worker sanitization on malformed SVG assets.
- **Remediation:** Clamp or reject code points outside `0..0x10FFFF` (e.g., return `"\uFFFD"` or fail sanitization cleanly with `err(invalidSvg(...))`).

#### [MEDIUM] M-2: Cloudflare Web Analytics Integration Bugs & Guardrail Drift (`f1e277a`)
- **Locations:**
  - `scripts/check-hosted-studio.mjs:33-34`
  - `packages/website/src/scripts/analytics.ts:35,67-73`
  - `packages/website/src/pages/privacy.astro:26,61`
  - `packages/website/src/lib/analytics-config.mjs:13-15`
- **Details:**
  1. **Hosted Studio guardrail not updated:** `scripts/check-hosted-studio.mjs:33-34` checks `forbiddenAnalytics` for Google/Partytown strings (`googletagmanager.com`, `google-analytics.com`, `partytown`, `gtag`, `dataLayer`), **but does not check for `cloudflareinsights.com` or `data-cf-beacon`**.
  2. **Cloudflare beacon injected as `type="module"`:** `analytics.ts:69` sets `beacon.type = "module"` on `https://static.cloudflareinsights.com/beacon.min.js`. Unlike Cloudflare's documented classic `<script defer>`, ES module scripts set `document.currentScript === null` and enforce CORS mode (`Access-Control-Allow-Origin`), which can silently prevent `beacon.min.js` from loading or reading `data-cf-beacon`. Unit tests (`analytics.test.mjs`) use a mock DOM and did not catch this.
  3. **Privacy notice & config inconsistencies:**
     - `privacy.astro:61` ("Legal bases and recipients") omits Cloudflare as an *analytics* recipient (mentions Cloudflare only for Pages hosting, then Google for analytics).
     - `privacy.astro:26` says `"Google Analytics is not enabled..."` when disabled, even though Cloudflare is now a second supported provider.
     - `analytics-config.mjs:13-15` forces GA4-specific `PUBLIC_ANALYTICS_RETENTION_MONTHS` (`2` or `14`) even when deploying Cloudflare Web Analytics *without* GA4.
     - `analytics.ts:35` selects the consent banner via `[data-analytics-id]`, relying implicitly on Astro rendering `data-analytics-id=""` when only `cloudflareToken` is set.
- **Remediation:**
  1. Add `cloudflareinsights\.com|data-cf-beacon|cf-beacon` to `forbiddenAnalytics` in `scripts/check-hosted-studio.mjs`.
  2. Replace `beacon.type = "module"` with a classic script (`beacon.defer = true`, no `type="module"`) and verify live beacon loading in a real browser against Cloudflare's script endpoint.
  3. Update `privacy.astro:26,61`, decouple `PUBLIC_ANALYTICS_RETENTION_MONTHS` so it is only required when `PUBLIC_GA_MEASUREMENT_ID` is set, and target the banner with a dedicated `data-analytics-banner` attribute.

#### [MEDIUM] M-3: Missing HTTP Security Headers / CSP on Website (`packages/website`) & Permissive `<meta>` CSP in Hosted Studio
- **Locations:** `packages/website/` (no `_headers` file), `packages/editor/index.html:9`, `scripts/build-hosted-studio.mjs:26-39`
- **Details:**
  - Hosted Studio generates `_headers` with strict CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy`. The main documentation website (`packages/website`) ships **no `_headers` file** at all.
  - `packages/editor/index.html:9` retains `connect-src 'self' ws://127.0.0.1:* ws://localhost:*` in the static `<meta http-equiv="Content-Security-Policy">`. On Cloudflare Pages, `_headers` intersects and overrides this safely, but if `dist-hosted` is ever served from a host that ignores `_headers`, loopback WebSocket access remains permitted.
- **Remediation:** Add a `_headers` file to `packages/website/public/` (with `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options` / `frame-ancestors`, and a CSP scoped to the site + optional analytics hosts). In `build-hosted-studio.mjs`, strip dev `ws://` allowances from the built `dist-hosted/index.html` meta CSP.

#### [LOW] L-1: Undisclosed Outbound CLI Update Check
- **Locations:** `packages/cli/src/update-notice.ts`, `packages/cli/src/index.ts:1014-1039`
- **Details:** Interactive TTY runs of `dumbdiagrams` / `help` / `init` send a `GET https://registry.npmjs.org/create-dumb-diagrams` request (1s timeout, no diagram data, opt-out via `CI` or `NO_UPDATE_NOTIFIER=1`). This is documented in `packages/cli/README.md:60`, **but is not mentioned in root `README.md`, `SECURITY.md`, or `packages/website/src/pages/privacy.astro`**.
- **Impact:** Low security risk, but a trust/expectation surprise for users adopting Dumb Diagrams specifically for strict air-gapped or zero-network-call CLI workflows.
- **Remediation:** Mention the optional npm version check and `NO_UPDATE_NOTIFIER=1` opt-out in `SECURITY.md`, root `README.md`, and `privacy.astro`.

#### [LOW] L-2: Minor Local Studio Server Caching & Host Header Polish
- **Location:** `packages/cli/src/studio-server.ts`
- **Details:** `studio-server.ts` sets `Cache-Control: public, max-age=31536000, immutable` on non-HTML static assets including unhashed root files (`catalog-manifest.json`, `favicon.png`), which can serve stale icon manifests after CLI upgrades on the same port. Adding `Host` header validation (`127.0.0.1` / `localhost`) is also good defense-in-depth against DNS rebinding (low impact since the server is static-only).

---

## 2. Git Tracking & Artifact Hygiene

### Confirmed Clean
- **No accidental user diagrams tracked.** There is no root `diagrams/` directory. All tracked `.dgm` files are intentional approved examples, compatibility corpora, test fixtures, or website examples.
- **No secrets or `.env` files tracked.** Scans for `.env*`, private keys, API keys, and tokens found zero leaks.

### Findings

#### [MEDIUM] M-4: Local Username & Machine Serial Exposed in Docs Screenshot
- **Location:** `packages/website/public/docs/aws-cross-account-data-transfer/init-project.png`
- **Details:** The terminal prompt at the top of this tracked public screenshot shows `asado@GHXKY0JLYX Desktop % dumbdiagrams init`, revealing a personal macOS username and hardware serial/hostname. *(Other tracked screenshots — `agent-in-cursor.jpeg`, `composer-cost.jpeg`, `article-assets/mcp-before.png`, and `article-assets/sonnet-usage-costs.png` — were visually inspected and confirmed clean/anonymized.)*
- **Remediation:** Crop or re-capture `init-project.png` with a generic prompt (e.g. `% dumbdiagrams init`).

#### [MEDIUM] M-5: Unreferenced `article-assets/` Directory Tracked in Repo (1.2 MB)
- **Location:** `article-assets/` (12 files: `sonnet-usage-costs.png`, `mcp-before.png`, `title-card.{png,svg}`, and 4 diagram PNG/SVG pairs)
- **Details:** Committed in `e1df996` (`feat(website): svg-improvements-for-the-social-cards-and-articles (#25)`). Zero files, docs, or scripts anywhere in the repository reference `article-assets/`.
- **Remediation:** Remove `article-assets/` from the repository (keep blog/article media outside the code repo, or move needed assets into `packages/website/public/`).

#### [MEDIUM] M-6: Embedded Anthropic C2PA Manifests in 4 SVGs & Dirty-Tree Side Effect on Website Build
- **Locations:**
  - `packages/website/scripts/social-card.template.svg:30`
  - `packages/website/public/social-card.svg:236`
  - `packages/brand/assets/logo-dumb-diagrams.svg:25`
  - `packages/brand/assets/logo-dumb-diagrams-animated.svg:86` (shipped publicly on `/404`)
- **Details:**
  - All four SVGs embed ~7 KB base64 `<metadata><c2pa:manifest>` payloads (Anthropic/Claude provenance metadata) inflating shipped brand/social assets unnecessarily.
  - Because `social-card.template.svg` and checked-in `packages/website/public/social-card.svg` have drifted (mismatched C2PA blocks), simply running `pnpm build:website` or `pnpm check:website` **mutates and dirties two tracked files** (`social-card.svg` and `social-card.png`).
- **Remediation:** Strip `<metadata>` C2PA blobs from the 4 SVGs, regenerate `social-card.svg` and `social-card.png` cleanly (or stop tracking generated outputs if regenerated on every build), and verify `pnpm build:website` leaves `git status` clean.

#### [LOW] L-3: Bloated Raw Vendor Icon Packs Tracked in Git and Bundled in npm
- **Locations:** `assets/catalog/sources/` (4,879 tracked files, 28 MB), `scripts/lib/source-manifest.mjs:67`
- **Details:** `assets/catalog/sources/` tracks raw vendor downloads including unused multi-DPI PNGs (`16/`, `32/`, `48/`, `64/`, `64@5x.png`), a 460 KB Adobe Illustrator file (`assets/catalog/sources/gcp/Category Icons/Security Identity/Security Identity.ai`), and vendor PDFs (`Azure_Icons_FAQ.pdf`, `Microsoft_Terms_of_Use.pdf`). `scripts/lib/source-manifest.mjs:67` copies all `[".ai", ".pdf", ".png", ".svg"]` into `packages/cli/dist/source/`, bloating both git (`.git` is 79 MB) and the published npm tarball.
- **Remediation:** Prune unused `.ai` and multi-DPI `.png` variants from `assets/catalog/sources/` (retain only the SVGs actually consumed by `icons:build` and required license/terms notices), or evaluate vendor icon sourcing per H-2 below.

#### [LOW] L-4: Branch, Worktree, Stash & Local Clutter
- **Details:**
  - ~25 local and ~25 remote branches remain (including both `master` and `main`, `backup/before-wip-split`, and old `chore/release-*` / `release/*` branches).
  - Stale prunable git worktree at `/private/tmp/dumb-diagrams-seo` (`fix/minimatch-cve-2026-118764`) and 2 old stashes (`stash@{0}`, `stash@{1}`).
  - Untracked/ignored local artifacts on disk: root `output.svg`, `.artifacts/claude-src.tgz`, `.artifacts/identity-audit/dd.tgz`, `test-results/zz-e2e-src.tgz`.
  - Git history includes personal/work author emails (`sadovsky.aleksander@gmail.com`, `alex@zephy.com`) alongside GitHub noreply — normal for public OSS, worth noting if privacy of commit emails matters going forward.
- **Remediation:** Delete merged release/backup branches (and redundant `master` if unused), run `git worktree prune`, and clear obsolete stashes.

---

## 3. Recent Changes Audit (`feat/style-revamp-and-UI-bug-fixes`)

The branch spans ~95 commits and 165 files (+12,160 / -1,806), combining four major efforts: Studio visual restyle, grouping/boundary features (`BoundaryStyle = "none"`, `hide-service`, empty heading collapse), website redesign, and Cloudflare Web Analytics (`f1e277a`).

### What Looks Good
- **Runtime changes (`packages/runtime/src/`) are clean, minimal, and deterministic:** `BoundaryStyle = "none"`, `ResourceLabel.hideService`, `collapseEmptyHeadings`, invariant checks, and router obstacle filtering are surgical and backed by unit + determinism tests.
- **Editor reliability improvements:** `WheelResampler` (`packages/editor/src/canvas/wheel-resampler.ts`), tab-switch stale-render protection (`packages/editor/src/use-diagram-compilation.ts`), and `saveExistingFileHandle` conflict/stale-source/size-limit guards (`packages/editor/src/state/file-save.ts`) are carefully written.

### Findings

#### [MEDIUM] M-7: Frozen Compatibility Corpus Edited in `f1e277a`
- **Locations:** `tests/compat/v1/kitchen-sink.dgm`, `tests/compat/__snapshots__/v1-kitchen-sink.svg`, `CONTRIBUTING.md:104`
- **Details:** `CONTRIBUTING.md:104` explicitly requires: *"Files under `tests/compat/v<N>/` are a frozen corpus for format version N. Never edit them; add a new file instead."* Commit `f1e277a` edited `tests/compat/v1/kitchen-sink.dgm` (removing `hide-service` on line 24) and rewrote its snapshot.
- **Remediation:** Restore `tests/compat/v1/kitchen-sink.dgm` and its snapshot to their `main` versions; keep new v1 feature coverage exclusively in `tests/compat/v1/boundary-and-label-options.dgm`.

#### [MEDIUM] M-8: Unrelated Changes Bundled in `f1e277a` & Oversized Multi-Concern Branch
- **Details:** Commit `f1e277a` ("feat(website): enhance analytics integration with Cloudflare support") also includes `e2e/catalog.spec.ts`, `e2e/memory-bounds.spec.ts`, `scripts/check-asset-budget.mjs` (bumping editor CSS budget 160 KB → 205 KB), and the `tests/compat/v1/` changes. Across the branch as a whole, 165 files mix runtime DSL changes, editor restyling, website redesign, and analytics — making review, bisecting, and rollback harder.
- **Remediation:** Split at least the Cloudflare analytics work and `tests/compat` / `check-asset-budget` edits into clean commits (or separate PRs) before merging to `main`.

#### [MEDIUM] M-9: Unexported Cross-Package Relative Import in `404.astro` Bypasses `check:dependencies`
- **Locations:** `packages/website/src/pages/404.astro:4`, `packages/brand/package.json`, `scripts/check-dependencies.mjs:9`
- **Details:** `404.astro:4` imports `../../../brand/assets/logo-dumb-diagrams-animated.svg?url` directly across package boundaries. `packages/brand/package.json` does not export `./assets/*`, and `scripts/check-dependencies.mjs:9` only scans `.js/.ts/.tsx/.mjs/.cjs` files (skipping `.astro`), so the boundary violation went undetected.
- **Remediation:** Export the brand SVG assets cleanly from `@dumb-diagrams/brand` (or move the 404 SVG into `packages/website/src/assets/`), and extend `check-dependencies.mjs` to inspect `.astro` frontmatter imports.

---

## 4. Open-Source Readiness

### Strengths
- Consistent `AGPL-3.0-only` license across root `LICENSE` and all 5 workspace `package.json` files.
- Complete OSS scaffolding: `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`, `ICON-NOTICES.md`, `packages/brand/FONT-LICENSES.txt` (updated for Geist, Geist Mono, Instrument Serif, Manrope, IBM Plex Mono), issue templates, and `CODEOWNERS`.
- Strong supply-chain hygiene: GitHub Actions workflows are pinned to full commit SHAs, npm publishing uses OIDC trusted publishing without long-lived secrets, Dependabot is configured with update cooldowns, and `packages/cli` bundles a corresponding-source snapshot for AGPL §13 compliance.

### Findings

#### [HIGH / LEGAL RISK] H-2: Third-Party Cloud Vendor Icon Redistribution Under AGPL-3.0
- **Locations:** `assets/catalog/sources/` (4,879 files), `assets/catalog/sources.lock.json`, `ICON-NOTICES.md`, `assets/catalog/sources/azure/Microsoft_Terms_of_Use.pdf`
- **Details:**
  - `assets/catalog/sources/azure/Microsoft_Terms_of_Use.pdf` states: *"You may copy, distribute, and display the icons only for the permitted use [in architectural diagrams, training materials, or documentation] unless granted explicit permission by Microsoft."* AWS and GCP icon packs have similar trademark/redistribution restrictions.
  - While `ICON-NOTICES.md` and `Footer.astro` properly disclaim that AGPL does not grant extra rights to vendor artwork, **redistributing 4,879 raw AWS/Azure/GCP source assets inside a public GitHub repository and inside the npm package (`create-dumb-diagrams`) remains a real legal/takedown risk** if any cloud vendor enforces strict non-redistribution terms.
  - Additionally, `assets/catalog/sources.lock.json` sets Azure's `termsUrl` to `https://www.microsoft.com/en-us/legal/cognitive-services/` (wrong legal page — should reference the Azure Architecture Icons Terms of Use), and `ICON-NOTICES.md` lists a verification/review date of `2026-08-20`.
- **Remediation:**
  1. Fix the Azure `termsUrl` in `assets/catalog/sources.lock.json` and refresh the `ICON-NOTICES.md` review date.
  2. Document an explicit asset-replacement / fallback strategy (or obtain written redistribution permission / support user-side pack download) before high-visibility OSS promotion, and avoid shipping raw unused `.ai`/`.png` vendor packs in npm (L-3).

#### [MEDIUM] M-10: Incomplete AGPL Corresponding-Source Manifest (`SOURCE_MANIFEST`)
- **Location:** `scripts/lib/source-manifest.mjs:8-90`
- **Details:** `packages/cli/dist/source/` is packaged inside `create-dumb-diagrams` to provide AGPL corresponding source for rebuilding the workspace. Recent changes on this branch broke completeness:
  - Missing `packages/brand/assets/` (imported directly by `packages/website/src/pages/404.astro:4` — website build fails without it).
  - Missing `packages/website/scripts/social-card.template.svg` (`SOURCE_MANIFEST` only includes `.mjs` under `packages/website/scripts` — `generate-social-card.mjs` fails without it).
  - Missing `packages/website/public/` (static assets, provider logos, favicons, docs images) and `CODE_OF_CONDUCT.md`.
- **Remediation:** Update `SOURCE_MANIFEST` (or fix `404.astro` + include `social-card.template.svg` and `packages/website/public/`) and add a CI check verifying that the corresponding-source snapshot can actually build `website` as well as `runtime`/`editor`/`cli`.

#### [MEDIUM] M-11: Moderate Dependency CVE in `packages/website` (`astro@7.4.5`)
- **Location:** `packages/website/package.json` (`astro: 7.4.5`)
- **Details:** `pnpm audit --audit-level low` reports **GHSA-r3h5-4585-7x3w** (`>=5.14.3 <=7.4.6`, patched in `7.4.7`, related to `@astrojs/node` image endpoint path handling). Runtime exposure is mitigated because the website uses static output only (no `@astrojs/node` adapter), and a Dependabot branch (`dependabot/npm_and_yarn/packages/website/astro-7.4.7`) already exists on `origin`.
- **Remediation:** Merge/apply the `astro` `7.4.7` upgrade.

#### [LOW] L-5: Governance, Package Metadata & CI Minor Gaps
- **Private Code of Conduct channel:** `CODE_OF_CONDUCT.md` routes conduct reports to public GitHub Issues ("do not post information that needs confidential handling"), which does not provide a confidential reporting channel for harassment/abuse reports. Point conduct reports to a private maintainer email (e.g., the privacy/security contact or GitHub private reporting).
- **Checked-in `packages/cli/package.json` omits `repository` / `bugs`:** `scripts/set-cli-publish-metadata.mjs` injects these only at publish time, so inspecting `packages/cli/package.json` in git or local packs shows missing metadata. Checking in static `repository`/`bugs`/`homepage` fields removes the special case.
- **CI workflow minor inconsistency:** `.github/workflows/ci.yml:69` (`hosted-studio` job) omits the `apt-mirrors.txt` workaround present in the other 3 Playwright jobs, making it more susceptible to Ubuntu archive flakes.
- **Fork PR CI policy:** `CI_ALLOWED_ACTORS` defaults to `["AlexJohnSadowski", "dependabot[bot]"]` and `ci-required` fails when jobs are skipped. This is intentional per `CONTRIBUTING.md`, so keep it clearly explained in PR templates if opening up to external contributors.

---

## 5. Code Quality, Build DX & Maintainability

### Strengths
- Explicit `neverthrow` `Result` boundaries enforced via ESLint (`pnpm check:results`).
- Automated architectural guardrails: routing invariants (`check:routing`), readability (`check:readability`), performance (`check:performance`), determinism (`check-engine-determinism.mjs`), asset budgets (`check:assets`), version sync (`check:versions`), and hosted Studio isolation (`check:studio:hosted`).

### Findings

#### [MEDIUM] M-12: `pnpm check:pr` / `pnpm typecheck` Fails When `packages/runtime/dist` Is Stale
- **Location:** Root `package.json` (`typecheck`, `check:pr`)
- **Details:** Running `pnpm check:pr` immediately after checking out commits that change `@dumb-diagrams/runtime` types (such as `BoundaryStyle` in `7838eab`) fails in `@dumb-diagrams/editor typecheck` because `packages/editor/tsconfig.json` resolves against built `.d.ts` files in `packages/runtime/dist`, and neither `typecheck` nor `check:pr` builds runtime first.
- **Remediation:** Add `"pretypecheck": "pnpm --filter @dumb-diagrams/runtime build"` (or configure TypeScript project references `tsc -b`) so `pnpm typecheck` and `pnpm check:pr` work cleanly from any checkout.

#### [MEDIUM] M-13: Editor CSS Sprawl & Parity-Layer Override Debt
- **Locations:** `packages/editor/src/styles/` (19 files, **11,749 total lines**), `scripts/check-asset-budget.mjs`
- **Details:** The Studio restyle on this branch added **11 separate `*-parity.css` override files** (`drawers-parity.css`, `export-parity.css`, `connector-parity.css`, `welcome-parity.css`, `chrome-parity.css`, `layers-parity.css`, `inspector-parity.css`, `parity.css`, `dialogs-parity.css`, `source-parity.css` — 2,487 lines total) layered on top of legacy sheets (`panels.css` 3,032 LOC, `chrome.css` 2,377 LOC, `dialogs.css` 1,789 LOC, `canvas.css` 1,155 LOC), with `!important` overrides across 9 files. Built editor CSS hit **194.66 KB**, prompting commit `f1e277a` to raise the CSS budget ceiling from 160 KB to 205 KB instead of consolidating superseded rules.
- **Remediation:** Fold the `*-parity.css` rules into their base stylesheets and delete dead pre-revamp selectors; restore the editor CSS budget closer to ≤160 KB.

#### [MEDIUM] M-14: Duplicate ~1.8 MB Runtime Catalog Bundle in Studio Build
- **Location:** `packages/editor/vite.config.ts:27-30`, `packages/editor/src/diagram-compiler.worker.ts`
- **Details:** Because both the main editor bundle and the compiler Web Worker import `@dumb-diagrams/runtime/catalog` (`runtime-manifest.ts` is ~1.9 MB), Vite emits **two** nearly identical giant bundles in production:
  - `assets/diagram-compiler.worker-*.js` — **1,919.53 KB** (exceeds Vite's 1,700 KB chunk warning)
  - `assets/catalog-index-*.js` — **1,738.30 KB**
- **Impact:** Doubles download/parse memory for Studio (both local and hosted) and triggers build warnings on every release.
- **Remediation:** Split the runtime catalog into a slim validation/layout-metadata map needed by the worker (IDs, kind, dimensions — a fraction of the size) vs. full UI search/alias/display metadata needed only by the editor drawer, or load the manifest JSON once via `fetch` and share/transfer it.

#### [LOW] L-6: Monolithic Core Source Files
- **Locations:**
  - `packages/runtime/src/route/router.ts` — **4,465 lines**
  - `packages/editor/src/main.tsx` — **3,045 lines**
  - `packages/editor/src/interactions/InteractionOverlay.tsx` — **2,018 lines**
  - `packages/runtime/src/layout/layout.ts` — **1,946 lines**
  - `packages/cli/src/index.ts` — **1,039 lines**
- **Impact:** High cognitive load, higher merge-conflict surface, and harder targeted unit testing (especially in `main.tsx`, which coordinates workspace state, keyboard shortcuts, dialogs, menus, exports, and canvas rendering in one file).
- **Remediation:** Incrementally decompose `main.tsx` (extract menu bar, keyboard command bindings, and file/export controllers) and `router.ts` (split grid/obstacle building, A* search, and label/badge placement into sibling modules).

#### [LOW] L-7: Biome Configuration Drift, Active Warnings & Disabled A11y/Hook Rules
- **Locations:** `biome.json:2,32-72`, `packages/editor/src/main.tsx:2926`, `packages/website/src/scripts/analytics.ts:24`
- **Details:**
  - `biome.json:2` references schema `2.5.11` while `@biomejs/biome` is `2.6.6` (triggers Biome info diagnostic on every CI run).
  - Two active warnings in `biome ci`:
    - `packages/editor/src/main.tsx:2926`: unused `// biome-ignore lint/suspicious/noArrayIndexKey` comment.
    - `packages/website/src/scripts/analytics.ts:24`: `lint/complexity/noArguments` on `scoped.dataLayer.push(arguments)`. *(Important: GA4's `gtag.js` inspects `Arguments` objects in `dataLayer`; do **not** blindly convert to rest `...args` — add a targeted `biome-ignore` explaining the GA4 requirement.)*
  - `biome.json:32-72` disables core safety/accessibility lint rules globally (`useExhaustiveDependencies`, `noDangerouslySetInnerHtml`, `noLabelWithoutControl`, `useAriaPropsForRole`, `useKeyWithClickEvents`, `noStaticElementInteractions`, `useSemanticElements`, `noNonNullAssertion`) and only re-enables a subset on 5 files in `overrides`.
- **Remediation:** Bump `biome.json` `$schema` to `2.6.6`, clean up the 2 warnings, and progressively tighten `a11y/*` and `useExhaustiveDependencies` across `packages/editor/src/` and `packages/website/src/`.

---

## 6. Prioritized Action Checklist

### Before Merging `feat/style-revamp-and-UI-bug-fixes`
1. **[H-1 + M-1]** Fix `sanitizeSvgResult` mXSS bypasses (reject CDATA, strip/disallow abrupt comments, rebuild from safe nodes) and guard `decodeReferenceEscapes` against out-of-range code points; add CSP `<meta>` to `toStandaloneHtml`.
2. **[M-2]** Fix Cloudflare beacon script tag (`analytics.ts:69`: remove `type="module"`, use classic `defer`), add `cloudflareinsights.com` / `data-cf-beacon` to `scripts/check-hosted-studio.mjs`, and fix `privacy.astro` / `analytics-config.mjs` inconsistencies.
3. **[M-7]** Revert the edit to frozen `tests/compat/v1/kitchen-sink.dgm` and its snapshot.
4. **[M-6]** Strip `<c2pa:manifest>` metadata from the 4 SVGs and re-sync `social-card.svg` / `social-card.png` so `pnpm build:website` does not dirty git.
5. **[M-9 + M-10]** Fix the unexported cross-package import in `packages/website/src/pages/404.astro:4` and update `scripts/lib/source-manifest.mjs` so AGPL corresponding source includes all website/brand build inputs.
6. **[M-12]** Add runtime build prerequisite before `typecheck` / `check:pr`.

### Before Next Public Release
7. **[M-4 + M-5]** Redact/replace `packages/website/public/docs/aws-cross-account-data-transfer/init-project.png` (`asado@GHXKY0JLYX`) and remove unreferenced `article-assets/`.
8. **[M-11]** Bump `astro` `7.4.5` → `7.4.7` (resolves `GHSA-r3h5-4585-7x3w`).
9. **[M-3]** Add `_headers` security headers / CSP for `packages/website`, and strip dev `ws://` from `dist-hosted/index.html` meta CSP.
10. **[H-2 + L-3]** Fix Azure `termsUrl` in `sources.lock.json`, refresh `ICON-NOTICES.md`, prune `.ai`/unused `.png` files from `assets/catalog/sources/`, and document a legal/redistribution posture for cloud provider icon packs.
11. **[L-1 + L-5]** Document the CLI npm update check (`NO_UPDATE_NOTIFIER=1`) in `README.md`/`SECURITY.md`/`privacy.astro`, add a private reporting contact to `CODE_OF_CONDUCT.md`, and check static `repository`/`bugs` metadata into `packages/cli/package.json`.

### Post-Release Technical Debt
12. **[M-13]** Consolidate the 11 `*-parity.css` sheets into base editor styles and tighten the CSS asset budget back down.
13. **[M-14]** Eliminate the duplicate ~1.8 MB catalog bundle between main thread and compiler worker.
14. **[L-4 + L-6 + L-7]** Prune stale git branches/worktree/stashes, clean up Biome schema/warnings and expand a11y/hook lint coverage, and incrementally split `main.tsx` and `router.ts`.
