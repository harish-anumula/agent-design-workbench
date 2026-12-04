# Agent connectivity

The audit was run independently by Claude Opus 5.5 via Claude Code and Gemini 4 Neon High via agy. They examined the same local CLI, MCP, render, revision and authoring paths.

## Where agents lose time

The CLI and MCP expose the same Workbench operations. MCP capture can return the PNG inline, while CLI capture returns a path. A capture opens Chromium for one saved revision, one viewport and one URL state. Checking a post-click or keyboard state needs a separate Playwright script. The component command enumerates named regions in one file. Inspection and comparison report paths and hashes, so getting the actual fragment and finding its other uses still takes source reads.

## What each model proposed

| Priority | Opus 5.5 | Neon High |
| --- | --- | --- |
| 1 | Capture from a scratch directory, batch screen sizes and states, and return a contact sheet with JavaScript errors and failed requests. | Use one browser for multiple named cases. Exercise clicks, inputs, focus and keyboard actions, and return screenshots and runtime failures together. Allow a preview file other than index.html. |
| 2 | Make `review` package an exact working link, before/after images, a focused question and the checks that ran. | Add component lookup and fragment reads across frames. Include the relevant base and head fragments and their authors when concurrent edits conflict. |
| 3 | Add a project-wide component lookup with locations and optional thumbnail evidence. | Return a review bundle with the focused target, other changed components, open comments and evidence from checks. |

## First experiment

Start with a replayable capture command that can render a draft directory at 390 and 1440 pixels, follow a short interaction sequence, and report console and request errors. Use one session for the whole batch. Preserve the agent's draft until it chooses to save an authoring revision. Check three named paths in the same run: open the comparison, fail an invalid choice, and successfully submit feedback. Seed one JavaScript error to test detection. Measure elapsed time and compare call count against the separate Workbench captures and Playwright scripts used for these designs. The latency figures suggested by the models are proposed targets.

A second slice is component reading by copied reference, with direct source and cross-frame uses. That lets an agent act on feedback with less navigation. A review packet should describe visible changes in words and point to the exact revision. A visual diff by itself cannot judge whether the change improves the design.
