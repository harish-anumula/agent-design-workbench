# Agent Design Workbench (`adw` v1.0)

Agent-first visual design & QA engine: working-tree HTML frames, warm parallel desktop/phone light+dark browser checks, WebKit, gradient-aware WCAG AA + interactive state contrast, W3C DTCG v2025.10 token linting, SIMD `odiff` pixel baselines, progressive DOM inspection, zero-server offline review packs, and a thin 7-tool stdio MCP server.

## Quick Start

```bash
npm install
npx playwright install chromium webkit
ln -sf "$(pwd)/bin/adw.mjs" ~/.local/bin/adw

adw init my-design
cd my-design
adw new hero --title "Hero Option A"
adw check hero                        # 4 parallel checks (desktop+phone × light+dark + contrast), <200ms warm
adw pack --open                       # Zero-server offline review gallery + "Copy picks for chat"
```

## Core Commands

| Command | Purpose |
|---|---|
| `adw init [dir]` | Scaffold `adw.json`, `frames/`, `shared/tokens.css`, `baselines/`, `.gitignore` |
| `adw ls` | Compact 1-line-per-frame list + any isolated frame `errors[]` |
| `adw new <id>` | Create working-tree `frames/<id>/index.html` + `frame.json` (edit directly with normal file tools) |
| `adw rm <id>` | Delete `frames/<id>/` and any matching `baselines/<id>--*.png` |
| `adw check [targets...]` | Parallel browser QA on frames, local HTML files, OR live `http://127.0.0.1:...` URLs (`--webkit`, `--rtl`, `--states`, `--tokens`, `--diff`, `--update-baseline`, `--steps`, `--selector`, `--full-page`, `--scroll-warm`, `--wait-for`, `--settle`, `--strict-dark`) |
| `adw diff <a> <b>` | Fast SIMD `odiff` pixel diff with exact PNG dimensions on layout mismatch |
| `adw tokens [targets...]` | Runtime W3C DTCG v2025.10 (`$value` objects, `{aliases}`, `oklch()`) + CSS custom-property audit |
| `adw inspect <target>` | Progressive DOM read ladder: `summary` → `tree` → `node` → `styles` |
| `adw pack [targets...]` | Zero-server offline `pack/<stamp>/index.html` with rendered PNG Light/Dark (`d`) & Desktop/Phone (`m`) switches, zoom, and **"Copy picks for chat"** |
| `adw daemon [status\|start\|stop]` | Manage the per-checkout warm Unix-socket browser daemon (auto-starts & auto-restarts on code edits; `--no-daemon` runs in-process) |
| `adw serve [--port 0]` | Dynamic local static preview server (hardened `Host` check, no dot-files) |
| `adw mcp [--doc DIR]` | Thin 7-tool stdio MCP server (`adw_ls`, `adw_new`, `adw_check`, `adw_diff`, `adw_tokens`, `adw_pack`, `adw_inspect`) |

## Workspace Layout

```text
adw.json            # Workspace config (title, darkMode, viewports, themes, tokens)
frames/<id>/        # Plain HTML/CSS/JS edited directly by agents; git holds history
shared/             # Shared tokens/components served at /shared/
baselines/          # Approved PNGs for `adw check --diff`
pack/<stamp>/       # Immutable zero-server human review galleries
```

## Testing

```bash
npm test
```
