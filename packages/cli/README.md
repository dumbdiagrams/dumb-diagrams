# create-dumb-diagrams

**Portable plain-text architecture diagrams for coding agents and people.**

[![npm version](https://img.shields.io/npm/v/create-dumb-diagrams?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/create-dumb-diagrams)
[![Node.js](https://img.shields.io/node/v/create-dumb-diagrams?color=339933&logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)

A local CLI and browser editor for `.dgm` files: an agent describes resources,
boundaries, and connections; the engine validates, lays out, routes, and
renders deterministic SVG. Requires Node.js 24 or newer.

## Quick start

```bash
npm install -g create-dumb-diagrams
# dgm is shorthand for dumbdiagrams
dgm init               # asks for a project name and creates that folder
cd <project-folder>
dgm studio             # local editor; use Open to pick any .dgm file
```

`init` writes agent entrypoints (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`),
`.dumbdiagrams/` guidance (format, architecture, providers, catalog), a
`diagrams/` workspace, and a root `preferences.json` for your diagram style:
`numberedSteps` (step badges on the main flow), `edgeLabels` (label every
arrow), and `resourceLabels` (`false` draws icons only). Validation fails when a diagram ignores
them. Edit `preferences.json`; the entrypoints and `.dumbdiagrams/` normally
stay as they are. With a blank name, or without a
terminal, it uses a timestamped folder.

For numbered steps, put the sequence in each edge's native `step N` field and
keep its label descriptive only: `label "Store input drawing" step 1`, not
`label "1. Store input drawing"`. Validation reports labels with an obvious
leading step prefix, including when numbered steps are disabled.

Open a `.dgm` with **File → Open** in Chrome or Edge to link it to Studio.
The **Live** indicator confirms that external file changes refresh automatically
after a short quiet period. Partial or invalid writes keep the current diagram
visible; unsaved Studio edits are preserved until you review the file change.
Click the indicator or choose **File → Reload from disk** to check immediately.
This works in both hosted and local Studio. Files imported through a browser's
fallback upload picker are snapshots and cannot refresh automatically.

**File → Auto-save** is checked by default. Valid Studio edits, Undo, and Redo
write back to a linked file after a short pause. Each accepted external update
is one undoable change in the current session. Turn Auto-save off to use manual
**Save** instead; **Unsaved**, **Saving…**, or **Save failed** makes pending file
changes visible. Concurrent external edits pause saving until you review them.
Closing with linked changes still pending triggers the browser's exit warning.
**Browser only** means a tab has no live file link: use **Save As** to link it.
Recovered browser tabs need a new file link after restarting the browser.
Allow write access when opening a linked file. If access is denied or revoked,
edits remain in Studio and **Save** lets you grant access and retry.

Successful `init` and help commands end with the installed CLI version. In an
interactive terminal, the footer also confirms when you are on npm's latest
release or suggests an optional update command when a newer version is available.
The check times out after one second; if it cannot reach npm, the footer says
the latest version could not be checked. Set `NO_UPDATE_NOTIFIER=1` to skip the
lookup. CI and redirected output show only the installed version. The lookup
only requests public npm version metadata; it does not send project data.

## Commands

```bash
dgm validate a.dgm b.dgm                # source/provider validity and required architecture
dgm validate --strict diagrams/*/*.dgm   # also fail on routing findings
dgm validate --json a.dgm               # separate validity, completeness, routing reports
dgm validate --requirements custom.json a.dgm
dgm format a.dgm                        # print canonical source
dgm format --check a.dgm                # exit 1 if not canonical
dgm format --write a.dgm                # rewrite in place
dgm render a.dgm -o a.svg               # deterministic, self-contained SVG
```

Validation requires `requirements.json` beside `diagram.dgm`, or
`<stem>.requirements.json` for other filenames. Agents extract this contract
before writing source; layout repairs must preserve it. Initialized projects
include the schema, an example, and concise authoring instructions. The checker
verifies the extracted contract, not natural-language interpretation.

Use `-` as the path to read standard input; validation also needs
`--requirements <path>` in that case. Parse errors print as
`path:line:column: message`. Nothing is written when the input is invalid.
Studio listens on `127.0.0.1:4788`, or on a free port if 4788 is taken, and
targets Chromium-based desktop browsers.

## Documentation

The website documents the source format, layout, routing, Studio, and exports.
The repository's `CONTRIBUTING.md` covers building and testing this package
from source.

## Support

If Dumb Diagrams is useful to you, you can
[support development with a tip on Ko-fi](https://ko-fi.com/P5P31WH7UZ).

## License and Corresponding Source (AGPL-3.0 §6(d))

Licensed under the [GNU Affero General Public License v3.0 only](./LICENSE).
Provider catalog icons retain their upstream terms; see
[ICON-NOTICES.md](./ICON-NOTICES.md).

Under AGPL-3.0 §6(d), the complete Corresponding Source for each published
release is publicly available at no charge from the
[dumbdiagrams/dumb-diagrams](https://github.com/dumbdiagrams/dumb-diagrams)
repository on GitHub at the matching release tag:

`https://github.com/dumbdiagrams/dumb-diagrams/releases/tag/v<version>`

Each npm release is published with cryptographic `--provenance` attestations
linking the package directly to the exact public source commit and build
workflow. To rebuild from source, clone or download the matching tag and run
`pnpm install --frozen-lockfile && pnpm build` (Node.js 24 or newer).
