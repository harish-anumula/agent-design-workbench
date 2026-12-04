# Light table — report (concept r3, promoted to page `workspace`)

**Concept.** A light table that never moves under you. Pages, screens and pinned pairs live in a sidebar. One inspector follows whatever is selected. "Open screen" swaps the stage to an exact, locked revision view, and the canvas camera waits underneath until you press Esc.

**Click tradeoff.** The canvas toolbar keeps Copy and Feedback one click away. Compare is a deliberate second step: Open screen, then Compare, or one click on "Compare r3 → r4" in the inspector. Compare is never a mode the canvas drifts into. That extra click buys a locked pair, a full-width before/after and a note composer that is never covered by canvas chrome. Placing a note also takes two deliberate steps (Add note, then click the spot), so a stray tap can't create a pin.

**Persona walkthroughs** (model simulations scripted in Playwright, `checks/personas.cjs`; not human tests). 27/27 steps passed with no page errors on the final code.
- *Phone reviewer from chat, 390×844 touch.* Opens `#/review/selection-toolbar/r3..r4` and lands on r4 "After", locked, with a "From chat" chip. Taps "r3 Before" and sees the icon-only open. Taps Add note, then the toolbar, types, and posts note 2 on `#toolbar · r4`. Copies the reference. Back (‹) lands on the Patterns canvas with Selection toolbar selected.
- *Keyboard maintainer, 1440×900.* ⌘K "selection" ↵ → → ← ↵ C opens a r3→r4 compare. ⇧[ ⇧[ steps A back to r1, P pins r1↔r4, V switches to flip, Space flips, Z shows the whole screen, R copies the reference. Esc restores the exact camera and puts focus back on the frame; ? opens the shortcut sheet.
- *Visual collaborator, 1440×900 pointer.* Opens Scratch from the sidebar, drags a screen, undoes with ⌘Z, zooms with ctrl-wheel, fits the page. ⌘X cuts "Open label lengths"; on Patterns (2), ⌘V moves it there with the same ID. Toolbar Copy on Selection toolbar, then the Paste chip on Foundations, adds a copy. Opens the pinned pair from the sidebar and Back returns to Patterns.

**What failed, and what changed after using the workbench**
- r1 capture: nav screen rows reused the class `.screen`, so the screen-view styles painted a grey and yellow band over the sidebar. Renamed to `.scr-row`. The drawer's close button also showed on desktop; fixed its specificity.
- r1 phone capture: the page fit at 17% with a noisy dot grid. The dot spacing now adapts to zoom, and a phone-only screen strip makes each screen one tap away.
- State captures: in r4 the "Open screen" button inside the specimen rendered blank (`.spec button {color: inherit}` outranked `.tb-primary`). Fixed. The note composer covered the toolbar being annotated; it now sits below the component. On phone, the link view rendered an empty pane, because removing the pane header left the viewport in a 0px grid row. Fixed with a single-row grid.
- Persona run: a cut screen pasted at the viewport centre landed on top of Selection toolbar and hid it. Paste now slides right past any overlap and brings the screen into view. One ctrl-wheel notch zoomed 7×; it is now capped at about 1.5× per event.
- `wb capture --state state=review` (r2, reduced motion): the canvas's floating toolbar and zoom bar painted through the open screen view, because `backdrop-filter` elements ignored the inherited `visibility: hidden`. They are now hidden outright (r3). Its remaining "clipped control" finding is a frame on the hidden canvas; confirmed not visible.
- Workflow: the second `save` was refused with CONFLICT until I passed `--baseRevision r1`, because a plain source folder isn't a checkout.

**Checks run.** `wb capture` at 1440×900 and 390×844 for the default, `state=selected`, `state=review` and `state=link` states on r1, r2 and r3. Playwright at 1440×900 (pointer) and 390×844 (touch, isMobile) against a local copy that sends the preview's CSP sandbox header (`checks/serve.cjs`).

In the real viewer (`wb serve`, iframe `sandbox="allow-scripts allow-downloads"`):
- localStorage throws SecurityError; the app keeps state in memory, so nothing depends on it.
- Copy reference inside the iframe put `selection-toolbar@r4/index.html#toolbar` on the system clipboard, read back from the unsandboxed viewer page.
- A note posted inside the iframe and recorded its viewport (1280 × 800).
- ⌘C inside the sandbox copied the whole screen.

**Simulated, not real.** Everything inside the preview is fake and lives in page memory: the document, authors, revisions, pins, notes, the clipboard of whole screens and presence. The one agent milestone (Codex publishes r5) fires about 40 s after load, from the activity menu, or with `?publish=now`. It changes only the nav dot, the frame chip, the history row and an inline "you stay on r4" notice. The camera, the revision lock and the note draft are untouched; that was checked with a draft open.

**Gaps.** Touch pinch is implemented but was not exercised by a real two-finger gesture; Playwright only tapped. No dark mode, no RTL pass, and no screen-reader run beyond roles and labels. Notes and pins reset on reload. A pasted copy is a new frame at r1 that records which revision it came from; there is no real duplicate operation on the backend.
