# Design guidance sources

The Workbench skill combines design framing, browser verification and revision review. The release research downloaded 28 relevant skill files plus selected references from 11 upstream projects. This is a snapshot of popular web design and interface-review skills and adjacent specialist work, using GitHub and Skills.sh as discovery. The Workbench ships original guidance in its own [skill](../.agents/skills/design-workbench/SKILL.md) and [review checklist](../.agents/skills/design-workbench/references/design-review.md).

| Source examined | What it contributed to the review workflow |
| --- | --- |
| [Anthropic frontend-design and webapp-testing](https://github.com/anthropics/skills/tree/6e83444ffacecd38b93d1be8381967de84a427f6/skills) | Start from the product's actual job and content. Test what the browser renders and see what failed. |
| [Impeccable](https://github.com/pbakaus/impeccable/tree/63469aab280ac4e0829ef97f85f7a224c85569ca/.agents/skills/impeccable) | Choose depth according to the surface and batch visual checks so one focused revision addresses the evidence. |
| [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/16ee3db4d23d249c57e95f25f0517ab1d80ffd1d/.claude/skills) | Keep a shared baseline with deliberate per-page exceptions. Look up the particular usability outcome at risk. |
| [Vercel Web Interface Guidelines](https://github.com/vercel-labs/agent-skills/tree/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/web-design-guidelines) | Inspect keyboard focus, field relationships, wording, motion and interaction feedback. Report the affected location. |
| [Taste Skill](https://github.com/Leonxlnx/taste-skill/tree/952435f63acece7d2fcb4b4d3c1786c1c43603e0/skills/taste-skill) | Ground composition and visual evidence in the material of the project. Compare genuinely different structures. |
| [Emil Kowalski’s design and motion skills](https://github.com/emilkowalski/skills/tree/f2a50de0df80919bea4a498af1c7d2b38bce5ebf/skills) | Design focus transitions and interruption around the task. Stress the surface with realistic edge data. |
| [Jakub Krehel’s interface skills](https://github.com/jakubkrehel/skills/tree/672ae44ace6aaed65b86cbb1e2fd6fbea0e79578/skills) | Review related states together so the same control still works when selected, disabled or waiting. |
| [Shadcn skill](https://github.com/shadcn-ui/ui/tree/9c96bbc1bbcc076aa14f7cf55af1da479220f8bf/skills/shadcn) | Respect the application's existing primitives and check the implementation of accessible component composition. |
| [UI Skills](https://github.com/ibelick/skills/tree/aa3806d9817883d1c9d7a0a31d14d22d2da06571/skills) | Use a component canvas to isolate behavior. Read only the accessibility or motion guidance that bears on the state under review. |
| [Interface Design](https://github.com/dammyjay93/interface-design/tree/2f9be3206855bcb2d1d0af262c8bae25cba6658d/.claude/skills/interface-design) | Keep durable design decisions in a per-project source so agents preserve conventions across revisions. |
| [Frontend UI Engineering](https://github.com/addyosmani/agent-skills/tree/57d90c8b288b6d87787e6451f24af6e095ef4488/skills/frontend-ui-engineering) | Connect responsive, accessibility and UI state decisions to the project's own verification tools. |

Neon supplied a separate read-only critique. Its strongest additions were stress data fixtures, reviewing neighboring consumers after a token change, and pairing settled multi-viewport screenshots with a keyboard check. The review checklist captures those ideas.

The useful common pattern is to name a user action and its observable result. In a Workbench review that might be opening a phone-width comparison, identifying the changed control, leaving feedback, and returning to the same canvas selection. A separate capture of the error path makes navigation and focus regressions reproducible. A visual judgement and a passed geometry check still represent different kinds of evidence.
