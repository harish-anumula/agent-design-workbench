/* Workbench Library — Fictional local dataset & UI specimens (zero network deps) */

window.WB_DATA = (function () {
  function renderSelectionToolbarSpecimen(rev) {
    const isR4 = rev === "r4";
    const isR5 = rev === "r5";
    const isR3 = rev === "r3";
    const isR2 = rev === "r2";
    const isR1 = rev === "r1";

    const barHtml = isR1
      ? `
        <div class="sp-sel-bar sp-sel-bar--r1" data-specimen-comp="selection-bar" data-comp-label="Selection toolbar">
          <button type="button" class="sp-pill-btn sp-pill-btn--icon" data-specimen-comp="open-action" data-comp-label="Open trigger">↗</button>
          <button type="button" class="sp-pill-btn sp-pill-btn--icon" data-specimen-comp="copy-action" data-comp-label="Copy action">⧉</button>
          <button type="button" class="sp-pill-btn sp-pill-btn--icon" data-specimen-comp="feedback-action" data-comp-label="Feedback action">💬</button>
        </div>`
      : isR2
      ? `
        <div class="sp-sel-bar sp-sel-bar--r2" data-specimen-comp="selection-bar" data-comp-label="Selection toolbar">
          <button type="button" class="sp-pill-btn sp-pill-btn--primary" data-specimen-comp="open-action" data-comp-label="Open screen button">
            <span class="sp-ic">⤢</span><span>Open</span>
          </button>
          <span class="sp-bar-div"></span>
          <button type="button" class="sp-pill-btn" data-specimen-comp="overflow-action" data-comp-label="Overflow menu">••• More</button>
        </div>`
      : isR3
      ? `
        <div class="sp-sel-bar sp-sel-bar--r3" data-specimen-comp="selection-bar" data-comp-label="Selection toolbar">
          <button type="button" class="sp-pill-btn sp-pill-btn--icon-primary" data-specimen-comp="open-action" data-comp-label="Icon-only open button" title="Open">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M5.5 2.5H11.5V8.5M11.5 2.5L5 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <span class="sp-bar-div"></span>
          <button type="button" class="sp-pill-btn" data-specimen-comp="copy-action" data-comp-label="Copy action">
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><rect x="4.5" y="4.5" width="7" height="7" rx="1.4" stroke="currentColor" stroke-width="1.35"/><path d="M9.5 4.5V3.4C9.5 2.6 8.9 2 8.1 2H3.4C2.6 2 2 2.6 2 3.4V8.1C2 8.9 2.6 9.5 3.4 9.5H4.5" stroke="currentColor" stroke-width="1.35"/></svg>
            <span>Copy</span>
          </button>
          <button type="button" class="sp-pill-btn" data-specimen-comp="feedback-action" data-comp-label="Feedback action">
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M2.5 3.5C2.5 2.95 2.95 2.5 3.5 2.5H10.5C11.05 2.5 11.5 2.95 11.5 3.5V8.2C11.5 8.75 11.05 9.2 10.5 9.2H5.6L2.5 11.6V3.5Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>
            <span>Feedback</span>
          </button>
        </div>`
      : `
        <div class="sp-sel-bar sp-sel-bar--r4 ${isR5 ? "sp-sel-bar--r5" : ""}" data-specimen-comp="selection-bar" data-comp-label="Selection toolbar">
          <button type="button" class="sp-pill-btn sp-pill-btn--primary" data-specimen-comp="open-action" data-comp-label="Open screen button">
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M5.5 2.5H11.5V8.5M11.5 2.5L5 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>Open screen</span>
            ${isR5 ? '<kbd class="sp-mini-kbd">↵</kbd>' : ""}
          </button>
          <span class="sp-bar-div"></span>
          <button type="button" class="sp-pill-btn" data-specimen-comp="copy-action" data-comp-label="Copy action">
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><rect x="4.5" y="4.5" width="7" height="7" rx="1.4" stroke="currentColor" stroke-width="1.35"/><path d="M9.5 4.5V3.4C9.5 2.6 8.9 2 8.1 2H3.4C2.6 2 2 2.6 2 3.4V8.1C2 8.9 2.6 9.5 3.4 9.5H4.5" stroke="currentColor" stroke-width="1.35"/></svg>
            <span>Copy</span>
          </button>
          <button type="button" class="sp-pill-btn" data-specimen-comp="feedback-action" data-comp-label="Feedback action">
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M2.5 3.5C2.5 2.95 2.95 2.5 3.5 2.5H10.5C11.05 2.5 11.5 2.95 11.5 3.5V8.2C11.5 8.75 11.05 9.2 10.5 9.2H5.6L2.5 11.6V3.5Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>
            <span>Feedback</span>
          </button>
        </div>`;

    const captionText = isR3
      ? "Compact icon-only primary trigger. Reviewers mistook ↗ for opening an external tab."
      : isR4
      ? "Explicit 'Open screen' label clarifies canvas-to-focus entry while keeping Copy and Feedback one click away."
      : isR5
      ? "Adds subtle ↵ shortcut glyph inside Open screen for keyboard-first reviewers."
      : isR2
      ? "Hidden secondary actions increased clicks for frequent Copy and Feedback tasks."
      : "Unlabelled icon cluster explored during initial sketch.";

    return `
      <div class="sp-canvas-specimen">
        <div class="sp-spec-chrome" data-specimen-comp="specimen-header" data-comp-label="Specimen header">
          <div class="sp-spec-brand">
            <span class="sp-spec-dot"></span>
            <span>Workbench Library</span>
          </div>
          <span class="sp-spec-tag">Patterns · ${rev}</span>
        </div>

        <div class="sp-spec-stage">
          <div class="sp-spec-callout-row">
            <div class="sp-spec-title-wrap">
              <div class="sp-spec-kicker">Selected screen pattern</div>
              <div class="sp-spec-heading">Selection toolbar</div>
            </div>
            <span class="sp-diff-pill ${isR4 || isR5 ? "is-new" : isR3 ? "is-old" : ""}">
              ${isR3 ? "Icon-only open" : isR4 ? "Labelled Open screen" : isR5 ? "Open screen + ↵" : rev}
            </span>
          </div>

          <div class="sp-mini-canvas">
            <div class="sp-bar-anchor">
              ${barHtml}
            </div>
            <div class="sp-selected-artboard" data-specimen-comp="selected-frame-preview" data-comp-label="Selected screen preview">
              <div class="sp-mini-artboard-head">
                <span>Checkout summary</span>
                <span class="sp-mini-rev">r4</span>
              </div>
              <div class="sp-mini-artboard-body">
                <div class="sp-skel-row">
                  <div class="sp-skel-title"></div>
                  <div class="sp-skel-badge"></div>
                </div>
                <div class="sp-skel-line w-85"></div>
                <div class="sp-skel-line w-60"></div>
                <div class="sp-skel-cards">
                  <div class="sp-skel-card"></div>
                  <div class="sp-skel-card"></div>
                </div>
              </div>
            </div>
          </div>

          <p class="sp-spec-caption" data-specimen-comp="usage-note" data-comp-label="Usage guidance">${captionText}</p>
        </div>
      </div>
    `;
  }

  function renderAnnotationComposerSpecimen(rev) {
    const isR2 = rev === "r2";
    return `
      <div class="sp-canvas-specimen">
        <div class="sp-spec-chrome" data-specimen-comp="specimen-header" data-comp-label="Specimen header">
          <div class="sp-spec-brand"><span class="sp-spec-dot"></span><span>Workbench Library</span></div>
          <span class="sp-spec-tag">Patterns · ${rev}</span>
        </div>
        <div class="sp-spec-stage">
          <div class="sp-spec-title-wrap">
            <div class="sp-spec-kicker">Anchored review flow</div>
            <div class="sp-spec-heading">Annotation composer</div>
          </div>
          <div class="sp-composer-card" data-specimen-comp="composer-card" data-comp-label="Composer card">
            <div class="sp-composer-top">
              <span class="sp-anchor-badge">#1</span>
              <span class="sp-composer-ref">selection-toolbar@r4 · (64%, 22%)</span>
            </div>
            <div class="sp-composer-box" data-specimen-comp="composer-input" data-comp-label="Note textarea">
              Labelled "Open screen" reads much faster on phone — let's keep Copy and Feedback visible.
            </div>
            <div class="sp-composer-foot" data-specimen-comp="composer-footer" data-comp-label="Submit bar">
              ${isR2
                ? '<span class="sp-composer-hint">92 / 300 · ⌘↵ to post</span>'
                : '<span class="sp-composer-hint muted">Draft saved locally</span>'}
              <span class="sp-composer-submit">Post note</span>
            </div>
          </div>
          <div class="sp-thread-preview" data-specimen-comp="thread-preview" data-comp-label="Resolved thread preview">
            <div class="sp-thread-row">
              <span class="sp-thread-author">Kira</span>
              <span class="sp-thread-time">Updated to r4</span>
            </div>
            <div class="sp-thread-text">Switched the ↗ icon button to a labelled Open screen pill without expanding bar height.</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTypeRhythmSpecimen(rev) {
    const isR2 = rev === "r2";
    return `
      <div class="sp-canvas-specimen">
        <div class="sp-spec-chrome" data-specimen-comp="specimen-header" data-comp-label="Specimen header">
          <div class="sp-spec-brand"><span class="sp-spec-dot"></span><span>Workbench Library</span></div>
          <span class="sp-spec-tag">Foundations · ${rev}</span>
        </div>
        <div class="sp-spec-stage">
          <div class="sp-type-hero" data-specimen-comp="type-specimen" data-comp-label="Type specimen card">
            <div class="sp-type-ag ${isR2 ? "is-tight" : ""}">Ag</div>
            <div class="sp-type-meta">
              <div class="sp-type-name">SF Pro Display &amp; Text</div>
              <div class="sp-type-sub">${isR2 ? "Optical tracking -0.025em · Tabular numerals on revision chips" : "Default tracking · System stack baseline"}</div>
            </div>
          </div>
          <div class="sp-rhythm-scale" data-specimen-comp="spacing-scale" data-comp-label="Spacing scale">
            <div class="sp-rhythm-label">4px spatial rhythm</div>
            <div class="sp-rhythm-bars">
              <div class="sp-r-step"><span style="height:8px"></span><em>4</em></div>
              <div class="sp-r-step"><span style="height:14px"></span><em>8</em></div>
              <div class="sp-r-step"><span style="height:20px"></span><em>12</em></div>
              <div class="sp-r-step"><span style="height:26px"></span><em>16</em></div>
              <div class="sp-r-step"><span style="height:34px"></span><em>24</em></div>
              <div class="sp-r-step"><span style="height:44px"></span><em>32</em></div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderColorElevationSpecimen(rev) {
    return `
      <div class="sp-canvas-specimen">
        <div class="sp-spec-chrome" data-specimen-comp="specimen-header" data-comp-label="Specimen header">
          <div class="sp-spec-brand"><span class="sp-spec-dot"></span><span>Workbench Library</span></div>
          <span class="sp-spec-tag">Foundations · ${rev}</span>
        </div>
        <div class="sp-spec-stage">
          <div class="sp-swatch-hero" data-specimen-comp="primary-pairing" data-comp-label="Primary contrast card">
            <div class="sp-swatch-aa">Aa</div>
            <div class="sp-swatch-info">
              <span>Cobalt Ink on Studio White</span>
              <code>#1D4ED8 / #FFFFFF · 6.70:1 AA+</code>
            </div>
          </div>
          <div class="sp-swatch-grid" data-specimen-comp="surface-tokens" data-comp-label="Surface token list">
            <div class="sp-swatch-row"><i style="background:#F2F1EE"></i><span>Drafting matte</span><code>#F2F1EE</code></div>
            <div class="sp-swatch-row"><i style="background:#FFFFFF"></i><span>Artboard paper</span><code>#FFFFFF</code></div>
            <div class="sp-swatch-row"><i style="background:#141517"></i><span>Primary ink</span><code>#141517</code></div>
            <div class="sp-swatch-row"><i style="background:#D97706"></i><span>Agent presence</span><code>#D97706</code></div>
          </div>
        </div>
      </div>
    `;
  }

  function renderOverflowStudySpecimen(rev) {
    return `
      <div class="sp-canvas-specimen sp-canvas-specimen--scratch">
        <div class="sp-spec-chrome" data-specimen-comp="specimen-header" data-comp-label="Specimen header">
          <div class="sp-spec-brand"><span class="sp-spec-dot amber"></span><span>Scratchpad · Exploration</span></div>
          <span class="sp-spec-tag">Scratch · ${rev}</span>
        </div>
        <div class="sp-spec-stage">
          <div class="sp-spec-title-wrap">
            <div class="sp-spec-kicker">390px thumb-reach study</div>
            <div class="sp-spec-heading">Toolbar overflow study</div>
          </div>
          <div class="sp-phone-mock" data-specimen-comp="mobile-dock-study" data-comp-label="Mobile action dock">
            <div class="sp-phone-screen-body">
              <div class="sp-skel-line w-85"></div>
              <div class="sp-skel-line w-60"></div>
              <div class="sp-phone-note-chip">Pinned r3 → r4</div>
            </div>
            <div class="sp-phone-bottom-bar">
              <span class="sp-phone-btn is-primary">Open screen</span>
              <span class="sp-phone-btn">Copy</span>
              <span class="sp-phone-btn">Note</span>
            </div>
          </div>
          <p class="sp-spec-caption">Promotable to Patterns once 390px single-hand tap targets pass review.</p>
        </div>
      </div>
    `;
  }

  const PAGES = [
    { id: "patterns", title: "Patterns" },
    { id: "foundations", title: "Foundations" },
    { id: "scratch", title: "Scratch" },
    { id: "pins", title: "Pinned" }
  ];

  const FRAMES = [
    {
      id: "selection-toolbar",
      title: "Selection toolbar",
      page: "patterns",
      scratch: false,
      x: 100,
      y: 96,
      width: 472,
      height: 404,
      activeRevision: "r4",
      latestRevision: "r4",
      updatedBy: "Kira",
      updatedAt: "2m ago",
      components: [
        { id: "selection-bar", label: "Selection toolbar", ref: "selection-toolbar/index.html#selection-bar", changedIn: "r4" },
        { id: "open-action", label: "Open screen button", ref: "selection-toolbar/index.html#open-action", changedIn: "r4" },
        { id: "copy-action", label: "Copy action", ref: "selection-toolbar/index.html#copy-action", changedIn: "r3" },
        { id: "feedback-action", label: "Feedback action", ref: "selection-toolbar/index.html#feedback-action", changedIn: "r3" },
        { id: "selected-frame-preview", label: "Selected screen preview", ref: "selection-toolbar/index.html#selected-frame-preview", changedIn: "r1" }
      ],
      revisions: [
        {
          id: "r4",
          author: "Kira",
          timestamp: "2m ago",
          label: "Labelled Open screen button",
          summary: "Replaced icon-only open trigger with labelled 'Open screen' pill; Copy and Feedback remain inline.",
          changedComponent: "open-action",
          render: () => renderSelectionToolbarSpecimen("r4")
        },
        {
          id: "r3",
          author: "Kira",
          timestamp: "1h ago",
          label: "Icon-only open trigger",
          summary: "Compact bar using an icon-only ↗ open trigger alongside Copy and Feedback.",
          changedComponent: "open-action",
          render: () => renderSelectionToolbarSpecimen("r3")
        },
        {
          id: "r2",
          author: "Harish",
          timestamp: "Yesterday",
          label: "Grouped overflow menu",
          summary: "Moved Copy and Feedback under a More menu to test minimal chrome.",
          changedComponent: "selection-bar",
          render: () => renderSelectionToolbarSpecimen("r2")
        },
        {
          id: "r1",
          author: "Kira",
          timestamp: "2d ago",
          label: "Initial icon-only draft",
          summary: "Early floating pill sketch with three icon-only actions.",
          changedComponent: "selection-bar",
          render: () => renderSelectionToolbarSpecimen("r1")
        }
      ]
    },
    {
      id: "annotation-composer",
      title: "Annotation composer",
      page: "patterns",
      scratch: false,
      x: 636,
      y: 96,
      width: 446,
      height: 404,
      activeRevision: "r2",
      latestRevision: "r2",
      updatedBy: "Maya",
      updatedAt: "3h ago",
      components: [
        { id: "composer-card", label: "Composer card", ref: "annotation-composer/index.html#composer-card", changedIn: "r2" },
        { id: "composer-input", label: "Note textarea", ref: "annotation-composer/index.html#composer-input", changedIn: "r1" },
        { id: "composer-footer", label: "Submit bar", ref: "annotation-composer/index.html#composer-footer", changedIn: "r2" },
        { id: "thread-preview", label: "Resolved thread preview", ref: "annotation-composer/index.html#thread-preview", changedIn: "r2" }
      ],
      revisions: [
        {
          id: "r2",
          author: "Maya",
          timestamp: "3h ago",
          label: "Character counter & ⌘↵ hint",
          summary: "Added subtle counter and keyboard shortcut cue inside composer footer.",
          changedComponent: "composer-footer",
          render: () => renderAnnotationComposerSpecimen("r2")
        },
        {
          id: "r1",
          author: "Maya",
          timestamp: "Yesterday",
          label: "Baseline anchored composer",
          summary: "Minimal anchored note popover attached to frame coordinates.",
          changedComponent: "composer-card",
          render: () => renderAnnotationComposerSpecimen("r1")
        }
      ]
    },
    {
      id: "type-rhythm",
      title: "Type & rhythm",
      page: "foundations",
      scratch: false,
      x: 112,
      y: 100,
      width: 452,
      height: 348,
      activeRevision: "r2",
      latestRevision: "r2",
      updatedBy: "Harish",
      updatedAt: "1d ago",
      components: [
        { id: "type-specimen", label: "Type specimen card", ref: "type-rhythm/index.html#type-specimen", changedIn: "r2" },
        { id: "spacing-scale", label: "Spacing scale", ref: "type-rhythm/index.html#spacing-scale", changedIn: "r1" }
      ],
      revisions: [
        {
          id: "r2",
          author: "Harish",
          timestamp: "1d ago",
          label: "Optical tracking & tabular nums",
          summary: "Tightened display tracking and locked tabular figures on revision counters.",
          changedComponent: "type-specimen",
          render: () => renderTypeRhythmSpecimen("r2")
        },
        {
          id: "r1",
          author: "Harish",
          timestamp: "3d ago",
          label: "Base type scale",
          summary: "Initial system sans and 4px spacing scale.",
          changedComponent: "spacing-scale",
          render: () => renderTypeRhythmSpecimen("r1")
        }
      ]
    },
    {
      id: "color-elevation",
      title: "Color & elevation",
      page: "foundations",
      scratch: false,
      x: 620,
      y: 100,
      width: 452,
      height: 348,
      activeRevision: "r1",
      latestRevision: "r1",
      updatedBy: "Kira",
      updatedAt: "2d ago",
      components: [
        { id: "primary-pairing", label: "Primary contrast card", ref: "color-elevation/index.html#primary-pairing", changedIn: "r1" },
        { id: "surface-tokens", label: "Surface token list", ref: "color-elevation/index.html#surface-tokens", changedIn: "r1" }
      ],
      revisions: [
        {
          id: "r1",
          author: "Kira",
          timestamp: "2d ago",
          label: "Studio light-table palette",
          summary: "Warm neutral canvas matte paired with high-contrast cobalt selection ink.",
          changedComponent: "primary-pairing",
          render: () => renderColorElevationSpecimen("r1")
        }
      ]
    },
    {
      id: "toolbar-overflow-study",
      title: "Toolbar overflow study",
      page: "scratch",
      scratch: true,
      x: 240,
      y: 100,
      width: 446,
      height: 396,
      activeRevision: "r1",
      latestRevision: "r1",
      updatedBy: "Kira",
      updatedAt: "40m ago",
      components: [
        { id: "mobile-dock-study", label: "Mobile action dock", ref: "toolbar-overflow-study/index.html#mobile-dock-study", changedIn: "r1" }
      ],
      revisions: [
        {
          id: "r1",
          author: "Kira",
          timestamp: "40m ago",
          label: "Phone thumb-zone dock",
          summary: "Exploring a bottom-docked selection bar for 390px viewports.",
          changedComponent: "mobile-dock-study",
          render: () => renderOverflowStudySpecimen("r1")
        }
      ]
    }
  ];

  const PINS = [
    {
      id: "pin-st-r3-r4",
      frameId: "selection-toolbar",
      baseRev: "r3",
      headRev: "r4",
      title: "Selection toolbar: icon-only open vs labelled Open screen",
      author: "Kira",
      createdAt: "2m ago",
      note: "Check whether the labelled Open screen pill feels balanced next to Copy and Feedback at 390px and 1440px."
    }
  ];

  const NOTES = [
    {
      id: "note-1",
      frameId: "selection-toolbar",
      revision: "r4",
      componentRef: "selection-toolbar/index.html#open-action",
      x: 18,
      y: 52,
      author: "Kira",
      timestamp: "2m ago",
      viewport: "1440×900",
      body: "Swapped the icon-only ↗ button from r3 to a labelled 'Open screen' pill so reviewers know clicking enters focused inspection rather than an external link.",
      resolved: false
    }
  ];

  const ACTIVITY = [
    {
      id: "act-1",
      agent: "Kira",
      action: "Published r4",
      targetFrameId: "selection-toolbar",
      targetRev: "r4",
      detail: "Labelled Open screen button; Copy & Feedback kept inline",
      time: "2m ago",
      pinnedRef: "pin-st-r3-r4"
    },
    {
      id: "act-2",
      agent: "Kira",
      action: "Created scratchpad",
      targetFrameId: "toolbar-overflow-study",
      targetRev: "r1",
      detail: "390px thumb-zone toolbar study",
      time: "40m ago"
    },
    {
      id: "act-3",
      agent: "Maya",
      action: "Published r2",
      targetFrameId: "annotation-composer",
      targetRev: "r2",
      detail: "Added character count & ⌘↵ shortcut hint",
      time: "3h ago"
    }
  ];

  const SIMULATED_MILESTONE_R5 = {
    id: "r5",
    author: "Kira",
    timestamp: "Just now",
    label: "Keyboard ↵ cue in Open screen",
    summary: "Added a subtle ↵ shortcut hint inside the labelled Open screen pill for keyboard reviewers.",
    changedComponent: "open-action",
    render: () => renderSelectionToolbarSpecimen("r5")
  };

  return {
    PAGES,
    FRAMES,
    PINS,
    NOTES,
    ACTIVITY,
    SIMULATED_MILESTONE_R5
  };
})();
