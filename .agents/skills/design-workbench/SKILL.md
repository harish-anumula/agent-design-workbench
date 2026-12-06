---
name: design-workbench
description: Design and review local HTML interfaces with a human or another agent. Use for exploring alternatives in scratchpads, structuring multi-page design documents, saving revisions, comparing rendered designs, and responding to pinned visual feedback.
---

# Design workbench

Use the project’s installed workbench CLI or its matching MCP tools. In this repo the command is `node bin/workbench.mjs`; `--doc` names a directory containing a single design document. A fresh document starts with `init --title`. For exact arguments, run `OP --help` or inspect the MCP tool schema. The same guide is available through the `guide` operation. The human can work entirely in their preferred chat and the review canvas.

## Start with the design decision

Read the brief, existing tokens and real components. Say what job a visitor is doing and what they should notice or do first. When exploring alternatives, vary a consequential decision (starting from a target, an input, or a result). Changing color on the same layout gives the reviewer little to choose between.

Use the [design review checklist](references/design-review.md) for an interface or component pass that needs more than a single render. Start from the human task and record outcomes separately from visual judgments.

Run `list` to find pages, scratchpads, revisions and comments. Before changing an existing design, use `inspect` for files and hashes or `checkout` into a new directory. Edit that working copy. Keep dependencies local in the saved bundle. For framework work, build the relevant route with its own project tooling and stage its browser-ready output with relative asset URLs. Each snapshot needs an index.html. Use the existing agent’s ordinary editing tools for source.

## Explore in scratchpads

1. Create a frame with a stable ID and `scratch: true`. Save the first runnable draft and name the revision for the design change.
2. Design around real content early. Use logical padding and margins, group related controls by proximity, align text baselines and let labels wrap before they collide. Use type weight, whitespace, order and contrast to make the primary action apparent. Follow the project’s conventions and preserve deliberate exceptions.
3. Check meaningful states, including no input, progress, success and errors. Use real filenames, long labels, narrow and wide viewports, keyboard focus and RTL where relevant. Never infer that a state is correct from its default screenshot.
4. Use `capture` for a viewport or selector. Open the resulting image. First inspect the whole screen for hierarchy, then look closely at the failing component and its context. Treat numeric findings as leads. Confirm visually and by exercising the interaction. Choose a concrete correction, save a new revision, and replay the same case.
5. Compare alternatives with the same state, dimensions and content. Explain which better serves the brief and what it costs. A fresh critic can compare the rendered candidates blind when taste matters. For post-click states, use `replay` to drive named desktop and phone cases from one recipe. Review each case’s `ok`, `clean`, `findings`, screenshot and failed step. Save a short recipe for recurring journeys. Decide using the available evidence. Ask the human if an unresolved preference would change the result.
6. Use `promote` to place a scratchpad on a page when useful. Its ID, revisions and feedback travel with it. Keep unselected experiments as scratchpads when they still explain a decision.

## Maintain a Brand & Design System Bible frame (Design-System-First)

For multi-screen products, keep one dedicated frame on the main page (e.g. `components` or `design-system`) as the single source of truth covering `00 Brand & Logo`, `01 Colors` (stepped tonal cards, Light/Dark tokens, contrast), `02 Typography & RTL`, `03 Component State Matrix` (rest/hover/active/focus/disabled/error), `04 Iconography & Art`, and `05 Grids & Spacing`. When adding or changing a color, font, icon, illustration, or shared component, update and verify the Design System Bible frame **first**, publish shared CSS/SVG tokens via `shared-save` (`/preview/_shared/sN/`, pinning concrete `sN` revisions in published frames so pinned comparisons remain immutable), prune superseded explorations cleanly with `archive-frame` / `delete-frame` / `delete-page`, and verify the whole page in one pass with `audit --page <id>`.

## Review with a human

Start `serve` for the visual workspace. Send a link to a specific frame or comparison when available. Comparisons stay ephemeral until explicitly pinned. A pin points to concrete revisions. When a person asks you to read comments, use `comments`, open the original revision at the recorded viewport, and inspect the relevant side of the comparison. If interaction or scroll state matters, read its recorded path and location; reproduce any transient inputs separately. For a shared control, check where it is used before deciding how broadly to apply the change. Reply with the resulting revision and the evidence that addresses the feedback.

## Working alongside other agents

Choose a recognizable identity for the task. CLI sessions can set `WORKBENCH_AGENT` or pass `--agent`; MCP uses the client session identity unless overridden. Run `status` to see frame heads and active writers. Use `status --frame ID`, or `status --sourceDir DIR` in a checkout, to see which revisions intervened and which local files changed. `log --frame ID --since rN` shows who touched which files and named components. Older imported records can have unknown authors.

Each writer edits its own checkout. Checkout records the concrete base and returns the current head and active writers. New design areas can be authored as sibling, unique HTML regions:

```html
<!-- wb:component toolbar --><header>…</header><!-- /wb:component -->
```

Use `components` to get their IDs. With `begin`, give the frame, your agent name, and a short task label that names the action and what the reviewer can see. Renew with `heartbeat` before the activity expires. Supply a new label when the task changes. Use `finish` when work ends.

For example, in Workbench Library, use the token returned by `begin` in place of `TOKEN`:

```sh
node bin/workbench.mjs begin --doc examples/workbench-library --frame annotation-composer --agent "Layout agent" --label "Tuning feedback spacing"
node bin/workbench.mjs heartbeat --doc examples/workbench-library --frame annotation-composer --token TOKEN
node bin/workbench.mjs heartbeat --doc examples/workbench-library --frame annotation-composer --token TOKEN --label "Checking phone layout"
node bin/workbench.mjs finish --doc examples/workbench-library --frame annotation-composer --token TOKEN
```

Presence expires after renewal stops. Saved revisions appear as they are published.

To show progress, publish a meaningful component at a time with `component` and its starting `baseRevision`; use `create: true` to append a new region. The open live view shows completed milestones as they arrive. A normal save automatically reads the checkout’s base. A full source bundle prepared outside a checkout must identify its base when updating an existing frame.

Read the merged-over changes returned by a stale but compatible write. After a merge, check out the resulting revision before continuing work on the full bundle. On an overlap, read the reported head and intervening authors, inspect the component at that revision, then reconcile intent. Supplying the latest revision blindly defeats the overlap check. A reviewer’s copied component ID includes the context needed to locate the design. Legacy unmarked HTML supports file-level conflict detection.

For a human handoff, use `review --frame FRAME --since BASE` or `review --ref 'FRAME/index.html#COMPONENT'`. Send the resulting path on the local viewer URL with a sentence explaining the choice or question. The link pins its endpoints and focuses a single changed component when the evidence identifies one. A routine successful agent edit can finish without asking a person to inspect it.
