# Design Workbench, reimagined twice

Two interactive workspace proposals built independently with the same fixture, Workbench skill, CLI and browser tools. The human-facing workspace is the default entry. Each design also accepts a focused link from chat.

| Proposal | Human workspace | Focused phone review |
| --- | --- | --- |
| Opus 5.5 via Claude Code | [Workspace](http://127.0.0.1:46188/preview/opus/r3/index.html) | [r3 to r4 handoff](http://127.0.0.1:46188/preview/opus/r3/index.html#/review/selection-toolbar/r3..r4) |
| Gemini 4 Neon High via agy | [Workspace](http://127.0.0.1:46188/preview/neon/r4/index.html) | [r3 to r4 handoff](http://127.0.0.1:46188/preview/neon/r4/index.html?review=selection-toolbar:r3..r4) |

[Compare their workspaces in Workbench](http://127.0.0.1:46188/?left=opus&lr=r3&right=neon&rr=r4&w=1440&h=900&pin=desktop-workspace). Select Patterns and Selection toolbar in Opus to see the same active task as Neon. The outer Workbench stores each author's immutable revisions and can take real annotations. The inner prototypes use fictitious activity, revisions and feedback with session-local state.

## Their different choices

- **Opus** keeps a persistent document tree beside its spatial canvas. A selected screen gets an action bar, and its inspector groups the reason for a revision, component reference, history and notes. This is easy to orient in on desktop. On phone, fitting more of the board makes parts of the artboards hard to read until one is opened.
- **Neon** uses a slimmer top page switcher, a prominent selected artboard and a contextual inspector. Its phone dock opens close to the thumb with a large single artboard and one-tap next/previous. Desktop shows some of the same actions in both the floating toolbar and the inspector. The full revision cards take more vertical room.

I prefer Opus's page tree and calmer desktop hierarchy, and Neon’s mobile framing and screen-to-screen navigation. Both favour keeping the camera stable through a focused comparison and giving people an explicit way to return to the original canvas.

## Verification

The prototypes were created by the specified models and imported into this document through Workbench without changing their source bytes. The authors used Workbench captures, then revised each design. The final Opus snapshot passed 27 scripted assertions over three personas. Neon passed its three Playwright persona scenarios (phone reviewer, keyboard maintainer and visual collaborator). I reran the scripts, posted one test note in each real Workbench iframe, and separately rendered both workspaces at 320, 390, 768 and 1440 pixels, and the equivalent selected and handoff states at phone and desktop widths. Those renders showed no page-level overflow or initial JavaScript errors. These tests represent model-driven browser exercises. They leave physical-device gesture quality and independent human preference open.

To reopen the viewer, run from the repository root:

```sh
node bin/workbench.mjs serve --doc examples/workbench-model-designs --port 46188
```

See [the two-model agent connectivity audit](AGENT-CONNECTIVITY.md) [Opus’s author report](OPUS.md), and [Neon’s author report](NEON.md).
