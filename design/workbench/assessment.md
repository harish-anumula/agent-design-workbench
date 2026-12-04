# Can Design Workbench design itself?

**Verdict.** The workbench is useful for producing, reviewing, and repairing a coherent interface system. It records which revision a reviewer saw and lets an agent revisit the same viewport or component. The result still depends on the author’s choices and an independent inspection of the rendered design. In a small blinded comparison, the workbench-assisted design won on mobile brevity and lost on the accuracy of its visual explanation.

Open [the design document](http://127.0.0.1:46186/) after running `npm run start:designs`. Start with [the focused review handoff](http://127.0.0.1:46186/?left=review-brief&lr=r5&w=390&h=844) and [the component library](http://127.0.0.1:46186/?page=04-system). The workbench around each proposal is the real application. Interactions inside the proposal are local prototypes.

## Scope and method

We inventoried the user-facing routes, overlays, controls and states in `public/app.js`, `public/board.js` and the actual application shell. Three authoring agents and the lead used the workbench skill and CLI. The 15 primary studies started in scratchpads, received labelled revisions and were promoted into four pages. They share the exact [system stylesheet](system.css). It defines typography, spacing, semantic colors, focus and motion, buttons, fields, toolbars, grid surfaces, and the product mark. Named HTML regions give agents addressable targets. The 109 named region occurrences include shared shell elements repeated in multiple frames.

| Page | Designs and interaction coverage |
| --- | --- |
| **Workspace** | Spatial canvas, frame index, scratchpads and empty page. Includes the document masthead, page tree and mobile switcher, previews, search/locate, selection, pan, fit, zoom, screen actions, clipboard placement, agent activity and promotion. |
| **Design review** | Single-screen live/history inspection, temporary and pinned revision comparison, and a focused handoff for an occasional reviewer. Includes revision and viewport selectors, custom dimensions, zoom, revision switcher, component context, feedback entry and pinned views. |
| **Feedback & dialogs** | Point placement and composer, thread inspector with an agent reply, component reference picker, comparison setup, and workspace recovery. Includes keyboard placement, validation, copying a scoped ID, an unmarked target, notices, pin/retry, document loading/error, empty pages and a frame awaiting its first revision. |
| **Component library** | Live type and density specimen, semantic color/token swatches, segmented buttons, number/text fields, select, slider, checkbox, zoom stepper, disabled and invalid controls, dialog, activity, publication, conflict and disconnected states. |

The review handoff uses one decision as its organizing principle: whether labelling a previously ambiguous primary action makes the design clearer. The full workspace and paired comparison remain available for a person who wants more context. The strongest part of the feedback design is its connection between a point on a specific revision and the corresponding note.

## What dogfooding uncovered

- **Small-screen proof matters.** Desktop captures looked plausible while gallery actions clipped and a mobile comparison spent the first screen showing typography instead of the changed action. Reviewers found these by inspecting the image at reading size. Responsive bounds alone missed the semantic problem. Revision 5 opens the phone comparison on the changed toolbar with before/after switching beside it; the full specimen remains one action away. [Inspect this revision](http://127.0.0.1:46186/?left=review-pair&lr=r5&w=360&h=800).
- **A picture cannot exercise a control.** Screenshots of dialogs looked correct while a native form submission failed inside the sandbox. A later CSS-focused revision of the type specimen also rendered a convincing shell with broken JavaScript. Running the interactions and checking console errors exposed both.
- **Tokens alone did not deliver a consistent identity.** Four different product marks appeared in the first pass. We extracted one shared mark, updated the bundles, and checked their latest CSS byte for byte. The current storage model requires each author to copy a new shared asset into each new revision. The screen-level prototypes also implement some interactions separately.
- **The tool’s strongest contribution was a reproducible correction.** A reviewer could identify the failed viewport and frame, compare old and new revisions, and ask the author to rerender that case. A clean geometry report alone said little about which choice was more useful.

## One blinded comparison

Two fresh Neon sessions received the same schedule-card review brief, stylesheet, 360/1360 px targets and 260-second tool timeout. One used its ordinary HTML/browser workflow. The other was given the workbench skill, CLI, revision storage and screenshot workflow. Both produced revised HTML before the timeout. Both runs reached the time cap during final verification. The final artifacts were independently rendered and tested. Actual model tokens and tool calls differed. This is one exploratory comparison, with no statistical claim.

The files were randomly labelled A and B. A separate Neon session and a Codex reviewer saw the four screenshots without the source or method labels. [Compare the frozen artifacts](http://127.0.0.1:46186/?left=trial-a&lr=r1&right=trial-b&rr=r1&w=360&h=820).

- **A used Workbench.** Its 360 px page measured **1,064 px** high. The three-way switcher fit on one line and both cards appeared earlier. The copy claimed the overlap pill moved to row one, but it wrapped to a second line at phone width.
- **B used standalone HTML.** Its phone page measured **1,576 px** high. The revised card more clearly showed the alignment change, but added an older revision, repeated the rationale and put the optional note farther down the page.
- **Visual judgments.** Codex preferred A on phone and B on desktop. Neon preferred B overall and identified mobile brevity as A’s advantage. Neither reviewer judged the pair exceptional.
- **Interaction result.** Inside the workbench preview, Ctrl+Enter posted the test note in A. It left the note unsubmitted in B. Both experimental outputs introduced an approval step even though the brief asked for optional feedback. The frozen trial revisions preserve these findings. The primary focused-handoff proposal offers before/after and feedback directly.

## How to rerun

`npm run check:designs` loads the document through the workbench API and serves its immutable revision files. Chromium opens every latest frame at 320, 390, 768 and 1440 px. The check records runtime errors, horizontal overflow, component-region counts and shared stylesheet drift. It also exercises the library controls at three widths and reports the two experimental designs’ keyboard-submission outcomes. Use `npm run check:designs -- --captures` to save phone and desktop PNGs. Coverage here is across screen and component families; this is not an exhaustive audit of every possible state combination or an accessibility certification.

**Highest-value follow-up.** Put reusable interaction-state recipes and JavaScript errors into the existing capture workflow. That would let a future agent reproduce “open the invalid comparison dialog at phone width” with one command and distinguish a real working control from a plausible screenshot. The next test of taste is an uncoached human review of one handoff.
