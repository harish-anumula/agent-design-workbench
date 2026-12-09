# Design Workbench

## December 9, 2026 · v1.0.0 Agent-First Pure C Visual Engine (`adw`)

Shipped **`adw` v1.0.0** (`bin/adw.mjs`, globally installed at `~/.local/bin/adw`) while keeping legacy `workbench` intact for backwards compatibility during active work:

- **Working-tree storage (`src/v1/store.mjs`):** Plain `frames/<id>/` + `shared/` + `baselines/` + `adw.json` (git holds history, agents edit files directly). Upward doc discovery, tolerant per-frame reads (`errors[]` instead of crashing the workspace), unique target IDs (relative paths + query-string URLs), and `adw migrate` to recover corrupt/missing legacy `.adw` `meta.json` revisions and rewrite `/preview/_shared/` paths.
- **Warm persistent browser daemon (`src/v1/daemon.mjs`):** Per-user `0700` Unix domain socket isolated per checkout, `O_EXCL` spawn lockfile, cached launch Promises (zero double-Chromium cold-start race), code-hash auto-restart on `src/v1/*.mjs` edits, graceful in-flight drain, and automatic in-process fallback when sockets are blocked.
- **Unified parallel `adw check` (`src/v1/check.mjs`, `dom-checks.mjs`, `contrast.mjs`, `tokens.mjs`, `diff.mjs`):** Accepts working-tree frames, local HTML files, or live localhost URLs (HMR WebSockets auto-ignored). Runs 1 hardened static server per local target (unambiguous root-relative `/assets/...`, Host header check, no ACAO, dot-segment & symlink escape denial), 4× parallel contexts, CSS transition freeze before theme switch, auto dark-mode switching (`data-theme="dark"`, `.dark`, `prefers-color-scheme`) + silent dark-mode unchanged detector (`--strict-dark`), gradient-aware alpha-composited WCAG AA contrast + real UA `Canvas` probing + optional `--states` hover/focus pass, W3C DTCG v2025.10 (object/alias/`oklch`) & CSS `--tokens` linter, optional `--webkit`, `--rtl`, `--wait-for`, `--settle`, `--scroll-warm`, `--steps` replay, and SIMD `odiff-bin` `--diff` / `--update-baseline`. Default `--failures-only` returns `<1 KB` on pass.
- **Progressive inspection & zero-server offline review (`adw inspect`, `src/v1/pack.mjs`):** Paper-style `summary | tree | node | styles` ladder, plus self-contained offline `pack/<stamp>/index.html` built strictly via DOM `textContent`/`setAttribute` (zero XSS) with rendered PNG Light/Dark & Desktop/Phone switches, lightbox zoom, and 1-click **"Copy picks for chat"**.
- **Thin 7-tool stdio MCP (`src/v1/mcp.mjs`):** `adw_ls`, `adw_new`, `adw_check`, `adw_diff`, `adw_tokens`, `adw_pack`, `adw_inspect` (~4 KB schema vs 23.6 KB / 39 tools in v0.3).
- **Cross-harness skill unification:** Single canonical `~/.claude/skills/design-workbench/SKILL.md` synced to `~/.agents/skills/design-workbench` (0 lint issues), with `ui-ux-polish` and `visual-qa-loop` routing routine checks to `adw`.

**Verification (9 Dec 2026):**
- Independent hostile line-by-line code review by **Claude Opus 5.5** (15 P1s + all P2s fixed and covered by regression tests).
- **`npm test`: 60/60 passing** (`49` legacy + `11` v1.0/hostile/concurrency tests in 19.6s).
- **Live real-world OrigamiTools benchmark (on `/tmp` copy):** 10/10 legacy frames migrated cleanly (recovering missing `v2-06-workflows/r2/meta.json`); all 10 frames × 4 checks (40 browser checks) in `1.38s` (`117 B` pass output); warm single-frame 4-check pass in **`168–173 ms`**; 8 WebKit checks in **`754 ms`**; 4-option offline `adw pack` (`16` PNGs) verified live in Microsoft Edge over `file://`.

## Activity label guidance

The Workbench skill, CLI help, and MCP tool schema now show how to describe the current task, renew its activity, update the label at a milestone, and finish. Calls that omit a label use the existing fallback or retain the active label during renewal.

## December 4, 2026 · Review workflow update

This update includes the annotation overlay fix and the revised Soft wash study (`3f84bbb`), the compact toolbar, looping and component highlighting (`b19cb53`), and editable comment threads (`c1d1c7d`). The README screenshots come from the bundled Workbench Library with sample feedback. The README also explains when to start and stop the local viewer.

## December 4, 2026 · Comment review

The toolbar count opens a dedicated Comments view. Numbered pins select their matching thread, even when the same revision moves to the other side of a comparison. An open thread has **Edit**, **Delete**, and expandable anchor details. Edits preserve the anchor and replies. Deletion confirms first and removes the pin and thread from review. Comment versions guard concurrent changes.

Verified the count, pin selection, editing, delete confirmation, and collapsed panel recovery in Chromium and WebKit, including phone widths of 320 and 390 pixels. The suite covers stale competing updates and exercises both comment operations via MCP.

## December 4, 2026 · Focused review controls

