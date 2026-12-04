(function () {
  'use strict';

  var PARTS = (window.WB_PARTS = window.WB_PARTS || []);
  var uidSeq = 0;

  function nextUid(prefix) {
    uidSeq += 1;
    return 'wbf-' + prefix + '-' + uidSeq;
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function normDir(direction) {
    return direction === 'proof' || direction === 'console' ? direction : 'studio';
  }

  function emit(notify, msg) {
    if (typeof notify === 'function') notify(msg);
  }

  var ICONS = {
    pin: '<path d="M8 4h8l-1 6 3 3v2H6v-2l3-3zM12 15v6"/>',
    point: '<circle cx="12" cy="12" r="6"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
    comment: '<path d="M4 5h16v11H9l-5 4zM8 9h8m-8 3h5"/>',
    compare: '<rect x="3" y="5" width="7" height="14" rx="1"/><rect x="14" y="5" width="7" height="14" rx="1"/>',
    refresh: '<path d="M20 9a8 8 0 1 0 .1 6M20 4v5h-5"/>',
    pick: '<path d="M4 4h6v2H6v4H4V4zm10 0h6v6h-2V6h-4V4zM4 14h2v4h4v2H4v-6zm14 0h2v6h-6v-2h4v-4z"/><circle cx="12" cy="12" r="2"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    alert: '<path d="M12 9v4m0 4h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'
  };

  function svgIcon(name) {
    return '<svg class="wbf-ico" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  // Shared realistic workbench fixture data
  var FIXTURE_FRAMES = [
    {
      id: 'review-screen',
      title: 'Review screen',
      revisions: [
        { id: 'r2', label: 'Initial toolbar', agent: 'Claude' },
        { id: 'r3', label: 'Baseline layout', agent: 'Codex' },
        { id: 'r4', label: 'Quiet toolbar', agent: 'Neon' },
        { id: 'r5', label: 'Primary label contrast', agent: 'Neon' }
      ]
    },
    {
      id: 'checkout-summary',
      title: 'Checkout summary',
      revisions: [
        { id: 'r1', label: 'Compact receipt', agent: 'Codex' },
        { id: 'r2', label: 'Sticky total bar', agent: 'Claude' },
        { id: 'r3', label: 'Error state polish', agent: 'Neon' }
      ]
    },
    {
      id: 'upload-flow',
      title: 'Upload flow',
      revisions: [
        { id: 'r1', label: 'Dropzone first', agent: 'Claude' },
        { id: 'r2', label: 'Target size controls', agent: 'Codex' }
      ]
    }
  ];

  var FIXTURE_THREADS = [
    {
      id: 'c-101',
      num: 1,
      author: 'Maya Lin',
      time: 'Dec 4, 2026, 10:18 AM',
      text: 'Move the primary Pin action beside Edit pair so reviewers do not scan across the zoom controls.',
      frame: 'Review screen',
      revision: 'r4 · Quiet toolbar · Neon',
      side: 'Left',
      dims: '1280 × 800px',
      x: 62,
      y: 28,
      route: 'review-screen/index.html',
      scrollX: 0,
      scrollY: 240,
      label: 'Primary toolbar CTA',
      selector: 'header.workspace-header button.primary',
      replies: [
        { author: 'Neon', text: 'Grouped Pin next to Edit pair and tightened gap to 8px.', linkedRev: 'r5 · Primary label contrast' }
      ]
    },
    {
      id: 'c-102',
      num: 2,
      author: 'Harish',
      time: 'Dec 4, 2026, 10:42 AM',
      text: 'Contrast on the secondary side badge drops on narrow phone screens.',
      frame: 'Review screen',
      revision: 'r3 · Baseline layout · Codex',
      side: 'Right',
      dims: '375 × 812px',
      x: 24,
      y: 66,
      route: 'review-screen/index.html',
      scrollX: 0,
      scrollY: 112,
      label: 'Side comparison badge',
      selector: '.preview-panel h2 .side-label',
      replies: []
    },
    {
      id: 'c-103',
      num: 3,
      author: 'Priya S.',
      time: 'Dec 4, 2026, 11:05 AM',
      text: 'Keep the comment counter visible even when the inspector drawer is collapsed.',
      frame: 'Review screen',
      revision: 'r4 · Quiet toolbar · Neon',
      side: 'Left',
      dims: '1280 × 800px',
      x: 78,
      y: 44,
      route: 'review-screen/toolbar.html',
      scrollX: 0,
      scrollY: 0,
      label: 'Comments toggle',
      selector: '[data-action="comments"]',
      replies: [
        { author: 'Codex', text: 'Badge count now persists in the collapsed trigger.', linkedRev: 'r5 · Primary label contrast' }
      ]
    }
  ];

  function frameById(id) {
    for (var i = 0; i < FIXTURE_FRAMES.length; i++) {
      if (FIXTURE_FRAMES[i].id === id) return FIXTURE_FRAMES[i];
    }
    return FIXTURE_FRAMES[0];
  }

  function revDesc(rev) {
    if (!rev) return '';
    return rev.id + ' · ' + rev.label + (rev.agent ? ' · ' + rev.agent : '');
  }

  function revOptionsHtml(frameId, selectedRevId) {
    var frame = frameById(frameId);
    return frame.revisions.map(function (r) {
      return '<option value="' + esc(r.id) + '"' + (r.id === selectedRevId ? ' selected' : '') + '>' + esc(revDesc(r)) + '</option>';
    }).join('');
  }

  function frameOptionsHtml(selectedFrameId) {
    return FIXTURE_FRAMES.map(function (f) {
      return '<option value="' + esc(f.id) + '"' + (f.id === selectedFrameId ? ' selected' : '') + '>' + esc(f.title) + '</option>';
    }).join('');
  }

  // Inject shared scoped CSS once
  function ensureStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('wbf-styles')) return;
    var style = document.createElement('style');
    style.id = 'wbf-styles';
    style.textContent = [
      '.wbf-root{color:var(--ink,#242822);font-size:13px;line-height:1.45;}',
      '.wbf-root *{box-sizing:border-box;}',
      '.wbf-ico{width:14px;height:14px;flex:none;display:inline-block;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;vertical-align:-2px;}',
      '.wbf-muted{color:var(--muted,#5e655d);}',
      '.wbf-mono{font-family:var(--mono,ui-monospace,SFMono-Regular,Consolas,monospace);font-variant-numeric:tabular-nums;font-size:11.5px;}',
      '.wbf-serif{font-family:var(--serif,Georgia,"Times New Roman",serif);}',
      '.wbf-err{color:var(--warn,var(--danger,#a2332d));font-size:12px;font-weight:600;margin:6px 0 0;}',
      '.wbf-status-line{font-size:12px;color:var(--muted,#5e655d);margin-top:8px;min-height:1.3em;}',
      '.wbf-kbd{display:inline-block;padding:1px 5px;border:1px solid var(--line,#dedfd7);border-radius:3px;font:600 10.5px/1.4 var(--mono,monospace);background:var(--paper,#f7f6f2);color:var(--ink,#242822);}',
      '.wbf-btn-sm{min-height:28px;padding:3px 9px;font-size:12px;}',
      '.wbf-chip{display:inline-flex;align-items:center;gap:5px;padding:2px 7px;border:1px solid var(--line,#dedfd7);border-radius:4px;font-size:11px;font-weight:600;background:var(--paper,#f7f6f2);}',
      '.wbf-chip-accent{border-color:var(--accent,#285748);color:var(--accent,#285748);}',
      '.wbf-stack{display:grid;gap:10px;}',
      '.wbf-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}',
      '.wbf-split-proof{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(175px,.85fr);gap:14px;align-items:start;}',
      '.wbf-proof-sheet{background:var(--paper,#f7f3eb);border:1px solid var(--line,#d6c8b8);border-top:2px solid var(--accent,#862f41);padding:14px;border-radius:2px;}',
      '.wbf-proof-margin{border-left:1px solid var(--line,#d6c8b8);padding-left:12px;font-size:12px;}',
      '.wbf-proof-kicker{font:600 10.5px/1.3 var(--mono,monospace);text-transform:uppercase;letter-spacing:.07em;color:var(--muted,#705f54);display:block;margin-bottom:4px;}',
      '.wbf-proof-title{font-family:var(--serif,Georgia,serif);font-size:17px;font-weight:500;letter-spacing:-.02em;margin:0 0 6px;line-height:1.18;}',
      '.wbf-proof-rule{border-top:1px solid var(--line,#d6c8b8);padding-top:9px;margin-top:9px;}',
      '.wbf-console-shell{display:grid;grid-template-columns:minmax(150px,.68fr) minmax(0,1.32fr);gap:1px;background:var(--line,#38454e);border:1px solid var(--line,#38454e);border-radius:4px;overflow:hidden;}',
      '.wbf-console-pane{background:var(--surface,var(--paper,#151a20));padding:11px;min-width:0;}',
      '.wbf-console-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;background:var(--paper,#151a20);border-bottom:1px solid var(--line,#38454e);font:600 11px/1.3 var(--mono,monospace);}',
      '.wbf-console-kv{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 10px;font:11.5px/1.45 var(--mono,monospace);margin:6px 0 0;}',
      '.wbf-console-kv dt{color:var(--muted,#a2b0bb);}',
      '.wbf-console-kv dd{margin:0;overflow-wrap:anywhere;}',
      '.wbf-studio-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:10px 12px;border:1px solid var(--line,#dedfd7);border-radius:10px;background:var(--surface,var(--paper,#fff));}',
      '.wbf-canvas{position:relative;min-height:142px;border:1px solid var(--line,#dedfd7);border-radius:8px;overflow:hidden;background:radial-gradient(var(--line,#c8cdc2) 1px,transparent 1px) 0 0/14px 14px,var(--paper,#f7f6f2);}',
      '.wbf-dir-proof .wbf-canvas{border-radius:2px;background:linear-gradient(to bottom,transparent 23px,var(--line,#d6c8b8) 24px) 0 0/100% 24px,var(--paper,#f7f3eb);}',
      '.wbf-dir-console .wbf-canvas{border-radius:3px;background:linear-gradient(90deg,rgba(125,230,214,.06) 1px,transparent 1px) 0 0/20px 20px,linear-gradient(rgba(125,230,214,.06) 1px,transparent 1px) 0 0/20px 20px,var(--paper,#151a20);}',
      '.wbf-mock-ui{position:absolute;inset:12px;border:1px solid var(--line,#dedfd7);background:var(--surface,var(--paper,#fff));border-radius:6px;padding:10px;display:grid;gap:6px;align-content:start;pointer-events:none;opacity:.88;}',
      '.wbf-mock-bar{height:8px;border-radius:4px;background:var(--line,#dedfd7);width:55%;}',
      '.wbf-mock-bar.short{width:32%;}',
      '.wbf-mock-card{height:38px;border:1px dashed var(--line,#dedfd7);border-radius:4px;}',
      '.wbf-point-layer{position:absolute;inset:0;width:100%;height:100%;border:2px solid var(--accent,#285748);background:color-mix(in srgb,var(--accent,#285748) 8%,transparent);cursor:crosshair;padding:0;border-radius:0;z-index:2;}',
      '.wbf-point-layer:focus-visible{outline:2px solid var(--accent,#285748);outline-offset:-4px;}',
      '.wbf-reticle{position:absolute;transform:translate(-50%,-50%);width:24px;height:24px;border-radius:50%;border:2px solid #fff;background:var(--accent,#285748);color:#fff;display:grid;place-items:center;font:700 12px/1 var(--mono,monospace);box-shadow:0 2px 6px rgba(0,0,0,.28);pointer-events:none;z-index:3;}',
      '.wbf-dir-console .wbf-reticle{border-radius:3px;color:var(--paper,#151a20);border-color:var(--paper,#151a20);}',
      '.wbf-marker{position:absolute;transform:translate(-50%,-50%);min-width:25px;min-height:25px;height:25px;padding:0 5px;border-radius:50%;border:2px solid #fff;background:var(--accent,#285748);color:#fff;font:700 11px/1 var(--sans,sans-serif);display:inline-grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.28);z-index:3;cursor:pointer;}',
      '.wbf-dir-console .wbf-marker{border-radius:4px;color:var(--paper,#151a20);border-color:var(--paper,#151a20);}',
      '.wbf-dir-proof .wbf-marker{border-radius:2px;font-family:var(--serif,Georgia,serif);}',
      '.wbf-marker.selected{background:#153eae;color:#fff;transform:translate(-50%,-50%) scale(1.12);box-shadow:0 0 0 3px color-mix(in srgb,#153eae 30%,transparent);}',
      '.wbf-dir-console .wbf-marker.selected{background:var(--ink,#eef4f4);color:var(--paper,#151a20);box-shadow:0 0 0 2px var(--accent,#7de6d6);}',
      '.wbf-marker.draft{background:#153eae;color:#fff;pointer-events:none;border-style:dashed;}',
      '.wbf-dir-proof .wbf-marker.draft{background:var(--ink,#322923);}',
      '.wbf-dir-console .wbf-marker.draft{background:transparent;color:var(--accent,#7de6d6);border:1.5px dashed var(--accent,#7de6d6);}',
      '.wbf-hint{padding:7px 10px;border-radius:6px;background:color-mix(in srgb,var(--accent,#285748) 12%,var(--paper,#f7f6f2));border:1px solid color-mix(in srgb,var(--accent,#285748) 32%,var(--line,#dedfd7));font-size:12px;color:var(--ink,#242822);}',
      '.wbf-thread{border:1px solid var(--line,#dedfd7);border-radius:8px;padding:10px;background:var(--surface,var(--paper,#fff));transition:border-color .12s;}',
      '.wbf-dir-proof .wbf-thread{border-radius:2px;border-left:2px solid var(--line,#d6c8b8);}',
      '.wbf-dir-console .wbf-thread{border-radius:3px;}',
      '.wbf-thread.selected{border-color:var(--accent,#285748);box-shadow:inset 0 0 0 1px var(--accent,#285748);}',
      '.wbf-thread-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.wbf-thread-meta{display:flex;flex-wrap:wrap;gap:4px 8px;margin-top:6px;font-size:11.5px;color:var(--muted,#5e655d);}',
      '.wbf-reply{border-left:2px solid var(--accent,#285748);padding-left:9px;margin-top:8px;}',
      '.wbf-pick-zone{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:10px;border:1px solid var(--line,#dedfd7);border-radius:8px;background:var(--paper,#f7f6f2);}',
      '.wbf-pick-target{padding:8px;border:1px dashed var(--line,#dedfd7);border-radius:5px;background:var(--surface,var(--paper,#fff));text-align:left;font-size:12px;}',
      '.wbf-pick-zone.armed .wbf-pick-target{cursor:crosshair;border-color:var(--accent,#285748);}',
      '.wbf-pick-zone.armed .wbf-pick-target:hover{background:color-mix(in srgb,var(--accent,#285748) 12%,var(--surface,#fff));}',
      '.wbf-dialog{width:min(calc(100vw - 28px),500px);padding:18px;border:1px solid var(--line,#dedfd7);border-radius:12px;background:var(--surface,var(--paper,#fff));color:var(--ink,#242822);box-shadow:0 20px 60px rgba(0,0,0,.32);}',
      '.wbf-dir-proof .wbf-dialog{border-radius:2px;border-top:3px solid var(--accent,#862f41);}',
      '.wbf-dir-console .wbf-dialog{border-radius:4px;border-color:var(--accent,#7de6d6);}',
      '.wbf-dialog::backdrop{background:rgba(16,22,20,.52);}',
      '.wbf-dialog h3{margin:0 0 8px;font-size:16px;}',
      '.wbf-dialog textarea,.wbf-dialog input,.wbf-dialog select{width:100%;max-width:100%;min-width:0;}',
      '.wbf-toast{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border-radius:8px;background:var(--ink,#22382e);color:var(--paper,#fff);font-size:12.5px;font-weight:550;box-shadow:0 4px 12px rgba(0,0,0,.2);}',
      '.wbf-dir-proof .wbf-toast{border-radius:2px;border-left:3px solid var(--accent,#862f41);}',
      '.wbf-dir-console .wbf-toast{border-radius:3px;border:1px solid var(--accent,#7de6d6);background:var(--surface,#1c242b);color:var(--ink,#eef4f4);}',
      '.wbf-progress{height:3px;border-radius:2px;background:var(--line,#dedfd7);overflow:hidden;margin-top:6px;}',
      '.wbf-progress > i{display:block;height:100%;background:var(--accent,#285748);transition:width .12s linear;}',
      '.wbf-empty-box{display:grid;justify-items:start;gap:8px;padding:16px;border:1px dashed var(--line,#c1c7bd);border-radius:10px;background:var(--paper,#f7f6f2);}',
      '.wbf-dir-proof .wbf-empty-box{border-radius:2px;border-style:solid;border-top:2px solid var(--accent,#862f41);}',
      '.wbf-dir-console .wbf-empty-box{border-radius:3px;font-family:var(--mono,monospace);}',
      '.wbf-skel{height:10px;border-radius:4px;background:color-mix(in srgb,var(--muted,#888) 22%,transparent);}',
      '.wbf-spin{display:inline-block;width:13px;height:13px;border:2px solid var(--line,#ccc);border-top-color:var(--accent,#285748);border-radius:50%;animation:wbfspin .8s linear infinite;vertical-align:-2px;}',
      '@keyframes wbfspin{to{transform:rotate(360deg);}}',
      '@media(max-width:560px){.wbf-grid2,.wbf-split-proof,.wbf-console-shell,.wbf-pick-zone{grid-template-columns:1fr;}.wbf-proof-margin{border-left:0;border-top:1px solid var(--line,#d6c8b8);padding-left:0;padding-top:10px;}}'
    ].join('\n');
    document.head.appendChild(style);
  }

  // Helper to open/close native <dialog> safely inside sandboxes
  function openModal(dlg, triggerEl) {
    if (!dlg) return;
    dlg._wbfTrigger = triggerEl || null;
    try {
      if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
      else dlg.setAttribute('open', '');
    } catch (_) {
      dlg.setAttribute('open', '');
    }
    var focusTarget = dlg.querySelector('textarea:not(:disabled), select:not(:disabled), input:not(:disabled), button.primary:not(:disabled), button:not(:disabled)');
    if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
  }

  function closeModal(dlg) {
    if (!dlg) return;
    if (dlg.dataset.pending === 'true') return false;
    try {
      if (typeof dlg.close === 'function' && dlg.open) dlg.close();
      else dlg.removeAttribute('open');
    } catch (_) {
      dlg.removeAttribute('open');
    }
    if (dlg._wbfTrigger && typeof dlg._wbfTrigger.focus === 'function') {
      dlg._wbfTrigger.focus();
    }
    return true;
  }

  function wireModalEscape(dlg, onClose) {
    if (!dlg) return;
    dlg.addEventListener('cancel', function (e) {
      if (dlg.dataset.pending === 'true') {
        e.preventDefault();
        return;
      }
      if (typeof onClose === 'function') onClose('escape');
    });
    dlg.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (dlg.dataset.pending === 'true') {
          e.preventDefault();
          return;
        }
        if (!dlg.open && dlg.hasAttribute('open')) {
          e.preventDefault();
          closeModal(dlg);
          if (typeof onClose === 'function') onClose('escape');
        }
      }
    });
    dlg.addEventListener('close', function () {
      if (typeof onClose === 'function') onClose('close');
    });
  }

  // =========================================================================
  // 1. BEFORE / AFTER LABELS
  // =========================================================================
  PARTS.push({
    id: 'fb-compare-labels',
    title: 'Before / after comparison labels',
    group: 'Comparison',
    source: 'public/app.js · panel() & workspaceMarkup()',
    states: ['temporary', 'pinned', 'same-frame', 'cross-frame'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'temporary';
      var isPinned = st === 'pinned';
      var isCross = st === 'cross-frame';
      var left = { side: 'Before', raw: 'Left', frame: 'Review screen', rev: 'r3 · Baseline · Codex' };
      var right = isCross
        ? { side: 'After', raw: 'Right', frame: 'Checkout summary', rev: 'r2 · Sticky total bar · Claude' }
        : { side: 'After', raw: 'Right', frame: 'Review screen', rev: 'r4 · Quiet toolbar · Neon' };
      var statusText = isPinned ? 'Pinned comparison · #pin-8f2a' : 'Temporary comparison';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="compare-labels">' +
          '<div class="row" style="justify-content:space-between;margin-bottom:8px;">' +
            '<div><span class="wbf-proof-kicker">Comparison Folio · ' + esc(statusText) + '</span>' +
            '<h3 class="wbf-proof-title" data-wbf-heading>' + esc(isPinned ? 'Quiet toolbar sign-off' : 'Side-by-side proof') + '</h3></div>' +
            '<div class="row"><button type="button" class="wbf-btn-sm" data-wbf-swap>Swap plates</button>' +
            '<button type="button" class="wbf-btn-sm" data-wbf-focus="both" aria-pressed="true">Both</button></div>' +
          '</div>' +
          '<div class="wbf-grid2 wbf-proof-rule">' +
            '<div class="panel" data-wbf-side="left" style="padding:10px;">' +
              '<span class="wbf-proof-kicker">Plate A · <span data-wbf-label-a>' + esc(left.side) + '</span></span>' +
              '<strong class="wbf-serif" style="font-size:15px;" data-wbf-frame-a>' + esc(left.frame) + '</strong>' +
              '<div class="wbf-muted" style="font-size:12px;" data-wbf-rev-a>' + esc(left.rev) + '</div>' +
            '</div>' +
            '<div class="panel" data-wbf-side="right" style="padding:10px;">' +
              '<span class="wbf-proof-kicker">Plate B · <span data-wbf-label-b>' + esc(right.side) + '</span></span>' +
              '<strong class="wbf-serif" style="font-size:15px;" data-wbf-frame-b>' + esc(right.frame) + '</strong>' +
              '<div class="wbf-muted" style="font-size:12px;" data-wbf-rev-b>' + esc(right.rev) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="compare-labels">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane">' +
              '<div class="wbf-muted wbf-mono" style="margin-bottom:6px;">DIFF CHANNELS</div>' +
              '<div class="wbf-stack" style="gap:6px;">' +
                '<button type="button" class="wbf-btn-sm" data-wbf-focus="left" aria-pressed="false">A · BEFORE</button>' +
                '<button type="button" class="wbf-btn-sm" data-wbf-focus="right" aria-pressed="false">B · AFTER</button>' +
                '<button type="button" class="wbf-btn-sm" data-wbf-swap>Swap A↔B <span class="wbf-kbd">X</span></button>' +
              '</div>' +
              '<dl class="wbf-console-kv"><dt>STATUS</dt><dd>' + esc(isPinned ? 'PINNED' : 'EPHEMERAL') + '</dd><dt>MODE</dt><dd>' + esc(isCross ? 'CROSS_FRAME' : 'SAME_FRAME') + '</dd></dl>' +
            '</div>' +
            '<div class="wbf-console-pane" style="padding:0;">' +
              '<div class="wbf-console-bar"><span>COMPARE HEADER</span><span class="token">' + esc(isPinned ? 'pin:8f2a' : 'temp') + '</span></div>' +
              '<div class="wbf-grid2" style="padding:10px;">' +
                '<div class="panel" data-wbf-side="left" style="padding:9px;">' +
                  '<div class="row" style="gap:6px;"><span class="token">LEFT / <span data-wbf-label-a>' + esc(left.side.toUpperCase()) + '</span></span></div>' +
                  '<div class="wbf-mono" style="margin-top:6px;font-weight:600;" data-wbf-frame-a>' + esc(left.frame) + '</div>' +
                  '<div class="wbf-mono wbf-muted" data-wbf-rev-a>' + esc(left.rev) + '</div>' +
                '</div>' +
                '<div class="panel" data-wbf-side="right" style="padding:9px;">' +
                  '<div class="row" style="gap:6px;"><span class="token" style="border-color:var(--accent);color:var(--accent);">RIGHT / <span data-wbf-label-b>' + esc(right.side.toUpperCase()) + '</span></span></div>' +
                  '<div class="wbf-mono" style="margin-top:6px;font-weight:600;" data-wbf-frame-b>' + esc(right.frame) + '</div>' +
                  '<div class="wbf-mono wbf-muted" data-wbf-rev-b>' + esc(right.rev) + '</div>' +
                '</div>' +
              '</div>' +
              '<div class="wbf-status-line wbf-mono" style="padding:0 10px 8px;" data-wbf-out aria-live="polite"></div>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio: contextual UI
      return '<div class="wbf-root wbf-dir-studio wbf-stack" data-wbf-comp="compare-labels">' +
        '<div class="wbf-studio-bar">' +
          '<div><strong>' + esc(isPinned ? 'Pinned comparison' : 'Comparison') + '</strong> ' +
          '<span class="wbf-muted" style="font-size:12px;">' + esc(statusText) + '</span></div>' +
          '<div class="row">' +
            '<button type="button" class="wbf-btn-sm" data-wbf-focus="left" aria-pressed="false">Focus Left</button>' +
            '<button type="button" class="wbf-btn-sm" data-wbf-focus="right" aria-pressed="false">Focus Right</button>' +
            '<button type="button" class="wbf-btn-sm" data-wbf-swap>' + svgIcon('compare') + ' Swap</button>' +
          '</div>' +
        '</div>' +
        '<div class="wbf-grid2">' +
          '<div class="panel" data-wbf-side="left" style="padding:10px;border-radius:8px;">' +
            '<div class="row" style="gap:6px;"><span class="token" data-wbf-label-a>Left · ' + esc(left.side) + '</span><strong data-wbf-frame-a>' + esc(left.frame) + '</strong></div>' +
            '<div class="wbf-muted" style="margin-top:4px;font-size:12px;" data-wbf-rev-a>' + esc(left.rev) + '</div>' +
          '</div>' +
          '<div class="panel" data-wbf-side="right" style="padding:10px;border-radius:8px;">' +
            '<div class="row" style="gap:6px;"><span class="token" style="border-color:var(--accent);color:var(--accent);" data-wbf-label-b>Right · ' + esc(right.side) + '</span><strong data-wbf-frame-b>' + esc(right.frame) + '</strong></div>' +
            '<div class="wbf-muted" style="margin-top:4px;font-size:12px;" data-wbf-rev-b>' + esc(right.rev) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var swapped = false;
      var out = root.querySelector('[data-wbf-out]');
      var fa = root.querySelector('[data-wbf-frame-a]');
      var ra = root.querySelector('[data-wbf-rev-a]');
      var fb = root.querySelector('[data-wbf-frame-b]');
      var rb = root.querySelector('[data-wbf-rev-b]');
      var leftBox = root.querySelector('[data-wbf-side="left"]');
      var rightBox = root.querySelector('[data-wbf-side="right"]');

      var swapBtn = root.querySelector('[data-wbf-swap]');
      if (swapBtn) {
        swapBtn.addEventListener('click', function () {
          swapped = !swapped;
          var tmpF = fa.textContent;
          var tmpR = ra.textContent;
          fa.textContent = fb.textContent;
          ra.textContent = rb.textContent;
          fb.textContent = tmpF;
          rb.textContent = tmpR;
          var msg = 'Swapped comparison sides (' + fa.textContent + ' ↔ ' + fb.textContent + ').';
          if (out) out.textContent = msg;
          emit(ctx.notify, msg);
        });
      }

      var focusBtns = root.querySelectorAll('[data-wbf-focus]');
      Array.prototype.forEach.call(focusBtns, function (btn) {
        btn.addEventListener('click', function () {
          var target = btn.getAttribute('data-wbf-focus');
          Array.prototype.forEach.call(focusBtns, function (b) {
            b.setAttribute('aria-pressed', String(b === btn));
          });
          if (leftBox && rightBox) {
            leftBox.style.outline = target === 'left' ? '2px solid var(--accent)' : '';
            rightBox.style.outline = target === 'right' ? '2px solid var(--accent)' : '';
          }
          var msg = target === 'both' ? 'Showing both comparison plates.' : 'Focused ' + target + ' comparison panel.';
          if (out) out.textContent = msg;
          emit(ctx.notify, msg);
        });
      });
    }
  });

  // =========================================================================
  // 2. EDIT-PAIR DIALOG (4 SELECTS + SAME-REVISION ERROR + REAL MODAL)
  // =========================================================================
  PARTS.push({
    id: 'fb-edit-pair-dialog',
    title: 'Edit-pair comparison dialog',
    group: 'Comparison',
    source: 'public/app.js · compareDialog() & dialog submit',
    states: ['default', 'same-revision-error', 'cross-frame', 'unavailable-error'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'default';
      var uid = nextUid('pair');

      var lf = 'review-screen', lr = 'r4';
      var rf = st === 'cross-frame' ? 'checkout-summary' : 'review-screen';
      var rr = st === 'same-revision-error' ? 'r4' : (st === 'cross-frame' ? 'r2' : 'r3');
      var initErr = st === 'same-revision-error'
        ? 'Select a different frame or revision for one side.'
        : (st === 'unavailable-error' ? 'Select two available revisions.' : '');

      function buildFields(prefix) {
        var extraRev = st === 'unavailable-error' ? '<option value="r99-missing" selected>r99 · Removed revision</option>' : '';
        return '<div class="wbf-grid2">' +
          '<div>' +
            '<label class="label" for="' + prefix + '-lf">Left frame</label>' +
            '<select id="' + prefix + '-lf" data-wbf-select="left-frame">' + frameOptionsHtml(lf) + '</select>' +
            '<label class="label" for="' + prefix + '-lr">Left revision</label>' +
            '<select id="' + prefix + '-lr" data-wbf-select="left-revision">' + revOptionsHtml(lf, lr) + '</select>' +
          '</div>' +
          '<div>' +
            '<label class="label" for="' + prefix + '-rf">Right frame</label>' +
            '<select id="' + prefix + '-rf" data-wbf-select="right-frame">' + frameOptionsHtml(rf) + '</select>' +
            '<label class="label" for="' + prefix + '-rr">Right revision</label>' +
            '<select id="' + prefix + '-rr" data-wbf-select="right-revision">' + revOptionsHtml(rf, rr) + extraRev + '</select>' +
          '</div>' +
        '</div>';
      }

      var modalHtml = '<dialog class="wbf-dialog" id="' + uid + '-dlg" aria-labelledby="' + uid + '-dlg-h">' +
        '<h3 id="' + uid + '-dlg-h"' + (dir === 'proof' ? ' class="wbf-serif"' : '') + '>Compare revisions</h3>' +
        buildFields(uid + '-m') +
        '<p class="wbf-err" role="alert" data-wbf-m-err' + (initErr ? '' : ' hidden') + '>' + esc(initErr) + '</p>' +
        '<div class="row" style="justify-content:flex-end;margin-top:12px;">' +
          '<button type="button" data-wbf-m-cancel>Cancel</button>' +
          '<button type="button" class="primary" data-wbf-m-submit>Open comparison</button>' +
        '</div>' +
      '</dialog>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="edit-pair">' +
          '<div class="wbf-split-proof">' +
            '<div>' +
              '<span class="wbf-proof-kicker">Comparison Sheet · 4 Selectors</span>' +
              '<h3 class="wbf-proof-title">Compare revisions</h3>' +
              buildFields(uid + '-i') +
              '<p class="wbf-err" role="alert" data-wbf-i-err' + (initErr ? '' : ' hidden') + '>' + esc(initErr) + '</p>' +
              '<div class="row wbf-proof-rule" style="justify-content:flex-end;">' +
                '<button type="button" data-wbf-i-reset>Reset pair</button>' +
                '<button type="button" class="primary" data-wbf-i-submit>Open comparison</button>' +
              '</div>' +
            '</div>' +
            '<aside class="wbf-proof-margin">' +
              '<span class="wbf-proof-kicker">Dialog modal</span>' +
              '<p class="wbf-muted" style="margin:0 0 8px;">Choose a different revision for each side.</p>' +
              '<button type="button" class="wbf-btn-sm" data-wbf-launch>Choose revisions</button>' +
              '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
            '</aside>' +
          '</div>' +
          modalHtml +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="edit-pair">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane">' +
              '<div class="wbf-mono wbf-muted" style="margin-bottom:6px;">PAIR COMMAND</div>' +
              '<button type="button" class="primary wbf-btn-sm" style="width:100%;" data-wbf-launch>' + svgIcon('compare') + ' Edit pair modal</button>' +
              '<button type="button" class="wbf-btn-sm" style="width:100%;margin-top:6px;" data-wbf-make-same>Use same revision</button>' +
              '<dl class="wbf-console-kv"><dt>KEYS</dt><dd><span class="wbf-kbd">Esc</span> close</dd><dt>RULE</dt><dd>left ≠ right</dd></dl>' +
            '</div>' +
            '<div class="wbf-console-pane">' +
              buildFields(uid + '-i') +
              '<p class="wbf-err" role="alert" data-wbf-i-err' + (initErr ? '' : ' hidden') + '>' + esc(initErr) + '</p>' +
              '<div class="row" style="justify-content:space-between;margin-top:10px;">' +
                '<span class="wbf-mono wbf-muted" data-wbf-out aria-live="polite">' + (initErr ? '' : 'Ready') + '</span>' +
                '<div class="row"><button type="button" class="wbf-btn-sm" data-wbf-i-reset>Reset</button>' +
                '<button type="button" class="primary wbf-btn-sm" data-wbf-i-submit>Open comparison</button></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          modalHtml +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio panel" style="padding:14px;border-radius:12px;" data-wbf-comp="edit-pair">' +
        '<div class="row" style="justify-content:space-between;margin-bottom:8px;">' +
          '<strong>Compare revisions</strong>' +
          '<button type="button" class="wbf-btn-sm" data-wbf-launch>' + svgIcon('compare') + ' Choose revisions</button>' +
        '</div>' +
        buildFields(uid + '-i') +
        '<p class="wbf-err" role="alert" data-wbf-i-err' + (initErr ? '' : ' hidden') + '>' + esc(initErr) + '</p>' +
        '<div class="row" style="justify-content:flex-end;margin-top:10px;">' +
          '<button type="button" class="wbf-btn-sm" data-wbf-i-reset>Cancel / Reset</button>' +
          '<button type="button" class="primary wbf-btn-sm" data-wbf-i-submit>Open comparison</button>' +
        '</div>' +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
        modalHtml +
      '</div>';
    },
    bind: function (root, ctx) {
      var out = root.querySelector('[data-wbf-out]');
      var dlg = root.querySelector('dialog');
      var launch = root.querySelector('[data-wbf-launch]');

      function wireScope(container, errSelector, submitSel, cancelSel, isModal) {
        var lf = container.querySelector('[data-wbf-select="left-frame"]');
        var lr = container.querySelector('[data-wbf-select="left-revision"]');
        var rf = container.querySelector('[data-wbf-select="right-frame"]');
        var rr = container.querySelector('[data-wbf-select="right-revision"]');
        var err = container.querySelector(errSelector);
        var submit = container.querySelector(submitSel);
        var cancel = container.querySelector(cancelSel);

        function clearErr() {
          if (err) { err.hidden = true; err.textContent = ''; }
        }
        function showErr(msg) {
          if (err) { err.hidden = false; err.textContent = msg; }
          emit(ctx.notify, msg);
        }
        function syncRev(frameSel, revSel) {
          var f = frameById(frameSel.value);
          var latest = f.revisions[f.revisions.length - 1];
          revSel.innerHTML = revOptionsHtml(f.id, latest.id);
          clearErr();
        }
        if (lf && lr) lf.addEventListener('change', function () { syncRev(lf, lr); });
        if (rf && rr) rf.addEventListener('change', function () { syncRev(rf, rr); });
        if (lr) lr.addEventListener('change', clearErr);
        if (rr) rr.addEventListener('change', clearErr);

        function validateAndSubmit() {
          var leftValid = frameById(lf.value).revisions.some(function (r) { return r.id === lr.value; });
          var rightValid = frameById(rf.value).revisions.some(function (r) { return r.id === rr.value; });
          if (!leftValid || !rightValid) {
            showErr('Select two available revisions.');
            return;
          }
          if (lf.value === rf.value && lr.value === rr.value) {
            showErr('Select a different frame or revision for one side.');
            return;
          }
          clearErr();
          var summary = 'Opened comparison: ' + frameById(lf.value).title + ' (' + lr.value + ') ↔ ' + frameById(rf.value).title + ' (' + rr.value + ')';
          if (out) out.textContent = summary;
          if (isModal) closeModal(dlg);
          emit(ctx.notify, summary);
        }

        if (submit) submit.addEventListener('click', validateAndSubmit);
        if (cancel) {
          cancel.addEventListener('click', function () {
            clearErr();
            if (isModal) {
              closeModal(dlg);
              if (out) out.textContent = 'Comparison dialog cancelled.';
              emit(ctx.notify, 'Comparison dialog cancelled.');
            } else {
              lf.value = 'review-screen';
              lr.innerHTML = revOptionsHtml('review-screen', 'r4');
              rf.value = 'review-screen';
              rr.innerHTML = revOptionsHtml('review-screen', 'r3');
              if (out) out.textContent = 'Pair reset to r4 ↔ r3.';
            }
          });
        }
        return { lf: lf, lr: lr, rf: rf, rr: rr };
      }

      var inlineScope = root.querySelector('[data-wbf-i-err]').parentElement.parentElement;
      var inlineCtrl = wireScope(root, '[data-wbf-i-err]', '[data-wbf-i-submit]', '[data-wbf-i-reset]', false);
      var modalCtrl = wireScope(dlg, '[data-wbf-m-err]', '[data-wbf-m-submit]', '[data-wbf-m-cancel]', true);

      var makeSame = root.querySelector('[data-wbf-make-same]');
      if (makeSame && inlineCtrl.lf) {
        makeSame.addEventListener('click', function () {
          inlineCtrl.rf.value = inlineCtrl.lf.value;
          inlineCtrl.rr.innerHTML = revOptionsHtml(inlineCtrl.lf.value, inlineCtrl.lr.value);
          root.querySelector('[data-wbf-i-submit]').click();
        });
      }

      if (launch && dlg) {
        launch.addEventListener('click', function () {
          // Sync current inline values into real modal
          if (modalCtrl.lf && inlineCtrl.lf) {
            modalCtrl.lf.value = inlineCtrl.lf.value;
            modalCtrl.lr.innerHTML = inlineCtrl.lr.innerHTML;
            modalCtrl.lr.value = inlineCtrl.lr.value;
            modalCtrl.rf.value = inlineCtrl.rf.value;
            modalCtrl.rr.innerHTML = inlineCtrl.rr.innerHTML;
            modalCtrl.rr.value = inlineCtrl.rr.value;
          }
          openModal(dlg, launch);
        });
        wireModalEscape(dlg, function (reason) {
          if (reason === 'escape' && out) out.textContent = 'Closed Compare dialog via Escape.';
        });
      }
      void inlineScope;
    }
  });

  // =========================================================================
  // 3. COMPARE PIN BUTTON (STATES, EXISTING PIN, FAILED PIN)
  // =========================================================================
  PARTS.push({
    id: 'fb-compare-pin',
    title: 'Compare pin button & states',
    group: 'Comparison',
    source: 'public/app.js · workspaceMarkup() & savePin()',
    states: ['unpinned', 'pinning', 'pinned', 'existing-pin', 'failed-pin'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'unpinned';
      var isPinned = st === 'pinned';
      var isPinning = st === 'pinning';
      var btnLabel = isPinning ? 'Pinning…' : (isPinned ? 'Pinned' : 'Pin comparison');
      var disabledAttr = (isPinned || isPinning) ? ' disabled' : '';
      var initMsg = st === 'existing-pin'
        ? 'Matching saved pin exists for 1280 × 800px — click to jump to it.'
        : (st === 'failed-pin' ? 'Last save failed: Network error (503). Click to retry.' : (isPinned ? 'Comparison pinned.' : 'Temporary comparison · unsaved'));

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="compare-pin">' +
          '<div class="wbf-split-proof">' +
            '<div>' +
              '<span class="wbf-proof-kicker">Comparison Record</span>' +
              '<h3 class="wbf-proof-title" data-wbf-pin-title>' + esc(isPinned ? 'Pinned comparison' : 'Temporary comparison') + '</h3>' +
              '<p class="wbf-muted" style="margin:0 0 10px;">Review screen r4 ↔ r3 · <span class="wbf-mono" data-wbf-vp>1280 × 800px</span></p>' +
              '<div class="row">' +
                '<button type="button" class="primary" data-wbf-pin-btn' + disabledAttr + '>' + (isPinning ? '' : svgIcon('pin')) + esc(btnLabel) + '</button>' +
                '<button type="button" class="wbf-btn-sm" data-wbf-resize>Switch to 768×1024</button>' +
              '</div>' +
            '</div>' +
            '<aside class="wbf-proof-margin">' +
              '<span class="wbf-proof-kicker">Persistence note</span>' +
              '<p class="' + (st === 'failed-pin' ? 'wbf-err' : 'wbf-muted') + '" style="margin:0;" data-wbf-out aria-live="polite">' + esc(initMsg) + '</p>' +
            '</aside>' +
          '</div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="compare-pin">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane">' +
              '<div class="wbf-mono wbf-muted" style="margin-bottom:6px;">PIN ACTION</div>' +
              '<button type="button" class="primary wbf-btn-sm" style="width:100%;" data-wbf-pin-btn' + disabledAttr + '>' + (isPinning ? '' : svgIcon('pin')) + esc(btnLabel) + '</button>' +
              '<button type="button" class="wbf-btn-sm" style="width:100%;margin-top:6px;" data-wbf-resize>Viewport 768×1024</button>' +
            '</div>' +
            '<div class="wbf-console-pane">' +
              '<div class="row" style="justify-content:space-between;"><strong class="wbf-mono" data-wbf-pin-title>' + esc(isPinned ? 'PINNED' : 'EPHEMERAL') + '</strong><span class="token" data-wbf-vp>1280×800</span></div>' +
              '<dl class="wbf-console-kv"><dt>PAIR</dt><dd>review-screen:r4 ↔ r3</dd><dt>STATE</dt><dd data-wbf-state-code>' + esc(st) + '</dd></dl>' +
              '<div class="wbf-status-line wbf-mono' + (st === 'failed-pin' ? ' wbf-err' : '') + '" data-wbf-out aria-live="polite">' + esc(initMsg) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio wbf-stack" data-wbf-comp="compare-pin">' +
        '<div class="wbf-studio-bar">' +
          '<div><strong data-wbf-pin-title>' + esc(isPinned ? 'Pinned comparison' : 'Comparison') + '</strong> ' +
          '<span class="token" data-wbf-vp>1280 × 800px</span></div>' +
          '<div class="row">' +
            '<button type="button" class="wbf-btn-sm" data-wbf-resize>Change viewport</button>' +
            '<button type="button" class="primary wbf-btn-sm" data-wbf-pin-btn' + disabledAttr + '>' + (isPinning ? '' : svgIcon('pin')) + esc(btnLabel) + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="wbf-status-line' + (st === 'failed-pin' ? ' wbf-err' : '') + '" data-wbf-out aria-live="polite">' + esc(initMsg) + '</div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var st = ctx.state || 'unpinned';
      var btn = root.querySelector('[data-wbf-pin-btn]');
      var resizeBtn = root.querySelector('[data-wbf-resize]');
      var title = root.querySelector('[data-wbf-pin-title]');
      var vp = root.querySelector('[data-wbf-vp]');
      var out = root.querySelector('[data-wbf-out]');
      var stateCode = root.querySelector('[data-wbf-state-code]');
      var timer = null;
      var failOnce = st === 'failed-pin';
      var wide = true;

      if (btn) {
        btn.addEventListener('click', function () {
          if (st === 'existing-pin' && wide) {
            btn.disabled = true;
            btn.innerHTML = svgIcon('pin') + 'Pinned';
            if (title) title.textContent = ctx.direction === 'console' ? 'PINNED' : 'Pinned comparison';
            if (stateCode) stateCode.textContent = 'existing-pin-opened';
            if (out) { out.classList.remove('wbf-err'); out.textContent = 'Opened the matching pinned comparison.'; }
            emit(ctx.notify, 'Opened the matching pinned comparison.');
            return;
          }
          btn.disabled = true;
          btn.textContent = 'Pinning…';
          if (stateCode) stateCode.textContent = 'pinning';
          if (out) { out.classList.remove('wbf-err'); out.textContent = 'Saving pin to workspace…'; }
          clearTimeout(timer);
          timer = setTimeout(function () {
            if (!root.isConnected) return;
            if (failOnce) {
              failOnce = false;
              btn.disabled = false;
              btn.innerHTML = svgIcon('pin') + 'Pin comparison';
              if (stateCode) stateCode.textContent = 'error';
              if (out) { out.classList.add('wbf-err'); out.textContent = 'Request failed (503). Click again to retry.'; }
              emit(ctx.notify, 'Request failed (503).');
              return;
            }
            btn.disabled = true;
            btn.innerHTML = svgIcon('pin') + 'Pinned';
            if (title) title.textContent = ctx.direction === 'console' ? 'PINNED' : 'Pinned comparison';
            if (stateCode) stateCode.textContent = 'pinned';
            if (out) { out.classList.remove('wbf-err'); out.textContent = 'Comparison pinned.'; }
            emit(ctx.notify, 'Comparison pinned.');
          }, 320);
        });
      }

      if (resizeBtn) {
        resizeBtn.addEventListener('click', function () {
          wide = !wide;
          if (vp) vp.textContent = wide ? '1280 × 800px' : '768 × 1024px';
          if (btn) {
            btn.disabled = false;
            btn.innerHTML = svgIcon('pin') + 'Pin comparison';
          }
          if (title) title.textContent = ctx.direction === 'console' ? 'EPHEMERAL' : 'Temporary comparison';
          if (stateCode) stateCode.textContent = 'unpinned-after-resize';
          if (out) { out.classList.remove('wbf-err'); out.textContent = 'Viewport changed — comparison reverted to temporary.'; }
          emit(ctx.notify, 'Viewport changed; pin unlocked.');
        });
      }
    }
  });

  // =========================================================================
  // 4. POINT PLACEMENT OVERLAY WITH KEYBOARD NUDGE
  // =========================================================================
  PARTS.push({
    id: 'fb-point-placement',
    title: 'Point placement overlay & keyboard nudge',
    group: 'Feedback',
    source: 'public/app.js · panel() point-layer & keydown nudge',
    states: ['active', 'keyboard-nudge', 'compare-sides', 'cancelled'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'active';
      var uid = nextUid('pt');
      var cancelled = st === 'cancelled';
      var initX = st === 'keyboard-nudge' ? 58 : 50;
      var initY = st === 'keyboard-nudge' ? 42 : 50;
      var hintText = 'Select a point in the preview. On the keyboard, move with the arrow keys and press Enter. Press Escape to cancel.';

      var canvasHtml = '<div class="wbf-canvas" data-wbf-stage>' +
        '<div class="wbf-mock-ui"><div class="wbf-mock-bar"></div><div class="wbf-mock-bar short"></div><div class="wbf-mock-card"></div></div>' +
        (cancelled ? '' :
          '<button type="button" class="wbf-point-layer" data-wbf-layer data-x="' + initX + '" data-y="' + initY + '" aria-label="Place comment in the preview" aria-describedby="' + uid + '-hint"></button>' +
          '<span class="wbf-reticle" data-wbf-reticle style="left:' + initX + '%;top:' + initY + '%;" aria-hidden="true">+</span>') +
      '</div>';

      var nudgeControls = '<div class="row">' +
        '<button type="button" class="wbf-btn-sm" data-wbf-nudge="-2,0" aria-label="Nudge left">←</button>' +
        '<button type="button" class="wbf-btn-sm" data-wbf-nudge="0,-2" aria-label="Nudge up">↑</button>' +
        '<button type="button" class="wbf-btn-sm" data-wbf-nudge="0,2" aria-label="Nudge down">↓</button>' +
        '<button type="button" class="wbf-btn-sm" data-wbf-nudge="2,0" aria-label="Nudge right">→</button>' +
        '<button type="button" class="wbf-btn-sm" data-wbf-step aria-pressed="false">Step 2%</button>' +
        '<button type="button" class="primary wbf-btn-sm" data-wbf-confirm' + (cancelled ? ' disabled' : '') + '>Place here</button>' +
        '<button type="button" class="wbf-btn-sm" data-wbf-toggle>' + (cancelled ? 'Start placement' : 'Cancel placement') + '</button>' +
      '</div>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="point-placement">' +
          '<div class="wbf-split-proof">' +
            '<div class="wbf-stack">' +
              '<span class="wbf-proof-kicker">Spatial Pinning · ' + (st === 'compare-sides' ? 'Right Plate' : 'Active Plate') + '</span>' +
              '<p class="wbf-hint" id="' + uid + '-hint" role="status"' + (cancelled ? ' hidden' : '') + '>' + esc(hintText) + '</p>' +
              canvasHtml +
            '</div>' +
            '<aside class="wbf-proof-margin wbf-stack">' +
              '<span class="wbf-proof-kicker">Coordinates</span>' +
              '<div class="wbf-mono" style="font-size:15px;font-weight:600;" data-wbf-coords>' + initX + '%, ' + initY + '%</div>' +
              nudgeControls +
              '<div class="wbf-status-line" data-wbf-out aria-live="polite">' + (cancelled ? 'Placement cancelled.' : 'Focus canvas + use Arrow keys (Shift = 10%).') + '</div>' +
            '</aside>' +
          '</div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="point-placement">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">TARGETING TELEMETRY</div>' +
              '<dl class="wbf-console-kv">' +
                '<dt>POS</dt><dd data-wbf-coords>' + initX + '%, ' + initY + '%</dd>' +
                '<dt>SIDE</dt><dd>' + (st === 'compare-sides' ? 'right' : 'single') + '</dd>' +
                '<dt>KEYS</dt><dd><span class="wbf-kbd">←↑↓→</span> ±2% · <span class="wbf-kbd">⇧</span> ±10%</dd>' +
              '</dl>' +
              nudgeControls +
              '<div class="wbf-status-line wbf-mono" data-wbf-out aria-live="polite">' + (cancelled ? 'IDLE' : 'ARMED') + '</div>' +
            '</div>' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-hint wbf-mono" id="' + uid + '-hint" role="status"' + (cancelled ? ' hidden' : '') + '>' + esc(hintText) + '</div>' +
              canvasHtml +
            '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio wbf-stack" data-wbf-comp="point-placement">' +
        '<div class="wbf-studio-bar">' +
          '<div class="row">' + svgIcon('point') + '<strong>Point placement</strong><span class="token" data-wbf-coords>' + initX + '%, ' + initY + '%</span></div>' +
          nudgeControls +
        '</div>' +
        '<div class="wbf-hint" id="' + uid + '-hint" role="status"' + (cancelled ? ' hidden' : '') + '>' + esc(hintText) + '</div>' +
        canvasHtml +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite">' + (cancelled ? 'Placement cancelled.' : 'Click preview or focus overlay and press arrow keys.') + '</div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var stage = root.querySelector('[data-wbf-stage]');
      var coordsEl = root.querySelector('[data-wbf-coords]');
      var out = root.querySelector('[data-wbf-out]');
      var hint = root.querySelector('.wbf-hint');
      var toggleBtn = root.querySelector('[data-wbf-toggle]');
      var confirmBtn = root.querySelector('[data-wbf-confirm]');
      var stepBtn = root.querySelector('[data-wbf-step]');
      var armed = ctx.state !== 'cancelled';
      var coarse = false;
      var x = ctx.state === 'keyboard-nudge' ? 58 : 50;
      var y = ctx.state === 'keyboard-nudge' ? 42 : 50;

      function clamp(v) { return Math.max(0, Math.min(100, Math.round(v))); }

      function paintPos(announceText) {
        var reticle = stage && stage.querySelector('[data-wbf-reticle]');
        var layer = stage && stage.querySelector('[data-wbf-layer]');
        if (reticle) { reticle.style.left = x + '%'; reticle.style.top = y + '%'; }
        if (layer) { layer.dataset.x = String(x); layer.dataset.y = String(y); }
        if (coordsEl) coordsEl.textContent = x + '%, ' + y + '%';
        if (announceText && out) out.textContent = announceText;
      }

      function setArmed(next) {
        armed = next;
        if (hint) hint.hidden = !armed;
        if (toggleBtn) toggleBtn.textContent = armed ? 'Cancel placement' : 'Start placement';
        if (confirmBtn) confirmBtn.disabled = !armed;
        var existingLayer = stage.querySelector('[data-wbf-layer]');
        var existingRet = stage.querySelector('[data-wbf-reticle]');
        if (!armed) {
          if (existingLayer) existingLayer.remove();
          if (existingRet) existingRet.remove();
          if (out) out.textContent = 'Placement cancelled.';
          emit(ctx.notify, 'Point placement cancelled.');
        } else if (!existingLayer) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'wbf-point-layer';
          btn.setAttribute('data-wbf-layer', '');
          btn.setAttribute('aria-label', 'Place comment in the preview');
          var ret = document.createElement('span');
          ret.className = 'wbf-reticle';
          ret.setAttribute('data-wbf-reticle', '');
          ret.setAttribute('aria-hidden', 'true');
          ret.textContent = '+';
          stage.appendChild(btn);
          stage.appendChild(ret);
          wireLayer(btn);
          paintPos('Placement active at ' + x + '%, ' + y + '%.');
          btn.focus();
        }
      }

      function confirmPoint() {
        if (!armed) return;
        var msg = 'Draft point placed at ' + x + '%, ' + y + '% — ready to compose comment.';
        if (out) out.textContent = msg;
        emit(ctx.notify, msg);
      }

      function wireLayer(layer) {
        if (!layer) return;
        layer.addEventListener('click', function (e) {
          if (e.detail) {
            var rect = layer.getBoundingClientRect();
            x = clamp(((e.clientX - rect.left) / rect.width) * 100);
            y = clamp(((e.clientY - rect.top) / rect.height) * 100);
            paintPos('Clicked point ' + x + '%, ' + y + '%.');
          }
          confirmPoint();
        });
        layer.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') {
            e.preventDefault();
            setArmed(false);
            return;
          }
          var map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
          var vec = map[e.key];
          if (!vec) return;
          e.preventDefault();
          var dist = e.shiftKey ? 10 : 2;
          x = clamp(x + vec[0] * dist);
          y = clamp(y + vec[1] * dist);
          paintPos('Nudged (' + e.key + (e.shiftKey ? '+Shift' : '') + ') to ' + x + '%, ' + y + '%.');
          emit(ctx.notify, 'Point nudged to ' + x + '%, ' + y + '%.');
        });
      }

      wireLayer(stage.querySelector('[data-wbf-layer]'));

      Array.prototype.forEach.call(root.querySelectorAll('[data-wbf-nudge]'), function (btn) {
        btn.addEventListener('click', function () {
          if (!armed) setArmed(true);
          var parts = btn.getAttribute('data-wbf-nudge').split(',');
          var mult = coarse ? 5 : 1;
          x = clamp(x + Number(parts[0]) * mult);
          y = clamp(y + Number(parts[1]) * mult);
          paintPos('Nudged to ' + x + '%, ' + y + '%.');
        });
      });

      if (stepBtn) {
        stepBtn.addEventListener('click', function () {
          coarse = !coarse;
          stepBtn.setAttribute('aria-pressed', String(coarse));
          stepBtn.textContent = coarse ? 'Step 10%' : 'Step 2%';
        });
      }
      if (confirmBtn) confirmBtn.addEventListener('click', confirmPoint);
      if (toggleBtn) toggleBtn.addEventListener('click', function () { setArmed(!armed); });
    }
  });

  // =========================================================================
  // 5. DRAFT / POSTED / SELECTED NUMBERED MARKERS
  // =========================================================================
  PARTS.push({
    id: 'fb-markers',
    title: 'Draft, posted & selected markers',
    group: 'Feedback',
    source: 'public/app.js · markerAt() & updateMarkerVisibility()',
    states: ['all-states', 'draft-only', 'selected', 'filtered-hidden'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'all-states';
      var showPosted = st !== 'draft-only';
      var showDraft = st === 'all-states' || st === 'draft-only';
      var selectedNum = st === 'selected' ? 2 : (st === 'all-states' ? 1 : 0);
      var hiddenByVp = st === 'filtered-hidden';

      var markersHtml = (showPosted ? FIXTURE_THREADS.map(function (t) {
        var isSel = t.num === selectedNum;
        var hideAttr = (hiddenByVp && t.num !== 1) ? ' hidden' : '';
        return '<button type="button" class="wbf-marker' + (isSel ? ' selected' : '') + '" data-wbf-marker="' + t.num + '" style="left:' + t.x + '%;top:' + t.y + '%;" aria-label="Show comment ' + t.num + '" aria-pressed="' + (isSel ? 'true' : 'false') + '"' + hideAttr + '>' + t.num + '</button>';
      }).join('') : '') +
        (showDraft ? '<span class="wbf-marker draft" data-wbf-draft style="left:46%;top:54%;" aria-label="Draft comment point">+</span>' : '');

      var stageHtml = '<div class="wbf-canvas" data-wbf-marker-stage>' +
        '<div class="wbf-mock-ui"><div class="wbf-mock-bar"></div><div class="wbf-mock-card"></div><div class="wbf-mock-bar short"></div></div>' +
        markersHtml +
      '</div>';

      var controlsHtml = '<div class="row">' +
        '<button type="button" class="wbf-btn-sm" data-wbf-toggle-draft aria-pressed="' + (showDraft ? 'true' : 'false') + '">Draft (+)</button>' +
        '<button type="button" class="wbf-btn-sm" data-wbf-toggle-vp aria-pressed="' + (hiddenByVp ? 'true' : 'false') + '">' + (hiddenByVp ? 'Viewport mismatch' : '1280×800 match') + '</button>' +
      '</div>';

      var legendHtml = '<div class="row" style="font-size:11.5px;">' +
        '<span class="wbf-chip">1–3 Posted</span>' +
        '<span class="wbf-chip wbf-chip-accent">Active Selected</span>' +
        '<span class="wbf-chip">+ Draft</span>' +
      '</div>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="markers">' +
          '<div class="wbf-split-proof">' +
            '<div class="wbf-stack"><span class="wbf-proof-kicker">Annotated Plate · Markers</span>' + stageHtml + '</div>' +
            '<aside class="wbf-proof-margin wbf-stack">' +
              '<span class="wbf-proof-kicker">Pin Legend</span>' +
              legendHtml + controlsHtml +
              '<div class="wbf-status-line" data-wbf-out aria-live="polite">' + (selectedNum ? 'Selected comment #' + selectedNum : 'Click a numbered marker.') + '</div>' +
            '</aside>' +
          '</div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="markers">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">MARKER LAYERS</div>' +
              controlsHtml +
              '<dl class="wbf-console-kv"><dt>POSTED</dt><dd>' + (showPosted ? (hiddenByVp ? '1/3 visible' : '3/3 visible') : '0') + '</dd><dt>SELECTED</dt><dd data-wbf-sel-readout>' + (selectedNum ? '#' + selectedNum : 'none') + '</dd><dt>DRAFT</dt><dd data-wbf-draft-readout>' + (showDraft ? 'active (+)' : 'off') + '</dd></dl>' +
              '<div class="wbf-status-line wbf-mono" data-wbf-out aria-live="polite">Ready</div>' +
            '</div>' +
            '<div class="wbf-console-pane">' + stageHtml + '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio wbf-stack" data-wbf-comp="markers">' +
        '<div class="wbf-studio-bar">' + legendHtml + controlsHtml + '</div>' +
        stageHtml +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite">' + (selectedNum ? 'Comment #' + selectedNum + ' selected.' : 'Click a numbered marker to inspect.') + '</div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var out = root.querySelector('[data-wbf-out]');
      var selReadout = root.querySelector('[data-wbf-sel-readout]');
      var draftReadout = root.querySelector('[data-wbf-draft-readout]');
      var stage = root.querySelector('[data-wbf-marker-stage]');
      var markers = root.querySelectorAll('[data-wbf-marker]');
      var draftBtn = root.querySelector('[data-wbf-toggle-draft]');
      var vpBtn = root.querySelector('[data-wbf-toggle-vp]');
      var vpMismatch = ctx.state === 'filtered-hidden';

      Array.prototype.forEach.call(markers, function (btn) {
        btn.addEventListener('click', function () {
          var num = btn.getAttribute('data-wbf-marker');
          Array.prototype.forEach.call(markers, function (m) {
            var active = m === btn;
            m.classList.toggle('selected', active);
            m.setAttribute('aria-pressed', String(active));
          });
          var thread = FIXTURE_THREADS[Number(num) - 1];
          var msg = 'Selected marker #' + num + ' (' + (thread ? thread.author + ' · ' + thread.x + '%, ' + thread.y + '%' : '') + ').';
          if (out) out.textContent = msg;
          if (selReadout) selReadout.textContent = '#' + num;
          emit(ctx.notify, msg);
        });
      });

      if (draftBtn) {
        draftBtn.addEventListener('click', function () {
          var existing = stage.querySelector('[data-wbf-draft]');
          if (existing) {
            existing.remove();
            draftBtn.setAttribute('aria-pressed', 'false');
            if (draftReadout) draftReadout.textContent = 'off';
            if (out) out.textContent = 'Draft marker (+) cleared.';
          } else {
            var span = document.createElement('span');
            span.className = 'wbf-marker draft';
            span.setAttribute('data-wbf-draft', '');
            span.style.left = '46%';
            span.style.top = '54%';
            span.textContent = '+';
            stage.appendChild(span);
            draftBtn.setAttribute('aria-pressed', 'true');
            if (draftReadout) draftReadout.textContent = 'active (+)';
            if (out) out.textContent = 'Draft marker (+) shown at 46%, 54%.';
          }
        });
      }

      if (vpBtn) {
        vpBtn.addEventListener('click', function () {
          vpMismatch = !vpMismatch;
          vpBtn.setAttribute('aria-pressed', String(vpMismatch));
          vpBtn.textContent = vpMismatch ? 'Viewport mismatch' : '1280×800 match';
          Array.prototype.forEach.call(markers, function (m) {
            m.hidden = vpMismatch && m.getAttribute('data-wbf-marker') !== '1';
          });
          if (out) out.textContent = vpMismatch ? 'Markers #2 and #3 hidden (recorded on other viewport/scroll).' : 'All 3 markers visible on 1280×800.';
        });
      }
    }
  });

  // =========================================================================
  // 6. COMMENT COMPOSER DIALOG (CANCEL / POST BUSY / SAVE FAIL + REAL MODAL)
  // =========================================================================
  PARTS.push({
    id: 'fb-comment-composer',
    title: 'Comment composer dialog',
    group: 'Feedback',
    source: 'public/app.js · commentDialog() & dialog submit',
    states: ['ready', 'empty-validation', 'posting-busy', 'save-failed', 'cancelled'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'ready';
      var uid = nextUid('cmp');
      var isBusy = st === 'posting-busy';
      var initVal = st === 'empty-validation' || st === 'cancelled'
        ? ''
        : 'Tighten spacing between Edit pair and Pin comparison so they read as one cluster.';
      var initErr = st === 'empty-validation'
        ? 'Enter a comment.'
        : (st === 'save-failed' ? 'Couldn’t save comment (500). Try again.' : '');
      var metaLine = 'Review screen · r4 · Quiet toolbar · 1280 × 800px · 62%, 28%';
      var dis = isBusy ? ' disabled' : '';

      function fieldsHtml(prefix) {
        return '<p class="wbf-muted" style="margin:0 0 8px;font-size:12px;">' + esc(metaLine) + '</p>' +
          '<label class="label" for="' + prefix + '-txt">Comment</label>' +
          '<textarea id="' + prefix + '-txt" rows="3" style="width:100%;" placeholder="Describe what should change at this point…"' + dis + '>' + esc(initVal) + '</textarea>' +
          '<p class="wbf-err" role="alert" data-wbf-err' + (initErr ? '' : ' hidden') + '>' + esc(initErr) + '</p>' +
          '<div class="row" style="justify-content:space-between;margin-top:8px;">' +
            '<label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted);"><input type="checkbox" data-wbf-fail-toggle' + (st === 'save-failed' ? ' checked' : '') + dis + '> Simulate save failure</label>' +
            '<div class="row">' +
              '<button type="button" data-wbf-cancel' + dis + '>Cancel</button>' +
              '<button type="button" class="primary" data-wbf-submit' + dis + '>' + (isBusy ? 'Posting…' : 'Post comment') + '</button>' +
            '</div>' +
          '</div>';
      }

      var modalHtml = '<dialog class="wbf-dialog" id="' + uid + '-dlg" aria-labelledby="' + uid + '-dh"' + (isBusy ? ' data-pending="true"' : '') + '>' +
        '<h3 id="' + uid + '-dh"' + (dir === 'proof' ? ' class="wbf-serif"' : '') + '>Add a comment</h3>' +
        '<div data-wbf-modal-body>' + fieldsHtml(uid + '-m') + '</div>' +
      '</dialog>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="comment-composer">' +
          '<div class="wbf-split-proof">' +
            '<div data-wbf-inline-body>' +
              '<span class="wbf-proof-kicker">Editorial Note Composer</span>' +
              '<h3 class="wbf-proof-title">Add a comment</h3>' +
              fieldsHtml(uid + '-i') +
            '</div>' +
            '<aside class="wbf-proof-margin wbf-stack">' +
              '<span class="wbf-proof-kicker">Modal & Guard</span>' +
              '<button type="button" class="wbf-btn-sm" data-wbf-launch>Choose revisions</button>' +
              '<div class="wbf-status-line" data-wbf-out aria-live="polite">' + (st === 'cancelled' ? 'Draft cleared on cancel.' : (isBusy ? 'Pending lock active — Escape blocked.' : 'Ready to post.')) + '</div>' +
            '</aside>' +
          '</div>' +
          modalHtml +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="comment-composer">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">COMPOSER STATE</div>' +
              '<button type="button" class="primary wbf-btn-sm" data-wbf-launch>' + svgIcon('comment') + ' Launch modal</button>' +
              '<dl class="wbf-console-kv"><dt>MODE</dt><dd data-wbf-mode>' + esc(st) + '</dd><dt>ESC</dt><dd data-wbf-esc>' + (isBusy ? 'LOCKED' : 'CLOSES') + '</dd><dt>POST</dt><dd><span class="wbf-kbd">⌘↵</span> or click</dd></dl>' +
              '<div class="wbf-status-line wbf-mono" data-wbf-out aria-live="polite">' + (isBusy ? 'POST /api/annotate…' : 'Idle') + '</div>' +
            '</div>' +
            '<div class="wbf-console-pane" data-wbf-inline-body>' + fieldsHtml(uid + '-i') + '</div>' +
          '</div>' +
          modalHtml +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio panel" style="padding:14px;border-radius:12px;" data-wbf-comp="comment-composer">' +
        '<div class="row" style="justify-content:space-between;margin-bottom:6px;">' +
          '<strong>Add a comment</strong>' +
          '<button type="button" class="wbf-btn-sm" data-wbf-launch>' + svgIcon('comment') + ' Launch modal</button>' +
        '</div>' +
        '<div data-wbf-inline-body>' + fieldsHtml(uid + '-i') + '</div>' +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite">' + (st === 'cancelled' ? 'Cancelled — draft marker removed.' : (isBusy ? 'Posting… controls & Escape locked.' : '')) + '</div>' +
        modalHtml +
      '</div>';
    },
    bind: function (root, ctx) {
      var out = root.querySelector('[data-wbf-out]');
      var modeEl = root.querySelector('[data-wbf-mode]');
      var escEl = root.querySelector('[data-wbf-esc]');
      var dlg = root.querySelector('dialog');
      var launch = root.querySelector('[data-wbf-launch]');

      function wireBody(scope, isModal) {
        if (!scope) return null;
        var ta = scope.querySelector('textarea');
        var err = scope.querySelector('[data-wbf-err]');
        var failToggle = scope.querySelector('[data-wbf-fail-toggle]');
        var submit = scope.querySelector('[data-wbf-submit]');
        var cancel = scope.querySelector('[data-wbf-cancel]');
        var timer = null;

        function setPending(flag) {
          ta.disabled = flag;
          submit.disabled = flag;
          cancel.disabled = flag;
          if (failToggle) failToggle.disabled = flag;
          submit.textContent = flag ? 'Posting…' : 'Post comment';
          if (isModal) {
            if (flag) dlg.dataset.pending = 'true';
            else delete dlg.dataset.pending;
          }
          if (modeEl) modeEl.textContent = flag ? 'posting-busy' : 'ready';
          if (escEl) escEl.textContent = flag ? 'LOCKED' : 'CLOSES';
        }

        function doSubmit() {
          var text = ta.value.trim();
          if (!text) {
            err.hidden = false;
            err.textContent = 'Enter a comment.';
            ta.focus();
            emit(ctx.notify, 'Enter a comment.');
            return;
          }
          err.hidden = true;
          err.textContent = '';
          setPending(true);
          if (out) out.textContent = 'Posting comment…';
          clearTimeout(timer);
          timer = setTimeout(function () {
            if (!root.isConnected) return;
            var shouldFail = failToggle && failToggle.checked;
            setPending(false);
            if (shouldFail) {
              err.hidden = false;
              err.textContent = 'Couldn’t save comment (500). Try again.';
              if (modeEl) modeEl.textContent = 'save-failed';
              if (out) out.textContent = 'Save failed — draft preserved for retry.';
              emit(ctx.notify, 'Couldn’t save comment (500).');
              return;
            }
            if (isModal) closeModal(dlg);
            if (modeEl) modeEl.textContent = 'posted';
            if (out) out.textContent = 'Comment posted: “' + text.slice(0, 48) + (text.length > 48 ? '…' : '') + '”';
            emit(ctx.notify, 'Comment posted.');
          }, 420);
        }

        if (submit) submit.addEventListener('click', doSubmit);
        if (ta) {
          ta.addEventListener('keydown', function (e) {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              doSubmit();
            }
          });
        }
        if (cancel) {
          cancel.addEventListener('click', function () {
            err.hidden = true;
            if (isModal) closeModal(dlg);
            if (modeEl) modeEl.textContent = 'cancelled';
            if (out) out.textContent = 'Cancelled — draft marker removed.';
            emit(ctx.notify, 'Comment composer cancelled.');
          });
        }
        return { ta: ta, failToggle: failToggle };
      }

      var inlineCtrl = wireBody(root.querySelector('[data-wbf-inline-body]'), false);
      var modalCtrl = wireBody(root.querySelector('[data-wbf-modal-body]'), true);

      if (launch && dlg) {
        launch.addEventListener('click', function () {
          if (inlineCtrl && modalCtrl) {
            modalCtrl.ta.value = inlineCtrl.ta.value;
            if (modalCtrl.failToggle && inlineCtrl.failToggle) {
              modalCtrl.failToggle.checked = inlineCtrl.failToggle.checked;
            }
          }
          openModal(dlg, launch);
        });
        wireModalEscape(dlg, function (reason) {
          if (reason === 'escape' && out) out.textContent = 'Composer closed with Escape — draft discarded.';
        });
      }
    }
  });

  // =========================================================================
  // 7. EMPTY INSPECTOR
  // =========================================================================
  PARTS.push({
    id: 'fb-empty-inspector',
    title: 'Empty comment inspector',
    group: 'Feedback',
    source: 'public/app.js · commentInspector()',
    states: ['open-empty', 'compare-empty', 'collapsed'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'open-empty';
      var uid = nextUid('einv');
      var open = st !== 'collapsed';
      var copy = st === 'compare-empty'
        ? 'No comments on either side of this comparison.'
        : 'No comments on these revisions.';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="empty-inspector">' +
          '<div class="row" style="justify-content:space-between;">' +
            '<div><span class="wbf-proof-kicker">Margin Inspector</span><h3 class="wbf-proof-title" id="' + uid + '-h">Comments</h3></div>' +
            '<button type="button" class="wbf-btn-sm" data-wbf-toggle aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="' + uid + '-aside">' + svgIcon('comment') + (open ? 'Hide sheet' : 'Open comments') + '</button>' +
          '</div>' +
          '<aside id="' + uid + '-aside" class="wbf-proof-rule" aria-labelledby="' + uid + '-h"' + (open ? '' : ' hidden') + '>' +
            '<p class="wbf-muted" style="margin:0 0 10px;">' + esc(copy) + '</p>' +
            '<button type="button" class="primary wbf-btn-sm" data-wbf-add>' + svgIcon('point') + ' Add first note</button>' +
          '</aside>' +
          '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="empty-inspector">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane">' +
              '<div class="wbf-mono wbf-muted" style="margin-bottom:6px;">INSPECTOR DRAWER</div>' +
              '<button type="button" class="wbf-btn-sm" style="width:100%;" data-wbf-toggle aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="' + uid + '-aside">' + svgIcon('comment') + ' Comments (0)</button>' +
              '<dl class="wbf-console-kv"><dt>STATE</dt><dd data-wbf-state>' + (open ? 'OPEN' : 'COLLAPSED') + '</dd><dt>COUNT</dt><dd>0</dd></dl>' +
            '</div>' +
            '<aside id="' + uid + '-aside" class="wbf-console-pane" aria-labelledby="' + uid + '-h"' + (open ? '' : ' hidden') + '>' +
              '<div class="wbf-mono" id="' + uid + '-h" style="font-weight:600;margin-bottom:6px;">COMMENTS · 0</div>' +
              '<p class="wbf-muted" style="margin:0 0 8px;">' + esc(copy) + '</p>' +
              '<button type="button" class="primary wbf-btn-sm" data-wbf-add>' + svgIcon('point') + ' Place comment</button>' +
              '<div class="wbf-status-line wbf-mono" data-wbf-out aria-live="polite"></div>' +
            '</aside>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio wbf-stack" data-wbf-comp="empty-inspector">' +
        '<div class="wbf-studio-bar">' +
          '<strong>Inspector</strong>' +
          '<button type="button" class="wbf-btn-sm" data-wbf-toggle aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="' + uid + '-aside">' + svgIcon('comment') + ' Comments</button>' +
        '</div>' +
        '<aside id="' + uid + '-aside" class="panel" style="padding:14px;border-radius:10px;" aria-labelledby="' + uid + '-h"' + (open ? '' : ' hidden') + '>' +
          '<h3 id="' + uid + '-h" style="margin:0 0 6px;font-size:14px;">Comments</h3>' +
          '<p class="wbf-muted" style="margin:0 0 10px;">' + esc(copy) + '</p>' +
          '<button type="button" class="wbf-btn-sm" data-wbf-add>' + svgIcon('point') + ' Add comment</button>' +
        '</aside>' +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var toggle = root.querySelector('[data-wbf-toggle]');
      var aside = root.querySelector('aside');
      var addBtn = root.querySelector('[data-wbf-add]');
      var stEl = root.querySelector('[data-wbf-state]');
      var out = root.querySelector('[data-wbf-out]');

      if (toggle && aside) {
        toggle.addEventListener('click', function () {
          var next = aside.hidden;
          aside.hidden = !next;
          toggle.setAttribute('aria-expanded', String(next));
          if (stEl) stEl.textContent = next ? 'OPEN' : 'COLLAPSED';
          if (out) out.textContent = next ? 'Inspector opened.' : 'Inspector collapsed.';
          emit(ctx.notify, next ? 'Comments inspector opened.' : 'Comments inspector collapsed.');
        });
      }
      if (addBtn) {
        addBtn.addEventListener('click', function () {
          var msg = 'Armed point placement on current revision.';
          if (out) out.textContent = msg;
          emit(ctx.notify, msg);
        });
      }
    }
  });

  // =========================================================================
  // 8. THREAD HEADER & METADATA (TIME / AUTHOR / DIMS / % / ROUTE / SCROLL)
  // =========================================================================
  PARTS.push({
    id: 'fb-thread-meta',
    title: 'Thread header & location metadata',
    group: 'Feedback',
    source: 'public/app.js · commentInspector() thread-header & thread-meta',
    states: ['full-metadata', 'compare-side', 'minimal'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'full-metadata';
      var t = FIXTURE_THREADS[0];
      var showSide = st === 'compare-side';
      var showFull = st !== 'minimal';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="thread-meta">' +
          '<article class="wbf-thread selected">' +
            '<div class="wbf-thread-head">' +
              '<strong class="wbf-serif" style="font-size:15px;">' + t.num + ' · ' + esc(t.author) + '</strong>' +
              '<small class="wbf-muted">' + esc(t.time) + '</small>' +
            '</div>' +
            '<p style="margin:6px 0 8px;">' + esc(t.text) + '</p>' +
            '<div class="wbf-thread-meta">' +
              '<span>' + esc((showSide ? t.side + ' · ' : '') + t.frame + ' · ' + t.revision) + '</span>' +
              '<span class="token">' + esc(t.dims) + '</span>' +
              '<span class="token">' + t.x + '%, ' + t.y + '%</span>' +
            '</div>' +
            (showFull ? '<details class="wbf-proof-rule" open><summary style="font-size:12px;font-weight:600;">Recorded route, scroll & element</summary>' +
              '<div class="wbf-thread-meta" style="margin-top:6px;">' +
                '<span class="wbf-mono">' + esc(t.route) + '</span>' +
                '<span class="wbf-mono">Scroll ' + t.scrollX + ', ' + t.scrollY + '</span>' +
              '</div>' +
              '<div class="wbf-thread-meta">' +
                '<span>' + esc(t.label) + '</span>' +
                '<code class="wbf-mono">' + esc(t.selector) + '</code>' +
              '</div></details>' : '') +
            '<div class="row wbf-proof-rule"><button type="button" class="wbf-btn-sm" data-wbf-locate>Focus marker #1</button></div>' +
          '</article>' +
          '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="thread-meta">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane">' +
              '<div class="wbf-thread-head"><strong class="wbf-mono">#' + t.num + ' ' + esc(t.author) + '</strong><small class="wbf-mono wbf-muted">' + esc(t.time) + '</small></div>' +
              '<p style="margin:6px 0 8px;">' + esc(t.text) + '</p>' +
              '<div class="row"><button type="button" class="primary wbf-btn-sm" data-wbf-locate>Jump to point</button>' +
              '<button type="button" class="wbf-btn-sm" data-wbf-copy-sel>Copy selector</button></div>' +
              '<div class="wbf-status-line wbf-mono" data-wbf-out aria-live="polite"></div>' +
            '</div>' +
            '<div class="wbf-console-pane">' +
              '<div class="wbf-mono wbf-muted">LOCATION TELEMETRY</div>' +
              '<dl class="wbf-console-kv">' +
                (showSide ? '<dt>SIDE</dt><dd>' + esc(t.side) + '</dd>' : '') +
                '<dt>FRAME</dt><dd>' + esc(t.frame + ' · ' + t.revision) + '</dd>' +
                '<dt>VIEWPORT</dt><dd>' + esc(t.dims) + '</dd>' +
                '<dt>POINT</dt><dd>' + t.x + '%, ' + t.y + '%</dd>' +
                (showFull ? '<dt>ROUTE</dt><dd>' + esc(t.route) + '</dd><dt>SCROLL</dt><dd>Scroll ' + t.scrollX + ', ' + t.scrollY + '</dd><dt>ELEMENT</dt><dd>' + esc(t.label) + '</dd><dt>SELECTOR</dt><dd><code>' + esc(t.selector) + '</code></dd>' : '') +
              '</dl>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio" data-wbf-comp="thread-meta">' +
        '<article class="wbf-thread selected">' +
          '<div class="wbf-thread-head">' +
            '<strong>' + t.num + ' · ' + esc(t.author) + '</strong>' +
            '<small class="wbf-muted">' + esc(t.time) + '</small>' +
          '</div>' +
          '<p style="margin:6px 0 0;">' + esc(t.text) + '</p>' +
          '<div class="wbf-thread-meta">' +
            '<small>' + esc((showSide ? t.side + ' · ' : '') + t.frame + ' · ' + t.revision) + '</small>' +
            '<small class="token">' + esc(t.dims) + '</small>' +
            '<small class="token">' + t.x + '%, ' + t.y + '%</small>' +
          '</div>' +
          (showFull ? '<div class="wbf-thread-meta"><small>' + esc(t.route) + '</small><small>Scroll ' + t.scrollX + ', ' + t.scrollY + '</small></div>' +
            '<div class="wbf-thread-meta"><small>' + esc(t.label) + '</small><small><code class="wbf-mono">' + esc(t.selector) + '</code></small></div>' : '') +
          '<div class="row" style="margin-top:8px;">' +
            '<button type="button" class="wbf-btn-sm" data-wbf-locate>Reveal marker</button>' +
            '<button type="button" class="wbf-btn-sm" data-wbf-copy-sel>Copy selector</button>' +
          '</div>' +
        '</article>' +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var out = root.querySelector('[data-wbf-out]');
      var loc = root.querySelector('[data-wbf-locate]');
      var cpy = root.querySelector('[data-wbf-copy-sel]');
      var t = FIXTURE_THREADS[0];
      if (loc) {
        loc.addEventListener('click', function () {
          var msg = 'Scrolled to ' + t.route + ' (' + t.x + '%, ' + t.y + '% @ Scroll ' + t.scrollX + ', ' + t.scrollY + ').';
          if (out) out.textContent = msg;
          emit(ctx.notify, msg);
        });
      }
      if (cpy) {
        cpy.addEventListener('click', function () {
          var msg = 'Copied selector: ' + t.selector;
          if (out) out.textContent = msg;
          emit(ctx.notify, msg);
        });
      }
    }
  });

  // =========================================================================
  // 9. COMMENTS LIST
  // =========================================================================
  PARTS.push({
    id: 'fb-comments-list',
    title: 'Comments inspector list',
    group: 'Feedback',
    source: 'public/app.js · commentInspector() thread-list & showComment()',
    states: ['populated', 'selected-thread', 'filtered-by-side'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'populated';
      var selectedId = st === 'selected-thread' ? 'c-102' : 'c-101';
      var initFilter = st === 'filtered-by-side' ? 'Left' : 'All';

      function listItemsHtml() {
        return FIXTURE_THREADS.map(function (t) {
          var isSel = t.id === selectedId;
          var hidden = initFilter !== 'All' && t.side !== initFilter;
          return '<article class="wbf-thread' + (isSel ? ' selected' : '') + '" data-wbf-thread="' + esc(t.id) + '" data-wbf-side="' + esc(t.side) + '" tabindex="0"' + (hidden ? ' hidden' : '') + '>' +
            '<div class="wbf-thread-head">' +
              '<strong>' + t.num + ' · ' + esc(t.author) + '</strong>' +
              '<span class="token">' + esc(t.side) + ' · ' + t.x + '%, ' + t.y + '%</span>' +
            '</div>' +
            '<p style="margin:5px 0 0;font-size:12.5px;">' + esc(t.text) + '</p>' +
            '<div class="wbf-thread-meta"><span>' + esc(t.dims) + '</span><span>' + esc(t.time) + '</span></div>' +
          '</article>';
        }).join('');
      }

      var filterBar = '<div class="row">' +
        ['All', 'Left', 'Right'].map(function (f) {
          return '<button type="button" class="wbf-btn-sm" data-wbf-filter="' + f + '" aria-pressed="' + (f === initFilter ? 'true' : 'false') + '">' + f + '</button>';
        }).join('') +
      '</div>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="comments-list">' +
          '<div class="row" style="justify-content:space-between;margin-bottom:10px;">' +
            '<div><span class="wbf-proof-kicker">Review Marginalia</span><h3 class="wbf-proof-title">Comments (3)</h3></div>' +
            filterBar +
          '</div>' +
          '<div class="wbf-stack" data-wbf-list>' + listItemsHtml() + '</div>' +
          '<div class="wbf-status-line" data-wbf-out aria-live="polite">Click any note to focus its marker.</div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="comments-list">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">THREAD FILTER</div>' +
              filterBar +
              '<dl class="wbf-console-kv"><dt>SELECTED</dt><dd data-wbf-sel>' + esc(selectedId) + '</dd><dt>VISIBLE</dt><dd data-wbf-vis>' + (initFilter === 'All' ? '3' : '2') + '</dd></dl>' +
              '<div class="wbf-status-line wbf-mono" data-wbf-out aria-live="polite"></div>' +
            '</div>' +
            '<div class="wbf-console-pane wbf-stack" data-wbf-list>' + listItemsHtml() + '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio panel wbf-stack" style="padding:12px;border-radius:10px;" data-wbf-comp="comments-list">' +
        '<div class="row" style="justify-content:space-between;"><strong>Comments (3)</strong>' + filterBar + '</div>' +
        '<div class="wbf-stack" data-wbf-list>' + listItemsHtml() + '</div>' +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite">Selected ' + esc(selectedId) + '.</div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var threads = root.querySelectorAll('[data-wbf-thread]');
      var filters = root.querySelectorAll('[data-wbf-filter]');
      var out = root.querySelector('[data-wbf-out]');
      var selEl = root.querySelector('[data-wbf-sel]');
      var visEl = root.querySelector('[data-wbf-vis]');

      function selectThread(el) {
        Array.prototype.forEach.call(threads, function (item) {
          item.classList.toggle('selected', item === el);
        });
        var id = el.getAttribute('data-wbf-thread');
        if (selEl) selEl.textContent = id;
        if (out) out.textContent = 'Focused thread ' + id + '.';
        emit(ctx.notify, 'Selected comment thread ' + id + '.');
      }

      Array.prototype.forEach.call(threads, function (el) {
        el.addEventListener('click', function () { selectThread(el); });
        el.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectThread(el);
          }
        });
      });

      Array.prototype.forEach.call(filters, function (btn) {
        btn.addEventListener('click', function () {
          var f = btn.getAttribute('data-wbf-filter');
          Array.prototype.forEach.call(filters, function (b) {
            b.setAttribute('aria-pressed', String(b === btn));
          });
          var count = 0;
          Array.prototype.forEach.call(threads, function (item) {
            var hide = f !== 'All' && item.getAttribute('data-wbf-side') !== f;
            item.hidden = hide;
            if (!hide) count += 1;
          });
          if (visEl) visEl.textContent = String(count);
          if (out) out.textContent = 'Showing ' + count + ' thread' + (count === 1 ? '' : 's') + ' (' + f + ').';
        });
      });
    }
  });

  // =========================================================================
  // 10. REPLY INCLUDING LINKED REVISION
  // =========================================================================
  PARTS.push({
    id: 'fb-thread-reply',
    title: 'Thread reply & linked revision',
    group: 'Feedback',
    source: 'public/app.js · commentInspector() thread-reply',
    states: ['with-linked-revision', 'multi-reply', 'compose-reply'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'with-linked-revision';
      var uid = nextUid('rep');
      var t = FIXTURE_THREADS[0];
      var replies = [
        { author: 'Neon', text: 'Grouped Pin next to Edit pair and tightened gap to 8px.', rev: 'r5 · Primary label contrast' }
      ];
      if (st === 'multi-reply') {
        replies.push({ author: 'Maya Lin', text: 'Looks balanced at 1280px and 375px. Approved.', rev: '' });
      }

      function renderReplyItem(r) {
        return '<div class="wbf-reply">' +
          '<div class="row" style="justify-content:space-between;"><strong>' + esc(r.author) + '</strong>' +
          (r.rev ? '<button type="button" class="wbf-btn-sm token" data-wbf-open-rev="' + esc(r.rev) + '">↗ ' + esc(r.rev) + '</button>' : '') + '</div>' +
          '<p style="margin:4px 0 0;font-size:12.5px;">' + esc(r.text) + '</p>' +
        '</div>';
      }

      var composeHtml = '<div class="wbf-stack" style="margin-top:10px;" data-wbf-compose' + (st === 'compose-reply' ? '' : ' hidden') + '>' +
        '<label class="label" for="' + uid + '-inp">Reply</label>' +
        '<input id="' + uid + '-inp" type="text" placeholder="Explain what changed…" value="' + (st === 'compose-reply' ? 'Updated contrast token to pass AA on mobile.' : '') + '">' +
        '<div class="row">' +
          '<select aria-label="Link revision" data-wbf-rev-sel style="flex:1;">' +
            '<option value="r5 · Primary label contrast">Link r5 · Primary label contrast</option>' +
            '<option value="r4 · Quiet toolbar">Link r4 · Quiet toolbar</option>' +
            '<option value="">No linked revision</option>' +
          '</select>' +
          '<button type="button" class="primary wbf-btn-sm" data-wbf-send-reply>Add reply</button>' +
        '</div>' +
      '</div>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="thread-reply">' +
          '<span class="wbf-proof-kicker">Resolution Thread</span>' +
          '<article class="wbf-thread">' +
            '<div class="wbf-thread-head"><strong class="wbf-serif" style="font-size:15px;">1 · ' + esc(t.author) + '</strong><small class="wbf-muted">' + esc(t.revision) + '</small></div>' +
            '<p style="margin:5px 0 0;">' + esc(t.text) + '</p>' +
            '<div data-wbf-replies>' + replies.map(renderReplyItem).join('') + '</div>' +
            '<div class="row wbf-proof-rule"><button type="button" class="wbf-btn-sm" data-wbf-toggle-compose>' + (st === 'compose-reply' ? 'Hide reply box' : 'Write reply') + '</button></div>' +
            composeHtml +
          '</article>' +
          '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="thread-reply">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">LINKED RESOLUTION</div>' +
              '<dl class="wbf-console-kv"><dt>THREAD</dt><dd>#1 · ' + esc(t.author) + '</dd><dt>REPLIES</dt><dd data-wbf-rep-count>' + replies.length + '</dd><dt>TARGET</dt><dd data-wbf-linked-rev>r5</dd></dl>' +
              '<button type="button" class="wbf-btn-sm" data-wbf-toggle-compose>' + (st === 'compose-reply' ? 'Close composer' : 'Reply + link rev') + '</button>' +
              '<div class="wbf-status-line wbf-mono" data-wbf-out aria-live="polite"></div>' +
            '</div>' +
            '<div class="wbf-console-pane">' +
              '<p style="margin:0 0 8px;">' + esc(t.text) + '</p>' +
              '<div data-wbf-replies>' + replies.map(renderReplyItem).join('') + '</div>' +
              composeHtml +
            '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio" data-wbf-comp="thread-reply">' +
        '<article class="wbf-thread">' +
          '<div class="wbf-thread-head"><strong>1 · ' + esc(t.author) + '</strong><small class="wbf-muted">' + esc(t.time) + '</small></div>' +
          '<p style="margin:5px 0 0;">' + esc(t.text) + '</p>' +
          '<div data-wbf-replies>' + replies.map(renderReplyItem).join('') + '</div>' +
          '<div class="row" style="margin-top:8px;"><button type="button" class="wbf-btn-sm" data-wbf-toggle-compose>' + (st === 'compose-reply' ? 'Hide reply' : 'Reply') + '</button></div>' +
          composeHtml +
        '</article>' +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var out = root.querySelector('[data-wbf-out]');
      var list = root.querySelector('[data-wbf-replies]');
      var compose = root.querySelector('[data-wbf-compose]');
      var toggleBtn = root.querySelector('[data-wbf-toggle-compose]');
      var sendBtn = root.querySelector('[data-wbf-send-reply]');
      var inp = root.querySelector('input[type="text"]');
      var revSel = root.querySelector('[data-wbf-rev-sel]');
      var countEl = root.querySelector('[data-wbf-rep-count]');
      var linkedEl = root.querySelector('[data-wbf-linked-rev]');

      root.addEventListener('click', function (e) {
        var revBtn = e.target.closest('[data-wbf-open-rev]');
        if (!revBtn) return;
        var rev = revBtn.getAttribute('data-wbf-open-rev');
        if (linkedEl) linkedEl.textContent = rev.split(' ')[0];
        var msg = 'Opened linked revision: ' + rev;
        if (out) out.textContent = msg;
        emit(ctx.notify, msg);
      });

      if (toggleBtn && compose) {
        toggleBtn.addEventListener('click', function () {
          compose.hidden = !compose.hidden;
          toggleBtn.textContent = compose.hidden ? 'Reply' : 'Hide reply';
          if (!compose.hidden && inp) inp.focus();
        });
      }

      if (sendBtn && inp && list) {
        sendBtn.addEventListener('click', function () {
          var val = inp.value.trim();
          if (!val) {
            if (out) out.textContent = 'Enter a reply first.';
            inp.focus();
            return;
          }
          var rev = revSel ? revSel.value : '';
          var div = document.createElement('div');
          div.className = 'wbf-reply';
          div.innerHTML = '<div class="row" style="justify-content:space-between;"><strong>You</strong>' +
            (rev ? '<button type="button" class="wbf-btn-sm token" data-wbf-open-rev="' + esc(rev) + '">↗ ' + esc(rev) + '</button>' : '') +
            '</div><p style="margin:4px 0 0;font-size:12.5px;">' + esc(val) + '</p>';
          list.appendChild(div);
          inp.value = '';
          if (countEl) countEl.textContent = String(list.children.length);
          var msg = 'Reply added' + (rev ? ' with linked ' + rev : '') + '.';
          if (out) out.textContent = msg;
          emit(ctx.notify, msg);
        });
      }
    }
  });

  // =========================================================================
  // 11. PICK COMPONENT AFFORDANCE
  // =========================================================================
  PARTS.push({
    id: 'fb-pick-component',
    title: 'Pick component affordance',
    group: 'Component Picker',
    source: 'public/app.js · toolbar() pick-component & commentDialog() pickMode',
    states: ['idle', 'picking-active', 'no-revision-disabled', 'hit-timeout'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'idle';
      var armed = st === 'picking-active';
      var disabled = st === 'no-revision-disabled';
      var initMsg = st === 'hit-timeout'
        ? 'The preview did not return a component. Try another point.'
        : (disabled ? 'Disabled: this frame has no revisions yet.' : (armed ? 'Click any preview region to extract its wb:component ID.' : 'Toggle Pick component to inspect regions.'));

      var targetsHtml = '<div class="wbf-pick-zone' + (armed ? ' armed' : '') + '" data-wbf-zone>' +
        '<button type="button" class="wbf-pick-target" data-wbf-target-id="review-toolbar"><strong>Review toolbar</strong><div class="wbf-mono wbf-muted">#review-toolbar</div></button>' +
        '<button type="button" class="wbf-pick-target" data-wbf-target-id="hero-cta"><strong>Primary CTA</strong><div class="wbf-mono wbf-muted">#hero-cta</div></button>' +
        '<button type="button" class="wbf-pick-target" data-wbf-target-id=""><strong>Unmarked caption</strong><div class="wbf-mono wbf-muted">(no stable ID)</div></button>' +
        '<button type="button" class="wbf-pick-target" data-wbf-target-id="__timeout__"><strong>Stalled iframe</strong><div class="wbf-mono wbf-muted">(simulate timeout)</div></button>' +
      '</div>';

      var pickBtn = '<button type="button" class="' + (armed ? 'primary ' : '') + 'wbf-btn-sm" data-wbf-pick aria-pressed="' + (armed ? 'true' : 'false') + '" title="Find and copy a stable component ID"' + (disabled ? ' disabled' : '') + '>' + svgIcon('pick') + ' Pick component</button>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="pick-component">' +
          '<div class="wbf-split-proof">' +
            '<div class="wbf-stack">' +
              '<span class="wbf-proof-kicker">Component Reference Picker</span>' +
              targetsHtml +
            '</div>' +
            '<aside class="wbf-proof-margin wbf-stack">' +
              '<span class="wbf-proof-kicker">Inspector Tool</span>' +
              pickBtn +
              '<div class="wbf-status-line' + (st === 'hit-timeout' ? ' wbf-err' : '') + '" data-wbf-out aria-live="polite">' + esc(initMsg) + '</div>' +
            '</aside>' +
          '</div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="pick-component">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">PICKER MODE</div>' +
              pickBtn +
              '<dl class="wbf-console-kv"><dt>ARMED</dt><dd data-wbf-armed>' + (armed ? 'YES' : 'NO') + '</dd><dt>HIT</dt><dd data-wbf-hit>—</dd></dl>' +
              '<div class="wbf-status-line wbf-mono' + (st === 'hit-timeout' ? ' wbf-err' : '') + '" data-wbf-out aria-live="polite">' + esc(initMsg) + '</div>' +
            '</div>' +
            '<div class="wbf-console-pane">' + targetsHtml + '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio wbf-stack" data-wbf-comp="pick-component">' +
        '<div class="wbf-studio-bar">' +
          '<strong>Component picker</strong>' +
          '<div class="row">' + pickBtn + '<span class="token" data-wbf-hit>' + (disabled ? 'no revision' : (armed ? 'picking…' : 'idle')) + '</span></div>' +
        '</div>' +
        targetsHtml +
        '<div class="wbf-status-line' + (st === 'hit-timeout' ? ' wbf-err' : '') + '" data-wbf-out aria-live="polite">' + esc(initMsg) + '</div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var btn = root.querySelector('[data-wbf-pick]');
      var zone = root.querySelector('[data-wbf-zone]');
      var out = root.querySelector('[data-wbf-out]');
      var armedEl = root.querySelector('[data-wbf-armed]');
      var hitEl = root.querySelector('[data-wbf-hit]');
      var armed = ctx.state === 'picking-active';

      function setArmed(next) {
        armed = next;
        if (btn) {
          btn.setAttribute('aria-pressed', String(armed));
          btn.classList.toggle('primary', armed);
        }
        if (zone) zone.classList.toggle('armed', armed);
        if (armedEl) armedEl.textContent = armed ? 'YES' : 'NO';
        if (hitEl && ctx.state !== 'no-revision-disabled') hitEl.textContent = armed ? 'picking…' : 'idle';
      }

      if (btn) {
        btn.addEventListener('click', function () {
          setArmed(!armed);
          if (out) {
            out.classList.remove('wbf-err');
            out.textContent = armed ? 'Pick mode armed — click a region below (Esc to cancel).' : 'Pick mode off.';
          }
        });
      }

      Array.prototype.forEach.call(root.querySelectorAll('[data-wbf-target-id]'), function (t) {
        t.addEventListener('click', function () {
          if (!armed) {
            if (out) out.textContent = 'Activate “Pick component” first.';
            return;
          }
          var id = t.getAttribute('data-wbf-target-id');
          setArmed(false);
          if (id === '__timeout__') {
            if (out) { out.classList.add('wbf-err'); out.textContent = 'The preview did not return a component. Try another point.'; }
            if (hitEl) hitEl.textContent = 'timeout';
            emit(ctx.notify, 'The preview did not return a component. Try another point.');
            return;
          }
          if (!id) {
            if (out) { out.classList.remove('wbf-err'); out.textContent = 'This element has no stable component ID.'; }
            if (hitEl) hitEl.textContent = 'none';
            emit(ctx.notify, 'This element has no stable component ID.');
            return;
          }
          var ref = 'review-screen/index.html#' + id;
          if (out) { out.classList.remove('wbf-err'); out.textContent = 'Picked ' + ref; }
          if (hitEl) hitEl.textContent = '#' + id;
          emit(ctx.notify, 'Picked component ' + ref);
        });
      });

      root.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && armed) {
          setArmed(false);
          if (out) out.textContent = 'Pick mode cancelled with Escape.';
        }
      });
    }
  });

  // =========================================================================
  // 12. COMPONENT ID DIALOG / MISSING STABLE ID / CLIPBOARD FALLBACK
  // =========================================================================
  PARTS.push({
    id: 'fb-component-id-dialog',
    title: 'Component ID dialog & clipboard fallback',
    group: 'Component Picker',
    source: 'public/app.js · workbench-hit-result & copy-component',
    states: ['stable-id', 'missing-stable-id', 'clipboard-fallback'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'stable-id';
      var uid = nextUid('cid');
      var missing = st === 'missing-stable-id';
      var fallback = st === 'clipboard-fallback';
      var stableId = 'review-toolbar';
      var fullRef = 'review-screen/index.html#review-toolbar';

      function bodyHtml(prefix) {
        if (missing) {
          return '<p style="margin:0 0 10px;">This element has no stable component ID.</p>' +
            '<div class="row" style="justify-content:flex-end;"><button type="button" data-wbf-close>Close</button></div>';
        }
        return '<label class="label" for="' + prefix + '-id">Stable ID</label>' +
          '<input id="' + prefix + '-id" readonly class="wbf-mono" value="' + esc(fallback ? fullRef : stableId) + '" data-reference="' + esc(fullRef) + '" title="' + esc(fullRef) + '">' +
          '<div class="wbf-muted wbf-mono" style="margin-top:4px;">Ref: ' + esc(fullRef) + '</div>' +
          '<div class="row" style="justify-content:space-between;margin-top:10px;">' +
            '<label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted);"><input type="checkbox" data-wbf-block-clip' + (fallback ? ' checked' : '') + '> Block clipboard API</label>' +
            '<div class="row">' +
              '<button type="button" data-wbf-close>Close</button>' +
              '<button type="button" class="primary" data-wbf-copy>' + svgIcon('copy') + ' Copy ID</button>' +
            '</div>' +
          '</div>';
      }

      var modalHtml = '<dialog class="wbf-dialog" id="' + uid + '-dlg" aria-labelledby="' + uid + '-dh">' +
        '<h3 id="' + uid + '-dh"' + (dir === 'proof' ? ' class="wbf-serif"' : '') + '>Component ID</h3>' +
        '<div data-wbf-modal-body>' + bodyHtml(uid + '-m') + '</div>' +
      '</dialog>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="component-id-dialog">' +
          '<div class="wbf-split-proof">' +
            '<div data-wbf-inline-body>' +
              '<span class="wbf-proof-kicker">Stable Component Handle</span>' +
              '<h3 class="wbf-proof-title">Component ID</h3>' +
              bodyHtml(uid + '-i') +
            '</div>' +
            '<aside class="wbf-proof-margin wbf-stack">' +
              '<span class="wbf-proof-kicker">Modal Check</span>' +
              '<button type="button" class="wbf-btn-sm" data-wbf-launch>Choose revisions</button>' +
              '<div class="wbf-status-line" data-wbf-out aria-live="polite">' + (fallback ? 'Clipboard fallback armed: Copy ID will select full reference.' : '') + '</div>' +
            '</aside>' +
          '</div>' +
          modalHtml +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="component-id-dialog">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">COMPONENT REF</div>' +
              '<button type="button" class="primary wbf-btn-sm" data-wbf-launch>Open ID modal</button>' +
              '<dl class="wbf-console-kv"><dt>STATE</dt><dd>' + esc(st) + '</dd><dt>CLIPBOARD</dt><dd data-wbf-clip-mode>' + (fallback ? 'FALLBACK' : 'NAVIGATOR') + '</dd></dl>' +
              '<div class="wbf-status-line wbf-mono" data-wbf-out aria-live="polite"></div>' +
            '</div>' +
            '<div class="wbf-console-pane" data-wbf-inline-body>' + bodyHtml(uid + '-i') + '</div>' +
          '</div>' +
          modalHtml +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio panel" style="padding:14px;border-radius:12px;" data-wbf-comp="component-id-dialog">' +
        '<div class="row" style="justify-content:space-between;margin-bottom:6px;">' +
          '<strong>Component ID</strong>' +
          '<button type="button" class="wbf-btn-sm" data-wbf-launch>Launch modal</button>' +
        '</div>' +
        '<div data-wbf-inline-body>' + bodyHtml(uid + '-i') + '</div>' +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite">' + (fallback ? 'Clipboard blocked — Copy ID selects full reference for Cmd/Ctrl+C.' : '') + '</div>' +
        modalHtml +
      '</div>';
    },
    bind: function (root, ctx) {
      var out = root.querySelector('[data-wbf-out]');
      var clipMode = root.querySelector('[data-wbf-clip-mode]');
      var dlg = root.querySelector('dialog');
      var launch = root.querySelector('[data-wbf-launch]');

      function wireScope(scope, isModal) {
        if (!scope) return;
        var field = scope.querySelector('input[readonly]');
        var copyBtn = scope.querySelector('[data-wbf-copy]');
        var closeBtn = scope.querySelector('[data-wbf-close]');
        var blockCb = scope.querySelector('[data-wbf-block-clip]');

        if (blockCb) {
          blockCb.addEventListener('change', function () {
            if (clipMode) clipMode.textContent = blockCb.checked ? 'FALLBACK' : 'NAVIGATOR';
          });
        }

        if (copyBtn && field) {
          copyBtn.addEventListener('click', function () {
            var ref = field.getAttribute('data-reference') || field.value;
            var forceFallback = blockCb && blockCb.checked;
            function doFallback() {
              field.value = ref;
              field.focus();
              field.select();
              var msg = 'Component reference selected. Use your copy shortcut.';
              if (out) out.textContent = msg;
              emit(ctx.notify, msg);
            }
            if (forceFallback || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
              doFallback();
              return;
            }
            navigator.clipboard.writeText(ref).then(function () {
              var msg = 'Component ID copied.';
              if (out) out.textContent = msg;
              if (isModal) closeModal(dlg);
              emit(ctx.notify, msg);
            }, doFallback);
          });
        }

        if (closeBtn) {
          closeBtn.addEventListener('click', function () {
            if (isModal) closeModal(dlg);
            if (out) out.textContent = 'Component ID dialog closed.';
            emit(ctx.notify, 'Component ID dialog closed.');
          });
        }
      }

      wireScope(root.querySelector('[data-wbf-inline-body]'), false);
      wireScope(root.querySelector('[data-wbf-modal-body]'), true);

      if (launch && dlg) {
        launch.addEventListener('click', function () { openModal(dlg, launch); });
        wireModalEscape(dlg, function (reason) {
          if (reason === 'escape' && out) out.textContent = 'Component ID dialog closed via Escape.';
        });
      }
    }
  });

  // =========================================================================
  // 13. TOAST / NOTICE INCLUDING TIMEOUT
  // =========================================================================
  PARTS.push({
    id: 'fb-toast-notice',
    title: 'Toast / status notice with timeout',
    group: 'Status & Empty',
    source: 'public/app.js · announce() & #notice',
    states: ['pinned', 'comment-posted', 'unavailable-link', 'auto-timeout'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'pinned';
      var msgMap = {
        pinned: 'Comparison pinned.',
        'comment-posted': 'Comment posted.',
        'unavailable-link': 'A revision in this link is unavailable.',
        'auto-timeout': 'Document refreshed. (auto-clears in 2.4s)'
      };
      var initialMsg = msgMap[st] || 'Comparison pinned.';

      var triggers = '<div class="row">' +
        '<button type="button" class="wbf-btn-sm" data-wbf-fire="Comparison pinned.">Pinned</button>' +
        '<button type="button" class="wbf-btn-sm" data-wbf-fire="Comment posted.">Posted</button>' +
        '<button type="button" class="wbf-btn-sm" data-wbf-fire="A revision in this link is unavailable.">Unavailable</button>' +
        '<button type="button" class="primary wbf-btn-sm" data-wbf-fire-fast>Test 1.5s timeout</button>' +
      '</div>';

      var toastHtml = '<div class="wbf-toast" role="status" aria-live="polite" data-wbf-toast>' +
        '<span data-wbf-toast-text>' + esc(initialMsg) + '</span>' +
        '<button type="button" class="wbf-btn-sm" style="background:transparent;color:inherit;border-color:currentColor;" data-wbf-dismiss aria-label="Dismiss notice">×</button>' +
      '</div>' +
      '<div class="wbf-progress" aria-hidden="true"><i data-wbf-bar style="width:' + (st === 'auto-timeout' ? '100%' : '72%') + ';"></i></div>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="toast-notice">' +
          '<div class="wbf-split-proof">' +
            '<div class="wbf-stack"><span class="wbf-proof-kicker">Transient Notice · 4500ms</span>' + toastHtml + '</div>' +
            '<aside class="wbf-proof-margin wbf-stack"><span class="wbf-proof-kicker">Emit Event</span>' + triggers +
            '<div class="wbf-status-line" data-wbf-out>Live region active.</div></aside>' +
          '</div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="toast-notice">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack"><div class="wbf-mono wbf-muted">ANNOUNCE()</div>' + triggers +
            '<dl class="wbf-console-kv"><dt>TTL</dt><dd data-wbf-ttl>4500ms</dd><dt>STATE</dt><dd data-wbf-out>VISIBLE</dd></dl></div>' +
            '<div class="wbf-console-pane wbf-stack"><div class="wbf-mono wbf-muted">LIVE TOAST</div>' + toastHtml + '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio wbf-stack" data-wbf-comp="toast-notice">' +
        '<div class="wbf-studio-bar"><strong>Status notice</strong>' + triggers + '</div>' +
        toastHtml +
        '<div class="wbf-status-line" data-wbf-out>Auto-dismisses after timeout (4500ms default).</div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var toast = root.querySelector('[data-wbf-toast]');
      var textEl = root.querySelector('[data-wbf-toast-text]');
      var bar = root.querySelector('[data-wbf-bar]');
      var out = root.querySelector('[data-wbf-out]');
      var ttlEl = root.querySelector('[data-wbf-ttl]');
      var dismiss = root.querySelector('[data-wbf-dismiss]');
      var timer = null;
      var tick = null;

      function clearTimers() {
        clearTimeout(timer);
        clearInterval(tick);
      }

      function showNotice(msg, ms) {
        clearTimers();
        if (!toast) return;
        toast.hidden = false;
        if (textEl) textEl.textContent = msg;
        if (ttlEl) ttlEl.textContent = ms + 'ms';
        if (out) out.textContent = 'Visible (' + (ms / 1000).toFixed(1) + 's timer)…';
        var started = Date.now();
        if (bar) bar.style.width = '100%';
        tick = setInterval(function () {
          if (!root.isConnected) { clearTimers(); return; }
          var pct = Math.max(0, 100 - ((Date.now() - started) / ms) * 100);
          if (bar) bar.style.width = pct.toFixed(0) + '%';
        }, 80);
        timer = setTimeout(function () {
          clearTimers();
          if (!root.isConnected) return;
          toast.hidden = true;
          if (bar) bar.style.width = '0%';
          if (out) out.textContent = 'Timed out — notice cleared.';
          emit(ctx.notify, 'Notice timed out and cleared.');
        }, ms);
        emit(ctx.notify, msg);
      }

      Array.prototype.forEach.call(root.querySelectorAll('[data-wbf-fire]'), function (btn) {
        btn.addEventListener('click', function () {
          showNotice(btn.getAttribute('data-wbf-fire'), 4500);
        });
      });

      var fastBtn = root.querySelector('[data-wbf-fire-fast]');
      if (fastBtn) {
        fastBtn.addEventListener('click', function () {
          showNotice('Document refreshed.', 1500);
        });
      }

      if (dismiss) {
        dismiss.addEventListener('click', function () {
          clearTimers();
          toast.hidden = true;
          if (bar) bar.style.width = '0%';
          if (out) out.textContent = 'Dismissed manually.';
        });
      }

      if (ctx.state === 'auto-timeout') {
        showNotice('Document refreshed. (auto-clears in 2.4s)', 2400);
      }
    }
  });

  // =========================================================================
  // 14. ERROR / RETRY
  // =========================================================================
  PARTS.push({
    id: 'fb-error-retry',
    title: 'Error & retry recovery',
    group: 'Status & Empty',
    source: 'public/app.js · initialize() error & pinsError',
    states: ['doc-load-error', 'retrying', 'pins-load-error', 'recovered'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'doc-load-error';
      var isPins = st === 'pins-load-error';
      var isRetrying = st === 'retrying';
      var isRecovered = st === 'recovered';

      var headline = isRecovered ? 'Document loaded' : (isPins ? 'Pinned comparisons unavailable' : 'Couldn’t load the document');
      var body = isRecovered
        ? 'Connected to /api/doc · 3 frames, 12 revisions ready.'
        : (isPins ? 'Couldn’t load pinned comparisons. Frames remain accessible.' : 'Request failed (503). Check that the local workbench server is running.');

      var actionsHtml = '<div class="row">' +
        '<button type="button" class="primary wbf-btn-sm" data-wbf-retry' + (isRetrying ? ' disabled' : '') + '>' + (isRetrying ? '<span class="wbf-spin"></span> Retrying…' : svgIcon('refresh') + ' Retry') + '</button>' +
        '<button type="button" class="wbf-btn-sm" data-wbf-fail-again>Simulate outage</button>' +
      '</div>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="error-retry">' +
          '<div class="wbf-split-proof">' +
            '<div class="wbf-empty-box">' +
              '<span class="wbf-proof-kicker">' + (isRecovered ? 'Recovered' : 'Load Interruption') + '</span>' +
              '<h3 class="wbf-proof-title" data-wbf-h>' + esc(headline) + '</h3>' +
              '<p class="' + (isRecovered ? 'wbf-muted' : 'wbf-err') + '" style="margin:0;" data-wbf-p>' + esc(body) + '</p>' +
              actionsHtml +
            '</div>' +
            '<aside class="wbf-proof-margin">' +
              '<span class="wbf-proof-kicker">Recovery policy</span>' +
              '<p class="wbf-muted" style="margin:0;">Retries both <code>/api/doc</code> and <code>/api/pins</code> without losing the route query.</p>' +
            '</aside>' +
          '</div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="error-retry">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">RECOVERY</div>' +
              actionsHtml +
              '<dl class="wbf-console-kv"><dt>ENDPOINT</dt><dd>' + (isPins ? '/api/pins' : '/api/doc') + '</dd><dt>STATUS</dt><dd data-wbf-code>' + (isRecovered ? '200 OK' : (isRetrying ? 'RETRYING' : '503 ERR')) + '</dd></dl>' +
            '</div>' +
            '<div class="wbf-console-pane">' +
              '<div class="row" style="margin-bottom:6px;">' + (isRecovered ? svgIcon('check') : svgIcon('alert')) + '<strong class="wbf-mono" data-wbf-h>' + esc(headline) + '</strong></div>' +
              '<p class="wbf-mono ' + (isRecovered ? 'wbf-muted' : 'wbf-err') + '" style="margin:0;" data-wbf-p>' + esc(body) + '</p>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio wbf-empty-box" data-wbf-comp="error-retry">' +
        '<div class="row">' + (isRecovered ? svgIcon('check') : svgIcon('alert')) + '<strong style="font-size:15px;" data-wbf-h>' + esc(headline) + '</strong></div>' +
        '<p class="' + (isRecovered ? 'wbf-muted' : 'wbf-err') + '" style="margin:0;" data-wbf-p>' + esc(body) + '</p>' +
        actionsHtml +
      '</div>';
    },
    bind: function (root, ctx) {
      var retryBtn = root.querySelector('[data-wbf-retry]');
      var failBtn = root.querySelector('[data-wbf-fail-again]');
      var h = root.querySelector('[data-wbf-h]');
      var p = root.querySelector('[data-wbf-p]');
      var code = root.querySelector('[data-wbf-code]');
      var timer = null;

      if (retryBtn) {
        retryBtn.addEventListener('click', function () {
          retryBtn.disabled = true;
          retryBtn.innerHTML = '<span class="wbf-spin"></span> Retrying…';
          if (code) code.textContent = 'RETRYING';
          clearTimeout(timer);
          timer = setTimeout(function () {
            if (!root.isConnected) return;
            retryBtn.disabled = false;
            retryBtn.innerHTML = svgIcon('refresh') + ' Retry';
            if (h) h.textContent = 'Document loaded';
            if (p) {
              p.classList.remove('wbf-err');
              p.classList.add('wbf-muted');
              p.textContent = 'Connected to /api/doc · 3 frames, 12 revisions ready.';
            }
            if (code) code.textContent = '200 OK';
            emit(ctx.notify, 'Document loaded after retry.');
          }, 420);
        });
      }

      if (failBtn) {
        failBtn.addEventListener('click', function () {
          clearTimeout(timer);
          if (retryBtn) { retryBtn.disabled = false; retryBtn.innerHTML = svgIcon('refresh') + ' Retry'; }
          if (h) h.textContent = 'Couldn’t load the document';
          if (p) {
            p.classList.remove('wbf-muted');
            p.classList.add('wbf-err');
            p.textContent = 'Request failed (503). Check that the local workbench server is running.';
          }
          if (code) code.textContent = '503 ERR';
          emit(ctx.notify, 'Simulated 503 load failure.');
        });
      }
    }
  });

  // =========================================================================
  // 15. LOADING STATE
  // =========================================================================
  PARTS.push({
    id: 'fb-loading',
    title: 'Loading & aria-busy state',
    group: 'Status & Empty',
    source: 'public/app.js · initialize() aria-busy',
    states: ['initial-loading', 'refreshing', 'loaded'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'initial-loading';
      var busy = st !== 'loaded';
      var label = st === 'refreshing' ? 'Refreshing live canvas…' : (busy ? 'Loading design workbench…' : 'Design workbench ready · 3 frames');

      var skel = '<div class="wbf-stack" data-wbf-skel' + (busy ? '' : ' hidden') + '>' +
        '<div class="wbf-skel" style="width:45%;"></div>' +
        '<div class="wbf-skel" style="width:85%;"></div>' +
        '<div class="wbf-skel" style="width:65%;"></div>' +
      '</div>';

      var btn = '<button type="button" class="wbf-btn-sm" data-wbf-toggle-load>' + (busy ? 'Complete load' : svgIcon('refresh') + ' Simulate loading') + '</button>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="loading" aria-busy="' + (busy ? 'true' : 'false') + '">' +
          '<div class="row" style="justify-content:space-between;margin-bottom:8px;">' +
            '<div><span class="wbf-proof-kicker">Workspace Status</span><h3 class="wbf-proof-title" data-wbf-msg>' + (busy ? '<span class="wbf-spin"></span> ' : '') + esc(label) + '</h3></div>' +
            btn +
          '</div>' +
          skel +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="loading" aria-busy="' + (busy ? 'true' : 'false') + '">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">SYNC ENGINE</div>' +
              btn +
              '<dl class="wbf-console-kv"><dt>ARIA_BUSY</dt><dd data-wbf-busy-val>' + (busy ? 'true' : 'false') + '</dd><dt>POLL</dt><dd>1100ms</dd></dl>' +
            '</div>' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono" data-wbf-msg>' + (busy ? '<span class="wbf-spin"></span> ' : svgIcon('check') + ' ') + esc(label) + '</div>' +
              skel +
            '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio wbf-empty-box" data-wbf-comp="loading" aria-busy="' + (busy ? 'true' : 'false') + '">' +
        '<div class="row" style="width:100%;justify-content:space-between;">' +
          '<span data-wbf-msg>' + (busy ? '<span class="wbf-spin"></span> ' : svgIcon('check') + ' ') + esc(label) + '</span>' +
          btn +
        '</div>' +
        '<div style="width:100%;">' + skel + '</div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var host = root.querySelector('[data-wbf-comp="loading"]');
      var btn = root.querySelector('[data-wbf-toggle-load]');
      var msg = root.querySelector('[data-wbf-msg]');
      var skel = root.querySelector('[data-wbf-skel]');
      var busyVal = root.querySelector('[data-wbf-busy-val]');
      var busy = ctx.state !== 'loaded';

      if (btn) {
        btn.addEventListener('click', function () {
          busy = !busy;
          if (host) host.setAttribute('aria-busy', String(busy));
          if (skel) skel.hidden = !busy;
          if (busyVal) busyVal.textContent = String(busy);
          if (msg) {
            msg.innerHTML = busy
              ? '<span class="wbf-spin"></span> Loading design workbench…'
              : svgIcon('check') + ' Design workbench ready · 3 frames';
          }
          btn.innerHTML = busy ? 'Complete load' : svgIcon('refresh') + ' Simulate loading';
          emit(ctx.notify, busy ? 'Loading design workbench…' : 'Document loaded.');
        });
      }
    }
  });

  // =========================================================================
  // 16. NO REVISIONS / NO FRAMES EMPTY STATES
  // =========================================================================
  PARTS.push({
    id: 'fb-empty-states',
    title: 'No revisions & no frames empty states',
    group: 'Status & Empty',
    source: 'public/app.js · panel() & renderOverview() empty',
    states: ['no-revisions', 'no-frames-all', 'no-frames-page'],
    render: function (opts) {
      ensureStyles();
      var dir = normDir(opts && opts.direction);
      var st = (opts && opts.state) || 'no-revisions';

      var cfg = {
        'no-revisions': {
          kicker: 'Frame Preview · 0 Revisions',
          title: 'No revisions yet',
          body: 'Previews appear when a revision is added to this frame.',
          cta: 'Copy save command'
        },
        'no-frames-all': {
          kicker: 'All Frames · 0 Frames',
          title: 'No frames yet',
          body: 'Add a frame to the document to preview it here.',
          cta: 'Create first frame'
        },
        'no-frames-page': {
          kicker: 'Page Scope · 0 Frames',
          title: 'No frames here',
          body: 'Frames on this page will appear here.',
          cta: 'View all frames'
        }
      }[st] || {
        kicker: 'Empty',
        title: 'No revisions yet',
        body: 'Previews appear when a revision is added to this frame.',
        cta: 'View all frames'
      };

      var switcher = '<div class="row">' +
        [['no-revisions', 'No revisions'], ['no-frames-all', 'No frames (all)'], ['no-frames-page', 'No frames (page)']].map(function (pair) {
          return '<button type="button" class="wbf-btn-sm" data-wbf-empty-mode="' + pair[0] + '" aria-pressed="' + (pair[0] === st ? 'true' : 'false') + '">' + pair[1] + '</button>';
        }).join('') +
      '</div>';

      if (dir === 'proof') {
        return '<div class="wbf-root wbf-dir-proof wbf-proof-sheet" data-wbf-comp="empty-states">' +
          '<div class="wbf-split-proof">' +
            '<div class="wbf-empty-box">' +
              '<span class="wbf-proof-kicker" data-wbf-kicker>' + esc(cfg.kicker) + '</span>' +
              '<h3 class="wbf-proof-title" data-wbf-h>' + esc(cfg.title) + '</h3>' +
              '<p class="wbf-muted" style="margin:0;" data-wbf-p>' + esc(cfg.body) + '</p>' +
              '<button type="button" class="primary wbf-btn-sm" data-wbf-cta>' + esc(cfg.cta) + '</button>' +
            '</div>' +
            '<aside class="wbf-proof-margin wbf-stack">' +
              '<span class="wbf-proof-kicker">Variant</span>' +
              switcher +
              '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
            '</aside>' +
          '</div>' +
        '</div>';
      }

      if (dir === 'console') {
        return '<div class="wbf-root wbf-dir-console" data-wbf-comp="empty-states">' +
          '<div class="wbf-console-shell">' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<div class="wbf-mono wbf-muted">EMPTY VARIANT</div>' +
              switcher +
              '<dl class="wbf-console-kv"><dt>SCOPE</dt><dd data-wbf-kicker>' + esc(st) + '</dd><dt>COUNT</dt><dd>0</dd></dl>' +
            '</div>' +
            '<div class="wbf-console-pane wbf-stack">' +
              '<strong class="wbf-mono" data-wbf-h>' + esc(cfg.title) + '</strong>' +
              '<p class="wbf-muted" style="margin:0;" data-wbf-p>' + esc(cfg.body) + '</p>' +
              '<div><button type="button" class="primary wbf-btn-sm" data-wbf-cta>' + esc(cfg.cta) + '</button></div>' +
              '<div class="wbf-status-line wbf-mono" data-wbf-out aria-live="polite"></div>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      // Studio
      return '<div class="wbf-root wbf-dir-studio wbf-stack" data-wbf-comp="empty-states">' +
        '<div class="wbf-studio-bar"><strong>Empty state</strong>' + switcher + '</div>' +
        '<div class="wbf-empty-box">' +
          '<h3 style="margin:0;font-size:16px;" data-wbf-h>' + esc(cfg.title) + '</h3>' +
          '<p class="wbf-muted" style="margin:0;" data-wbf-p>' + esc(cfg.body) + '</p>' +
          '<button type="button" class="wbf-btn-sm" data-wbf-cta>' + esc(cfg.cta) + '</button>' +
        '</div>' +
        '<div class="wbf-status-line" data-wbf-out aria-live="polite"></div>' +
      '</div>';
    },
    bind: function (root, ctx) {
      var map = {
        'no-revisions': {
          kicker: 'Frame Preview · 0 Revisions',
          title: 'No revisions yet',
          body: 'Previews appear when a revision is added to this frame.',
          cta: 'Copy save command',
          action: 'Copied: node bin/workbench.mjs save --frame review-screen'
        },
        'no-frames-all': {
          kicker: 'All Frames · 0 Frames',
          title: 'No frames yet',
          body: 'Add a frame to the document to preview it here.',
          cta: 'Create first frame',
          action: 'Ready to initialize first frame.'
        },
        'no-frames-page': {
          kicker: 'Page Scope · 0 Frames',
          title: 'No frames here',
          body: 'Frames on this page will appear here.',
          cta: 'View all frames',
          action: 'Navigated to All frames.'
        }
      };
      var mode = ctx.state || 'no-revisions';
      var kicker = root.querySelector('[data-wbf-kicker]');
      var h = root.querySelector('[data-wbf-h]');
      var p = root.querySelector('[data-wbf-p]');
      var cta = root.querySelector('[data-wbf-cta]');
      var out = root.querySelector('[data-wbf-out]');
      var modeBtns = root.querySelectorAll('[data-wbf-empty-mode]');

      Array.prototype.forEach.call(modeBtns, function (btn) {
        btn.addEventListener('click', function () {
          mode = btn.getAttribute('data-wbf-empty-mode');
          var cfg = map[mode];
          Array.prototype.forEach.call(modeBtns, function (b) {
            b.setAttribute('aria-pressed', String(b === btn));
          });
          if (kicker) kicker.textContent = ctx.direction === 'console' ? mode : cfg.kicker;
          if (h) h.textContent = cfg.title;
          if (p) p.textContent = cfg.body;
          if (cta) cta.textContent = cfg.cta;
          if (out) out.textContent = '';
        });
      });

      if (cta) {
        cta.addEventListener('click', function () {
          var cfg = map[mode] || map['no-revisions'];
          if (out) out.textContent = cfg.action;
          emit(ctx.notify, cfg.action);
        });
      }
    }
  });
})();
