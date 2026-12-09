---
name: design-workbench
description: "Agent-first visual design & QA CLI (`adw`): working-tree frames, live `app` runner, 1-image contact sheets (`adw shot`), parallel light/dark/WebKit, `--changed`, `--a11y`, `--mask`/`--freeze` `odiff`, DTCG tokens, `file:line` hints, offline packs."
---

# Agent Design Workbench (`adw` v1.1)

`adw` is a global CLI (`~/.local/bin/adw`) for designing and verifying web UIs — both standalone HTML frames (`frames/<id>/`) and live localhost apps (`adw check app` or `http://127.0.0.1:...`). Use the CLI by default (0 passive tokens); `adw mcp` is optional for non-bash MCP clients.

**Core model:** Frames live as plain working-tree files in `frames/<id>/` + `shared/` (git holds history — edit directly with `write_file`/`edit_file`). Only human review bundles (`pack/<stamp>/`) are immutable.

## Everyday Commands

```bash
adw init [dir]                        # Scaffold adw.json, frames/, shared/, baselines/, .gitignore
adw ls                                # 1-line-per-frame summary (<2 KB; --json for full)
adw new <id> --title "Hero"           # Create frames/<id>/index.html (--force updates frame.json only)
adw rm <id>                           # Delete frames/<id>/ and matching baselines/

# 1-image visual review (renders 2x2 Desktop+Phone × Light+Dark contact sheet in 1 PNG/JPEG!)
adw shot [targets...|app]             # Inspect 1 image with read_file instead of 4 (--out sheet.jpg for compact JPEG)
adw shot --changed                    # Only contact-sheet frames modified in git

# Parallel QA: frames, local HTML files, live URLs, OR "app" configured in adw.json
adw check [targets...|app]            # Default: desktop+phone × light+dark, overflow, contrast, errors (<1 KB on pass)
adw check --changed [--base main]     # Git-scoped check (frames changed; widens on shared/ or adw.json)
adw check app [--reuse] [--routes /]  # Auto-starts adw.json app on free {port}, warms routes, checks, stops cleanly
adw check hero --webkit               # Run WebKit / Safari engine (or --engines chromium,webkit)
adw check hero --states               # Add interactive :hover and :focus-visible contrast checks
adw check hero --a11y                 # CSP-safe offline axe-core WCAG 2.0/2.1/2.2 A+AA pass (--a11y-all for all impacts)
adw check hero --tokens [FILE]        # Audit computed colors/fonts/vars against W3C DTCG JSON or CSS tokens
adw check hero --update-baseline      # Save deterministic (--freeze + --mask) SIMD odiff baselines
adw check hero --diff [--mask CSS]    # Fail on pixel regression (> --max-diff-pct 0.1; freezes clock + masks [data-adw-mask])
adw check hero --steps steps.json     # Replay click/hover/fill/focus/press/waitFor/snapshot

adw inspect <target> --mode summary   # Progressive Paper-style DOM ladder: summary | tree | node | styles
adw diff base.png cur.png --out d.png # Standalone SIMD odiff pixel diff
adw tokens [targets...]               # Standalone W3C DTCG / CSS token compliance audit
adw pack [targets...|app] [--open]    # Zero-server offline pack/<stamp>/index.html + "Copy picks for chat" bar
adw daemon [status|start|stop]        # Manage warm background browser daemon (auto-starts; --no-daemon for in-process)
```

## Working Rules

1. **Always visually inspect with `adw shot`:** After meaningful UI edits, run `adw shot <target>` and open the single contact-sheet image with `read_file` to judge desktop+phone × light+dark visually in one call.
2. **Dark mode works automatically:** `adw check` defaults to `--dark-mode auto`, applying `prefers-color-scheme: dark` plus `[data-theme="dark"]` and/or `.dark` whenever referenced in CSS/DOM (use `--strict-dark` to fail if dark colors match light).
3. **Act on `source` & `hint` directly:** Failures include unambiguous `file:line` (`frames/<id>/index.html:<line>`) and a 1-line fix `hint` — fix directly without an extra `inspect` round trip.
4. **Live app setup in `adw.json`:** Add `"app": { "start": "npm run dev -- --port {port}", "url": "http://127.0.0.1:{port}", "routes": ["/", "/pricing"], "mask": ["[data-adw-mask]"] }` so `adw check app` / `adw shot app` runs isolated on a free port with zero worktree collisions.
5. **Human taste gate (<5% human time):** When presenting options to Harish, run `adw pack` and share the `file://.../pack/<stamp>/index.html` link — zero server required, instant Light/Dark (`d`) & Desktop/Phone (`m`) flips, and 1-click **"Copy picks for chat"**.
6. **Skill routing (avoid duplicate scripts):**
   - Use **`adw`** for all contact sheets, multi-viewport, light/dark, WebKit, `--a11y`, contrast, token, `--diff`, live-app, and offline gallery QA.
   - Use **`ui-ux-polish`** for design principles, cold-start user journeys, and critique rubrics (prefer `gpt-6.2-sol` for blind taste ranking, penalizing busy chrome).
   - Use **`visual-qa-loop`** only for stitched `ffmpeg` WebGL/lazy full-page captures, blind dual-judge `/10` scoring loops, and git originality audits.
