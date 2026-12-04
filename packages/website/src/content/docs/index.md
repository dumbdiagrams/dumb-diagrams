---
title: Welcome to Dumb Diagrams
description: Create portable architecture diagrams as .dgm files and refine them in local Studio.
seoTitle: Architecture Diagrams as Code Documentation
seoDescription: Learn how to create, validate, and refine portable architecture diagrams written as .dgm files.
section: Start here
order: 0
---
Dumb Diagrams turns a readable `.dgm` text file into an architecture diagram.
The engine validates the file, places resources, draws right-angle
connections, and checks the result. Studio, a local editor, lets you refine
the layout and saves your decisions in the same file.

**New here? [Make your first diagram](./quick-start/).** You need Node.js 24 or
newer. There is no account and no hosted workspace.

| Task | Start here |
| --- | --- |
| Install the CLI and open Studio | [Quick start](./quick-start/) |
| Ask a coding agent for a first draft | [Work with an agent](./agent-workflow/) |
| Turn loose notes into a diagram | [AWS example with notes and callouts](./engineering-drawing-extraction/) |
| Follow a larger architecture walkthrough | [AWS cross-account walkthrough](./aws-cross-account-data-transfer/) |
| Browse reviewed prompt exports | [Reviewed examples](./examples/) |
| Look up syntax | [The .dgm format](./source-format/) |
| Edit visually and save | [Using Studio](./studio/) |
| Put a diagram in a document | [Export and share](./exports/) |
| Understand the engine | [How the engine works](./how-it-works/) |

## Reference

For the official wordmark, color palette, and typography, see [Brand and interface](./design-system/). The repository implementation rules are in `docs/STYLE_GUIDE.md`.

AWS is the most mature provider. Azure, Google Cloud, SAP BTP, and
cloud-agnostic diagrams work but are still experimental. Dumb Diagrams is an architecture
diagram tool, not a freeform whiteboard or a live cloud inventory.
