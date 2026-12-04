# Contributing

Run `npm ci`, then `npx playwright install chromium` and `npm test`. For a visual change, start the sample document with `npm start` and exercise it on a desktop and a phone-width viewport. Include a comparison or screenshot of the state you changed.

A reproducible UI report should include the document or a small sample, frame and revision, viewport, and the steps you took. A [replay recipe](examples/replay/composer.json) can make a preview interaction reproducible.

- `public/` contains the viewer and its workspace UI.
- `src/` contains document storage, the viewer server, operations and browser capture.
- `bin/workbench.mjs` exposes the CLI and stdio MCP operations.
- `test/` covers storage, parallel writers and browser journeys.

Keep saved revision bundles immutable. Make changes in a checkout or new source folder and save with its starting revision. Human feedback must still resolve to the design and viewport it originally referenced. When changing browser output paths, exercise repeated runs and failures as well as a clean directory.
