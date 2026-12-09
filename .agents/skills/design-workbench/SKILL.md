---
name: design-workbench
description: "Agent-first visual design & QA engine (`adw` CLI + thin MCP): working-tree HTML frames, warm parallel desktop/phone light+dark checks, WebKit, contrast, W3C DTCG token lint, SIMD `odiff` baselines, and zero-server offline review packs."
---

# Agent Design Workbench (`adw` v1.0)

`adw` is a global CLI (`~/.local/bin/adw`) for designing and verifying web UIs — both standalone HTML frames (`frames/<id>/`) and live localhost apps (`http://127.0.0.1:...`).

**Core model:** Frames live as plain working-tree files in `frames/<id>/` + `shared/` (git holds history — edit directly with `write_file`/`edit_file`, never via checkout/save ceremony). Only human review bundles (`pack/<stamp>/`) are immutable.

## Everyday Commands (8 verbs)

```bash
adw init [dir]                        # Scaffold adw.json, frames/, shared/, baselines/
adw ls                                # 1-line-per-frame summary (<2 KB; --json for full)
adw new <id> --title "Hero"           # Create frames/<id>/index.html

# Parallel QA: frames, local HTML files, OR live localhost URLs (warm daemon, 4x parallel)
adw check [targets...]                # Default: desktop+phone × light+dark, overflow, contrast, errors (<1 KB on pass)
adw check hero --webkit               # Run WebKit / Safari engine (or --engines chromium,webkit)
adw check http://127.0.0.1:4321       # Live app URL (HMR WebSockets auto-ignored)
adw check hero --states               # Add interactive :hover and :focus-visible contrast checks
adw check hero --tokens               # Audit computed colors/fonts/vars against tokens.json or shared/tokens.css
adw check hero --update-baseline      # Save SIMD odiff reference PNGs into baselines/
adw check hero --diff                 # Fail on visual pixel regression (> --max-diff-pct 0.1)
adw check hero --steps steps.json     # Replay click/hover/fill/focus/press/waitFor/snapshot

adw inspect <target> --mode summary   # Progressive Paper-style DOM ladder: summary | tree | node | styles
adw diff base.png cur.png --out d.png # Standalone SIMD odiff pixel diff
adw tokens [targets...]               # Standalone W3C DTCG / CSS token compliance audit
adw pack [targets...]                 # Zero-server offline pack/<stamp>/index.html + "Copy picks" bar
adw migrate [dir]                     # Tolerantly migrate legacy .adw/ revisions -> working-tree frames/
adw daemon [status|start|stop]        # Manage warm background browser daemon (auto-starts; --no-daemon for in-process)
adw mcp [--doc DIR]                   # Thin 7-tool stdio MCP server (adw_ls/new/check/diff/tokens/pack/inspect)
```

## Working Rules

1. **Dark mode works automatically:** `adw check` defaults to `--dark-mode auto`, applying `prefers-color-scheme: dark` plus `[data-theme="dark"]` and/or `.dark` whenever referenced in the page's styles/DOM (override with `--dark-mode attr:data-theme=dark|class:dark|media|none`).
2. **Keep context tight:** Default `adw check` returns `--failures-only` (`<1 KB` on pass). Pass `--verbose` only when inspecting passing metrics, and use `adw inspect` progressively (`summary` → `tree` → `node` → `styles`).
3. **Human taste gate (<5% human time):** When presenting options to Harish, run `adw pack` and share the `file://.../pack/<stamp>/index.html` link — it needs no running server, switches rendered Light/Dark & Desktop/Phone PNGs cleanly, and has a 1-click **"Copy picks for chat"** button.
4. **Blind taste critique:** When ranking competing options autonomously, prefer `gpt-6.2-sol` (#1 DesignArena HTML) and instruct critics to penalize busy/text-heavy chrome.
5. **Skill routing (avoid duplicate scripts):**
   - Use **`adw`** for all multi-viewport, light/dark, WebKit, contrast, token, pixel-diff, and offline gallery QA.
   - Use **`ui-ux-polish`** for design principles, cold-start user journeys, and critique rubrics.
   - Use **`visual-qa-loop`** only for stitched `ffmpeg` WebGL/lazy full-page captures, blind dual-judge `/10` scoring loops, and git originality audits.
