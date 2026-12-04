# Example documents

| Command | Document |
| --- | --- |
| `npm start` | Workbench Library with four interactive specimen frames and saved revisions |
| `npm run start:tools` | Three alternative designs for a browser file-tool homepage and upload flow |
| `npm run start:designs` | Workbench self-design studies and an exploratory blind trial |
| `npm run start:directions` | Studio, Proof and Console across 15 screen families and a searchable component catalogue |
| `node bin/workbench.mjs serve --doc examples/workbench-model-designs --port 46188` | Independent Opus and Neon workspace prototypes and their author reports |


Try the animation-only study with `node bin/workbench.mjs serve --doc examples/workbench-motion --port 46190`. Open **Editing indicators** in the Motion page to run five treatments on the same preview. **Publish revision** triggers the event-based option. The controls simulate editing activity inside the preview.

The study documents contain prototype behavior and illustrative data. The blinded trial preserves its original outputs for evaluation. [Assessment](../design/workbench/assessment.md) · [Component coverage map](http://127.0.0.1:46187/preview/parts-catalogue/r1/coverage.html)

Run `npm run check:designs` or `npm run check:directions` to exercise the studies in Chromium. The product sources live in `public/`, `src/`, and `bin/`.
