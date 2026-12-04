(function () {
  'use strict';

  window.WB_PARTS = window.WB_PARTS || [];

  var STYLE_ID = 'wb-nav-specimens-css';
  var CSS_TEXT = [
    '.wb-nav{font-size:13px;color:var(--ink,#242822);line-height:1.4;min-width:0}',
    '.wb-nav *{box-sizing:border-box}',
    '.wb-nav svg{width:15px;height:15px;flex:none;display:inline-block;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}',
    '.wb-nav button,.wb-nav select{font:inherit;min-height:30px}',
    '.wb-nav-effect{display:block;margin-top:8px;padding:4px 8px;border-radius:4px;font-size:11px;color:var(--muted,#5e655d);background:var(--paper,#f7f6f2);border:1px solid var(--line,#dedfd7);min-height:24px}',
    '.wb-nav-effect[data-tone="error"]{color:#a2332d;border-color:#a2332d}',
    '.wb-nav-effect[data-tone="accent"]{color:var(--accent,#285748);border-color:var(--accent,#285748)}',
    '.wb-nav.is-studio{border-radius:12px;padding:12px;background:var(--surface,#fff);border:1px solid var(--line,#dedfd7)}',
    '.wb-nav.is-studio .wb-nav-bar{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;padding:4px;border-radius:10px;background:var(--surface,#fff);border:1px solid var(--line,#dedfd7);box-shadow:0 2px 8px rgba(0,0,0,.06)}',
    '.wb-nav.is-studio .wb-nav-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:999px;border:1px solid var(--line,#dedfd7);background:var(--paper,#f7f6f2);font-size:12px}',
    '.wb-nav.is-proof{border-radius:3px;padding:14px 16px;background:var(--surface,#fffdf7);border:1px solid var(--line,#d6c8b8);border-top:2px solid var(--accent,#862f41)}',
    '.wb-nav.is-proof .wb-proof-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(135px,.58fr);gap:14px;align-items:start}',
    '.wb-nav.is-proof .wb-proof-margin{border-left:1px solid var(--line,#d6c8b8);padding-left:12px;display:grid;gap:6px}',
    '.wb-nav.is-proof .wb-proof-kicker{font:600 10px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;text-transform:uppercase;letter-spacing:.06em;color:var(--muted,#705f54)}',
    '.wb-nav.is-proof .wb-proof-serif{font-family:Georgia,"Times New Roman",serif;font-weight:500;letter-spacing:-.02em;margin:2px 0 4px}',
    '.wb-nav.is-proof .wb-proof-note{font:italic 12px/1.4 Georgia,"Times New Roman",serif;color:var(--accent,#862f41);margin:0}',
    '.wb-nav.is-proof .wb-nav-effect{font-style:italic;background:transparent;border:0;border-top:1px solid var(--line,#d6c8b8);border-radius:0;padding:6px 0 0}',
    '.wb-nav.is-console{border-radius:4px;padding:10px;background:var(--surface,#1c242b);border:1px solid var(--line,#38454e)}',
    '.wb-nav.is-console .wb-con-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:7px;margin-bottom:8px;border-bottom:1px solid var(--line,#38454e);font:11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted,#a2b0bb)}',
    '.wb-nav.is-console .wb-con-row{display:flex;align-items:center;flex-wrap:wrap;gap:4px}',
    '.wb-nav.is-console .wb-con-readout{font:11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--accent,#7de6d6);font-variant-numeric:tabular-nums}',
    '.wb-nav.is-console .wb-nav-effect{font:11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;border-radius:3px;color:var(--accent,#7de6d6)}',
    '.wb-nav-kbd{display:inline-block;padding:1px 4px;margin-left:4px;border:1px solid var(--line,#38454e);border-radius:3px;font:10px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted,#888);background:var(--paper,#151a20)}',
    '.wb-nav-sep{display:inline-block;width:1px;height:18px;background:var(--line,#dedfd7);margin:0 2px}',
    '.wb-nav-mark{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:6px;background:var(--accent,#285748);color:var(--surface,#fff);flex:none}',
    '.wb-nav-rail{display:grid;gap:3px}',
    '.wb-nav-rail button{display:flex;align-items:center;justify-content:flex-start;gap:7px;width:100%;text-align:left;padding:5px 8px;border:1px solid transparent;background:transparent}',
    '.wb-nav-rail button[aria-current="page"]{border-color:var(--accent,#285748);background:var(--paper,#f7f6f2);color:var(--accent,#285748);font-weight:650}',
    '.wb-nav-rail small{display:block;font-size:11px;font-weight:400;color:var(--muted,#5e655d)}',
    '.wb-nav-stage{position:relative;height:142px;overflow:hidden;border:1px solid var(--line,#dedfd7);border-radius:6px;background-color:var(--paper,#f7f6f2);background-image:radial-gradient(circle,var(--line,#c8cdc2) 1px,transparent 1.1px);background-size:16px 16px;user-select:none}',
    '.wb-nav-stage.is-hand{cursor:grab}',
    '.wb-nav-stage.is-focused{outline:2px solid var(--accent,#285748);outline-offset:-2px}',
    '.wb-nav-board{position:absolute;border-radius:3px;background:var(--surface,#fff);border:1px solid var(--line,#c8d0c4);box-shadow:0 2px 6px rgba(0,0,0,.08);transition:transform .14s ease,width .14s ease,height .14s ease,opacity .14s ease}',
    '.wb-nav-board.is-selected{outline:2px solid var(--accent,#285748);outline-offset:0}',
    '.wb-nav-board.is-cutting{opacity:.48;outline:2px dashed var(--accent,#285748);outline-offset:4px}',
    '.wb-nav-board.is-silhouette{background:var(--line,#d8e2d9);box-shadow:none}',
    '.wb-nav-board-lbl{position:absolute;left:0;right:0;bottom:100%;padding-bottom:2px;display:flex;align-items:center;gap:5px;font-size:10px;font-weight:600;color:var(--ink,#242822);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.wb-nav-board-lbl small{font:9px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted,#5e655d)}',
    '.wb-nav-far .wb-nav-board:not(.is-selected) .wb-nav-board-lbl{visibility:hidden}',
    '.wb-nav-activity{position:absolute;inset:0;pointer-events:none;border:1px solid var(--accent,#6a64b6);background:linear-gradient(117deg,transparent 18%,rgba(125,118,210,.16) 44%,rgba(110,196,184,.22) 62%,transparent 84%);background-size:240% 100%;animation:wb-nav-shimmer 3.2s ease-in-out infinite alternate}',
    '.wb-nav-badge{position:absolute;top:5px;right:5px;display:inline-flex;align-items:center;gap:5px;max-width:calc(100% - 10px);padding:2px 7px;border-radius:999px;background:var(--surface,#fff);border:1px solid var(--line,#d5d2e4);color:var(--ink,#242822);font-size:10px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.wb-nav-badge::before{content:"";width:7px;height:7px;flex:none;border-radius:50%;border:1.5px solid var(--line,#c9c0e1);border-top-color:var(--accent,#655484);animation:wb-nav-spin .9s linear infinite}',
    '.wb-nav-far .wb-nav-badge{font-size:0;padding:3px;gap:0;top:2px;right:2px}',
    '.wb-nav-thumb{position:relative;aspect-ratio:8/5;border-radius:5px;overflow:hidden;background:var(--paper,#ebece4);border:1px solid var(--line,#dedfd7);display:grid;place-items:center}',
    '.wb-nav-menu{display:grid;gap:2px;width:162px;padding:4px;border-radius:8px;background:var(--surface,#fff);border:1px solid var(--line,#c4cfc1);box-shadow:0 6px 18px rgba(0,0,0,.14)}',
    '.wb-nav-menu button{display:flex;align-items:center;justify-content:space-between;width:100%;text-align:left;padding:5px 8px;border:0;background:transparent;border-radius:5px;font-size:12px}',
    '.wb-nav-menu button:hover:not(:disabled){background:var(--paper,#f1f2ed)}',
    '.wb-nav-mobile{max-width:290px;padding:7px 9px;border:1px solid var(--line,#dedfd7);border-radius:8px;background:var(--paper,#f7f6f2)}',
    '.wb-nav-trunc{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;max-width:210px;display:inline-block;vertical-align:middle}',
    '@keyframes wb-nav-shimmer{from{background-position:0 0}to{background-position:100% 0}}',
    '@keyframes wb-nav-spin{to{transform:rotate(360deg)}}',
    '@media (prefers-reduced-motion:reduce){.wb-nav-activity,.wb-nav-badge::before{animation:none!important}.wb-nav-board{transition:none!important}}',
    '@media (max-width:520px){.wb-nav.is-proof .wb-proof-grid{grid-template-columns:1fr}.wb-nav.is-proof .wb-proof-margin{border-left:0;border-top:1px solid var(--line,#d6c8b8);padding-left:0;padding-top:10px}}'
  ].join('\n');

  function ensureStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(STYLE_ID)) return;
    var el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = CSS_TEXT;
    document.head.appendChild(el);
  }
  ensureStyles();

  var ICONS = {
    brand: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    all: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    page: '<path d="M7 3h7l4 4v14H6V3h1zM14 3v5h4M9 12h6m-6 4h6"/>',
    scratch: '<path d="M5 16.5 16 5.5a2.1 2.1 0 0 1 3 3L8 19.5l-4 1 1-4zM14 7l3 3"/>',
    compare: '<rect x="3" y="5" width="7" height="14" rx="1"/><rect x="14" y="5" width="7" height="14" rx="1"/>',
    pin: '<path d="M8 4h8l-1 6 3 3v2H6v-2l3-3zM12 15v6"/>',
    next: '<path d="m9 6 6 6-6 6"/>',
    back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
    refresh: '<path d="M20 9a8 8 0 1 0 .1 6M20 4v5h-5"/>',
    select: '<path d="m5 3 13 9-6 1-2 6z"/>',
    hand: '<path d="M7 11V7a1.4 1.4 0 0 1 2.8 0v3-5a1.4 1.4 0 0 1 2.8 0v5-4a1.4 1.4 0 0 1 2.8 0v5-2a1.4 1.4 0 0 1 2.8 0v5c0 4-2 7-6 7-2 0-4-1-5-3l-3-5a1.5 1.5 0 0 1 2.8-1z"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M5 12h14m-7-7v14"/>',
    fit: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
    locate: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/>',
    open: '<path d="M14 5h5v5M10 14 19 5M19 13v6H5V5h6"/>',
    cut: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M20 4 8.2 15.8M14.5 14.5 20 20M8.2 8.2 12 12"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="1.5"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    paste: '<path d="M9 4h6v3H9z"/><path d="M15 5h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3"/>',
    alert: '<path d="M12 4 3 19h18zM12 10v4m0 3h.01"/>'
  };

  function icon(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  function esc(val) {
    return String(val == null ? '' : val).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function kbd(key) {
    return '<kbd class="wb-nav-kbd">' + esc(key) + '</kbd>';
  }

  function dirOf(ctx) {
    var d = ctx && ctx.direction;
    return d === 'proof' || d === 'console' ? d : 'studio';
  }

  function stateOf(ctx, fallback) {
    return (ctx && ctx.state) || fallback;
  }

  function wrap(dir, inner, effectText, tone) {
    var toneAttr = tone ? ' data-tone="' + esc(tone) + '"' : '';
    return '<div class="panel wb-nav is-' + dir + '">' +
      inner +
      '<output class="wb-nav-effect" aria-live="polite"' + toneAttr + '>' + esc(effectText || '') + '</output>' +
      '</div>';
  }

  function makeEmitter(root, ctx) {
    var out = root && root.querySelector('.wb-nav-effect');
    return function (msg, tone) {
      if (out) {
        out.textContent = msg;
        if (tone) out.setAttribute('data-tone', tone);
        else out.removeAttribute('data-tone');
      }
      if (ctx && typeof ctx.notify === 'function') ctx.notify(msg);
    };
  }

  function miniWireframe(kind) {
    if (kind === 'upload') {
      return '<div style="width:100%;height:100%;padding:7px;display:grid;gap:5px;align-content:start;background:var(--surface,#fff)">' +
        '<div style="height:6px;width:44%;border-radius:2px;background:var(--ink,#242822);opacity:.22"></div>' +
        '<div style="height:40px;border:1px dashed var(--accent,#285748);border-radius:4px;display:grid;place-items:center;font-size:9px;color:var(--muted,#666)">Drop PDF</div>' +
        '<div style="display:flex;gap:4px"><span style="height:6px;flex:1;background:var(--line,#ddd);border-radius:2px"></span><span style="height:6px;width:24px;background:var(--accent,#285748);border-radius:2px"></span></div>' +
        '</div>';
    }
    if (kind === 'settings') {
      return '<div style="width:100%;height:100%;padding:7px;display:grid;gap:4px;align-content:start;background:var(--surface,#fff)">' +
        '<div style="height:6px;width:36%;border-radius:2px;background:var(--ink,#242822);opacity:.22"></div>' +
        '<div style="height:10px;border:1px solid var(--line,#ddd);border-radius:2px"></div>' +
        '<div style="height:10px;border:1px solid var(--line,#ddd);border-radius:2px"></div>' +
        '<div style="height:10px;width:55%;background:var(--accent,#285748);opacity:.3;border-radius:2px"></div>' +
        '</div>';
    }
    return '<div style="width:100%;height:100%;padding:7px;display:grid;gap:5px;align-content:start;background:var(--surface,#fff)">' +
      '<div style="display:flex;justify-content:space-between;align-items:center"><span style="height:6px;width:42%;border-radius:2px;background:var(--ink,#242822);opacity:.28"></span><span style="height:8px;width:20px;border-radius:2px;background:var(--accent,#285748)"></span></div>' +
      '<div style="height:26px;border-radius:3px;background:var(--paper,#f1f2ed);border:1px solid var(--line,#dedfd7)"></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px"><span style="height:14px;border-radius:2px;background:var(--line,#dedfd7)"></span><span style="height:14px;border-radius:2px;background:var(--line,#dedfd7)"></span></div>' +
      '</div>';
  }

  function addPart(spec) {
    window.WB_PARTS.push({
      id: spec.id,
      title: spec.title,
      group: spec.group,
      source: spec.source,
      states: spec.states,
      render: function (ctx) {
        return spec.render({
          direction: dirOf(ctx),
          state: stateOf(ctx, spec.states[0])
        });
      },
      bind: function (root, ctx) {
        ensureStyles();
        if (!root) return;
        spec.bind(root, {
          direction: dirOf(ctx),
          state: stateOf(ctx, spec.states[0]),
          notify: makeEmitter(root, ctx)
        });
      }
    });
  }

  // =========================================================================
  // GROUP 1: Shell & Masthead
  // =========================================================================

  // 1. brand-home
  addPart({
    id: 'brand-home',
    title: 'Brand / Home',
    group: 'Shell & Masthead',
    source: 'public/index.html, public/app.js',
    states: ['at-home', 'nested-view', 'focused'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var route = s === 'nested-view' ? '?page=upload&left=dropzone-a' : '?scope=all';
      var focusStyle = s === 'focused' ? ' style="outline:2px solid var(--accent);outline-offset:2px"' : '';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar" style="justify-content:space-between;width:100%">' +
          '<button type="button" data-home="1"' + focusStyle + ' style="display:inline-flex;align-items:center;gap:8px;border:0;background:transparent;padding:4px 6px;font-weight:700">' +
          '<span class="wb-nav-mark">' + icon('brand') + '</span><span>Design Workbench</span></button>' +
          '<span class="token" data-route>' + esc(route) + '</span></div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Masthead · Home link</span>' +
          '<div class="row" style="margin-top:4px"><button type="button" data-home="1"' + focusStyle + ' style="display:inline-flex;align-items:center;gap:8px">' +
          '<span class="wb-nav-mark" style="border-radius:3px">' + icon('brand') + '</span><span class="wb-proof-serif" style="font-size:17px">Design Workbench</span></button></div>' +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note">Returns to All frames index</p><span class="token" data-route>' + esc(route) + '</span></div></div>';
      } else {
        body = '<div class="wb-con-head"><span>MAST // BRAND</span><span class="wb-con-readout" data-route>' + esc(route) + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" class="primary" data-home="1"' + focusStyle + '>' + icon('brand') + '<span>WB · Home</span>' + kbd('G H') + '</button>' +
          '<button type="button" data-drill="1">Open screen</button>' +
          '</div>';
      }
      var initMsg = s === 'nested-view' ? 'Viewing Upload / dropzone-a — click brand for All frames' : (s === 'focused' ? 'Focus ring active on Design Workbench home' : 'At All frames (?scope=all)');
      return wrap(d, body, initMsg);
    },
    bind: function (root, ctx) {
      var routeEl = root.querySelector('[data-route]');
      var homeBtn = root.querySelector('[data-home]');
      var drillBtn = root.querySelector('[data-drill]');
      if (homeBtn) {
        homeBtn.addEventListener('click', function () {
          if (routeEl) routeEl.textContent = '?scope=all';
          ctx.notify('Navigated home → All frames (?scope=all)', 'accent');
        });
      }
      if (drillBtn) {
        drillBtn.addEventListener('click', function () {
          if (routeEl) routeEl.textContent = '?page=upload&left=dropzone-a';
          ctx.notify('Entered screen dropzone-a');
        });
      }
    }
  });

  // 2. document-title
  addPart({
    id: 'document-title',
    title: 'Document Title',
    group: 'Shell & Masthead',
    source: 'public/index.html, public/app.js',
    states: ['default', 'long-title', 'empty'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var presets = {
        'default': 'Free Browser Tools',
        'long-title': 'Q4 Multi-Region Checkout & Onboarding Exploration (v3)',
        'empty': ''
      };
      var title = presets[s] !== undefined ? presets[s] : presets['default'];
      var display = title || '(hidden when empty)';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar" style="width:100%">' +
          '<span class="wb-nav-mark">' + icon('brand') + '</span>' +
          '<span class="wb-nav-sep"></span>' +
          '<span class="wb-nav-trunc" data-doc-title title="' + esc(title) + '" style="color:var(--muted);' + (!title ? 'font-style:italic;opacity:.65' : '') + '">' + esc(display) + '</span>' +
          '<span style="margin-left:auto" class="row"><button type="button" data-pick="default">Short</button><button type="button" data-pick="long-title">Long</button><button type="button" data-pick="empty">Empty</button></span>' +
          '</div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Active document</span>' +
          '<div class="wb-proof-serif wb-nav-trunc" data-doc-title title="' + esc(title) + '" style="font-size:19px;max-width:100%">' + esc(title || 'Untitled document') + '</div>' +
          '</div><div class="wb-proof-margin"><span class="label" style="margin:0">Title length</span>' +
          '<div class="row"><button type="button" data-pick="default">Short</button><button type="button" data-pick="long-title">Long</button><button type="button" data-pick="empty">Empty</button></div>' +
          '</div></div>';
      } else {
        body = '<div class="wb-con-head"><span>DOC.TITLE</span><span class="wb-con-readout" data-len>' + title.length + ' chars</span></div>' +
          '<div class="wb-con-row" style="justify-content:space-between">' +
          '<span class="token wb-nav-trunc" data-doc-title title="' + esc(title) + '">' + esc(display) + '</span>' +
          '<div class="wb-con-row"><button type="button" data-pick="default" aria-pressed="' + (s === 'default') + '">Short</button>' +
          '<button type="button" data-pick="long-title" aria-pressed="' + (s === 'long-title') + '">Long</button>' +
          '<button type="button" data-pick="empty" aria-pressed="' + (s === 'empty') + '">Empty</button></div></div>';
      }
      return wrap(d, body, title ? 'document.title: ' + title + ' · Design Workbench' : 'Masthead divider collapses (:empty)');
    },
    bind: function (root, ctx) {
      var map = {
        'default': 'Free Browser Tools',
        'long-title': 'Q4 Multi-Region Checkout & Onboarding Exploration (v3)',
        'empty': ''
      };
      var el = root.querySelector('[data-doc-title]');
      var lenEl = root.querySelector('[data-len]');
      root.querySelectorAll('[data-pick]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var key = btn.getAttribute('data-pick');
          var val = map[key] || '';
          if (el) {
            el.textContent = val || (ctx.direction === 'proof' ? 'Untitled document' : '(hidden when empty)');
            el.title = val;
          }
          if (lenEl) lenEl.textContent = val.length + ' chars';
          root.querySelectorAll('[data-pick]').forEach(function (b) {
            b.setAttribute('aria-pressed', String(b === btn));
          });
          ctx.notify(val ? 'Title → "' + val + '"' : 'Empty title: .mast-document collapsed');
        });
      });
    }
  });

  // 3. masthead-refresh
  addPart({
    id: 'masthead-refresh',
    title: 'Refresh Document',
    group: 'Shell & Masthead',
    source: 'public/app.js',
    states: ['idle', 'refreshing', 'queued', 'error'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var etag = s === 'refreshing' ? 'syncing…' : (s === 'error' ? 'HTTP 503' : (s === 'queued' ? 'queued (dialog)' : 'etag #e14'));
      var spinStyle = s === 'refreshing' ? ' style="animation:wb-nav-spin .9s linear infinite"' : '';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar">' +
          '<button type="button" data-act="refresh" title="Refresh document" aria-label="Refresh document"' + (s === 'refreshing' ? ' disabled' : '') + '>' +
          '<span' + spinStyle + '>' + icon('refresh') + '</span></button>' +
          '<span class="token" data-etag>' + esc(etag) + '</span>' +
          '<button type="button" data-act="fail">Simulate 503</button>' +
          '</div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Document sync</span>' +
          '<div class="row" style="margin-top:6px"><button type="button" class="primary" data-act="refresh"' + (s === 'refreshing' ? ' disabled' : '') + '>' +
          icon('refresh') + '<span>Refresh document</span></button>' +
          '<button type="button" data-act="fail">Simulate offline</button></div>' +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note">Last checked</p><span class="token" data-etag>' + esc(etag) + '</span></div></div>';
      } else {
        body = '<div class="wb-con-head"><span>SYNC // /api/live</span><span class="wb-con-readout" data-etag>' + esc(etag) + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" data-act="refresh"' + (s === 'refreshing' ? ' disabled' : '') + '>' + icon('refresh') + '<span>Refresh</span>' + kbd('R') + '</button>' +
          '<button type="button" data-act="queue">Queue (editing)</button>' +
          '<button type="button" data-act="fail">Fault 503</button>' +
          '</div>';
      }
      var msg = s === 'error' ? 'Could not refresh the canvas (503).' : (s === 'queued' ? 'Refresh queued until dialog closes.' : (s === 'refreshing' ? 'Fetching /api/live…' : 'Up to date (304 Not Modified)'));
      return wrap(d, body, msg, s === 'error' ? 'error' : '');
    },
    bind: function (root, ctx) {
      var rev = 14;
      var etagEl = root.querySelector('[data-etag]');
      var btn = root.querySelector('[data-act="refresh"]');
      if (btn) {
        btn.addEventListener('click', function () {
          rev += 1;
          btn.disabled = true;
          if (etagEl) etagEl.textContent = 'fetching…';
          ctx.notify('Refreshing /api/live…');
          setTimeout(function () {
            btn.disabled = false;
            if (etagEl) etagEl.textContent = 'etag #e' + rev;
            ctx.notify('Document refreshed (etag #e' + rev + ').', 'accent');
          }, 180);
        });
      }
      var qBtn = root.querySelector('[data-act="queue"]');
      if (qBtn) {
        qBtn.addEventListener('click', function () {
          if (etagEl) etagEl.textContent = 'queued';
          ctx.notify('Refresh queued while dialog/marking is active.');
        });
      }
      var fBtn = root.querySelector('[data-act="fail"]');
      if (fBtn) {
        fBtn.addEventListener('click', function () {
          if (etagEl) etagEl.textContent = 'HTTP 503';
          ctx.notify('Could not refresh the canvas (503).', 'error');
        });
      }
    }
  });

  // 4. global-compare
  addPart({
    id: 'global-compare',
    title: 'Global Compare Action',
    group: 'Shell & Masthead',
    source: 'public/app.js',
    states: ['available', 'active-compare', 'no-revisions'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var disabled = s === 'no-revisions';
      var open = s === 'active-compare';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar">' +
          '<button type="button" class="' + (open ? 'primary' : '') + '" data-cmp-open' + (disabled ? ' disabled' : '') + '>' +
          icon('compare') + '<span>' + (open ? 'Edit pair' : 'Compare') + '</span></button>' +
          '<span class="token" data-pair>' + (disabled ? '0 revisions' : 'Home r4 ↔ r3') + '</span>' +
          '</div>' +
          '<div class="row" data-picker style="margin-top:8px;' + (open ? '' : 'display:none') + '">' +
          '<select data-left aria-label="Left revision"><option value="Home r4">Home · r4</option><option value="Upload r2">Upload · r2</option></select>' +
          '<select data-right aria-label="Right revision"><option value="Home r3">Home · r3</option><option value="Upload r1">Upload · r1</option></select>' +
          '<button type="button" class="primary" data-apply>Open</button></div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Side-by-side comparison</span>' +
          '<div class="row" style="margin-top:6px"><button type="button" class="primary" data-cmp-open' + (disabled ? ' disabled' : '') + '>' +
          icon('compare') + '<span>' + (open ? 'Change compared pair' : 'Compare revisions') + '</span></button></div>' +
          '<div class="row" data-picker style="margin-top:8px;' + (open ? '' : 'display:none') + '">' +
          '<select data-left aria-label="Left"><option value="Home r4">Home · r4</option><option value="Upload r2">Upload · r2</option></select>' +
          '<select data-right aria-label="Right"><option value="Home r3">Home · r3</option><option value="Upload r1">Upload · r1</option></select>' +
          '<button type="button" data-apply>Open pair</button></div>' +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note">' + (disabled ? 'Hidden until a frame saves a revision' : 'Pair stays temporary until pinned') + '</p><span class="token" data-pair>' + (disabled ? 'unavailable' : 'Home r4 ↔ r3') + '</span></div></div>';
      } else {
        body = '<div class="wb-con-head"><span>GLOBAL // COMPARE</span><span class="wb-con-readout" data-pair>' + (disabled ? 'NO_REV' : 'Home r4 ↔ r3') + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" class="' + (open ? 'primary' : '') + '" data-cmp-open' + (disabled ? ' disabled' : '') + '>' + icon('compare') + '<span>Compare</span>' + kbd('C') + '</button>' +
          '<select data-left aria-label="Left"' + (disabled ? ' disabled' : '') + '><option value="Home r4">L: Home r4</option><option value="Upload r2">L: Upload r2</option></select>' +
          '<select data-right aria-label="Right"' + (disabled ? ' disabled' : '') + '><option value="Home r3">R: Home r3</option><option value="Upload r1">R: Upload r1</option></select>' +
          '<button type="button" data-apply' + (disabled ? ' disabled' : '') + '>Diff</button>' +
          '</div>';
      }
      var msg = disabled ? 'Compare button omitted when no frames have revisions.' : (open ? 'Comparing Home r4 ↔ Home r3 (temporary).' : 'Ready to open Compare revisions dialog.');
      return wrap(d, body, msg);
    },
    bind: function (root, ctx) {
      var picker = root.querySelector('[data-picker]');
      var pairEl = root.querySelector('[data-pair]');
      var openBtn = root.querySelector('[data-cmp-open]');
      var applyBtn = root.querySelector('[data-apply]');
      var left = root.querySelector('[data-left]');
      var right = root.querySelector('[data-right]');
      if (openBtn) {
        openBtn.addEventListener('click', function () {
          if (picker) {
            var next = picker.style.display === 'none';
            picker.style.display = next ? '' : 'none';
            ctx.notify(next ? 'Compare picker opened.' : 'Compare picker dismissed.');
          } else {
            ctx.notify('Compare command focused.');
          }
        });
      }
      if (applyBtn) {
        applyBtn.addEventListener('click', function () {
          var l = left ? left.value : 'Home r4';
          var r = right ? right.value : 'Home r3';
          if (l === r) {
            ctx.notify('Select a different frame or revision for one side.', 'error');
            return;
          }
          if (pairEl) pairEl.textContent = l + ' ↔ ' + r;
          ctx.notify('Opened comparison: ' + l + ' ↔ ' + r, 'accent');
        });
      }
    }
  });

  // 5. workspace-return-back
  addPart({
    id: 'workspace-return-back',
    title: 'Return / Back to Frames',
    group: 'Shell & Masthead',
    source: 'public/app.js',
    states: ['from-page', 'from-scratch', 'from-all'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var dest = s === 'from-scratch' ? 'Scratch frames' : (s === 'from-all' ? 'All frames' : 'Homepage canvas');
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar" style="width:100%">' +
          '<button type="button" data-back aria-label="Back to frames" title="Back to frames">' + icon('back') + '</button>' +
          '<strong data-here>Hero exploration</strong>' +
          '<span class="token" style="margin-left:auto" data-dest>← ' + esc(dest) + '</span>' +
          '<button type="button" data-reenter style="display:none">Re-open screen</button>' +
          '</div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Workspace header</span>' +
          '<div class="row" style="margin-top:4px">' +
          '<button type="button" data-back>' + icon('back') + '<span>Back to ' + esc(dest) + '</span></button>' +
          '<button type="button" data-reenter style="display:none">Re-open screen</button>' +
          '</div>' +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note" data-here>Inspecting Hero exploration (r4)</p><span class="token" data-dest>Cam preserved</span></div></div>';
      } else {
        body = '<div class="wb-con-head"><span>NAV // RETURN</span><span class="wb-con-readout" data-dest>RET → ' + esc(dest) + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" data-back>' + icon('back') + '<span>Back</span>' + kbd('Esc') + '</button>' +
          '<span class="token" data-here>screen:hero-v4</span>' +
          '<button type="button" data-reenter style="display:none">Re-enter</button>' +
          '</div>';
      }
      return wrap(d, body, 'Viewing Hero exploration — Back returns to ' + dest + '.');
    },
    bind: function (root, ctx) {
      var dest = ctx.state === 'from-scratch' ? 'Scratch frames' : (ctx.state === 'from-all' ? 'All frames' : 'Homepage canvas');
      var backBtn = root.querySelector('[data-back]');
      var reBtn = root.querySelector('[data-reenter]');
      var here = root.querySelector('[data-here]');
      if (backBtn) {
        backBtn.addEventListener('click', function () {
          backBtn.disabled = true;
          if (reBtn) reBtn.style.display = '';
          if (here) here.textContent = dest;
          ctx.notify('Returned to ' + dest + ' (camera & selection restored).', 'accent');
        });
      }
      if (reBtn) {
        reBtn.addEventListener('click', function () {
          if (backBtn) backBtn.disabled = false;
          reBtn.style.display = 'none';
          if (here) here.textContent = ctx.direction === 'console' ? 'screen:hero-v4' : 'Hero exploration';
          ctx.notify('Re-opened Hero exploration.');
        });
      }
    }
  });

  // =========================================================================
  // GROUP 2: Navigation Rail
  // =========================================================================

  // 6. all-frames-index
  addPart({
    id: 'all-frames-index',
    title: 'All Frames / Index',
    group: 'Navigation Rail',
    source: 'public/app.js',
    states: ['active', 'inactive'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var active = s === 'active';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-rail" style="max-width:220px">' +
          '<button type="button" data-scope="all" ' + (active ? 'aria-current="page"' : '') + '>' + icon('all') + '<span>All frames</span><span class="token" style="margin-left:auto">6</span></button>' +
          '<button type="button" data-scope="page" ' + (!active ? 'aria-current="page"' : '') + '>' + icon('page') + '<span>Homepage</span><span class="token" style="margin-left:auto">3</span></button>' +
          '</div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div class="wb-nav-rail">' +
          '<span class="wb-proof-kicker">Document index</span>' +
          '<button type="button" data-scope="all" ' + (active ? 'aria-current="page"' : '') + '>' + icon('all') + '<span>All frames (6)</span></button>' +
          '<button type="button" data-scope="page" ' + (!active ? 'aria-current="page"' : '') + '>' + icon('page') + '<span>Homepage canvas (3)</span></button>' +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note" data-mode>' + (active ? 'Flat gallery cards across all pages' : 'Spatial canvas for active page') + '</p></div></div>';
      } else {
        body = '<div class="wb-con-head"><span>SCOPE // INDEX</span><span class="wb-con-readout" data-mode>' + (active ? 'VIEW:GALLERY (6)' : 'VIEW:BOARD (3)') + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" data-scope="all" aria-pressed="' + active + '">' + icon('all') + '<span>All frames [6]</span>' + kbd('1') + '</button>' +
          '<button type="button" data-scope="page" aria-pressed="' + (!active) + '">' + icon('page') + '<span>Homepage [3]</span>' + kbd('2') + '</button>' +
          '</div>';
      }
      return wrap(d, body, active ? 'All frames gallery active (spatial board unmounted).' : 'Page canvas active — click All frames for index.');
    },
    bind: function (root, ctx) {
      var modeEl = root.querySelector('[data-mode]');
      root.querySelectorAll('[data-scope]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var isAll = btn.getAttribute('data-scope') === 'all';
          root.querySelectorAll('[data-scope]').forEach(function (b) {
            var hit = b === btn;
            if (ctx.direction === 'console') b.setAttribute('aria-pressed', String(hit));
            else if (hit) b.setAttribute('aria-current', 'page');
            else b.removeAttribute('aria-current');
          });
          if (modeEl) modeEl.textContent = ctx.direction === 'console' ? (isAll ? 'VIEW:GALLERY (6)' : 'VIEW:BOARD (3)') : (isAll ? 'Flat gallery cards across all pages' : 'Spatial canvas for active page');
          ctx.notify(isAll ? 'Switched to All frames index (6 cards).' : 'Switched to Homepage spatial canvas.', 'accent');
        });
      });
    }
  });

  // 7. page-tree
  addPart({
    id: 'page-tree',
    title: 'Page Tree Navigation',
    group: 'Navigation Rail',
    source: 'public/app.js',
    states: ['first-active', 'second-active', 'empty-pages'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var pages = s === 'empty-pages' ? [] : [
        { id: 'home', title: 'Homepage', count: 3 },
        { id: 'upload', title: 'Upload flow', count: 2 },
        { id: 'settings', title: 'Target size', count: 1 }
      ];
      var activeId = s === 'second-active' ? 'upload' : 'home';
      var body = '';
      if (!pages.length) {
        body = d === 'console'
          ? '<div class="wb-con-head"><span>PAGES // TREE</span><span class="wb-con-readout">0 PAGES</span></div><div class="wb-con-row"><span class="token">Fallback → Scratch frames</span><button type="button" data-seed>Add sample pages</button></div>'
          : '<div class="row"><span class="token">No pages defined</span><button type="button" data-seed>Populate pages</button></div>';
      } else if (d === 'studio') {
        body = '<div class="wb-nav-rail" style="max-width:230px">' +
          pages.map(function (p) {
            return '<button type="button" data-page="' + p.id + '" ' + (p.id === activeId ? 'aria-current="page"' : '') + '>' +
              icon('page') + '<span>' + esc(p.title) + '</span><span class="token" style="margin-left:auto">' + p.count + '</span></button>';
          }).join('') + '</div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div class="wb-nav-rail">' +
          '<span class="wb-proof-kicker">Document chapters</span>' +
          pages.map(function (p, i) {
            return '<button type="button" data-page="' + p.id + '" ' + (p.id === activeId ? 'aria-current="page"' : '') + '>' +
              '<span class="token">0' + (i + 1) + '</span><span>' + esc(p.title) + '</span></button>';
          }).join('') +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note" data-page-note>' + (activeId === 'upload' ? 'Upload flow · 2 screens' : 'Homepage · 3 screens') + '</p></div></div>';
      } else {
        body = '<div class="wb-con-head"><span>TREE // PAGES</span><span class="wb-con-readout" data-page-note>PAGE:' + activeId + '</span></div>' +
          '<div class="wb-con-row">' +
          pages.map(function (p, i) {
            return '<button type="button" data-page="' + p.id + '" aria-pressed="' + (p.id === activeId) + '">' +
              icon('page') + '<span>' + esc(p.title) + '</span>' + kbd(String(i + 1)) + '</button>';
          }).join('') + '</div>';
      }
      return wrap(d, body, pages.length ? 'Active page: ' + activeId + ' (?page=' + activeId + ')' : 'No pages in document — defaults to Scratch.');
    },
    bind: function (root, ctx) {
      var noteEl = root.querySelector('[data-page-note]');
      var counts = { home: 3, upload: 2, settings: 1 };
      var titles = { home: 'Homepage', upload: 'Upload flow', settings: 'Target size' };
      root.querySelectorAll('[data-page]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-page');
          root.querySelectorAll('[data-page]').forEach(function (b) {
            var hit = b === btn;
            if (ctx.direction === 'console') b.setAttribute('aria-pressed', String(hit));
            else if (hit) b.setAttribute('aria-current', 'page');
            else b.removeAttribute('aria-current');
          });
          if (noteEl) noteEl.textContent = ctx.direction === 'console' ? ('PAGE:' + id) : (titles[id] + ' · ' + counts[id] + ' screens');
          ctx.notify('Mounted page canvas: ' + titles[id] + ' (?page=' + id + ')', 'accent');
        });
      });
      var seedBtn = root.querySelector('[data-seed]');
      if (seedBtn) {
        seedBtn.addEventListener('click', function () {
          seedBtn.disabled = true;
          ctx.notify('Created page "Homepage" — route switched to ?page=home', 'accent');
        });
      }
    }
  });

  // 8. scratch-navigation
  addPart({
    id: 'scratch-navigation',
    title: 'Scratch Frames Navigation',
    group: 'Navigation Rail',
    source: 'public/app.js',
    states: ['inactive', 'active', 'empty-scratch'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var active = s === 'active';
      var count = s === 'empty-scratch' ? 0 : 2;
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-rail" style="max-width:230px">' +
          '<button type="button" data-scratch ' + (active ? 'aria-current="page"' : '') + '>' +
          icon('scratch') + '<span>Scratch frames</span><span class="token" style="margin-left:auto" data-cnt>' + count + '</span></button>' +
          '</div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Explorations</span>' +
          '<div class="wb-nav-rail" style="margin-top:4px"><button type="button" data-scratch ' + (active ? 'aria-current="page"' : '') + '>' +
          icon('scratch') + '<span>Scratch frames (' + count + ')</span></button></div>' +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note">' + (count ? 'Unpromoted experiments stay off main pages' : 'No scratchpads yet') + '</p></div></div>';
      } else {
        body = '<div class="wb-con-head"><span>SCOPE // SCRATCH</span><span class="wb-con-readout" data-cnt>UNPLACED:' + count + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" data-scratch aria-pressed="' + active + '">' + icon('scratch') + '<span>Scratch frames</span>' + kbd('S') + '</button>' +
          '<button type="button" data-promote' + (!count ? ' disabled' : '') + '>Promote 1 → Homepage</button>' +
          '</div>';
      }
      return wrap(d, body, active ? 'Mounted Scratch canvas (?scope=scratch · ' + count + ' frames)' : 'Click to inspect Scratch frames (' + count + ')');
    },
    bind: function (root, ctx) {
      var count = ctx.state === 'empty-scratch' ? 0 : 2;
      var active = ctx.state === 'active';
      var sBtn = root.querySelector('[data-scratch]');
      var pBtn = root.querySelector('[data-promote]');
      var cntEl = root.querySelector('[data-cnt]');
      if (sBtn) {
        sBtn.addEventListener('click', function () {
          active = !active;
          if (ctx.direction === 'console') sBtn.setAttribute('aria-pressed', String(active));
          else if (active) sBtn.setAttribute('aria-current', 'page');
          else sBtn.removeAttribute('aria-current');
          ctx.notify(active ? 'Opened Scratch frames canvas (?scope=scratch).' : 'Left Scratch frames.', 'accent');
        });
      }
      if (pBtn) {
        pBtn.addEventListener('click', function () {
          if (count <= 0) return;
          count -= 1;
          if (cntEl) cntEl.textContent = ctx.direction === 'console' ? ('UNPLACED:' + count) : String(count);
          if (count === 0) pBtn.disabled = true;
          ctx.notify('Promoted 1 scratchpad to Homepage (' + count + ' left).', 'accent');
        });
      }
    }
  });

  // 9. mobile-selector
  addPart({
    id: 'mobile-selector',
    title: 'Mobile Document Selector',
    group: 'Navigation Rail',
    source: 'public/app.js, public/board.css',
    states: ['page-selected', 'pin-selected', 'all-selected'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var val = s === 'pin-selected' ? 'pin/p1' : (s === 'all-selected' ? 'all/' : 'page/home');
      var opts = [
        ['all/', 'All frames'],
        ['page/home', 'Homepage'],
        ['page/upload', 'Upload flow'],
        ['scratch/', 'Scratch frames'],
        ['pin/p1', 'Homepage ↔ Upload flow']
      ].map(function (o) {
        return '<option value="' + o[0] + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('');
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-mobile"><label class="row" style="gap:8px;width:100%">' +
          '<span style="font-size:12px;color:var(--muted)">View</span>' +
          '<select data-nav-select aria-label="Document page or saved comparison" style="flex:1;min-width:0">' + opts + '</select>' +
          '</label></div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div class="wb-nav-mobile" style="background:transparent">' +
          '<span class="wb-proof-kicker">Phone navigation (&le;650 px)</span>' +
          '<label class="label" for="wb-mob-proof" style="margin:4px 0">Jump to section</label>' +
          '<select id="wb-mob-proof" data-nav-select style="width:100%">' + opts + '</select>' +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note">Replaces desktop rail with one native picker</p></div></div>';
      } else {
        body = '<div class="wb-con-head"><span>MOBILE // &le;650PX</span><span class="wb-con-readout" data-sel-code>' + esc(val) + '</span></div>' +
          '<div class="wb-con-row"><span class="token">VIEW</span>' +
          '<select data-nav-select aria-label="Document page or saved comparison" style="flex:1;min-width:140px">' + opts + '</select></div>';
      }
      return wrap(d, body, 'Selected route: ' + val);
    },
    bind: function (root, ctx) {
      var sel = root.querySelector('[data-nav-select]');
      var codeEl = root.querySelector('[data-sel-code]');
      if (sel) {
        sel.addEventListener('change', function () {
          var v = sel.value;
          var label = sel.options[sel.selectedIndex].textContent;
          if (codeEl) codeEl.textContent = v;
          ctx.notify('Mobile navigate → ' + label + ' (' + v + ')', 'accent');
        });
      }
    }
  });

  // 10. pinned-comparison-link
  addPart({
    id: 'pinned-comparison-link',
    title: 'Pinned Comparison Link',
    group: 'Navigation Rail',
    source: 'public/app.js, public/style.css',
    states: ['default', 'active', 'long-label'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var active = s === 'active';
      var title = s === 'long-label' ? 'Homepage Hero vs Compact Upload Flow Mobile' : 'Homepage hero check';
      var sub = 'r3 · baseline ↔ r4 · polish';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-rail" style="max-width:248px">' +
          '<button type="button" data-pin-open ' + (active ? 'aria-current="page"' : '') + ' style="align-items:flex-start">' +
          icon('pin') + '<span style="min-width:0"><span>' + esc(title) + '</span><small>' + esc(sub) + '</small></span>' +
          '</button></div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div class="wb-nav-rail">' +
          '<span class="wb-proof-kicker">Pinned comparisons</span>' +
          '<button type="button" data-pin-open ' + (active ? 'aria-current="page"' : '') + ' style="align-items:flex-start">' +
          icon('pin') + '<span><span class="wb-proof-serif" style="font-size:15px">' + esc(title) + '</span><small>' + esc(sub) + '</small></span></button>' +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note">Restores pinned 1280×800 viewport</p></div></div>';
      } else {
        body = '<div class="wb-con-head"><span>PIN // SAVED</span><span class="wb-con-readout">1280×800</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" data-pin-open aria-pressed="' + active + '" style="flex:1;justify-content:flex-start">' +
          icon('pin') + '<span class="wb-nav-trunc">' + esc(title) + '</span><span class="token" style="margin-left:auto">r3↔r4</span></button></div>';
      }
      return wrap(d, body, active ? 'Pinned comparison open (1280×800).' : 'Click pin to open fixed revisions (' + sub + ').');
    },
    bind: function (root, ctx) {
      var btn = root.querySelector('[data-pin-open]');
      var active = ctx.state === 'active';
      if (btn) {
        btn.addEventListener('click', function () {
          active = !active;
          if (ctx.direction === 'console') btn.setAttribute('aria-pressed', String(active));
          else if (active) btn.setAttribute('aria-current', 'page');
          else btn.removeAttribute('aria-current');
          ctx.notify(active ? 'Opened pinned comparison (r3 ↔ r4 @ 1280×800).' : 'Closed pinned comparison.', 'accent');
        });
      }
    }
  });

  // 11. pins-unavailable
  addPart({
    id: 'pins-unavailable',
    title: 'Disabled / Failed Pins',
    group: 'Navigation Rail',
    source: 'public/app.js',
    states: ['load-error', 'broken-revision', 'empty'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var body = '';
      if (s === 'load-error') {
        var note = 'Couldn\u2019t load pinned comparisons.';
        body = d === 'console'
          ? '<div class="wb-con-head"><span>PINS // FAULT</span><span class="wb-con-readout" style="color:#ff9ca5">ERR_PINS</span></div><div class="wb-con-row"><span class="token">' + note + '</span><button type="button" data-retry>Retry /api/pins</button></div>'
          : (d === 'proof'
            ? '<div class="wb-proof-grid"><div><span class="wb-proof-kicker">Pinned comparisons</span><p style="margin:6px 0;color:var(--muted)">' + note + '</p><button type="button" data-retry>Retry</button></div><div class="wb-proof-margin"><p class="wb-proof-note">Rest of document remains usable</p></div></div>'
            : '<div class="wb-nav-rail" style="max-width:250px"><span class="label" style="margin:0 0 4px;font-size:12px;color:var(--muted)">Pinned comparisons</span><p style="margin:0 0 6px;font-size:12px;color:var(--muted)" data-note>' + note + '</p><button type="button" data-retry>' + icon('refresh') + '<span>Retry pins</span></button></div>');
      } else if (s === 'broken-revision') {
        body = d === 'console'
          ? '<div class="wb-con-head"><span>PINS // STALE_REF</span><span class="wb-con-readout">r1 MISSING</span></div><div class="wb-con-row"><button type="button" data-broken>' + icon('pin') + '<span>Legacy checkout (r1 ↔ r2)</span><span class="token">stale</span></button></div>'
          : '<div class="wb-nav-rail" style="max-width:250px"><button type="button" data-broken style="opacity:.75">' + icon('pin') + '<span><span>Legacy checkout</span><small>r1 (deleted) ↔ r2</small></span></button></div>';
      } else {
        body = d === 'console'
          ? '<div class="wb-con-head"><span>PINS // EMPTY</span><span class="wb-con-readout">0 SAVED</span></div><div class="wb-con-row"><span class="token">Section hidden when empty &amp; no error</span><button type="button" disabled>No pins</button></div>'
          : '<div class="row"><span style="font-size:12px;color:var(--muted)">Pinned comparisons: None yet (section hidden in rail)</span><button type="button" disabled>Open pin</button></div>';
      }
      var initMsg = s === 'load-error' ? 'GET /api/pins failed — fallback note shown.' : (s === 'broken-revision' ? 'Click stale pin to verify unavailable-revision guard.' : 'Pinned comparisons section hidden when empty.');
      return wrap(d, body, initMsg, s === 'load-error' ? 'error' : '');
    },
    bind: function (root, ctx) {
      var retry = root.querySelector('[data-retry]');
      if (retry) {
        retry.addEventListener('click', function () {
          retry.disabled = true;
          ctx.notify('Loaded 2 pinned comparisons from /api/pins.', 'accent');
        });
      }
      var broken = root.querySelector('[data-broken]');
      if (broken) {
        broken.addEventListener('click', function () {
          broken.disabled = true;
          ctx.notify('A revision in this comparison is unavailable.', 'error');
        });
      }
    }
  });

  // =========================================================================
  // GROUP 3: Gallery Overview
  // =========================================================================

  // 12. overview-title-count
  addPart({
    id: 'overview-title-count',
    title: 'Overview Title & Count',
    group: 'Gallery Overview',
    source: 'public/app.js, public/style.css',
    states: ['multiple', 'singular', 'empty'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var count = s === 'empty' ? 0 : (s === 'singular' ? 1 : 6);
      var title = s === 'empty' ? 'Settings' : (s === 'singular' ? 'Upload flow' : 'All frames');
      var countText = count + ' ' + (count === 1 ? 'frame' : 'frames');
      var body = '';
      if (d === 'studio') {
        body = '<div class="row" style="justify-content:space-between;align-items:flex-end">' +
          '<div><h3 style="margin:0;font-size:18px;letter-spacing:-.02em" data-ov-title>' + esc(title) + '</h3>' +
          '<div style="color:var(--muted);font-size:12px" data-ov-count>' + countText + '</div></div>' +
          '<div class="row"><button type="button" data-cnt="6">6</button><button type="button" data-cnt="1">1</button><button type="button" data-cnt="0">0</button></div>' +
          '</div>' +
          '<div data-empty-box style="margin-top:8px;padding:10px;border:1px dashed var(--line);border-radius:8px;' + (count === 0 ? '' : 'display:none') + '">' +
          '<strong style="display:block;margin-bottom:4px">No frames here</strong>' +
          '<button type="button" data-view-all>View all frames</button></div>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Index heading</span>' +
          '<div class="wb-proof-serif" style="font-size:22px" data-ov-title>' + esc(title) + '</div>' +
          '<span class="token" data-ov-count>' + countText + '</span>' +
          '<div data-empty-box style="margin-top:8px;' + (count === 0 ? '' : 'display:none') + '"><button type="button" class="primary" data-view-all>View all frames</button></div>' +
          '</div><div class="wb-proof-margin"><span class="label" style="margin:0">Sample counts</span>' +
          '<div class="row"><button type="button" data-cnt="6">6</button><button type="button" data-cnt="1">1</button><button type="button" data-cnt="0">0</button></div></div></div>';
      } else {
        body = '<div class="wb-con-head"><span data-ov-title>' + esc(title.toUpperCase()) + '</span><span class="wb-con-readout" data-ov-count>' + countText + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" data-cnt="6" aria-pressed="' + (count === 6) + '">6 frames</button>' +
          '<button type="button" data-cnt="1" aria-pressed="' + (count === 1) + '">1 frame</button>' +
          '<button type="button" data-cnt="0" aria-pressed="' + (count === 0) + '">0 frames</button>' +
          '<button type="button" class="primary" data-view-all style="' + (count === 0 ? '' : 'display:none') + '">View all frames</button>' +
          '</div>';
      }
      return wrap(d, body, count === 0 ? 'Empty scope shows "View all frames" recovery.' : 'Header renders ' + title + ' · ' + countText + '.');
    },
    bind: function (root, ctx) {
      var titleEl = root.querySelector('[data-ov-title]');
      var countEl = root.querySelector('[data-ov-count]');
      var emptyBox = root.querySelector('[data-empty-box]');
      var allBtn = root.querySelector('[data-view-all]');
      function apply(n) {
        var name = n === 0 ? 'Settings' : (n === 1 ? 'Upload flow' : 'All frames');
        var txt = n + ' ' + (n === 1 ? 'frame' : 'frames');
        if (titleEl) titleEl.textContent = ctx.direction === 'console' ? name.toUpperCase() : name;
        if (countEl) countEl.textContent = txt;
        if (emptyBox) emptyBox.style.display = n === 0 ? '' : 'none';
        if (allBtn && !emptyBox) allBtn.style.display = n === 0 ? '' : 'none';
        root.querySelectorAll('[data-cnt]').forEach(function (b) {
          b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-cnt')) === n));
        });
        ctx.notify(name + ' — ' + txt + (n === 0 ? ' (empty recovery active)' : ''));
      }
      root.querySelectorAll('[data-cnt]').forEach(function (btn) {
        btn.addEventListener('click', function () { apply(Number(btn.getAttribute('data-cnt'))); });
      });
      if (allBtn) {
        allBtn.addEventListener('click', function () {
          apply(6);
          ctx.notify('Recovered to All frames (6 frames).', 'accent');
        });
      }
    }
  });

  // 13. gallery-thumbnail
  addPart({
    id: 'gallery-thumbnail',
    title: 'Gallery Thumbnail Card',
    group: 'Gallery Overview',
    source: 'public/app.js, public/style.css',
    states: ['default', 'active-agent', 'hover-focus'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var active = s === 'active-agent';
      var focusStyle = s === 'hover-focus' ? 'outline:2px solid var(--accent);outline-offset:2px;' : '';
      var activityHtml = active ? '<div class="wb-nav-activity"><span class="wb-nav-badge">Claude working</span></div>' : '';
      var body = '';
      if (d === 'studio') {
        body = '<article style="max-width:255px;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--surface);' + focusStyle + '">' +
          '<div class="wb-nav-thumb" style="border:0;border-bottom:1px solid var(--line);border-radius:0">' + miniWireframe('hero') + activityHtml + '</div>' +
          '<div class="row" style="justify-content:space-between;padding:9px 11px">' +
          '<div style="min-width:0"><button type="button" data-open-card style="border:0;background:transparent;padding:0;min-height:0;font-weight:650;text-align:left">Homepage hero</button>' +
          '<div style="font-size:11px;color:var(--muted)">Homepage · r4 · polish · Claude</div></div>' +
          icon('next') + '</div></article>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid">' +
          '<div class="wb-nav-thumb" style="' + focusStyle + '">' + miniWireframe('hero') + activityHtml + '</div>' +
          '<div class="wb-proof-margin">' +
          '<span class="wb-proof-kicker">Homepage · r4</span>' +
          '<div class="wb-proof-serif" style="font-size:16px">Homepage hero</div>' +
          '<p class="wb-proof-note">Latest by Claude</p>' +
          '<button type="button" class="primary" data-open-card>Open screen</button>' +
          '</div></div>';
      } else {
        body = '<div class="wb-con-head"><span>CARD // hero-v4</span><span class="wb-con-readout">' + (active ? 'AGENT:LIVE' : 'REV:r4') + '</span></div>' +
          '<div class="wb-con-row" style="align-items:stretch;gap:8px">' +
          '<div class="wb-nav-thumb" style="width:108px;flex:none;' + focusStyle + '">' + miniWireframe('hero') + activityHtml + '</div>' +
          '<div style="display:grid;gap:4px;align-content:center;min-width:0;flex:1">' +
          '<strong>Homepage hero</strong><span class="token">Homepage · r4 · Claude</span>' +
          '<div><button type="button" data-open-card>' + icon('open') + '<span>Open</span>' + kbd('↵') + '</button></div>' +
          '</div></div>';
      }
      return wrap(d, body, active ? 'Thumbnail displays live agent activity overlay.' : 'Click thumbnail card to open Homepage hero (r4).');
    },
    bind: function (root, ctx) {
      var btn = root.querySelector('[data-open-card]');
      if (btn) {
        btn.addEventListener('click', function () {
          ctx.notify('Opened frame "Homepage hero" (?left=hero-v4&w=1280&h=800).', 'accent');
        });
      }
    }
  });

  // 14. unavailable-thumbnail
  addPart({
    id: 'unavailable-thumbnail',
    title: 'Unavailable Thumbnail',
    group: 'Gallery Overview',
    source: 'public/app.js, public/style.css',
    states: ['no-revisions', 'preview-blocked'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var msgText = s === 'preview-blocked' ? 'Preview unavailable (blocked)' : 'Preview unavailable';
      var subText = s === 'preview-blocked' ? 'Scratch · sandbox error' : 'Scratch · No revisions';
      var body = '';
      if (d === 'studio') {
        body = '<article style="max-width:255px;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--surface)">' +
          '<div class="wb-nav-thumb" data-thumb style="border:0;border-bottom:1px solid var(--line);border-radius:0">' +
          '<span style="color:var(--muted);font-size:12px">' + esc(msgText) + '</span></div>' +
          '<div class="row" style="justify-content:space-between;padding:9px 11px">' +
          '<div><button type="button" data-open-empty style="border:0;background:transparent;padding:0;min-height:0;font-weight:650">New export sheet</button>' +
          '<div style="font-size:11px;color:var(--muted)" data-sub>' + esc(subText) + '</div></div>' +
          '<button type="button" data-save-first>Save r1</button></div></article>';
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid">' +
          '<div class="wb-nav-thumb" data-thumb><span style="color:var(--muted);font-style:italic">' + esc(msgText) + '</span></div>' +
          '<div class="wb-proof-margin"><span class="wb-proof-kicker">Draft frame</span>' +
          '<div class="wb-proof-serif" style="font-size:16px">New export sheet</div>' +
          '<p class="wb-proof-note" data-sub>' + esc(subText) + '</p>' +
          '<div class="row"><button type="button" data-open-empty>Open empty</button><button type="button" class="primary" data-save-first>Save r1</button></div>' +
          '</div></div>';
      } else {
        body = '<div class="wb-con-head"><span>THUMB // UNAVAILABLE</span><span class="wb-con-readout" data-sub>REV:NONE</span></div>' +
          '<div class="wb-con-row" style="gap:8px">' +
          '<div class="wb-nav-thumb" data-thumb style="width:112px;flex:none"><span class="token">NO PREVIEW</span></div>' +
          '<div style="display:grid;gap:5px"><strong>New export sheet</strong>' +
          '<div class="wb-con-row"><button type="button" data-open-empty>Open</button><button type="button" class="primary" data-save-first>Publish r1</button></div></div></div>';
      }
      return wrap(d, body, 'Frame has no published revision — renders placeholder instead of iframe.');
    },
    bind: function (root, ctx) {
      var openBtn = root.querySelector('[data-open-empty]');
      var saveBtn = root.querySelector('[data-save-first]');
      var thumb = root.querySelector('[data-thumb]');
      var sub = root.querySelector('[data-sub]');
      if (openBtn) {
        openBtn.addEventListener('click', function () {
          ctx.notify('Opened frame workspace: "No revisions yet" placeholder shown.');
        });
      }
      if (saveBtn) {
        saveBtn.addEventListener('click', function () {
          if (thumb) thumb.innerHTML = miniWireframe('settings');
          if (sub) sub.textContent = ctx.direction === 'console' ? 'REV:r1' : 'Scratch · r1 · First draft';
          saveBtn.disabled = true;
          ctx.notify('Published r1 — live thumbnail mounted.', 'accent');
        });
      }
    }
  });

  // =========================================================================
  // GROUP 4: Canvas Navigation
  // =========================================================================

  // 15. canvas-locate
  addPart({
    id: 'canvas-locate',
    title: 'Locate Screen Selector',
    group: 'Canvas Navigation',
    source: 'public/board.js, public/board.css',
    states: ['populated', 'located', 'empty-disabled'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var disabled = s === 'empty-disabled';
      var located = s === 'located' ? 'upload' : '';
      var opts = '<option value="">Locate screen</option>' +
        '<option value="home">Homepage</option>' +
        '<option value="upload">Upload dropzone</option>' +
        '<option value="size">Target size</option>';
      var stage = '<div class="wb-nav-stage" style="height:82px;margin-top:8px">' +
        '<div class="wb-nav-board' + (located === 'home' ? ' is-selected' : '') + '" data-mini="home" style="left:12px;top:24px;width:62px;height:40px"><div class="wb-nav-board-lbl"><span>Homepage</span></div>' + miniWireframe('hero') + '</div>' +
        '<div class="wb-nav-board' + (located === 'upload' ? ' is-selected' : '') + '" data-mini="upload" style="left:94px;top:24px;width:62px;height:40px"><div class="wb-nav-board-lbl"><span>Upload</span></div>' + miniWireframe('upload') + '</div>' +
        '<div class="wb-nav-board' + (located === 'size' ? ' is-selected' : '') + '" data-mini="size" style="left:176px;top:24px;width:62px;height:40px"><div class="wb-nav-board-lbl"><span>Size</span></div>' + miniWireframe('settings') + '</div>' +
        '</div>';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar" style="justify-content:space-between;width:100%">' +
          '<strong style="font-size:13px">▦ Upload flow</strong>' +
          '<label class="row" style="gap:4px">' + icon('locate') +
          '<select data-locate aria-label="Locate a screen"' + (disabled ? ' disabled' : '') + '>' + opts + '</select></label>' +
          '</div>' + (disabled ? '' : stage);
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Canvas index jump</span>' +
          '<label class="label" for="wb-loc-proof" style="margin:4px 0">Locate a screen</label>' +
          '<select id="wb-loc-proof" data-locate style="width:100%"' + (disabled ? ' disabled' : '') + '>' + opts + '</select>' +
          '</div><div class="wb-proof-margin"><p class="wb-proof-note">' + (disabled ? 'Disabled when page has no screens' : 'Selects screen, fits camera, resets picker') + '</p></div></div>' + (disabled ? '' : stage);
      } else {
        body = '<div class="wb-con-head"><span>BOARD // LOCATE</span><span class="wb-con-readout" data-loc-out>' + (disabled ? 'EMPTY' : (located ? 'FOCUS:' + located : 'READY')) + '</span></div>' +
          '<div class="wb-con-row">' + icon('locate') +
          '<select data-locate aria-label="Locate a screen"' + (disabled ? ' disabled' : '') + '>' + opts + '</select>' +
          kbd('⌘K') + '</div>' + (disabled ? '' : stage);
      }
      return wrap(d, body, disabled ? 'Locate selector disabled (0 screens on page).' : (located ? 'Located "Upload dropzone" and centered camera.' : 'Pick a screen to pan & fit camera.'));
    },
    bind: function (root, ctx) {
      var sel = root.querySelector('[data-locate]');
      var out = root.querySelector('[data-loc-out]');
      if (sel) {
        sel.addEventListener('change', function () {
          var id = sel.value;
          if (!id) return;
          var label = sel.options[sel.selectedIndex].textContent;
          root.querySelectorAll('[data-mini]').forEach(function (el) {
            el.classList.toggle('is-selected', el.getAttribute('data-mini') === id);
          });
          if (out) out.textContent = 'FOCUS:' + id;
          sel.value = '';
          ctx.notify('Located "' + label + '" — selected & fitted to viewport.', 'accent');
        });
      }
    }
  });

  // 16. canvas-modes
  addPart({
    id: 'canvas-modes',
    title: 'Select & Pan Modes',
    group: 'Canvas Navigation',
    source: 'public/board.js, public/board.css',
    states: ['select', 'pan', 'space-pan'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var isPan = s === 'pan' || s === 'space-pan';
      var field = '<div class="wb-nav-stage' + (isPan ? ' is-hand' : '') + '" data-field style="height:68px;margin-top:8px;display:grid;place-items:center">' +
        '<span class="token" data-cursor>' + (s === 'space-pan' ? 'cursor: grab (Space held)' : (isPan ? 'cursor: grab (Hand tool)' : 'cursor: default (Select & drag artboards)')) + '</span></div>';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar">' +
          '<button type="button" data-mode="select" aria-pressed="' + (!isPan) + '" title="Select (V)">' + icon('select') + '<span>Select</span></button>' +
          '<button type="button" data-mode="hand" aria-pressed="' + (s === 'pan') + '" title="Pan (H)">' + icon('hand') + '<span>Pan</span></button>' +
          '<span class="wb-nav-sep"></span>' +
          '<button type="button" data-space aria-pressed="' + (s === 'space-pan') + '">Hold Space</button>' +
          '</div>' + field;
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Pointer mode</span>' +
          '<div class="row" style="margin-top:6px">' +
          '<button type="button" data-mode="select" aria-pressed="' + (!isPan) + '">' + icon('select') + '<span>Select screens</span></button>' +
          '<button type="button" data-mode="hand" aria-pressed="' + (s === 'pan') + '">' + icon('hand') + '<span>Pan canvas</span></button>' +
          '</div></div><div class="wb-proof-margin"><p class="wb-proof-note">Middle-click or Space temporarily pans without losing selection</p></div></div>' + field;
      } else {
        body = '<div class="wb-con-head"><span>TOOL // POINTER</span><span class="wb-con-readout" data-mode-readout>MODE:' + (s === 'space-pan' ? 'SPACE_PAN' : (isPan ? 'HAND' : 'SELECT')) + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" data-mode="select" aria-pressed="' + (!isPan) + '">' + icon('select') + '<span>Select</span>' + kbd('V') + '</button>' +
          '<button type="button" data-mode="hand" aria-pressed="' + (s === 'pan') + '">' + icon('hand') + '<span>Pan</span>' + kbd('H') + '</button>' +
          '<button type="button" data-space aria-pressed="' + (s === 'space-pan') + '">Space-Pan' + kbd('Space') + '</button>' +
          '</div>' + field;
      }
      return wrap(d, body, s === 'space-pan' ? 'Temporary space-pan active.' : (isPan ? 'Pan mode active (drag moves camera).' : 'Select mode active (click/drag moves screens).'));
    },
    bind: function (root, ctx) {
      var field = root.querySelector('[data-field]');
      var cur = root.querySelector('[data-cursor]');
      var ro = root.querySelector('[data-mode-readout]');
      var spaceBtn = root.querySelector('[data-space]');
      function setMode(mode) {
        var hand = mode === 'hand' || mode === 'space';
        if (field) field.classList.toggle('is-hand', hand);
        if (cur) cur.textContent = mode === 'space' ? 'cursor: grab (Space held)' : (mode === 'hand' ? 'cursor: grab (Hand tool)' : 'cursor: default (Select & drag artboards)');
        if (ro) ro.textContent = 'MODE:' + (mode === 'space' ? 'SPACE_PAN' : (mode === 'hand' ? 'HAND' : 'SELECT'));
        root.querySelectorAll('[data-mode]').forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === mode));
        });
        if (spaceBtn) spaceBtn.setAttribute('aria-pressed', String(mode === 'space'));
        ctx.notify(mode === 'space' ? 'Space-pan active (temporary grab).' : (mode === 'hand' ? 'Switched to Pan mode (H).' : 'Switched to Select mode (V).'), 'accent');
      }
      root.querySelectorAll('[data-mode]').forEach(function (b) {
        b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); });
      });
      if (spaceBtn) {
        spaceBtn.addEventListener('click', function () {
          var next = spaceBtn.getAttribute('aria-pressed') !== 'true';
          setMode(next ? 'space' : 'select');
        });
      }
    }
  });

  // 17. canvas-zoom
  addPart({
    id: 'canvas-zoom',
    title: 'Zoom In / Out / Readout',
    group: 'Canvas Navigation',
    source: 'public/board.js',
    states: ['default-45', 'actual-100', 'max-400'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var z = s === 'actual-100' ? 1.0 : (s === 'max-400' ? 4.0 : 0.45);
      var pct = Math.round(z * 100) + '%';
      var w = Math.max(28, Math.min(180, Math.round(92 * Math.sqrt(z))));
      var h = Math.round(w * 0.62);
      var preview = '<div class="wb-nav-stage" style="height:86px;margin-top:8px;display:grid;place-items:center">' +
        '<div class="wb-nav-board is-selected" data-zbox style="position:relative;width:' + w + 'px;height:' + h + 'px">' + miniWireframe('hero') + '</div></div>';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar">' +
          '<button type="button" data-zoom="minus" aria-label="Zoom out">' + icon('minus') + '</button>' +
          '<output data-zout style="min-width:44px;text-align:center;font:12px ui-monospace,monospace">' + pct + '</output>' +
          '<button type="button" data-zoom="plus" aria-label="Zoom in">' + icon('plus') + '</button>' +
          '<span class="wb-nav-sep"></span>' +
          '<button type="button" data-zoom="100">100%</button>' +
          '</div>' + preview;
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Magnification</span>' +
          '<div class="row" style="margin-top:6px">' +
          '<button type="button" data-zoom="minus">' + icon('minus') + '<span>Out</span></button>' +
          '<output class="token" data-zout>' + pct + '</output>' +
          '<button type="button" data-zoom="plus">' + icon('plus') + '<span>In</span></button>' +
          '</div></div><div class="wb-proof-margin"><p class="wb-proof-note">Steps ×1.25 / ×0.8 clamped 0.5%–400%</p></div></div>' + preview;
      } else {
        body = '<div class="wb-con-head"><span>CAMERA // ZOOM</span><output class="wb-con-readout" data-zout>' + pct + '</output></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" data-zoom="minus">' + icon('minus') + kbd('-') + '</button>' +
          '<button type="button" data-zoom="plus">' + icon('plus') + kbd('+') + '</button>' +
          '<button type="button" data-zoom="45">45%</button>' +
          '<button type="button" data-zoom="100">100%</button>' +
          '<button type="button" data-zoom="400">400%</button>' +
          '</div>' + preview;
      }
      return wrap(d, body, 'Canvas zoom at ' + pct + ' (anchors around viewport center).');
    },
    bind: function (root, ctx) {
      var z = ctx.state === 'actual-100' ? 1.0 : (ctx.state === 'max-400' ? 4.0 : 0.45);
      var out = root.querySelector('[data-zout]');
      var box = root.querySelector('[data-zbox]');
      function update(next) {
        z = Math.min(4, Math.max(0.05, next));
        var pct = Math.round(z * 100) + '%';
        if (out) out.textContent = pct;
        if (box) {
          var w = Math.max(24, Math.min(180, Math.round(92 * Math.sqrt(z))));
          box.style.width = w + 'px';
          box.style.height = Math.round(w * 0.62) + 'px';
        }
        ctx.notify('Zoom → ' + pct + (z >= 4 ? ' (max clamp)' : (z <= 0.05 ? ' (min clamp)' : '')), 'accent');
      }
      root.querySelectorAll('[data-zoom]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var act = btn.getAttribute('data-zoom');
          if (act === 'plus') update(z * 1.25);
          else if (act === 'minus') update(z * 0.8);
          else update(Number(act) / 100);
        });
      });
    }
  });

  // 18. canvas-fit
  addPart({
    id: 'canvas-fit',
    title: 'Fit All & Fit Selection',
    group: 'Canvas Navigation',
    source: 'public/board.js',
    states: ['fit-all', 'fit-selection', 'off-center'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var boxStyle = s === 'fit-selection'
        ? 'left:92px;top:14px;width:72px;height:54px'
        : (s === 'off-center' ? 'left:180px;top:40px;width:64px;height:40px;opacity:.55' : 'left:12px;top:14px;width:230px;height:54px');
      var readout = s === 'fit-selection' ? '92% · sel:upload' : (s === 'off-center' ? '140% · drifted' : '38% · all (3)');
      var stage = '<div class="wb-nav-stage" style="height:82px;margin-top:8px">' +
        '<div class="wb-nav-board" style="left:18px;top:24px;width:58px;height:36px">' + miniWireframe('hero') + '</div>' +
        '<div class="wb-nav-board is-selected" style="left:98px;top:24px;width:58px;height:36px">' + miniWireframe('upload') + '</div>' +
        '<div class="wb-nav-board" style="left:178px;top:24px;width:58px;height:36px">' + miniWireframe('settings') + '</div>' +
        '<div data-cam-box style="position:absolute;border:2px dashed var(--accent);border-radius:4px;pointer-events:none;transition:all .16s ease;' + boxStyle + '"></div>' +
        '</div>';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar">' +
          '<button type="button" data-fit="all" title="Fit all screens (Shift+1)">' + icon('fit') + '<span>Fit</span></button>' +
          '<button type="button" data-fit="sel" title="Fit selection (Shift+2)">Fit selection</button>' +
          '<button type="button" data-fit="drift">Pan away</button>' +
          '<span class="token" data-fit-ro>' + readout + '</span>' +
          '</div>' + stage;
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Viewport framing</span>' +
          '<div class="row" style="margin-top:6px">' +
          '<button type="button" class="primary" data-fit="all">' + icon('fit') + '<span>Fit all screens</span></button>' +
          '<button type="button" data-fit="sel">Focus selected</button>' +
          '</div></div><div class="wb-proof-margin"><p class="wb-proof-note">Shift+1 fits page; Shift+2 zooms selected</p><span class="token" data-fit-ro>' + readout + '</span></div></div>' + stage;
      } else {
        body = '<div class="wb-con-head"><span>CAMERA // FIT</span><span class="wb-con-readout" data-fit-ro>' + readout + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" data-fit="all">' + icon('fit') + '<span>Fit all</span>' + kbd('⇧1') + '</button>' +
          '<button type="button" data-fit="sel"><span>Fit sel</span>' + kbd('⇧2') + '</button>' +
          '<button type="button" data-fit="drift">Offset</button>' +
          '</div>' + stage;
      }
      return wrap(d, body, 'Camera framed: ' + readout + '.');
    },
    bind: function (root, ctx) {
      var cam = root.querySelector('[data-cam-box]');
      var ro = root.querySelector('[data-fit-ro]');
      var modes = {
        all: { css: 'left:12px;top:14px;width:230px;height:54px;opacity:1', txt: '38% · all (3)', msg: 'Fitted all 3 screens into viewport (Shift+1).' },
        sel: { css: 'left:92px;top:14px;width:72px;height:54px;opacity:1', txt: '92% · sel:upload', msg: 'Fitted selected screen "Upload" (Shift+2).' },
        drift: { css: 'left:180px;top:40px;width:64px;height:40px;opacity:.55', txt: '140% · drifted', msg: 'Camera panned off-center.' }
      };
      root.querySelectorAll('[data-fit]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var m = modes[btn.getAttribute('data-fit')];
          if (!m) return;
          if (cam) cam.style.cssText = 'position:absolute;border:2px dashed var(--accent);border-radius:4px;pointer-events:none;transition:all .16s ease;' + m.css;
          if (ro) ro.textContent = m.txt;
          ctx.notify(m.msg, 'accent');
        });
      });
    }
  });

  // 19. camera-focus-recovery
  addPart({
    id: 'camera-focus-recovery',
    title: 'Camera & Focus Recovery',
    group: 'Canvas Navigation',
    source: 'public/board.js, public/board.css',
    states: ['lost-camera', 'empty-page', 'focus-restored'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var lost = s === 'lost-camera';
      var empty = s === 'empty-page';
      var focused = s === 'focus-restored';
      var stage = '<div class="wb-nav-stage' + (focused ? ' is-focused' : '') + '" data-rec-stage tabindex="0" style="height:92px;margin-top:8px">' +
        '<div data-rec-card class="wb-nav-board' + (focused ? ' is-selected' : '') + '" style="' +
        (lost ? 'left:340px;top:120px;' : 'left:28px;top:24px;') + 'width:76px;height:48px;' + (empty ? 'display:none' : '') + '">' +
        '<div class="wb-nav-board-lbl"><span>Homepage</span><small>r4</small></div>' + miniWireframe('hero') + '</div>' +
        '<div data-rec-empty style="position:absolute;inset:0;display:' + (empty || lost ? 'grid' : 'none') + ';place-items:center;text-align:center;color:var(--muted);font-size:12px">' +
        '<span>' + (empty ? 'No screens on this page' : '0 screens in viewport (cam -4200, -2800)') + '</span></div>' +
        '</div>';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar">' +
          '<button type="button" class="primary" data-rec="fit">' + icon('fit') + '<span>Recenter &amp; Fit</span></button>' +
          '<button type="button" data-rec="focus">Restore canvas focus</button>' +
          '<button type="button" data-rec="lose">Pan into void</button>' +
          '</div>' + stage;
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div>' +
          '<span class="wb-proof-kicker">Canvas recovery</span>' +
          '<div class="row" style="margin-top:6px">' +
          '<button type="button" class="primary" data-rec="fit">' + icon('fit') + '<span>Return to screens</span></button>' +
          '<button type="button" data-rec="focus">Focus keyboard canvas</button>' +
          '</div></div><div class="wb-proof-margin"><p class="wb-proof-note">Dock clicks and Escape return focus to .board-field so shortcuts keep working</p></div></div>' + stage;
      } else {
        body = '<div class="wb-con-head"><span>RECOVERY // CAM+FOCUS</span><span class="wb-con-readout" data-rec-ro>' + (lost ? 'VIS:0/3 · LOST' : (empty ? 'PAGE:0' : 'FOCUS:.board-field')) + '</span></div>' +
          '<div class="wb-con-row">' +
          '<button type="button" class="primary" data-rec="fit">' + icon('fit') + '<span>Fit</span>' + kbd('F') + '</button>' +
          '<button type="button" data-rec="focus">Focus canvas' + kbd('Esc') + '</button>' +
          '<button type="button" data-rec="lose">Drift off-grid</button>' +
          '</div>' + stage;
      }
      var msg = lost ? 'Camera drifted off-canvas — press Fit (F / Shift+1) to recover.' : (empty ? 'Empty page renders centered fallback state.' : 'Keyboard focus restored to .board-field.');
      return wrap(d, body, msg);
    },
    bind: function (root, ctx) {
      var stage = root.querySelector('[data-rec-stage]');
      var card = root.querySelector('[data-rec-card]');
      var emptyOverlay = root.querySelector('[data-rec-empty]');
      var ro = root.querySelector('[data-rec-ro]');
      root.querySelectorAll('[data-rec]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var act = btn.getAttribute('data-rec');
          if (act === 'fit') {
            if (card) { card.style.display = ''; card.style.left = '28px'; card.style.top = '24px'; }
            if (emptyOverlay) emptyOverlay.style.display = 'none';
            if (stage) stage.classList.add('is-focused');
            if (ro) ro.textContent = 'VIS:1/1 · CAM:0,0';
            ctx.notify('Recovered camera to fit all screens & focused .board-field.', 'accent');
          } else if (act === 'focus') {
            if (stage) {
              stage.classList.add('is-focused');
              if (typeof stage.focus === 'function') stage.focus();
            }
            if (ro) ro.textContent = 'FOCUS:.board-field';
            ctx.notify('Keyboard focus restored to canvas (arrows / V / H / F active).', 'accent');
          } else if (act === 'lose') {
            if (card) { card.style.left = '340px'; card.style.top = '120px'; }
            if (emptyOverlay) {
              emptyOverlay.style.display = 'grid';
              emptyOverlay.firstChild.textContent = '0 screens in viewport (cam -4200, -2800)';
            }
            if (stage) stage.classList.remove('is-focused');
            if (ro) ro.textContent = 'VIS:0/3 · LOST';
            ctx.notify('Camera panned off-canvas — click Fit to recover.');
          }
        });
      });
    }
  });

  // 20. low-zoom-silhouette
  addPart({
    id: 'low-zoom-silhouette',
    title: 'Low-Zoom Silhouette Mode',
    group: 'Canvas Navigation',
    source: 'public/board.js, public/board.css',
    states: ['far-8pct', 'mid-18pct', 'near-45pct'],
    render: function (ctx) {
      var d = ctx.direction, s = ctx.state;
      var mode = s === 'near-45pct' ? 'near' : (s === 'mid-18pct' ? 'mid' : 'far');
      var isFar = mode === 'far';
      var isNear = mode === 'near';
      var fw = isFar ? 38 : (mode === 'mid' ? 58 : 88);
      var fh = Math.round(fw * 0.62);
      var stage = '<div class="wb-nav-stage' + (isFar ? ' wb-nav-far' : '') + '" data-sil-stage style="height:98px;margin-top:8px">' +
        '<div class="wb-nav-board' + (!isNear ? ' is-silhouette' : '') + '" data-b="plain" style="left:16px;top:28px;width:' + fw + 'px;height:' + fh + 'px">' +
        '<div class="wb-nav-board-lbl"><span>Homepage</span><small>r4</small></div>' + (isNear ? miniWireframe('hero') : '') + '</div>' +
        '<div class="wb-nav-board is-selected" data-b="sel" style="left:' + (26 + fw) + 'px;top:28px;width:' + fw + 'px;height:' + fh + 'px">' +
        '<div class="wb-nav-board-lbl"><span>Selected</span><small>r5</small></div>' + miniWireframe('upload') + '</div>' +
        '<div class="wb-nav-board" data-b="act" style="left:' + (36 + fw * 2) + 'px;top:28px;width:' + fw + 'px;height:' + fh + 'px">' +
        '<div class="wb-nav-board-lbl"><span>Active</span><small>r2</small></div>' + miniWireframe('settings') +
        '<div class="wb-nav-activity"><span class="wb-nav-badge">Claude working</span></div></div>' +
        '</div>';
      var controls = '<button type="button" data-lod="far" aria-pressed="' + (mode === 'far') + '">8% Far</button>' +
        '<button type="button" data-lod="mid" aria-pressed="' + (mode === 'mid') + '">18% Mid</button>' +
        '<button type="button" data-lod="near" aria-pressed="' + (mode === 'near') + '">45% Near</button>';
      var body = '';
      if (d === 'studio') {
        body = '<div class="wb-nav-bar">' + controls + '<span class="token" data-lod-ro>' + (isFar ? 'board-far · 2 rich / 1 silhouette' : (isNear ? '3 rich iframes' : '2 rich / 1 silhouette')) + '</span></div>' + stage;
      } else if (d === 'proof') {
        body = '<div class="wb-proof-grid"><div><span class="wb-proof-kicker">Zoom level of detail</span><div class="row" style="margin-top:6px">' + controls + '</div></div>' +
          '<div class="wb-proof-margin"><p class="wb-proof-note" data-lod-ro>Below 145px wide, idle frames become silhouettes; below 100px, labels hide &amp; badges compact</p></div></div>' + stage;
      } else {
        body = '<div class="wb-con-head"><span>LOD // SILHOUETTE</span><span class="wb-con-readout" data-lod-ro>' + (isFar ? 'FAR:<100PX · SIL:1' : (isNear ? 'NEAR:>=145PX · RICH:3' : 'MID:<145PX · SIL:1')) + '</span></div>' +
          '<div class="wb-con-row">' + controls + '</div>' + stage;
      }
      return wrap(d, body, isFar ? 'Far zoom (<100px): hides unselected labels, compacts badge, keeps selected & active rich.' : (isNear ? 'Near zoom (>=145px): all visible screens mount live previews (cap 12).' : 'Mid zoom (<145px): idle frame downgraded to silhouette.'));
    },
    bind: function (root, ctx) {
      var stage = root.querySelector('[data-sil-stage]');
      var plain = root.querySelector('[data-b="plain"]');
      var sel = root.querySelector('[data-b="sel"]');
      var act = root.querySelector('[data-b="act"]');
      var ro = root.querySelector('[data-lod-ro]');
      function setLod(lod) {
        var fw = lod === 'far' ? 38 : (lod === 'mid' ? 58 : 88);
        var fh = Math.round(fw * 0.62);
        if (stage) stage.classList.toggle('wb-nav-far', lod === 'far');
        [plain, sel, act].forEach(function (el, idx) {
          if (!el) return;
          el.style.width = fw + 'px';
          el.style.height = fh + 'px';
          el.style.left = (16 + idx * (fw + 10)) + 'px';
        });
        if (plain) {
          plain.classList.toggle('is-silhouette', lod !== 'near');
          plain.innerHTML = '<div class="wb-nav-board-lbl"><span>Homepage</span><small>r4</small></div>' + (lod === 'near' ? miniWireframe('hero') : '');
        }
        root.querySelectorAll('[data-lod]').forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.getAttribute('data-lod') === lod));
        });
        if (ro) ro.textContent = lod === 'far' ? 'FAR:<100PX · SIL:1' : (lod === 'near' ? 'NEAR:>=145PX · RICH:3' : 'MID:<145PX · SIL:1');
        ctx.notify('LOD → ' + lod.toUpperCase() + (lod === 'far' ? ' (.board-far + .silhouette)' : (lod === 'mid' ? ' (idle silhouette)' : ' (all rich)')), 'accent');
      }
      root.querySelectorAll('[data-lod]').forEach(function (b) {
        b.addEventListener('click', function () { setLod(b.getAttribute('data-lod')); });
      });
    }
  });

  // Each part gets its own local scene. Cut defers its move until placement;
  // Copy preserves the original. Closing a preview restores the board.
  const canvasParts = [
    ['artboard-preview','Artboard preview',['ready','selected','no-revision'],['select','open']],
    ['artboard-move','Move an artboard',['placed','moved','selected'],['left','right','reset']],
    ['selection-dock','Selection actions',['selected','unselected','cut-pending'],['select','open','cut','copy','paste']],
    ['screen-open','Open a screen',['on-board','opened','no-revision'],['open']],
    ['screen-cut','Cut a screen',['on-board','cut-pending','moved'],['cut','move','cancel']],
    ['screen-copy','Copy a screen',['on-board','copied','duplicated'],['copy','paste']],
    ['screen-paste','Paste a screen',['clipboard-ready','duplicated','clipboard-empty'],['copy','paste']],
    ['move-here','Move here',['cut-pending','moved','clipboard-empty'],['cut','move','cancel']],
    ['canvas-context-menu','Canvas context menu',['closed','open','blank-canvas'],['menu']],
    ['paste-here','Paste at a position',['clipboard-ready','choose-target','pasted-here'],['copy','target','here']],
    ['activity-overlay','Agent activity overlay',['working','two-writers','published','reduced-motion'],['work','join','finish','motion']]
  ];
  const actionName = {select:'Select screen',open:'Open preview',close:'Back to canvas',left:'Move left',right:'Move right',reset:'Reset position',cut:'Cut screen',copy:'Copy screen',paste:'Paste copy',move:'Move here',cancel:'Cancel cut',menu:'Screen actions',target:'Choose position',here:'Paste here',work:'Start edit',join:'Second writer',finish:'Publish revision',motion:'Reduce motion'};
  function initialScene(id,state) {
    return {id,state,selected:!['unselected','blank-canvas'].includes(state),
      clip:['cut-pending'].includes(state)?'cut':['copied','clipboard-ready','choose-target'].includes(state)?'copy':null,
      opened:state==='opened',available:state!=='no-revision',x:state==='moved'?46:9,
      copies:state==='duplicated'||state==='pasted-here'?[55]:[],moved:state==='moved',menu:state==='open'||state==='blank-canvas',
      at:state==='choose-target'?68:52,writers:id==='activity-overlay'&&state!=='published'?(state==='two-writers'?2:1):0,
      reduced:state==='reduced-motion',rev:state==='published'?5:4};
  }
  function canDo(m,act) {
    if(act==='open')return m.selected&&m.available;
    if(act==='copy'||act==='cut')return m.selected;
    if(act==='paste'||act==='here')return m.clip==='copy';
    if(act==='move'||act==='cancel')return m.clip==='cut';
    if(act==='finish')return m.writers>0;
    if(act==='join')return m.writers===1;
    return true;
  }
  function controls(m,acts) {
    if(m.opened)acts=['close'];
    return acts.map(a=>'<button type="button" data-do="'+a+'" '+(canDo(m,a)?'':'disabled')+'>'+esc(a==='select'&&m.selected?'Deselect screen':a==='motion'&&m.reduced?'Restore motion':a==='menu'&&m.menu?'Close menu':actionName[a])+'</button>').join(' ');
  }
  function canvasScene(m,d) {
    if(m.opened)return '<section style="padding:12px;border:1px solid var(--line);background:var(--surface)"><strong>Review header</strong><small style="float:right">r'+m.rev+'</small><div style="height:82px">'+miniWireframe('hero')+'</div></section>';
    const active=m.writers>0?'<div class="wb-nav-activity"'+(m.reduced?' style="animation:none"':'')+'><span class="wb-nav-badge" title="'+(m.writers===2?'Layout and Typography agents':'Layout agent')+'">'+(m.writers===2?'2 writers':'Layout agent')+'</span></div>':'';
    const card=(x,n)=>'<div class="wb-nav-board '+(n===0&&m.selected?'is-selected ':'')+(n===0&&m.clip==='cut'?'is-cutting':'')+'" style="left:'+x+'%;top:'+(n?52:27)+'px;width:32%;height:61px">'+
      '<div class="wb-nav-board-lbl">Review header'+(n?' copy '+n:'')+' <small>r'+(n?1:m.rev)+'</small></div>'+
      (m.available?miniWireframe('hero'):'<small>Preview unavailable</small>')+(n?'':active)+'</div>';
    let target=m.id==='paste-here'?'<span style="position:absolute;left:'+m.at+'%;top:93px;color:var(--accent)">⌖</span>':'';
    const menu=m.menu?'<div class="wb-con-row" role="group" aria-label="Context actions" style="position:absolute;bottom:4px;right:4px;background:var(--surface);border:1px solid var(--line);padding:4px">'+controls(m,m.selected?['open','copy','cut']:['select'])+'</div>':'';
    return '<div data-scene class="wb-nav-stage" style="height:138px;touch-action:none" aria-label="Screen canvas">'+card(m.x,0)+m.copies.map((x,n)=>card(x,n+1)).join('')+target+menu+'</div>';
  }
  function sampleBody(m,d,acts) {
    const sc=canvasScene(m,d), bar=controls(m,acts);
    const state=m.opened?'Inspecting r'+m.rev:m.writers?m.writers+' active':m.clip?m.clip+' pending':m.moved?'Moved':m.selected?'Selected':'No selection';
    if(d==='proof')return '<div class="wb-proof-grid"><div><span class="wb-proof-kicker">'+(m.opened?'Reading view':'Page proof')+'</span>'+sc+'</div><aside class="wb-proof-margin"><strong class="wb-proof-serif">Review header</strong><span class="wb-proof-note">'+esc(state)+'</span>'+bar+'</aside></div>';
    if(d==='console')return '<div class="wb-con-head"><span>review-header / r'+m.rev+'</span><span class="wb-con-readout">'+esc(state)+'</span></div><div class="wb-con-row">'+bar+'</div>'+sc;
    return sc+'<div class="wb-nav-bar" style="margin-top:6px">'+bar+'</div>';
  }
  for(const [id,title,states,actions] of canvasParts) addPart({
    id,title,states,group:id==='activity-overlay'?'Activity':'Artboards & Clipboard',source:'public/board.js, public/app.js',
    render(ctx){return wrap(ctx.direction,'<div data-canvas-part>'+sampleBody(initialScene(id,ctx.state),ctx.direction,actions)+'</div>',title);},
    bind(root,ctx){
      const m=initialScene(id,ctx.state),box=root.querySelector('[data-canvas-part]');
      const draw=()=>{box.innerHTML=sampleBody(m,ctx.direction,actions);
        if(m.reduced)box.querySelectorAll('.wb-nav-badge').forEach(b=>{b.classList.remove('wb-nav-badge');b.style.cssText='float:right;background:var(--surface);font-size:10px;padding:3px';});
      };
      const apply=a=>{
        if(!canDo(m,a))return;
        let msg=actionName[a];
        switch(a){
          case 'select':m.selected=!m.selected;msg=m.selected?'Review header selected.':'Selection cleared.';break;
          case 'open':m.opened=true;break;
          case 'close':m.opened=false;break;
          case 'left':m.x=Math.max(2,m.x-8);msg='Screen at '+m.x+'%.';break;
          case 'right':m.x=Math.min(63,m.x+8);msg='Screen at '+m.x+'%.';break;
          case 'reset':m.x=9;break;
          case 'copy':m.clip='copy';msg='Copy ready for placement.';break;
          case 'cut':m.clip='cut';msg='Source stays visible until you move it.';break;
          case 'move':m.x=m.x<35?55:9;m.clip=null;m.moved=true;msg='Original screen moved.';break;
          case 'paste':case 'here':m.copies.push(a==='here'?Math.min(65,m.at):Math.min(65,42+m.copies.length*3));msg='Independent copy added.';break;
          case 'cancel':m.clip=null;msg='Screen kept in its original position.';break;
          case 'menu':m.menu=!m.menu;break;
          case 'target':m.at=m.at===52?16:52;msg='Paste target moved.';break;
          case 'work':m.writers=1;break;
          case 'join':m.writers=2;break;
          case 'finish':m.writers=0;m.rev++;msg='Revision r'+m.rev+' published.';break;
          case 'motion':m.reduced=!m.reduced;break;
        }
        if(a!=='menu')m.menu=false;draw();ctx.notify(msg);
      };
      box.addEventListener('click',e=>{const btn=e.target.closest('[data-do]');if(btn){apply(btn.dataset.do);return;}
        const stage=e.target.closest('[data-scene]');if(!stage)return;
        if(id==='paste-here'){const r=stage.getBoundingClientRect();m.at=Math.max(0,Math.min(65,Math.round((e.clientX-r.left)/r.width*100)));draw();ctx.notify('Paste position selected.');}
        else if(id==='canvas-context-menu'){m.selected=Boolean(e.target.closest('.wb-nav-board'));apply('menu');}
      });
      box.addEventListener('contextmenu',e=>{if(id!=='canvas-context-menu')return;e.preventDefault();m.selected=Boolean(e.target.closest('.wb-nav-board'));m.menu=true;draw();});
      let drag=null;
      box.addEventListener('pointerdown',e=>{if(id==='artboard-move'&&e.target.closest('.wb-nav-board')){drag={client:e.clientX,x:m.x,width:box.querySelector('[data-scene]').clientWidth};box.setPointerCapture(e.pointerId);}});
      box.addEventListener('pointermove',e=>{if(drag){m.x=Math.max(2,Math.min(65,Math.round(drag.x+100*(e.clientX-drag.client)/drag.width)));draw();}});
      box.addEventListener('pointerup',()=>{if(drag){ctx.notify('Screen moved to '+m.x+'%.');drag=null;}});
      box.addEventListener('pointercancel',()=>{drag=null;});
      draw();
    }
  });
})();
