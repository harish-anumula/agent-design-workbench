# Agent Design Workbench (`adw` v1.1)

Agent-first visual design & QA engine: working-tree HTML frames, managed live-app runner (`adw check app`), 1-image labelled contact sheets (`adw shot`), warm parallel desktop/phone light+dark browser checks, WebKit, `--changed` git scoping, CSP-safe `--a11y` (`axe-core`), gradient-aware WCAG AA + interactive state contrast, W3C DTCG v2025.10 token linting, deterministic `--freeze` + `--mask` SIMD `odiff` pixel baselines, unambiguous `file:line` source-mapped findings, progressive DOM inspection, zero-server offline review packs, and a thin 8-tool stdio MCP server.

## Quick Start

```bash
npm install
npx playwright install chromium webkit
ln -sf "$(pwd)/bin/adw.mjs" ~/.local/bin/adw

adw init my-design
cd my-design
adw new hero --title "Hero Option A"
adw check hero                        # 4 parallel checks (desktop+phone × light+dark + contrast), <200ms warm
adw shot hero                         # 1 labelled Desktop+Phone × Light+Dark contact sheet PNG
adw pack --open                       # Zero-server offline review gallery + "Copy picks for chat"
```

## Core Commands

| Command | Purpose |
|---|---|
| `adw init [dir]` | Scaffold `adw.json`, `frames/`, `shared/tokens.css`, `baselines/`, `.gitignore` |
| `adw ls` | Compact 1-line-per-frame list + `app` summary + isolated frame `errors[]` |
| `adw new <id>` | Create working-tree `frames/<id>/index.html` + `frame.json` (`--force` updates metadata only; `--overwrite-html` resets HTML) |
| `adw rm <id>` | Delete `frames/<id>/` and matching `baselines/<id>--<engine>-*.png` |
| `adw shot [targets...\|app]` | Render 1 labelled proportional contact-sheet PNG/JPEG per `(target, engine)` inside the warm browser (`--out sheet.jpg`, `--changed`, `--keep-raw`) |
| `adw check [targets...\|app]` | Parallel browser QA on frames, local HTML files, live URLs, OR `app` from `adw.json` (`--changed`, `--base`, `--reuse`, `--routes`, `--webkit`, `--rtl`, `--states`, `--a11y`, `--a11y-all`, `--tokens`, `--diff`, `--update-baseline`, `--mask`, `--freeze`, `--steps`, `--selector`, `--full-page`, `--scroll-warm`, `--wait-for`, `--settle`, `--strict-dark`) |
| `adw diff <a> <b>` | Fast SIMD `odiff` pixel diff with exact PNG dimensions on layout mismatch |
| `adw tokens [targets...]` | Runtime W3C DTCG v2025.10 (`$value` objects, `{aliases}`, `oklch()`) + CSS custom-property audit |
| `adw inspect <target>` | Progressive DOM read ladder: `summary` → `tree` → `node` → `styles` |
| `adw pack [targets...\|app]` | Zero-server offline `pack/<stamp>/index.html` with rendered PNG Light/Dark (`d`) & Desktop/Phone (`m`) switches, zoom, and **"Copy picks for chat"** |
| `adw daemon [status\|start\|stop]` | Manage per-checkout warm Unix-socket browser daemon (auto-starts & auto-restarts on code/package edits; `--no-daemon` runs in-process) |
| `adw serve [--port 0]` | Dynamic hardened local static preview server |
| `adw mcp [--doc DIR]` | Optional thin 8-tool stdio MCP server (`adw_ls`, `adw_new`, `adw_check`, `adw_shot`, `adw_diff`, `adw_tokens`, `adw_pack`, `adw_inspect`) |

## Live App Config (`adw.json`)

```json
{
  "version": 1,
  "title": "My App",
  "darkMode": "auto",
  "mask": ["[data-adw-mask]", "time"],
  "app": {
    "start": "npm run dev -- --host 127.0.0.1 --port {port}",
    "url": "http://127.0.0.1:{port}",
    "cwd": "..",
    "routes": ["/", "/pricing", "/docs"]
  }
}
```

Run `adw check app` or `adw shot app` — `adw` allocates a free loopback port, fills `{port}`, warms routes sequentially, checks all routes in parallel, and stops the server process group cleanly on exit. Pass `--reuse` to target an already-running fixed-port server. Note: `--freeze` pins `Date`/`Intl` (UTC) and seeds `Math.random` (leaving `crypto.randomUUID`/`getRandomValues` untouched; use `--mask` for UUID/avatar nodes).

## Testing

```bash
npm test
```
