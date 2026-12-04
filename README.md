# Dumb Diagrams

**Dumb Diagrams: Deterministic cloud architectures for AI agents—and humans.** Mermaid is incredible for flowcharts, but struggles to output strict, enterprise-grade cloud architectures. Classic visual editors are the gold standard for manual work, but piloting them via LLM MCPs burns millions of tokens trying to solve spatial routing.

Dumb Diagrams is the bridge: write a simple, declarative `.dgm` brief (low token cost), let our deterministic engine route it to strict AWS/Cloud guidelines, and refine the result in a highly-polished local Studio.

**Or skip the AI entirely.** Open Studio and build the diagram by hand. It's the same engine with the same rules: drop in services, draw boundaries, connect them, and the arrows route themselves around everything else.

[Open Studio](https://studio.dumbdiagrams.com) · [Quick start](https://dumbdiagrams.com/docs/quick-start/) · [Documentation](https://dumbdiagrams.com/docs/) · [Official website](https://dumbdiagrams.com)

<p>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%3E%3D24-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 24 or newer" /></a>
  <a href="https://pnpm.io/"><img src="https://img.shields.io/badge/pnpm-12.25.1-F69220?logo=pnpm&logoColor=white" alt="pnpm 12.25.1" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-blue" alt="License: AGPL-3.0-only" /></a>
</p>

## Before and after

| Before · General-purpose editor driven through MCP | After · AWS Thumbnail Pipeline rendered by Dumb Diagrams |
| --- | --- |
| [![An anonymised diagram on a pale yellow canvas with tiny labels and crossing lines](article-assets/mcp-before.png)](article-assets/mcp-before.png) | [![AWS image thumbnail pipeline showing upload, queued processing, storage, and delivery](article-assets/aws-thumbnail-pipeline.png)](article-assets/aws-thumbnail-pipeline.png) |

The before image is an anonymised output from an earlier project. The thumbnail
pipeline is a separate example.

## See it in action

Two ways to the same kind of diagram.

### With your coding agent

[![An illustrated agent drafts a .dgm file, then Studio renders the architecture and reroutes connections during a manual drag](assets/readme-demo.webp)](assets/readme-demo.mp4)

An agent drafts the `.dgm` source for the thumbnail pipeline. Studio then opens
an AWS web app diagram and re-routes the connections as an API Gateway node
moves. [Open the MP4](assets/readme-demo.mp4)

### By hand in Studio

[![Building a small AWS diagram by hand in Studio: an AWS Cloud boundary and four services are dragged in, Lambda and DynamoDB are grouped, and the services are connected](assets/studio-manual-demo.webp)](assets/studio-manual-demo.mp4)

No agent and no prompt. Drag an AWS Cloud boundary and four services onto the
canvas, group Lambda and DynamoDB, and draw the arrows. Recorded in the real
Studio. [Open the MP4](assets/studio-manual-demo.mp4)

## How it works

Keep the architecture in plain text that you can review in a diff and version
with your project. The engine checks the source, places resources, routes
right-angle connections, and renders repeatable SVG. Studio lets you move
resources, adjust routes, and save those visual decisions back into the same
`.dgm` file.

- Studio runs either in the browser at [studio.dumbdiagrams.com](https://studio.dumbdiagrams.com)
  (diagrams stay in browser storage and are never uploaded) or locally via the
  CLI to open `.dgm` files directly from your machine. Google Chrome on desktop
  is recommended.
- No model or AI service is built in. Use the coding agent of your choice, or
  write and edit the source yourself.
- Diagrams are architecture views, not live infrastructure inventories.

To start manually, [open Studio](https://studio.dumbdiagrams.com), create a
diagram, and drag resources onto the canvas. Studio recalculates the automatic
connections when you move a resource. Save the result as a portable `.dgm` file.

## Supported providers

| Provider | `grammar` | Service icons | Boundaries | Support |
| --- | --- | ---: | ---: | --- |
| Amazon Web Services | `aws` | 724 | 12 | First-class |
| Microsoft Azure | `azure` | 714 | 6 | Experimental |
| Google Cloud | `gcp` | 27 | 6 | Experimental |
| SAP Business Technology Platform | `sap` | 208 | 10 | Experimental |
| Cloud-agnostic | `cloud-agnostic`, or mixed into any of the above | 25 | 11 | Experimental |
| Custom (your own icons) | any | yours | uses the above | Imported in Studio |

A diagram uses one provider grammar. Cloud-agnostic items and custom icons work
in all of them. SAP counts include its generic SAP and non-SAP icons.

**Custom icons:** in Studio, open **Resources → Custom** to import SVG, PNG,
JPEG, or WebP files (or a whole folder), group them into folders, and drag them
onto the canvas. SVG is best; Studio tidies SVGs and shrinks large images as
they arrive. Square, transparent artwork looks right. The library stays in your
browser; an icon you place is embedded in the `.dgm` file, so the diagram stays
portable. A diagram holds up to 50 different custom icons, 256 KiB each and
2 MiB in total.

## Get started

Requires Node.js 24 or newer.

```bash
npm install -g create-dumb-diagrams
dumbdiagrams init
cd <project-folder>
dumbdiagrams studio
```

`init` creates a project folder with agent guidance and a diagrams workspace.
`studio` starts the local editor; use **Open** to choose a `.dgm` file. Keep
the command running while you work. The `dgm` command is a short alias for
`dumbdiagrams`.

In an interactive terminal, `dumbdiagrams`, `help`, and `init` also check
`registry.npmjs.org` (1-second timeout, public package version metadata only; no
diagram or project data is sent) to show whether a newer CLI release is
available. The check is skipped automatically in `CI` or non-interactive output,
and can be disabled anytime with `NO_UPDATE_NOTIFIER=1`.

## A small example

An agent or person can describe services and connections without assigning
canvas coordinates:

```dgm
dgm 1
diagram payments {
  grammar aws
  flow lr
  title "Payments platform"

  cloud-agnostic.actor customer "Customer"

  aws.region region "AWS Region" {
    aws.api-gateway api "Payments API"
    aws.aws-lambda handler "Payment handler"
    aws.dynamodb ledger "Payment ledger"
  }

  customer -> api { id request step 1 }
  api -> handler { id invoke step 2 }
  handler -> ledger { id persist step 3 }
}
```

Every diagram needs a companion requirements contract. For a file named
`diagram.dgm`, put `requirements.json` beside it; for other names, use the
same stem, such as `payments.requirements.json`. The contract records what the
diagram must contain. Validation checks the source against that contract, so
review the contract itself against the architecture you intended. Initialized
projects include a schema and authoring guidance.

```bash
dumbdiagrams validate diagrams/payments/diagram.dgm
dumbdiagrams validate --strict diagrams/payments/diagram.dgm
dumbdiagrams format --check diagrams/payments/diagram.dgm
dumbdiagrams render diagrams/payments/diagram.dgm -o payments.svg
```

Normal validation checks source, requirements, and provider findings.
`--strict` also fails on routing findings. See the
[quick start](packages/website/src/content/docs/quick-start.mdx),
[agent workflow](packages/website/src/content/docs/agent-workflow.md), and
[`.dgm` format reference](packages/website/src/content/docs/source-format.md)
for the full workflow and syntax.

## Development and contributions

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` runs Studio with hot reload. See [CONTRIBUTING.md](CONTRIBUTING.md)
for setup and project guidance, [Testing](docs/TESTING.md) for validation
workflows, and [Architecture](docs/ARCHITECTURE.md) for the engine and package
boundaries.

Clear issue reports and reproducible examples are welcome. Implementation is
maintainer-led; please discuss a proposed change first. Unsolicited pull
requests may not be accepted. For security concerns, see
[SECURITY.md](SECURITY.md).

<a href="https://ko-fi.com/P5P31WH7UZ" target="_blank" rel="noopener noreferrer"><img height="36" src="https://storage.ko-fi.com/cdn/kofi2.png?v=3" alt="Support development with a tip on Ko-fi" /></a>

Tips help maintain Dumb Diagrams and support building more useful tools for people.

## License

Licensed under the [GNU Affero General Public License v3.0 only](LICENSE).
Provider catalog icons retain their upstream terms; see
[ICON-NOTICES.md](ICON-NOTICES.md).
