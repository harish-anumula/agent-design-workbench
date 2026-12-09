# Design Workbench

## December 9, 2026 · v1.1.0 Agent Power Upgrades (Contact Sheets, Live Apps, `--changed`, `--mask`/`--freeze`, `file:line`, `--a11y`)

Shipped all 6 high-leverage agent upgrades on top of pure `adw` v1.0.0, plan-critiqued AND implementation-reviewed by **Claude Opus 5.5** (all 16 P0/P1/P2 findings fixed):

1. **`adw shot` (`src/sheet.mjs`, wired inside `src/check.mjs` + `adw_shot` MCP):** Renders one proportional labelled contact-sheet PNG/JPEG per `(target, engine)` inside the already-warm daemon browser (Desktop+Phone side-by-side, Light/Dark rows, PASS/FAIL pills, error footer, row-height budgeting + truncation flag, auto-cleans raw shots on pass, `.jpg` auto-format inference).
2. **Managed live-app runner (`src/app-runner.mjs`, `adw check/shot/pack app`):** Allocates a free loopback `{port}`, warms routes sequentially, kills the detached process group cleanly on exit/SIGINT/SIGTERM/SIGHUP, uses per-run pidfiles (`app-<ownerPid>.pid`) with `ownerPid` + `lstart` verification (zero unrelated-PID kill risk), throws `PORT_BUSY` on occupied fixed ports unless `--reuse`, and deduplicates route IDs cleanly.
3. **Git-scoped `--changed` (`src/git-changed.mjs`):** `git status --porcelain=v1 -z -uall` + merge-base `--base` (rejects `-` prefix, resolves commit SHA via `--verify --end-of-options`, ends with `--`), narrows frame mode to workspace pathspec + global allowlist (`shared/`, `adw.json`, tokens, `assets/`), drops deleted frames, fails open with warning on git error, returns `skipped: "no-changes"` cleanly.
4. **Stable live `odiff` diffs (`--mask`, `--freeze`, `--freeze-time`):** Playwright native `context.clock.install({ time })` + `timezoneId: 'UTC'` + `locale: 'en-US'` + Mulberry32 `Math.random` + `animations: 'disabled'` + `caret: 'hide'` + CSP-safe `adoptedStyleSheets` transition freeze + validated `--mask` locators (applied on `--diff` shots & snapshots, taken BEFORE axe/`--states` so state never leaks into baselines, allowing all loopback origins on live apps).
5. **Source-mapped findings (`src/source-map.mjs`):** Unambiguous `file:line` matching ONLY the final compound of CSS selectors (with macOS `realpath` normalization) + DOM `data-astro-source-*` + actionable 1-line `hint` per issue type.
6. **CSP-safe `--a11y` via `axe-core@4.14.1` (`src/a11y.mjs`):** Evaluates local `axe.min.js` directly via CDP `page.evaluate(src)` (zero CSP errors, no `bypassCSP`), runs WCAG 2.0/2.1/2.2 A+AA once per `(target, engine, viewport)` on first theme, disables redundant `color-contrast` when adw contrast is active, groups violations by rule (`count` + up to 3 selectors).

**Verification (9 Dec 2026):**
- **`npm test`: 16/16 passing in 7.16s** (`test/adw.test.mjs`, covering all 6 new features + strict-CSP `script-src 'none'; style-src 'self'`, hostile `--base --output=...`, pidfile/PORT_BUSY/`--reuse`/missing cwd, masked live diffs, leaf source-mapping, contact sheets, and MCP 8-tool parity).
- **Live manual & visual pixel verification on migrated OrigamiTools:** Ran `adw shot v2-01-home` (`1.31s`, 4/4 PASS) and `adw shot v2-03-pdf-studio --a11y` (`1.24s`, caught real `label-content-name-mismatch`, `nested-interactive`, and contrast bugs with exact `index.html:45/81/88/128/170/192` lines + hints), visually inspected BOTH rendered 1680px contact-sheet PNGs via `read_file`, and confirmed `adw check --changed` returns `skipped: "no-changes"` on a clean git tree.

## December 9, 2026 · v1.0.0 Pure `adw` Agent-First Visual Engine

