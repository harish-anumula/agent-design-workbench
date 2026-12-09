# Contributing to Agent Design Workbench (`adw`)

## Requirements

- Node.js 22+
- Chromium and WebKit via `npx playwright install chromium webkit`

## Workflow

1. Install dependencies: `npm install`
2. Run the full test suite: `npm test`
3. Test the CLI locally via `node bin/adw.mjs --help` or `adw --help` (symlinked at `~/.local/bin/adw`).
4. Keep modules small, focused, and zero-bloat (`src/*.mjs`). Add regression tests in `test/adw.test.mjs` for any bug fix or new capability.