The focused preview puts revision, playback, viewport, and review actions in one compact desktop toolbar. **Size & zoom** contains device dimensions, zoom, and the loop interval. Loop is opt-in and restarts the whole preview, using a five-second default. Desktop comparison loops both revisions, and phone comparison loops the visible side. Interacting with the design or starting feedback stops looping.

Pick outlines the exact stable component under the pointer or keyboard cursor, including components defined by HTML markers. The local motion study exercised the toolbar, loop, and picker on Chromium and WebKit, including 320 and 390 CSS pixel touch layouts.

## December 4, 2026 · Annotation visibility and editing indicators

The annotation and component picker overlays retain their translucent tint on pointer hover. The Light Table test now checks the hover state before placing and posting a comment. All 43 tests passed, and Chromium and WebKit exercised mouse placement, component picking, and phone touch placement on the local motion study.

Editing indicators `r4` compares the shipped pencil label with an underline sweep, a drawn pencil, and a revision glint. All four use Soft wash. The draft passed the desktop and phone replay cases, and the saved revision ran in both browsers. [Open the motion study](examples.md)

## December 4, 2026 · Motion review

Motion review landed in `7781297`, `99c5676`, and `ea990b4`. The canvas and focused viewer can replay a screen. Desktop comparisons replay either side or both, and phone comparisons replay the visible side. Focused replay restarts the current page within the displayed revision. Active canvas screens keep Soft wash and show the agent and task beside the title. The [README](../README.md#review-animation) covers the control and the animation study.

All 43 tests passed locally in Chromium. The new cases exercise CSS and JavaScript playback, rapid replay on a nested route, replay in locked comparisons, route-scoped feedback pins, canvas camera and editing labels, and reduced motion on phones. A separate browser run checked focused and comparison toolbar layout from 761 to 1440 CSS pixels, including desktop with both panels, plus phone replay at 390 pixels.

## 0.3.0 · Light Table and replay

The desktop workspace uses the accepted Light Table layout with a page tree, spatial canvas and contextual inspector. Review links and the core annotation flow adapt to phones. Agents can replay named interaction cases against a saved revision or working bundle. Each case returns screenshots, layout findings, errors and failed requests. See the [README](../README.md) for setup and a working recipe.

Release verification covers Chromium desktop and narrow-screen viewer paths, keyboard-only review, local concurrent writers, CLI and stdio MCP, a stopped replay case, and screenshot output isolation. [Design skill research](design-skill-research.md).


## Workbench interface studies · December 4, 2026

Local commit `a39e832` adds `examples/workbench-designs` with 15 interactive proposals and two frozen experimental designs. Run `npm run start:designs` to review. Chromium checked 17 frames at four widths and all 25 platform tests passed. The two model reviewers split on mobile preference in a one-task comparison. The standalone design had stronger visual proof on desktop. These are design studies pending human review. [Coverage, method and results](../design/workbench/assessment.md)

## 0.2.0 · Collaborative canvas

The default local document is the Workbench Library. It contains four interactive artboards across Foundations and Patterns. Agents use named component operations, base-aware bundle saves, status, an attributable revision and placement log, and focused review links. Reviewers arrange whole screens, pick component references and annotate the exact revision they see. Presence is ephemeral and expires.

The concurrency checks exercise simultaneous independent processes, same-component conflicts, disjoint changes, and killing a writer during staging. Chromium scenarios exercise keyboard navigation, mobile framing, cut/copy/paste, comparison history, live component arrival and feedback during a concurrent publish. Platform decisions and the scope of the simulated persona checks are recorded in [canvas research](canvas-research.md).

## 0.1.0 · First pilot

December 4, 2026. The first local build pairs Design Workbench with Free Browser Tools. Open the canvas via `npm start`. The project skill, CLI and stdio MCP expose the same file-backed workflow.

The example document has two pages, six promoted frames and one scratchpad. Each of the six design frames retains the initial draft and a revised version with PDF/video size checks and updated navigation. Target first, File first and Compare first are alternatives under review. The site name is provisional.

Seven automated tests cover concurrent revision saves, conflicting scratchpad promotions, comment/reply storage, pinning, asset serving, CLI checkout, SDK MCP capture, and interactive journeys through the canvas. A separate Chromium sweep opened all seven frames at 320, 390 and 1440 CSS pixels and found no page-level horizontal overflow or page errors. PDF and video examples check the file size locally. The image flow can transform and download a real file.

The first build uses short-lived browser capture and an on-demand local viewer. Annotation metadata includes revision, normalized coordinates, viewport and, when available, the route, scroll position and element selector. Arbitrary in-memory app state such as an already-selected local file must be reproduced by the agent. Verification used Chromium on macOS.

## Competing directions · December 4, 2026

The separate `examples/workbench-directions` document presents Studio, Proof, and Console for every one of the 15 screen and component-system studies. It includes a 90-image comparison guide and an interactive per-part catalogue. The production inventory covers 71 source families; the catalogue contains 99 named specimens with 294 selectable states. The published designs passed 180 screen renders and 2,646 catalogue state/direction/viewport checks. The embedded guide provides copyable top-level review links, and narrow layouts default to phone previews. [Start and review](../README.md#compare-three-designs-for-every-screen-and-interface-part).