Shipped pure **`adw` v1.0.0** (`bin/adw.mjs`, globally installed at `~/.local/bin/adw`) and stripped all legacy v0.3 `workbench` canvas/revision/migration code after migrating all local workspaces (`origamitools/design-workbench`: 10/10 frames, `learning-html/design`: 6/6 frames + shared `s3`):

- **Working-tree storage (`src/store.mjs`):** Plain `frames/<id>/` + `shared/` + `baselines/` + `adw.json` (git holds history, agents edit files directly). Upward `adw.json` discovery (including path targets), tolerant per-frame reads (`errors[]`), unique target IDs (relative paths + query-string URLs), `adw new` (never wipes `index.html` on `--force`), and `adw rm <id>` (cleans frame dir + matching `baselines/<id>--*.png`).
- **Warm persistent browser daemon (`src/daemon.mjs`):** Per-user `0700` Unix socket isolated per checkout, `O_EXCL` spawn lockfile, cached launch Promises, code-hash auto-restart on `src/*.mjs` edits, graceful in-flight drain, and automatic in-process fallback only on socket connection errors.
- **Unified parallel `adw check` (`src/check.mjs`, `dom-checks.mjs`, `contrast.mjs`, `tokens.mjs`, `diff.mjs`):** Accepts working-tree frames, local HTML files, or live localhost URLs (HMR WebSockets auto-ignored). Runs 1 hardened static server per local target (`src/static-server.mjs`), 4× parallel contexts, CSS transition freeze before theme switch, auto dark-mode switching (`data-theme="dark"`, `.dark`, `prefers-color-scheme`) + silent dark-mode unchanged detector (`--strict-dark`), gradient-aware alpha-composited WCAG AA contrast + real UA `Canvas` probing + optional `--states` hover/focus pass, W3C DTCG v2025.10 (object/alias/`oklch`) & CSS `--tokens` linter, optional `--webkit`, `--rtl`, `--wait-for`, `--settle`, `--scroll-warm`, `--steps` replay, and SIMD `odiff-bin` `--diff` / `--update-baseline`. Default `--failures-only` returns `<1 KB` on pass.
- **Progressive inspection & zero-server offline review (`adw inspect`, `src/pack.mjs`):** Paper-style `summary | tree | node | styles` ladder, plus self-contained offline `pack/<stamp>/index.html` built strictly via DOM `textContent`/`setAttribute` (zero XSS) with eager local PNG Light/Dark & Desktop/Phone switches, lightbox zoom, `--open`, and 1-click **"Copy picks for chat"**.
- **Thin 7-tool stdio MCP (`src/mcp.mjs`):** `adw_ls`, `adw_new`, `adw_check`, `adw_diff`, `adw_tokens`, `adw_pack`, `adw_inspect` (~4 KB schema).
- **Cross-harness skill unification:** Single canonical `~/.claude/skills/design-workbench/SKILL.md` synced to `~/.agents/skills/design-workbench` (`sync_skills.py`: 0 problems), with `ui-ux-polish` and `visual-qa-loop` routing routine checks to `adw`.

**Verification (9 Dec 2026):**
- Independent hostile line-by-line code review by **Claude Opus 5.5** (15 P1s + all P2s fixed and covered by regression tests).
- **`npm test`: 11/11 passing in 5.5s** (`test/adw.test.mjs`: CLI, store, `deleteFrame`, auto `data-theme`, contrast + `--states`, tokens DTCG 2025.10, `odiff` diff + layout-diff, live URL + WebKit, warm daemon concurrency, hostile static-server & pack XSS, 7-tool stdio MCP).
- **Live real-world verification:** Migrated OrigamiTools (10/10 frames, 40/40 checks in `1.74s`, warm 1-frame 4-check pass in `168–173 ms`), migrated `learning-html/design` (6/6 frames + shared `s3`, 24/24 checks in `1.14s`), ran full create → edit → `check --engines chromium,webkit --states --strict-dark --steps` (`834ms`) → `--update-baseline` (`353ms`) → `--diff` (`365ms`) → `inspect` → `pack` (`398ms`) → `rm` cycle inside OrigamiTools, and verified offline `adw pack` live in Microsoft Edge over `file://`.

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
