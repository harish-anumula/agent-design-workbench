# Reviewing a design in use

## Design the task

Choose the scene that proves the brief. Name the person, what brought them there, what must be understood at a glance and what should happen next. Use real copy and plausible data. For each alternative, vary one meaningful choice in the workflow and let the visual language follow. A viewer, a reviewer and a long-session operator have different attention budgets.

Read the document's DESIGN.md, then inspect existing tokens, components and approved revisions. Reuse the product's controls, language and visual conventions. Establish the hierarchy with type size, weight, spacing and alignment. Check that the primary action is recognizable with images disabled and on a small screen. Use a visible, reversible transition when opening a focused task should preserve the surrounding workspace.

## Make a state list before capturing

- **Ordinary use.** Start from the real entry, carry it to a decision or receipt, and name the result. Measure which actions are required and which are optional.
- **Stress use.** Pick realistic high-impact variation. When needed, add a fixture or recipe that switches a specimen between normal, worst-case, and empty data. Keep the fixture separate from the product workflow. Long or empty names, wrapping translations, empty pages, invalid input, loading, no data and a failed request are good fixtures when the product supports them.
- **Input changes.** Exercise pointer and keyboard on the same task. Check focus starts in the right place, progress and errors are perceivable, Escape can back out where supported, and focus returns to a meaningful control. Check touch-sized targets and document motion preferences. A calm static status is enough when an animation adds no information.
- **Races.** During edits or feedback, publish a new revision and check that focus, text being typed and deliberate revision locks stay put. Verify which state is restored on return.
- **Local evidence.** Capture both the whole scene and the important component. Read browser errors and failed assets. Compare equal content and viewport, and watch for a visually broken click target even when scroll metrics pass.

## Finish a review

Start with the human task and compare two settled renders before reading their author or rationale. For a shared token or control, inspect a second consumer and look for states lost in the diff, such as focus indication, accessible names and reduced-motion behavior. Mark newly introduced issues distinctly from pre-existing ones. Describe the concrete difference you see. Distinguish a browser-observed defect, a visual judgement, and an untested state. Send a link to the exact revision or pair, plus the component and question if there is one. Put stable task choices in DESIGN.md. Save notes about discarded directions with the scratchpad or the revision that demonstrates the tradeoff.
