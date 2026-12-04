# Agent Design Workbench

A local design workspace where agents author HTML and people review it. Explore on a spatial canvas, compare exact revisions, and leave feedback tied to the screen or component you saw. A workbench document is a folder you can keep in Git.

![Agent Design Workbench showing the canvas, page tree, and selection inspector](docs/images/workspace.png)

## Get started

Install Node.js 22 or newer, then run:

```sh
git clone https://github.com/harish-anumula/agent-design-workbench.git
cd agent-design-workbench
npm ci
npx playwright install chromium
npm start
```

Open [the local workspace](http://127.0.0.1:46185/) on a desktop to try the Workbench Library. Focused review links also support narrow screens. Select a screen to see its actions, and use **Open screen** to inspect it. Review a pair, pin the comparison, or mark a point and leave a comment. Preview folders can include HTML, styles, scripts, local images and bundled components. Stop the viewer with Ctrl+C.

<details>
<summary>Use another document or port</summary>

```sh
node bin/workbench.mjs serve --doc /path/to/design-document --port 0
```

The command prints its loopback URL. Port 0 lets the OS choose a free port. On Linux, use `npx playwright install --with-deps chromium` if the browser needs system libraries. Serve and normal file operations can run before installing Chromium. Install it to capture and replay.

</details>

## Review a change

Open a focused link from your agent to see a specific frame, revision or before/after pair. Comments keep the revision and viewport they came from even while an agent publishes another change. Copy a component reference into chat to point the agent at the relevant source.

![Fixed-revision comparison at phone width with contextual feedback](docs/images/review.png)

## Give an agent the workbench

Point the agent to the [project skill](.agents/skills/design-workbench/SKILL.md). The skill and its local references cover task framing, small-screen checks, exact revisions, and concurrent authors. The CLI emits structured JSON. Use an operation's `--help` for its schema.

```sh
node bin/workbench.mjs guide --doc examples/workbench-library
node bin/workbench.mjs list --doc examples/workbench-library
node bin/workbench.mjs status --doc examples/workbench-library --short
```

### Add a scratchpad

A source bundle is a directory with an `index.html` and relative assets. Workbench snapshots it so an older link or comment still resolves to the same design.

```sh
node bin/workbench.mjs init --doc ./my-design --title "My design"
node bin/workbench.mjs page --doc ./my-design --id workspace --title "Workspace"
node bin/workbench.mjs frame --doc ./my-design --id layout-a --title "Layout A" --scratch true
node bin/workbench.mjs save --doc ./my-design --frame layout-a --sourceDir ./my-html-bundle --label "Initial layout"
node bin/workbench.mjs promote --doc ./my-design --frame layout-a --page workspace
```

Check out a revision to a new directory before editing it. The checkout carries its base revision. Independent file edits and edits to separate named HTML regions can merge. An overlap returns the current head and intervening changes so the author can reconcile them. Use `log` to inspect provenance and `review` to build an exact human handoff.

### Capture a design

```sh
node bin/workbench.mjs capture --doc examples/workbench-library \
  --frame annotation-composer --revision latest --width 390 --height 844 \
  --output artifacts/phone.png
```

The result includes a screenshot and potential clipping or overflow findings. View the image at the intended scale and exercise the interaction before deciding whether it works.

### Connect an MCP client

Add a stdio server to your client's MCP configuration. Substitute your checkout and design document paths:

```json
{
  "mcpServers": {
    "design-workbench": {
      "command": "node",
      "args": ["/absolute/path/agent-design-workbench/bin/workbench.mjs", "mcp", "--doc", "/absolute/path/my-design"]
    }
  }
}
```

Operations are named `workbench_<operation>`. Begin with `workbench_guide` and `workbench_list`. `workbench_capture` can return a PNG inline. `workbench_serve` starts a local viewer for the client session.

## Replay an interaction

Run the same action sequence at phone and desktop sizes in one browser. Each case begins in a fresh context and returns a screenshot plus page errors, failed requests and layout findings.

```sh
node bin/workbench.mjs replay --doc examples/workbench-library \
  --recipe examples/replay/composer.json
```

The [example recipe](examples/replay/composer.json) captures the empty composer, enters a note, posts it and waits for the new message. Review the final images and the JSON. Each invocation creates a fresh `runDir` under `outputDir`, so earlier evidence stays available. `ok` means the requested steps completed. `clean` reports browser and request errors separately. A failed case keeps evidence and other cases can still run.

Recipes can start from a saved revision or an unsaved `sourceDir`, and select a relative `file` inside the bundle. They support explicit clicks, input, selects, keyboard events, hover, wait conditions and named snapshots. The same operation is available through `workbench_replay` in MCP. See `replay --help` for the recipe schema.

## How it fits together

- **Documents** hold immutable browser bundles, pages, placements, annotations and pinned pairs under `.adw`. Commit the document folder to share revisions. Keep active sessions on one machine for concurrent publication.
- **The viewer** serves the canvas and sandboxed revision previews over loopback.
- **CLI and MCP** operate on the same document model. Set `WORKBENCH_AGENT` to give your edits and activity a readable author.

## Development

```sh
npm ci
npx playwright install chromium
npm test
```

The tests cover storage and concurrent writers, the CLI, stdio MCP, and real Chromium interactions. The sample Library opens with `npm start`. [Other examples](docs/examples.md) · [Design skill research](docs/design-skill-research.md)

[Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
