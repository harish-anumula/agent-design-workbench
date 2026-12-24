# Decisions behind the workbench canvas

December 4, 2026. The product assumption for late 2027 is that people delegate most design work to agents. An occasional reviewer should be able to open the relevant change, understand it, give feedback and leave. This is a design premise.

| Evidence | Workbench decision |
| --- | --- |
| A designer described a paste landing in an unexpected part of a canvas. Selecting the intended destination resolved their case. Another designer had trouble finding a selected object. These are two firsthand accounts. [Paste discussion](https://www.reddit.com/r/FigmaDesign/comments/16zmfgi/) · [Finding a selected object](https://www.reddit.com/r/FigmaDesign/comments/1entuop/) | Paste on the current page, retain selection, provide Fit and Locate, and defer cut until paste succeeds. |
| Photoshop treats artboards as independent units people can move and duplicate. Penpot separates named pages, spatial boards and focused views. [Photoshop artboards](https://helpx.adobe.com/photoshop/desktop/create-manage-layers/get-started-layers/use-artboards-to-lay-out-designs.html) · [Penpot workspace](https://help.penpot.app/user-guide/designing/workspace-basics/) | Make the whole screen the human manipulation unit. Keep the HTML component available to agents through a stable ID. |
| Figma documents explicit follow and zoom controls. Apple recommends continuous local feedback during dragging and guidance when work stalls. [Figma follow](https://help.figma.com/hc/en-us/articles/360040322673-Present-to-collaborators-using-spotlight) · [Figma zoom](https://help.figma.com/hc/en-us/articles/360041065034-Adjust-your-zoom-and-view-options) · [Apple drag and drop](https://developer.apple.com/design/human-interface-guidelines/drag-and-drop) · [Apple progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators?changes=_6) | Keep the reviewer’s camera steady, put activity on the relevant artboard and expire abandoned activity. Preserve the exact revision during feedback. Respect reduced motion. |
| Figma’s engineering account describes choosing collaboration semantics that fit design objects. [Multiplayer design](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/) | Separate presence, spatial placement and design revisions. Atomic local publication picks the current head. Use the author’s base to distinguish compatible work from a conflicting intent. |

## What we learned by using it

An independent model reviewer examined platform guidance and proposed three hypothetical users. We exercised related tasks in Chromium. These are simulated persona checks.

- **Occasional reviewer.** Start a comment, let another writer publish, finish commenting. An early version switched to the new head and hid the comment. The viewer now keeps the commented revision in view.
- **Keyboard and trackpad reviewer.** Pan away, recover a screen, copy it onto a second page, and inspect a component. The board has Fit and Locate, keyboard placement, and an explicit screen selection. The component picker can copy a reference into chat.
- **Second agent.** Check out a frame, let another writer edit it, then check status before saving. Status shows active writers, local changes and intervening revisions. The log attributes the changes to their actual author, including the files and component regions affected.

## What to test next

Give an agent a real design task, then ask a person unfamiliar with the document to review just its handoff link. Observe whether they can explain the change and leave feedback without searching the board. Until that is measured, the browser tests demonstrate working interactions, while human review effort and visual preference remain open questions.
