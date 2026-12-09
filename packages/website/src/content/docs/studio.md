---
title: Using Studio
description: Edit source and fine-tune a diagram visually in hosted or local Studio.
seoTitle: Architecture Diagram Editor and Studio
seoDescription: Learn to edit .dgm source, refine layouts on the canvas, and export diagrams in hosted or local Studio.
section: Make diagrams
order: 10
---
Studio is where you review a generated diagram and make it yours. Edit the `.dgm` source, move and resize items on the canvas, add resources or notes, organise layers, adjust connectors, and export the result. Source and visual changes stay together in the same file.

You can [open the hosted Studio](https://studio.dumbdiagrams.com) in your browser, or run Studio locally with the CLI. The hosted editor is a static browser application: diagrams stay in your browser or in files you choose. Dumb Diagrams does not upload, collect, store, or process diagram contents on its servers, and Studio has no analytics or diagram telemetry.

The hosted editor does not replace the project workflow. Install the CLI and run `dgm init` when you want the project files, agent instructions, requirements, and Git-based workflow. Examples and existing `.dgm` files can still be opened in the browser without setting up a project.

Google Chrome is the recommended browser. Chromium-based desktop browsers are
the first-class Studio target. WebKit and Firefox are best-effort compatibility
targets, and native Safari is not a release target.

Brave disables the File System Access API by default. You can enable
`brave://flags/#file-system-access-api` and relaunch Brave, but this is an
experimental browser-wide flag; Studio may still need a site-specific file
grant. If the API is unavailable, Studio works in browser-only mode but cannot
live-sync changes to the local `.dgm` project file, so updates to Git-tracked
files are unavailable from Studio. You can still import and export `.dgm`
files.

## Start with the quick tour

In the hosted Studio, the quick tour is the best place to start. Open it from the welcome screen, or choose **Help → Settings → Start quick tour**. It goes through the tool dock in order, and opens each drawer as it reaches it: **Resources** and **Boundaries** for adding icons and scopes, **Layers** for finding and organising items, and **Source** for the `.dgm` text. It also grabs an icon for you, selects a boundary or icon so the **Inspector** opens on the right, and ends at **Help → Browse examples**, where you can try each part on a real diagram.

## Open and edit a file

For the hosted editor, open [studio.dumbdiagrams.com](https://studio.dumbdiagrams.com) and choose **Open** to select any `.dgm` file. For the local editor, run `dumbdiagrams studio` and choose **Open**. Keep the terminal running while you work. Local Studio listens on `127.0.0.1`, port 4788, or a free port if that one is taken.

Dragging a boundary that sits inside another moves the outermost boundary and everything in it. Hold Option (Alt on Windows and Linux) while dragging to move only the inner boundary. Items inside a boundary still move on their own, and a locked boundary stays in place while you rearrange its contents.

**Ungroup** (Command+Shift+G, or Ctrl+Shift+G) releases one level from every selected boundary that contains items. The boundaries stay on the canvas, and the released items remain selected, so you can run it again to release the next level.

Moving an item never rearranges the rest of the diagram. Other items and connector paths stay where they are, and the moved item's connections redraw along the [straightest clear path](../routing/#default-connector-shape). **Auto-fix** repairs overlaps and crossings in one step. The button shows a spinner while it works, and Undo restores the previous layout.

**Snap to grid** is on by default. While it is on, drags and resizes settle on the 24px grid, and an arrow key moves the selection one grid cell (two with Shift). Turn it off to move freely and snap magnetically to neighbouring items instead. Switching it on never moves anything: use **Align to grid**, in the top bar or the canvas context menu, to put the selected items, or the whole diagram when nothing is selected, on the grid. To align items directly to each other, select two or more items and choose **Align** (`Left`, `Center`, `Right`, `Top`, `Middle`, `Bottom`) — or **Distribute** for three or more items — from the right-click menu, the multi-selection panel, or the command palette; service icons align by their icon boxes regardless of label length. Use **Arrange by flow** (in the top bar, empty-canvas context menu, or command palette) to space and order unlocked items cleanly along their connectors. Undo restores the previous positions, and locked items stay put.

A partially typed source edit may be temporarily invalid. Studio keeps the last valid compilation visible while you fix it. If the picture seems unchanged, check the validation feedback before assuming the edit was saved.

For a keyboard-friendly overview of the diagram, open **Canvas items**. It lists boundaries, resources, connectors, and annotations and lets you focus or safely delete the selected item.

## Use your own icons

Open **Resources → Custom**. **Import icons** takes SVG, PNG, JPEG, and WebP files; you can also drop them onto the tab. **Import folder** keeps the folder names. Make folders with **New folder**, and drag an icon or file onto a folder name to put it there. The pencil on an icon renames, moves, or deletes it.

SVG is best: it stays sharp at any size. Aim for a square drawing on a transparent background, and at least 128 px for PNG, JPEG, or WebP. Studio tidies files as they arrive, all in your browser:

- Styles and editor metadata in an SVG (up to 2 MiB) are rewritten into plain attributes. If a drawing cannot stay vector, for example because it uses text or filters, it becomes a PNG and Studio tells you.
- Images (up to 5 MiB) are shrunk to at most 256 px, trimmed of transparent edges, and centred on a square. Small images are not enlarged, and a white background is kept.

Drag an icon onto the canvas to add it. From the keyboard, press Enter on a focused icon instead; on touch screens and very narrow windows, each card also has an **Add** button. Image files dropped straight onto the canvas become icons where they land. A placed icon has no label until you write one; its file name (shortened to 80 characters in the library, if need be) only names it in the panels. The **In this diagram** list holds the icons the open file already uses, including ones someone else added, and **+** saves one to your library.

The library lives in this browser, for this site address: hosted Studio and local Studio each keep their own, as does local Studio when it has to start on a different port, and clearing site data removes it. **Export .zip** downloads it as folders of SVG files; unzip it and use **Import folder** to restore it elsewhere. A placed icon is embedded in the `.dgm` file, so others see it without your library. A diagram holds up to 50 different custom icons, 256 KiB each and 2 MiB in total; deleting the last item that uses one removes it from the file.

## Fine-tune the details

Select a boundary, resource, or connector to edit it on the right: line and fill, label position, icon size, step numbers, connector meaning, and route. The defaults work without changes, so these are optional refinements. Clicking a warning in the validation panel selects the item it refers to.

For notes, code snippets, and plain text, choose a preset in **Size** or type a custom pixel value. Sizes from 6 to 96 px are supported, including fractional values such as 8.5 px. Valid changes preview immediately and keep their exact size in the `.dgm` file and when copied or pasted.

## Auto-save and live file updates

In Chrome or Edge, **File → Open** links Studio to your `.dgm` file. **File → Auto-save** is on by default: valid edits, including Undo and Redo, save after a short pause once write access is granted. The first **Save** or **Auto-save** action may ask for write access; opening a file does not. Until access is granted, edits remain unsaved. Turn auto-save off to save manually, or use **Save As** to choose a new file.

Changes from your agent or another editor appear automatically after about 1.5 seconds without another write. Studio keeps the last valid diagram during incomplete edits and asks you to review conflicts through **File changed**. Accepted external updates are undoable in the current session. Choose **File → Reload from disk** to check immediately. This works in hosted and local Studio.

Wait for **Live** before closing. If the status stays **Unsaved**, use **Save** to grant access and write pending changes.

**Browser only** means the tab is a snapshot. Use **Save As** to link a writable file; browsers without file linking download changes instead. Recovered tabs need linking again after a browser restart. Browser recovery can be lost when site data is cleared, so keep important work in `.dgm` files.

If another browser tab saves a newer workspace, Studio asks which workspace to open. **Keep editing here** keeps your drafts in the current browser tab. Use **Review workspace** to reopen the prompt. Download any drafts you want to keep before you choose **Open newer workspace** or close the tab.
