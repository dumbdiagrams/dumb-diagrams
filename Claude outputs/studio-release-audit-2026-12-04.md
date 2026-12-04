# Studio release audit with Playwright (3-4 Dec 2026)

Build: v0.3.1, commit 51ced1e, run in cloud Linux, Chromium 158 (Playwright 1.65.1 expects a newer build).

## Results
| Suite | Result |
|---|---|
| Existing browser suite | 255 / 255 passed |
| New release specs | 71 as expected: 54 pass, 17 marked known failures |
| Hosted mode (welcome, tour, settings) | 16 / 16 passed |
| Packed CLI | 2 / 2 passed |
| Unit tests | 1494 passed |

Not run: WebKit, Firefox.

## New files
Not yet in the repo folder: the computer disconnected before they could be copied. They are in `studio-release-e2e.patch`, delivered in the chat (`git apply studio-release-e2e.patch` from the repo root). A leftover `.artifacts/dd.bundle` in the repo (ignored by git) can be deleted.

- `e2e/release-features.spec.ts`: Help dialogs, command palette, zoom, theme persistence, keyboard editing, favourites/recent, broken source, hostile labels, tab limit.
- `e2e/release-ux.spec.ts`: split screen at 640, 720, 756, 960, 1280, 1440 wide; contrast in both themes; UX checks.
- `e2e/support/ui-audit.ts`: shared helpers, including the contrast check.

Known bugs use `knownBug()` (an expected failure). Once fixed, the test reports "expected to fail, but passed": delete that line. `SHOW_KNOWN=1` shows the real failure messages.

## Fix before release
1. Auto-fix on "Order Processing with Recovery Region" changes nothing and shows only "Edges api_cache_request and api_to_queue cross": raw ids, no statement that it failed.
2. Dragging a catalog card onto a text field types its internal id: the diagram name became "Untitled Diaaws.aws-lambdagram". Other text fields (including Source) were not tested. Cause: cards set text/plain to the type id.
3. Bundled examples open with warnings: image thumbnail 2, document processing 15, Private Azure Order Processing 19, GCP Media 4, Order Processing with Recovery Region 16.

## Should fix
4. A long label with no spaces never wraps (120 characters measured about 800px).
5. Tab strip shows a scroll arrow with one tab, and clips the first of two tabs at 1440px with free space beside them.
6. Rejected import says only "unreadable or invalid .dgm source" (e.g. an AWS resource with no parent group).

## Minor
7. "Animated GIF" is described as "Single-frame GIF snapshot".
8. Contrast below 4.5:1: "Valid" pill 4.26, tab filename 3.72, source highlight 3.58 (light), 4.07 and 4.38 (dark).
9. Seen manually, no test: label counter counts emoji differently from the input limit (61/120 while full).

## UX judgement (opinion, from screenshots)
- Split screen: layout holds at every tested width: 7.5/10.
- At 720x780 the Resources drawer shows only one row of cards; its header takes most of the height, and unavailable other-cloud cards come first.
- Dark theme reads well (8.5/10), but the selected option in segmented controls is subtle.
- Light theme (8/10): only small-text contrast.
- The studio ignores the system dark preference and starts light.
- Error handling in the source editor is good; Auto-fix and import feedback are weak. Overall about 7.5/10.

## Corrections to earlier manual findings
- "Export silently does nothing on an oversize width" was wrong: the field is read-only; it was forced by script. Custom dimensions report the limit (now tested).
- An off-centre empty page seen once after the tour did not reproduce in a test.

## Coverage gaps that remain
WebKit/Firefox, native file pickers and the OS clipboard (mocked), touch input, external links in Support/About, and executing every command palette entry (most are only checked as listed).
