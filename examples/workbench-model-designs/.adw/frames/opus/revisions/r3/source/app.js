/* Workbench workspace prototype.
   SIMULATED (lives only in this page's memory): the document, revisions,
   authors, notes, pins, clipboard of whole screens, and one agent milestone
   (Codex publishes Selection toolbar r5 ~40 s after load, or on demand from
   the activity menu). Nothing is sent anywhere. */
(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const icon = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const isPhone = () => matchMedia('(max-width: 760px)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

/* ------------------------------------------------------------ data */
const PAGES = [
  { id: 'foundations', title: 'Foundations', icon: 'page' },
  { id: 'patterns', title: 'Patterns', icon: 'page' },
  { id: 'scratch', title: 'Scratch', icon: 'scratch' },
];
const D = { desktop: [960, 600], phone: [390, 844] };
const frames = {};
function addFrame(id, title, page, x, y, kind, revs, extra = {}) {
  frames[id] = { id, title, page, x, y, kind, w: D[kind][0], h: D[kind][1], revs, view: null, fresh: false, ...extra };
}
addFrame('type-space', 'Type & space', 'foundations', 0, 0, 'desktop', [
  { n: 1, by: 'Mo', label: 'Type scale and spacing steps', when: 'Mon 11:20', comps: ['type-scale', 'spacing-scale'] },
]);
addFrame('color-pairings', 'Color pairings', 'foundations', 1060, 0, 'desktop', [
  { n: 1, by: 'Mo', label: 'Four surface and text pairings', when: 'Mon 11:48', comps: ['pairings'] },
  { n: 2, by: 'Kira', label: 'Replace the low-contrast sky pairing', when: 'Tue 15:02', comps: ['pairings'] },
]);
addFrame('selection-toolbar', 'Selection toolbar', 'patterns', 0, 0, 'desktop', [
  { n: 1, by: 'Mo', label: 'First selection toolbar: Open and Copy', when: 'Mon 14:02', comps: ['library-header', 'screen-card', 'toolbar'] },
  { n: 2, by: 'Codex', agent: true, label: 'Add the Feedback action', when: 'Tue 10:20', comps: ['toolbar'] },
  { n: 3, by: 'Kira', label: 'Icon-only open to save width', when: 'Wed 16:45', comps: ['toolbar'] },
  { n: 4, by: 'Kira', label: 'Label the open action: “Open screen”', when: 'Today 09:14', comps: ['toolbar'] },
]);
addFrame('annotation-composer', 'Annotation composer', 'patterns', 1060, -122, 'phone', [
  { n: 1, by: 'Codex', agent: true, label: 'Composer and preview thread', when: 'Tue 12:30', comps: ['composer', 'thread'] },
  { n: 2, by: 'Codex', agent: true, label: 'Character count and ⌘↵ hint', when: 'Wed 09:05', comps: ['composer'] },
]);
addFrame('label-lengths', 'Open label lengths', 'scratch', 0, 0, 'desktop', [
  { n: 1, by: 'Kira', label: 'Four label lengths in the dark toolbar', when: 'Wed 17:10', comps: ['label-study'] },
], { scratch: true });
addFrame('phone-actions', 'Phone action sheet', 'scratch', 1060, -122, 'phone', [
  { n: 1, by: 'Codex', agent: true, label: 'Actions as a bottom sheet on phone', when: 'Thu 08:40', comps: ['action-sheet'] },
], { scratch: true });
const R5 = { n: 5, by: 'Codex', agent: true, label: 'Shortcut hints on toolbar actions', when: 'just now', comps: ['toolbar'] };

const pins = [{ id: 'p1', frame: 'selection-toolbar', a: 3, b: 4, by: 'Kira', title: 'Open: icon vs label' }];
const notes = [
  { id: 'n1', n: 1, frame: 'selection-toolbar', rev: 3, comp: 'toolbar', x: 492, y: 198, by: 'Mo', when: 'Wed 17:02', text: 'The icon-only open is hard to discover. On phone I tapped Copy by mistake.', vp: '390 × 844' },
];
const activity = [
  { by: 'Kira', text: 'published r4 of Selection toolbar', when: 'Today 09:14', frame: 'selection-toolbar' },
  { by: 'Codex', text: 'is editing Selection toolbar', when: 'now', frame: 'selection-toolbar', live: true },
];

/* ------------------------------------------------------------ state */
const S = {
  page: 'foundations',
  cams: {},
  sel: null,
  view: 'canvas',
  scr: null, // {frame, a, b, mode, flip, focus, note, hot, fromLink}
  clip: null, // {mode:'copy'|'cut', id, rev}
  undo: [],
  draft: null, // {frame, rev, comp, x, y}
  sheetFull: false,
  r5: false,
  openPages: new Set(['foundations', 'patterns', 'scratch']),
};
const head = (f) => f.revs[f.revs.length - 1].n;
const shownRev = (f) => f.view || head(f);
const revOf = (f, n) => f.revs.find((r) => r.n === n);
const pageOf = (id) => PAGES.find((p) => p.id === id);
const framesOn = (page) => Object.values(frames).filter((f) => f.page === page && !f.gone);
const refFor = (frameId, rev, comp) => `${frameId}@r${rev}/index.html${comp ? '#' + comp : ''}`;
const refHTML = (ref) => ref.split(/(?<=\/)|(?=#)/).map((p) => `<span style="white-space:nowrap">${esc(p)}</span>`).join('<wbr>');
const linkFor = (scr) => `#/review/${scr.frame}/${scr.a ? 'r' + scr.a + '..' : ''}r${scr.b}`;

/* ------------------------------------------------------------ elements */
const app = $('#app'), stage = $('#stage'), canvas = $('#canvas'), world = $('#world');
const selbar = $('#sel-toolbar'), inspBody = $('#insp-body'), screenEl = $('#screen');
const composer = $('#composer'), cmpText = $('#cmp-text');

/* ------------------------------------------------------------ camera */
function cam() { return S.cams[S.page]; }
function applyCam() {
  const c = cam();
  world.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.z})`;
  world.style.setProperty('--inv', 1 / c.z);
  let step = 24 * c.z; while (step < 14) step *= 2; // keep the dot grid calm when zoomed out
  canvas.style.backgroundSize = `${step}px ${step}px`;
  canvas.style.backgroundPosition = `${c.x}px ${c.y}px`;
  $('#zoom-val').textContent = Math.round(c.z * 100) + '%';
  placeSelbar();
}
function bounds(list) {
  const xs = list.map((f) => f.x), ys = list.map((f) => f.y - 40);
  const x2 = list.map((f) => f.x + f.w), y2 = list.map((f) => f.y + f.h);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...x2) - Math.min(...xs), h: Math.max(...y2) - Math.min(...ys) };
}
function camFor(b, maxZ = 1) {
  const vw = canvas.clientWidth || innerWidth, vh = canvas.clientHeight || innerHeight;
  const padX = isPhone() ? 20 : 64, padTop = isPhone() ? 20 : 48, padBot = isPhone() ? 84 : 88;
  const z = Math.max(0.06, Math.min(maxZ, (vw - padX * 2) / b.w, (vh - padTop - padBot) / b.h));
  return { z, x: (vw - b.w * z) / 2 - b.x * z, y: padTop + (vh - padTop - padBot - b.h * z) / 2 - b.y * z };
}
function fitCam(page = S.page) {
  const list = framesOn(page);
  return list.length ? camFor(bounds(list)) : { x: 0, y: 0, z: 1 };
}
let camAnim = 0;
function animateCam(to) {
  cancelAnimationFrame(camAnim);
  const from = { ...cam() }, t0 = performance.now(), dur = reduced ? 0 : 340;
  const step = (t) => {
    const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
    // interpolate in log-zoom space so the motion feels even
    const z = Math.exp(Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * e);
    Object.assign(cam(), { z, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
    applyCam();
    if (k < 1) camAnim = requestAnimationFrame(step);
  };
  camAnim = requestAnimationFrame(step);
}
function zoomAt(factor, cx, cy) {
  const c = cam(), z = Math.max(0.06, Math.min(4, c.z * factor));
  if (cx == null) { cx = canvas.clientWidth / 2; cy = canvas.clientHeight / 2; }
  c.x = cx - ((cx - c.x) * z) / c.z; c.y = cy - ((cy - c.y) * z) / c.z; c.z = z;
  applyCam();
}
function zoomStep(dir) {
  const stops = [0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3, 4];
  const z = cam().z, next = dir > 0 ? stops.find((s) => s > z + 0.001) || 4 : [...stops].reverse().find((s) => s < z - 0.001) || 0.06;
  const vw = canvas.clientWidth, vh = canvas.clientHeight, c = cam();
  animateCam({ z: next, x: vw / 2 - ((vw / 2 - c.x) * next) / c.z, y: vh / 2 - ((vh / 2 - c.y) * next) / c.z });
}
function locate(id, { select = true, maxZ } = {}) {
  const f = frames[id];
  if (!f) return;
  if (f.page !== S.page) setPage(f.page, { keepSel: true, instant: true });
  if (select) setSel(id);
  animateCam(camFor({ x: f.x, y: f.y - 40, w: f.w, h: f.h + 40 }, maxZ ?? (isPhone() ? 1 : 0.85)));
}

/* ------------------------------------------------------------ canvas render */
function frameHTML(f) {
  const rev = shownRev(f), noteCount = notes.filter((n) => n.frame === f.id).length;
  const locked = f.view && f.view !== head(f);
  return `<div class="frame ${f.scratch ? 'is-scratch' : ''} ${S.sel === f.id ? 'is-selected' : ''}" data-id="${f.id}" tabindex="0" role="button"
      aria-label="${esc(f.title)}, revision ${rev}${locked ? ', pinned to an earlier revision' : ''}" aria-pressed="${S.sel === f.id}"
      style="left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px">
    <div class="frame-label" style="transform:scale(var(--inv))">
      <span>${esc(f.title)}</span>
      ${locked ? `<span class="lock">${icon('lock')}r${rev} of ${head(f)}</span>` : `<span class="revchip">r${rev}</span>`}
      ${f.scratch ? '<span class="scratch-tag">Scratch</span>' : ''}
      ${noteCount ? `<span class="notes" title="${noteCount} notes">${noteCount}</span>` : ''}
      ${f.fresh ? '<span class="fresh" title="New revision"></span>' : ''}
    </div>
    <div class="frame-body" style="width:${f.w}px;height:${f.h}px">${window.renderSpecimen(f.id, rev, f.copyOf)}</div>
    <div class="frame-ring"></div>
  </div>`;
}
function renderWorld() {
  world.innerHTML = framesOn(S.page).map(frameHTML).join('');
  $('#strip').innerHTML = framesOn(S.page).map((f) => `<button data-locate="${f.id}">${icon(f.kind === 'phone' ? 'phone' : 'screen')}${esc(f.title)}<span class="rev">r${shownRev(f)}</span></button>`).join('');
}
function renderFrame(id, cls) {
  const f = frames[id], el = world.querySelector(`[data-id="${id}"]`);
  if (!el || f.page !== S.page) return;
  el.outerHTML = frameHTML(f);
  if (cls) { const n = world.querySelector(`[data-id="${id}"]`); n.classList.add(cls); setTimeout(() => n.classList.remove(cls), 1500); }
}
function placeSelbar() {
  const f = S.sel && frames[S.sel];
  if (!f || f.page !== S.page || S.view !== 'canvas' || dragging) { selbar.hidden = true; return; }
  const c = cam(), cx = c.x + (f.x + f.w / 2) * c.z, top = c.y + f.y * c.z - 34;
  const bottom = c.y + (f.y + f.h) * c.z;
  if (bottom < 60 || top > canvas.clientHeight || cx < -100 || cx > canvas.clientWidth + 100) { selbar.hidden = true; return; }
  selbar.hidden = false;
  const w = selbar.offsetWidth;
  selbar.style.left = Math.max(w / 2 + 8, Math.min(canvas.clientWidth - w / 2 - 8, cx)) + 'px';
  selbar.style.top = Math.max(selbar.offsetHeight + 10, top) + 'px';
}

/* ------------------------------------------------------------ selection & pages */
function setSel(id) {
  S.sel = id;
  $$('.frame', world).forEach((el) => {
    const on = el.dataset.id === id;
    el.classList.toggle('is-selected', on); el.setAttribute('aria-pressed', on);
  });
  if (id && frames[id].fresh && S.view === 'canvas') { /* seen once inspected */ }
  placeSelbar(); renderNav(); renderInspector(); syncSheet();
}
function setPage(id, { keepSel = false, instant = false } = {}) {
  if (S.page === id && !instant) return;
  S.page = id;
  if (!keepSel) S.sel = null;
  if (!S.cams[id]) S.cams[id] = fitCam(id);
  renderWorld(); applyCam(); renderHead(); renderNav(); renderInspector(); syncSheet(); writeHash();
}

/* ------------------------------------------------------------ navigator */
function renderNav() {
  $('#nav-pages').innerHTML = PAGES.map((p) => {
    const list = framesOn(p.id), open = S.openPages.has(p.id), cur = p.id === S.page;
    const fresh = list.some((f) => f.fresh);
    return `<li role="treeitem" aria-expanded="${open}">
      <button class="nrow page ${cur ? 'is-current' : ''} ${open ? 'is-open' : ''}" data-page="${p.id}" aria-current="${cur ? 'page' : 'false'}">
        <svg class="chev" data-toggle="${p.id}" aria-hidden="true"><use href="#i-chev"/></svg>${icon(p.icon)}<span class="lbl">${p.title}</span>
        ${fresh ? '<i class="tag-new" title="New revision"></i>' : ''}<span class="cnt">${list.length}</span></button>
      ${open ? `<ul role="group">${list.map((f) => {
        const nc = notes.filter((n) => n.frame === f.id).length;
        return `<li><button class="nrow scr-row ${S.sel === f.id && S.page === f.page ? 'is-selected' : ''}" data-locate="${f.id}">
          ${icon(f.kind === 'phone' ? 'phone' : 'screen')}<span class="lbl">${esc(f.title)}</span>
          ${f.fresh ? '<i class="tag-new"></i>' : ''}${nc ? `<span class="tag-notes">${nc}</span>` : ''}<span class="rev">r${shownRev(f)}</span></button></li>`;
      }).join('')}</ul>` : ''}</li>`;
  }).join('');
  $('#nav-pins').innerHTML = pins.map((p) => `<li><button class="nrow pin" data-pin="${p.id}">${icon('pin')}
      <span class="lbl">${esc(frames[p.frame].title)}<br><span class="pin-pair">r${p.a} ↔ r${p.b} · ${esc(p.title)}</span></span></button></li>`).join('') || '<li class="empty" style="padding:4px 8px">Pin a comparison to keep it here.</li>';
  $('#nav-activity').innerHTML = activity.slice(-2).reverse().map((a) => `<div class="act-line ${a.live ? 'is-live' : ''}"><i class="dot"></i><span><b>${a.by}</b> ${esc(a.text)} · ${a.when}</span></div>`).join('');
}

/* ------------------------------------------------------------ stage header */
function livePill() {
  const a = activity[activity.length - 1];
  return `<button class="live-pill ${S.r5 && Date.now() - S.r5 < 6000 ? 'is-fresh' : ''}" data-act="activity" aria-haspopup="menu" title="Activity">
    <i></i><span>${a.by} ${a.live ? 'editing' : 'published r' + head(frames[a.frame])}</span></button>`;
}
function renderHead() {
  const h = $('#stage-head'), phone = isPhone();
  if (S.view === 'canvas') {
    const p = pageOf(S.page), n = framesOn(S.page).length;
    h.innerHTML = `
      <button class="icon-btn" data-act="nav-toggle" aria-label="Show pages (${mod}\\)" aria-pressed="${phone ? 'false' : String(!app.classList.contains('no-nav'))}">${icon('sidebar')}</button>
      <div class="sh-title"><b>${p.title}</b><small>${phone ? 'Workbench Library' : `${n} screen${n === 1 ? '' : 's'}${p.id === 'scratch' ? ' · scratchpads' : ''}`}</small></div>
      ${phone ? '' : '<span class="sh-sp"></span>' + livePill() + `<button class="icon-btn" data-act="help" aria-label="Keyboard shortcuts (?)">${icon('keyboard')}</button>`}
      ${phone ? `<button class="icon-btn" data-act="palette" aria-label="Go to screen">${icon('search')}</button>`
        : `<button class="icon-btn" data-act="insp-toggle" aria-label="Show inspector (${mod}.)" aria-pressed="${String(!app.classList.contains('no-insp'))}">${icon('inspector')}</button>`}`;
  } else {
    const f = frames[S.scr.frame], sc = S.scr;
    const sub = sc.a ? `r${sc.a} → r${sc.b} · ${pageOf(f.page).title}` : `r${sc.b} of ${head(f)} · ${pageOf(f.page).title}`;
    h.innerHTML = `
      <button class="${phone ? 'icon-btn' : 'btn'}" data-act="back" aria-label="Back to ${pageOf(f.page).title} canvas (Esc)">${icon('back')}${phone ? '' : `<span>${pageOf(f.page).title}</span>`}</button>
      <div class="sh-title"><b>${esc(f.title)}</b><small>${sub}</small></div>
      ${phone ? `<button class="icon-btn" data-act="screen-more" aria-label="More" aria-haspopup="menu">${icon('more')}</button>`
        : `<span class="sh-sp"></span>${livePill()}<button class="icon-btn" data-act="help" aria-label="Keyboard shortcuts (?)">${icon('keyboard')}</button><button class="icon-btn" data-act="insp-toggle" aria-label="Show inspector" aria-pressed="${String(!app.classList.contains('no-insp'))}">${icon('inspector')}</button>`}`;
  }
}

/* ------------------------------------------------------------ inspector */
function histHTML(f, mode) {
  const sc = S.scr;
  return `<ul class="hist" role="listbox" aria-label="Revisions">${[...f.revs].reverse().map((r) => {
    const isA = mode === 'screen' && sc.a === r.n, isB = mode === 'screen' && sc.b === r.n;
    const cur = mode === 'screen' ? isB : shownRev(f) === r.n;
    return `<li><button class="hrow ${cur ? 'is-current' : ''}" data-rev="${r.n}" role="option" aria-selected="${cur}"
        title="${mode === 'screen' ? 'Click: show on the right (B). ⌥-click: compare against (A).' : 'Open this exact revision'}">
      <span class="rv">r${r.n}</span><span class="lb">${esc(r.label)}</span>
      <span class="mk">${isA ? '<span class="mk-a">A</span>' : ''}${isB ? '<span class="mk-b">' + (sc.a ? 'B' : 'Shown') + '</span>' : ''}${mode !== 'screen' && r.n === head(f) ? '<span class="mk-a">Latest</span>' : ''}${r.n === 5 && f.fresh ? '<span class="mk-new">New</span>' : ''}</span>
      <span class="by">${esc(r.by)}${r.agent ? ' (agent)' : ''} · ${r.when}</span></button></li>`;
  }).join('')}</ul>`;
}
function notesHTML(f) {
  const list = notes.filter((n) => n.frame === f.id);
  const d = S.draft && S.draft.frame === f.id ? S.draft : null;
  return `<ul class="notes">${list.map((n) => `<li><button class="note" data-note="${n.id}">
      <span class="pin-dot">${n.n}</span><span class="who">${esc(n.by)} <span>r${n.rev} · #${n.comp} · ${n.vp}</span></span><p>${esc(n.text)}</p></button></li>`).join('')}
    ${d ? `<li><button class="note" data-act="resume-draft" style="box-shadow:inset 0 0 0 1.5px var(--note)"><span class="pin-dot" style="background:#fff;box-shadow:inset 0 0 0 2px var(--note)">${list.length + 1}</span><span class="who">Draft <span>r${d.rev} · #${d.comp}</span></span><p>${esc(cmpText.value || 'Empty draft')} — resume</p></button></li>` : ''}
    ${!list.length && !d ? '<li class="empty">No notes yet. Press F, or use Feedback, then click the screen.</li>' : ''}</ul>`;
}
function compsOf(f, rev) {
  const tmp = document.createElement('div');
  tmp.innerHTML = window.renderSpecimen(f.id, rev, f.copyOf);
  return [...new Set($$('[data-wb-id]', tmp).map((e) => e.dataset.wbId))];
}
function renderInspector() {
  const phone = isPhone();
  if (S.view === 'screen') return renderInspectorScreen();
  const f = S.sel && frames[S.sel];
  if (!f) {
    const list = framesOn(S.page), p = pageOf(S.page);
    const revCount = list.reduce((a, f) => a + f.revs.length, 0), noteCount = notes.filter((n) => frames[n.frame].page === S.page).length;
    const recent = Object.values(frames).filter((f) => !f.gone).map((f) => ({ f, r: f.revs[f.revs.length - 1] }))
      .sort((a, b) => (b.r.when.startsWith('just') ? 9 : b.r.when.startsWith('Today') ? 8 : 0) - (a.r.when.startsWith('just') ? 9 : a.r.when.startsWith('Today') ? 8 : 0)).slice(0, 3);
    inspBody.innerHTML = `
      <div class="ins-head"><div class="ins-kicker">${icon(p.icon)} Page</div><div class="ins-title">${p.title}</div>
        <div class="ins-meta">Nothing selected. Click a screen, or use the arrow keys.</div></div>
      <div class="ins-sec"><div class="page-stats"><div class="stat"><b>${list.length}</b><span>Screens</span></div><div class="stat"><b>${revCount}</b><span>Revisions</span></div><div class="stat"><b>${noteCount}</b><span>Notes</span></div></div></div>
      <div class="ins-sec"><h3>On this page</h3><ul class="mini-list">${list.map((f) => `<li><button data-locate="${f.id}">${icon(f.kind === 'phone' ? 'phone' : 'screen')}<span class="lbl">${esc(f.title)}</span><span class="rev">r${shownRev(f)}</span></button></li>`).join('') || '<li class="empty">Empty page. Paste a screen here.</li>'}</ul></div>
      <div class="ins-sec"><h3>Recent changes</h3><ul class="mini-list">${recent.map(({ f, r }) => `<li><button data-review="${f.id}">${f.fresh ? '<i class="tag-new" style="width:6px;height:6px;border-radius:50%;background:var(--live)"></i>' : icon('flip')}<span class="lbl"><b style="font-weight:600;color:var(--ink)">${esc(f.title)}</b> r${r.n}<br><small style="color:var(--ink-3)">${esc(r.by)} · ${esc(r.label)}</small></span></button></li>`).join('')}</ul></div>
      <div class="ins-sec"><h3>Pinned comparisons</h3><ul class="mini-list">${pins.map((p) => `<li><button data-pin="${p.id}">${icon('pin')}<span class="lbl">${esc(frames[p.frame].title)} <span class="rev">r${p.a} ↔ r${p.b}</span></span></button></li>`).join('')}</ul></div>
      ${phone ? '' : `<div class="ins-sec"><div class="kbd-row"><span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd>pages</span><span><kbd>←→</kbd>select</span><span><kbd>↵</kbd>open</span><span><kbd>⇧1</kbd>fit</span><span><kbd>${mod}K</kbd>go to</span><span><kbd>?</kbd>all</span></div></div>`}`;
    return;
  }
  const rev = shownRev(f), r = revOf(f, rev), prev = revOf(f, rev - 1), pin = pins.find((p) => p.frame === f.id);
  const comps = compsOf(f, rev), main = r.comps.find((c) => comps.includes(c)) || comps[0];
  const locked = f.view && f.view !== head(f);
  inspBody.innerHTML = `
    <div class="ins-head"><div class="ins-kicker">${icon(pageOf(f.page).icon)} ${pageOf(f.page).title}${f.scratch ? ' · Scratch' : ''}</div>
      <div class="ins-title">${esc(f.title)}</div>
      <div class="ins-meta">${locked ? `Showing r${rev} on canvas · latest is r${head(f)}` : `r${rev} · ${esc(r.by)} · ${r.when}`}</div>
      ${phone ? `<div class="ins-actions phone-row">
          <button class="btn-primary" data-act="open">${icon('open')}Open screen</button>
          <button class="btn" data-act="copy">${icon('copy')}Copy</button>
          <button class="btn" data-act="feedback">${icon('note')}Feedback</button>
          <button class="btn" data-act="more" aria-label="More actions">${icon('more')}</button></div>`
        : `<div class="ins-actions">${prev ? `<button class="btn-primary" data-act="review-latest">${icon('flip')}Compare r${prev.n} → r${rev}</button>` : `<button class="btn-primary" data-act="open">${icon('open')}Open screen</button>`}
          ${locked ? `<button class="btn" data-act="unlock">Show latest</button>` : ''}</div>`}
    </div>
    ${prev ? `<div class="ins-sec"><h3>What changed in r${rev}</h3><div class="change-card"><div class="what">${esc(r.label)}</div>
      <div class="pair"><span class="revchip">r${prev.n}</span>→<span class="revchip" style="background:var(--accent);color:#fff;box-shadow:none">r${rev}</span><span>#${r.comps.join(', #')}</span></div>
      ${phone ? `<button class="btn" data-act="review-latest">${icon('flip')}Compare r${prev.n} → r${rev}</button>` : ''}
      ${pin && pin.b === rev ? `<button class="btn is-on" data-pin="${pin.id}">${icon('pin')}Pinned by ${pin.by}: r${pin.a} ↔ r${pin.b}</button>` : ''}</div></div>` : ''}
    <div class="ins-sec"><h3>Reference for chat <button class="btn" data-act="copy-ref" data-ref="${refFor(f.id, rev, main)}">${icon('copy')}Copy</button></h3>
      <div class="refbox"><code id="ref-code">${refHTML(refFor(f.id, rev, main))}</code></div>
      <ul class="comp-list">${comps.map((c) => `<li><button data-comp-ref="${c}" class="${c === main ? 'is-on' : ''}">${icon('component')}<code>#${c}</code>${r.comps.includes(c) && prev ? '<span class="chg">changed</span>' : ''}</button></li>`).join('')}</ul></div>
    <div class="ins-sec"><h3>History <span class="hint">${f.revs.length} revisions</span></h3>${histHTML(f, 'canvas')}</div>
    <div class="ins-sec"><h3>Notes</h3>${notesHTML(f)}</div>`;
}
function renderInspectorScreen() {
  const sc = S.scr, f = frames[sc.frame], r = revOf(f, sc.b), phone = isPhone();
  const comps = compsOf(f, sc.b), comp = sc.hot || r.comps.find((c) => comps.includes(c)) || comps[0];
  const pinned = sc.a && pins.find((p) => p.frame === f.id && p.a === sc.a && p.b === sc.b);
  inspBody.innerHTML = `
    <div class="ins-head"><div class="ins-kicker">${icon('lock')} ${sc.a ? `Locked to r${sc.a} → r${sc.b}` : `Locked to r${sc.b}`}${sc.fromLink ? ' · from a link' : ''}</div>
      <div class="ins-title">${esc(r.label)}</div>
      <div class="ins-meta">r${sc.b} · ${esc(r.by)}${r.agent ? ' (agent)' : ''} · ${r.when} · changed #${r.comps.join(', #')}</div>
      <div class="ins-actions ${phone ? 'phone-row' : ''}" ${phone ? 'style="grid-template-columns:1.3fr 1fr 1fr"' : ''}>
        <button class="${sc.note ? 'btn is-on' : 'btn-primary'}" data-act="note-mode" aria-pressed="${sc.note}">${icon('note')}${sc.note ? 'Click the screen…' : 'Add note'}</button>
        <button class="btn" data-act="copy-ref" data-ref="${refFor(f.id, sc.b, comp)}">${icon('copy')}${phone ? 'Copy ref' : 'Copy reference'}</button>
        ${sc.a ? `<button class="btn ${pinned ? 'is-on' : ''}" data-act="pin" aria-pressed="${!!pinned}">${icon('pin')}${pinned ? 'Pinned' : 'Pin pair'}</button>` : (phone ? `<button class="btn" data-act="compare-toggle">${icon('flip')}Compare</button>` : '')}
      </div></div>
    <div class="ins-sec"><h3>Reference <span class="hint">${sc.hot ? 'picked component' : 'changed component'}</span></h3>
      <div class="refbox"><code>${refHTML(refFor(f.id, sc.b, comp))}</code></div>
      <ul class="comp-list">${comps.map((c) => `<li><button data-hot="${c}" class="${c === comp ? 'is-on' : ''}">${icon('component')}<code>#${c}</code>${r.comps.includes(c) && sc.a ? '<span class="chg">changed</span>' : ''}</button></li>`).join('')}</ul></div>
    <div class="ins-sec"><h3>Notes</h3>${notesHTML(f)}</div>
    <div class="ins-sec"><h3>History <span class="hint">${sc.a ? 'click = B · ⌥-click = A' : 'click to view'}</span></h3>${histHTML(f, 'screen')}</div>`;
}

/* ------------------------------------------------------------ phone sheet */
function syncSheet() {
  const has = isPhone() && (S.view === 'screen' || !!S.sel);
  app.classList.toggle('has-sheet', has);
  if (!has) { app.classList.remove('sheet-full'); S.sheetFull = false; }
  if (has) {
    const h = $('.ins-head', inspBody);
    const peek = (h ? h.offsetHeight : 120) + 22 + (S.view === 'screen' ? 0 : 0);
    app.style.setProperty('--sheet-peek', Math.min(peek, 260) + 'px');
  }
  $('.sheet-grab').setAttribute('aria-label', S.sheetFull ? 'Collapse details' : 'Expand details');
}
function setSheet(full) { S.sheetFull = full; app.classList.toggle('sheet-full', full); syncSheet(); }

/* ------------------------------------------------------------ screen view */
function openScreen(id, opts = {}) {
  const f = frames[id];
  S.sel = id;
  S.view = 'screen';
  S.scr = { frame: id, a: opts.a ?? null, b: opts.b ?? shownRev(f), mode: isPhone() ? 'flip' : 'split', flip: 'b', focus: opts.focus ?? !!opts.a, note: !!opts.note, hot: null, fromLink: !!opts.fromLink };
  if (f.fresh && S.scr.b === head(f)) { f.fresh = false; }
  stage.dataset.view = 'screen'; app.dataset.view = 'screen';
  screenEl.hidden = false;
  closeMenu(); hideComposer(true);
  renderHead(); renderScreen(); renderInspector(); renderNav(); syncSheet(); writeHash();
  if (opts.note) toast('Click the place on the screen your note is about.');
}
function closeScreen() {
  if (S.view !== 'screen') return;
  hideComposer(true);
  const id = S.scr.frame;
  S.view = 'canvas'; S.scr = null;
  stage.dataset.view = 'canvas'; app.dataset.view = 'canvas';
  screenEl.hidden = true;
  const f = frames[id];
  if (f.page !== S.page || !S.cams[S.page]) { setPage(f.page, { keepSel: true, instant: true }); locate(id); }
  else { renderWorld(); applyCam(); }
  S.sel = id;
  renderHead(); setSel(id); writeHash();
  const el = world.querySelector(`[data-id="${id}"]`); el && el.focus({ preventScroll: true });
}
function screenBarHTML() {
  const sc = S.scr, f = frames[sc.frame], phone = isPhone();
  const newer = head(f) > Math.max(sc.b, sc.a || 0) && f.revs[f.revs.length - 1].n === 5 && S.r5;
  if (phone) {
    return `${sc.a ? `<div class="seg" role="group" aria-label="Which revision">
        <button data-flip="a" aria-pressed="${sc.flip === 'a'}">r${sc.a} Before</button><button data-flip="b" aria-pressed="${sc.flip === 'b'}">r${sc.b} After</button></div>`
      : `<span class="revchip">r${sc.b}</span><span class="grow" style="font-size:13px;color:var(--ink-2)">${esc(revOf(f, sc.b).label)}</span>`}
      <button class="icon-btn" data-act="focus-toggle" aria-pressed="${sc.focus}" aria-label="${sc.focus ? 'Show whole screen' : 'Focus on the change'}">${icon(sc.focus ? 'fit' : 'target')}</button>
      ${newer ? `<div class="notice" style="width:100%">r${head(f)} by Codex · you stay on r${sc.b}<button data-act="view-latest">View r${head(f)}</button></div>` : ''}
      ${sc.fromLink ? `<span class="link-chip" style="width:100%">${icon('link')}Opened from chat · locked to r${sc.a ? sc.a + ' → r' : ''}${sc.b}</span>` : ''}`;
  }
  return `
    <button class="btn ${sc.a ? 'is-on' : ''}" data-act="compare-toggle" aria-pressed="${!!sc.a}" title="Compare (C)">${icon('flip')}Compare</button>
    ${sc.a ? `<div class="seg" role="group" aria-label="Layout (V)"><button data-mode="split" aria-pressed="${sc.mode === 'split'}">${icon('split')}Side by side</button><button data-mode="flip" aria-pressed="${sc.mode === 'flip'}">${icon('flip')}Flip</button></div>` : ''}
    <div class="seg" role="group" aria-label="Zoom (Z)"><button data-focus="1" aria-pressed="${sc.focus}">${icon('target')}Change</button><button data-focus="0" aria-pressed="${!sc.focus}">${icon('fit')}Whole screen</button></div>
    <span class="grow"></span>
    ${sc.fromLink ? `<span class="link-chip">${icon('link')}From chat</span>` : ''}
    ${newer ? `<div class="notice" role="status">r${head(f)} published by Codex · you stay on r${sc.b}<button data-act="view-latest">View r${head(f)}</button></div>` : ''}`;
}
function opts(f, sel) { return f.revs.map((r) => `<option value="${r.n}" ${r.n === sel ? 'selected' : ''}>r${r.n} · ${esc(r.label.length > 34 ? r.label.slice(0, 33) + '…' : r.label)}</option>`).join(''); }
function renderScreenBar() { $('#screen-bar').innerHTML = screenBarHTML(); }
function renderScreen() {
  const sc = S.scr, f = frames[sc.frame];
  renderScreenBar();
  const sides = sc.a ? (sc.mode === 'split' && !isPhone() ? ['a', 'b'] : [sc.flip]) : ['b'];
  $('#panes').innerHTML = sides.map((side) => {
    const n = sc[side], r = revOf(f, n);
    return `<div class="pane ${isPhone() && sides.length === 1 ? 'no-head' : ''}" data-side="${side}">
      ${isPhone() && sides.length === 1 ? '' : `<div class="pane-head">${sc.a ? `<span class="side">${side === 'a' ? 'Before' : 'After'}</span>` : '<span class="side">Revision</span>'}
        <select class="rev-pick ${side === 'b' && sc.a ? 'is-b' : ''}" data-pick="${side}" aria-label="${sc.a ? (side === 'a' ? 'Before revision (A), shift+[ ]' : 'After revision (B), [ ]') : 'Revision, [ ]'}">${opts(f, n)}</select>
        <span class="msg">${esc(r.by)}${r.agent ? ' (agent)' : ''} · ${r.when}</span></div>`}
      <div class="viewport ${sc.note ? 'note-mode' : ''}" data-side="${side}" data-rev="${n}">
        <div class="spec-host" data-rev="${n}">${window.renderSpecimen(f.id, n, f.copyOf)}</div>
        ${sides.length === 1 && sc.a && !isPhone() ? `<span class="flip-tag">${sc.flip === 'a' ? 'Before' : 'After'} · r${n}${isPhone() ? '' : ' · Space to flip'}</span>` : ''}
      </div></div>`;
  }).join('');
  requestAnimationFrame(layoutPanes);
}
function layoutPanes() {
  if (S.view !== 'screen') return;
  const sc = S.scr, f = frames[sc.frame];
  const vps = $$('.viewport', screenEl);
  if (!vps.length) return;
  const vw = vps[0].clientWidth, vh = vps[0].clientHeight;
  let box = { x: 0, y: 0, w: f.w, h: f.h }, pad = 24, maxS = 1;
  const changed = revOf(f, sc.b).comps;
  if (sc.focus) {
    const host = $('.spec-host', vps[vps.length - 1]);
    host.style.transform = 'none';
    const hr = host.getBoundingClientRect();
    const els = changed.map((c) => host.querySelector(`[data-wb-id="${c}"]`)).filter(Boolean);
    if (els.length) {
      const rs = els.map((e) => e.getBoundingClientRect());
      const x1 = Math.min(...rs.map((r) => r.left)) - hr.left, y1 = Math.min(...rs.map((r) => r.top)) - hr.top;
      const x2 = Math.max(...rs.map((r) => r.right)) - hr.left, y2 = Math.max(...rs.map((r) => r.bottom)) - hr.top;
      // a little context around the change: the selected card just below it
      box = { x: x1 - 56, y: y1 - 44, w: x2 - x1 + 112, h: y2 - y1 + 44 + 96 };
      maxS = 1.6; pad = 16;
    }
  }
  const s = Math.min(maxS, (vw - pad * 2) / box.w, (vh - pad * 2) / box.h);
  const tx = vw / 2 - (box.x + box.w / 2) * s, ty = vh / 2 - (box.y + box.h / 2) * s;
  vps.forEach((vp) => {
    const host = $('.spec-host', vp);
    host.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    host.style.setProperty('--inv', 1 / s);
    if (sc.a) changed.forEach((c) => host.querySelectorAll(`[data-wb-id="${c}"]`).forEach((e) => e.classList.add('is-changed')));
    if (sc.hot) host.querySelectorAll(`[data-wb-id="${sc.hot}"]`).forEach((e) => e.classList.add('is-hot'));
    renderPins(vp);
  });
}
function renderPins(vp) {
  const host = $('.spec-host', vp), rev = +vp.dataset.rev, f = frames[S.scr.frame];
  $$('.npin', host).forEach((p) => p.remove());
  const list = notes.filter((n) => n.frame === f.id && n.rev === rev);
  const total = notes.filter((n) => n.frame === f.id).length;
  list.forEach((n) => host.insertAdjacentHTML('beforeend', `<button class="npin" data-note="${n.id}" style="left:${n.x}px;top:${n.y}px" aria-label="Note ${n.n} by ${esc(n.by)}: ${esc(n.text)}"><span><b>${n.n}</b></span></button>`));
  const d = S.draft;
  if (d && d.frame === f.id && d.rev === rev) host.insertAdjacentHTML('beforeend', `<button class="npin is-draft" data-act="resume-draft" style="left:${d.x}px;top:${d.y}px" aria-label="Draft note"><span><b>${total + 1}</b></span></button>`);
}
function setScr(patch) {
  Object.assign(S.scr, patch);
  renderHead(); renderScreen(); renderInspector(); syncSheet(); writeHash();
}

/* ------------------------------------------------------------ notes */
function startDraft(vp, clientX, clientY, target) {
  const host = $('.spec-host', vp), hr = host.getBoundingClientRect();
  const s = hr.width / frames[S.scr.frame].w;
  const x = Math.round((clientX - hr.left) / s), y = Math.round((clientY - hr.top) / s);
  const compEl = target.closest('[data-wb-id]');
  const comp = compEl && host.contains(compEl) ? compEl.dataset.wbId : 'screen';
  const keep = S.draft ? cmpText.value : '';
  S.draft = { frame: S.scr.frame, rev: +vp.dataset.rev, comp, x, y };
  $('#toasts').innerHTML = '';
  S.scr.note = false;
  $$('.viewport').forEach((v) => { v.classList.remove('note-mode'); renderPins(v); });
  renderInspector(); syncSheet();
  cmpText.value = keep;
  showComposer();
}
function showComposer() {
  const d = S.draft; if (!d) return;
  const n = notes.filter((x) => x.frame === d.frame).length + 1;
  $('#cmp-num').textContent = n;
  $('#cmp-where').textContent = `On #${d.comp} · r${d.rev}`;
  composer.hidden = false;
  const pin = $('.npin.is-draft');
  if (pin && !isPhone()) {
    // sit just below the annotated component so the composer never hides it
    const host = pin.closest('.spec-host'), compEl = host && host.querySelector(`[data-wb-id="${d.comp}"]`);
    const pr = pin.getBoundingClientRect(), cr = compEl ? compEl.getBoundingClientRect() : pr;
    const h = composer.offsetHeight || 170;
    let top = cr.bottom + 14;
    if (top + h > innerHeight - 12) top = Math.max(60, cr.top - h - 40);
    let left = Math.min(innerWidth - 312, Math.max(12, pr.left - 24));
    composer.style.left = left + 'px'; composer.style.top = top + 'px';
  }
  cmpText.focus({ preventScroll: true });
}
function hideComposer(keepDraft) {
  composer.hidden = true;
  if (!keepDraft) { S.draft = null; cmpText.value = ''; }
}
function postNote() {
  const d = S.draft, text = cmpText.value.trim();
  if (!d) return;
  if (!text) { cmpText.focus(); toast('Write a few words first.'); return; }
  const n = notes.filter((x) => x.frame === d.frame).length + 1;
  notes.push({ id: 'n' + Date.now(), n, ...d, by: 'You', when: 'now', text, vp: `${innerWidth} × ${innerHeight}` });
  hideComposer(false);
  if (S.view === 'screen') { $$('.viewport').forEach(renderPins); renderInspector(); syncSheet(); }
  renderNav();
  toast(`Note ${n} posted on #${d.comp} · r${d.rev}`, { label: 'Back to canvas', fn: closeScreen });
}

/* ------------------------------------------------------------ clipboard (whole screens) */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  try {
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;left:-9999px';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}
function snapshot() { return Object.values(frames).map((f) => ({ id: f.id, page: f.page, x: f.x, y: f.y, gone: !!f.gone })); }
function pushUndo(label) { S.undo.push({ label, snap: snapshot() }); if (S.undo.length > 40) S.undo.shift(); }
function undo() {
  const u = S.undo.pop();
  if (!u) { toast('Nothing to undo'); return; }
  u.snap.forEach((s) => { if (frames[s.id]) Object.assign(frames[s.id], { page: s.page, x: s.x, y: s.y, gone: s.gone }); });
  Object.keys(frames).forEach((id) => { if (!u.snap.find((s) => s.id === id)) delete frames[id]; });
  if (S.sel && (!frames[S.sel] || frames[S.sel].gone)) S.sel = null;
  renderWorld(); applyCam(); renderNav(); renderInspector(); renderHead(); syncSheet();
  toast(`Undid ${u.label}`);
}
function clipCopy(id = S.sel, silentSys) {
  const f = frames[id]; if (!f) return;
  S.clip = { mode: 'copy', id, rev: shownRev(f) };
  if (!silentSys) copyText(refFor(f.id, shownRev(f)));
  $('#paste-chip').hidden = false;
  toast(`Copied “${f.title}” · ${mod}V pastes it on any page`);
}
function clipCut(id = S.sel, silentSys) {
  const f = frames[id]; if (!f) return;
  pushUndo('cut');
  S.clip = { mode: 'cut', id, rev: shownRev(f) };
  if (!silentSys) copyText(refFor(f.id, shownRev(f)));
  f.gone = true; S.sel = null;
  renderWorld(); renderNav(); renderInspector(); renderHead(); syncSheet(); placeSelbar();
  $('#paste-chip').hidden = false;
  toast(`Cut “${f.title}” · paste on any page`, { label: 'Undo', fn: undo });
}
function clipPaste() {
  const c = S.clip; if (!c || !frames[c.id]) { toast('Clipboard is empty. Copy a screen first.'); return; }
  const src = frames[c.id], cm = cam();
  const vx = (canvas.clientWidth / 2 - cm.x) / cm.z, vy = (canvas.clientHeight / 2 - cm.y) / cm.z;
  pushUndo('paste');
  let id;
  if (c.mode === 'cut') {
    id = c.id;
    Object.assign(src, { page: S.page, gone: false, x: Math.round(vx - src.w / 2), y: Math.round(vy - src.h / 2) });
    S.clip = { mode: 'copy', id, rev: c.rev }; // a moved screen can be pasted again as a copy
  } else {
    let k = 1; while (frames[`${src.copyOf || src.id}-copy${k > 1 ? '-' + k : ''}`]) k++;
    id = `${src.copyOf || src.id}-copy${k > 1 ? '-' + k : ''}`;
    const same = src.page === S.page && !src.gone;
    const x = same ? src.x + 48 : Math.round(vx - src.w / 2), y = same ? src.y + 48 : Math.round(vy - src.h / 2);
    frames[id] = { ...src, id, title: `${src.title} copy`, page: S.page, x, y, copyOf: src.copyOf || src.id, view: null, fresh: false, gone: false,
      scratch: S.page === 'scratch' || src.scratch,
      revs: [{ n: 1, by: 'You', label: `Copied from ${src.id}@r${c.rev}`, when: 'now', comps: revOf(src, c.rev).comps, base: c.rev }] };
    // the copy renders its source revision
    frames[id].copyRev = src.copyRev || c.rev;
  }
  freeSpot(frames[id]);
  renderWorld(); applyCam(); ensureVisible(frames[id]);
  const el = world.querySelector(`[data-id="${id}"]`); el && el.classList.add('is-arriving');
  setSel(id); renderHead();
  toast(c.mode === 'cut' ? `Moved “${frames[id].title}” to ${pageOf(S.page).title}` : `Pasted “${frames[id].title}”`, { label: 'Undo', fn: undo });
}
/* a pasted screen never lands on top of another: slide right past whatever it overlaps */
function freeSpot(f) {
  for (let i = 0; i < 30; i++) {
    const hit = framesOn(f.page).find((o) => o.id !== f.id && f.x < o.x + o.w + 60 && f.x + f.w + 60 > o.x && f.y < o.y + o.h + 60 && f.y + f.h + 60 > o.y);
    if (!hit) return;
    f.x = hit.x + hit.w + 100;
  }
}
function duplicate() { if (!S.sel) return; const keep = S.clip; clipCopy(S.sel, true); clipPaste(); S.clip = keep; $('#paste-chip').hidden = !keep; }

/* the copy of a screen shows the revision it was copied from */
const baseRender = window.renderSpecimen;
window.renderSpecimen = (id, rev, copyOf) => {
  const f = frames[id];
  return baseRender(id, f && f.copyRev ? f.copyRev : rev, copyOf);
};

/* ------------------------------------------------------------ menus, palette, toasts, help */
function toast(msg, action) {
  const t = document.createElement('div');
  t.className = 'toast' + (action ? '' : ' no-action');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) t.querySelector('button').onclick = () => { t.remove(); action.fn(); };
  const box = $('#toasts'); box.innerHTML = ''; box.appendChild(t);
  setTimeout(() => t.remove(), action ? 6000 : 2600);
}
const menu = $('#menu');
function openMenu(items, anchor) {
  menu.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button role="menuitem" data-i="${i}" ${it.disabled ? 'disabled' : ''}>${icon(it.icon)}<span>${esc(it.label)}</span>${it.key ? `<kbd>${it.key}</kbd>` : ''}</button>`).join('');
  menu.hidden = false;
  const r = anchor.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left = Math.min(innerWidth - mw - 8, Math.max(8, r.left));
  let top = r.bottom + 6; if (top + mh > innerHeight - 8) top = r.top - mh - 6;
  menu.style.left = left + 'px'; menu.style.top = Math.max(8, top) + 'px';
  menu._items = items; menu._return = anchor;
  const first = menu.querySelector('button:not([disabled])'); first && first.focus();
}
function closeMenu() { if (menu.hidden) return; menu.hidden = true; const r = menu._return; r && document.contains(r) && r.focus({ preventScroll: true }); }
menu.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const it = menu._items[+b.dataset.i]; menu.hidden = true; it.fn(); });
menu.addEventListener('keydown', (e) => {
  const bs = $$('button:not([disabled])', menu), i = bs.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
});
function frameMenu(anchor) {
  const f = frames[S.sel]; if (!f) return;
  openMenu([
    { icon: 'open', label: 'Open screen', key: '↵', fn: () => openScreen(f.id) },
    { icon: 'link', label: 'Copy reference', key: 'R', fn: () => copyRef(refFor(f.id, shownRev(f))) },
    '-',
    { icon: 'cut', label: 'Cut screen', key: mod + 'X', fn: () => clipCut() },
    { icon: 'copy', label: 'Copy screen', key: mod + 'C', fn: () => clipCopy() },
    { icon: 'paste', label: S.clip ? `Paste “${frames[S.clip.id]?.title}”` : 'Paste', key: mod + 'V', disabled: !S.clip, fn: clipPaste },
    { icon: 'dup', label: 'Duplicate', key: mod + 'D', fn: duplicate },
    '-',
    { icon: 'target', label: 'Zoom to screen', key: '⇧2', fn: () => locate(f.id) },
  ], anchor);
}
function activityMenu(anchor) {
  openMenu([
    ...activity.slice().reverse().map((a) => ({ icon: a.live ? 'scratch' : 'flip', label: `${a.by} ${a.text} · ${a.when}`, fn: () => (a.live ? locate(a.frame) : reviewLatest(a.frame)) })),
    '-',
    { icon: 'flip', label: S.r5 ? 'Agent milestone already published' : 'Simulate: Codex publishes r5 now', disabled: !!S.r5, fn: publishR5 },
  ], anchor);
}
async function copyRef(ref) {
  const ok = await copyText(ref);
  toast(ok ? `Copied ${ref}` : `Select and copy: ${ref}`);
}

const pal = $('#palette'), palIn = $('#pal-input'), palList = $('#pal-list');
let palItems = [], palIdx = 0, palReturn = null;
function openPalette() {
  palReturn = document.activeElement;
  pal.hidden = false; $('#scrim').hidden = false; palIn.value = ''; filterPalette(); palIn.focus();
}
function closePalette() { pal.hidden = true; if (!app.classList.contains('nav-open')) $('#scrim').hidden = true; palReturn && palReturn.focus && palReturn.focus({ preventScroll: true }); }
function filterPalette() {
  const q = palIn.value.trim().toLowerCase();
  const all = [
    ...Object.values(frames).filter((f) => !f.gone).map((f) => ({ kind: 'screen', icon: f.kind === 'phone' ? 'phone' : 'screen', label: f.title, sub: `${pageOf(f.page).title}${f.scratch ? ' · scratch' : ''}`, rev: 'r' + shownRev(f), fn: () => locate(f.id) })),
    ...PAGES.map((p) => ({ kind: 'page', icon: p.icon, label: p.title, sub: 'Page', rev: '', fn: () => setPage(p.id) })),
    ...pins.map((p) => ({ kind: 'pin', icon: 'pin', label: `${frames[p.frame].title}: ${p.title}`, sub: 'Pinned comparison', rev: `r${p.a}↔r${p.b}`, fn: () => openPin(p.id) })),
  ];
  palItems = all.filter((it) => !q || (it.label + ' ' + it.sub).toLowerCase().includes(q));
  palIdx = 0; drawPalette();
}
function drawPalette() {
  palList.innerHTML = palItems.map((it, i) => `<li class="pal-item" role="option" id="pal-${i}" aria-selected="${i === palIdx}" data-i="${i}">${icon(it.icon)}<span class="lbl">${esc(it.label)}<small>${esc(it.sub)}</small></span><span class="rev">${it.rev}</span></li>`).join('') || '<li class="empty" style="padding:12px">No screen matches.</li>';
  palIn.setAttribute('aria-activedescendant', palItems.length ? 'pal-' + palIdx : '');
  const cur = $('#pal-' + palIdx); cur && cur.scrollIntoView({ block: 'nearest' });
}
palIn.addEventListener('input', filterPalette);
palIn.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = Math.min(palItems.length - 1, palIdx + 1); drawPalette(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(0, palIdx - 1); drawPalette(); }
  else if (e.key === 'Enter') { e.preventDefault(); const it = palItems[palIdx]; if (it) { pal.hidden = true; $('#scrim').hidden = true; if (S.view === 'screen') closeScreen(); closeNav(); it.fn(); } }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); }
});
palList.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (!li) return; palIdx = +li.dataset.i; palIn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); });

function toggleHelp(force) {
  const h = $('#help'), show = force ?? h.hidden;
  if (show) {
    const g = (title, rows) => `<h4>${title}</h4>` + rows.map(([k, d]) => `<div><span>${d}</span><span>${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join(' ')}</span></div>`).join('');
    h.innerHTML = `<h2>Keyboard</h2><div class="ins-meta">Everything on the canvas and in a screen works without a pointer.</div><div class="help-grid">
      ${g('Canvas', [['1 2 3', 'Foundations, Patterns, Scratch'], ['← → ↑ ↓', 'Select nearest screen'], ['↵', 'Open screen'], ['F', 'Feedback on selected'], [mod + 'K', 'Go to screen'], ['⇧1', 'Fit page'], ['⇧2', 'Zoom to selection'], ['+ −', 'Zoom'], ['0', 'Zoom to 100%'], ['Space drag', 'Pan']])}
      ${g('Screens on the canvas', [[mod + 'C', 'Copy screen'], [mod + 'X', 'Cut screen'], [mod + 'V', 'Paste on this page'], [mod + 'D', 'Duplicate'], [mod + 'Z', 'Undo'], ['R', 'Copy reference']])}
      ${g('Open screen', [['C', 'Compare on/off'], ['[ ]', 'Previous / next revision (B)'], ['⇧[ ⇧]', 'Previous / next revision (A)'], ['V', 'Side by side / flip'], ['Space', 'Flip before / after'], ['Z', 'Change / whole screen'], ['N', 'Place a note'], ['P', 'Pin this pair'], ['Esc', 'Back to the same canvas']])}
      </div>`;
    h.hidden = false; $('#scrim').hidden = false;
  } else { h.hidden = true; $('#scrim').hidden = true; }
}

/* ------------------------------------------------------------ actions */
function reviewLatest(id) {
  const f = frames[id], b = head(f);
  if (S.view === 'canvas' && f.page !== S.page) { setPage(f.page, { keepSel: true, instant: true }); }
  if (S.view === 'canvas') { S.sel = id; }
  openScreen(id, b > 1 ? { a: b - 1, b, focus: true } : { b });
}
function openPin(pid) {
  const p = pins.find((x) => x.id === pid);
  const f = frames[p.frame];
  if (S.view === 'canvas' && f.page !== S.page) setPage(f.page, { keepSel: true, instant: true });
  openScreen(p.frame, { a: p.a, b: p.b, focus: true });
}
function togglePin() {
  const sc = S.scr; if (!sc.a) return;
  const i = pins.findIndex((p) => p.frame === sc.frame && p.a === sc.a && p.b === sc.b);
  if (i >= 0) { pins.splice(i, 1); toast('Unpinned'); }
  else { pins.push({ id: 'p' + Date.now(), frame: sc.frame, a: sc.a, b: sc.b, by: 'You', title: `r${sc.a} vs r${sc.b}` }); toast(`Pinned r${sc.a} ↔ r${sc.b}. It stays in the sidebar.`); }
  renderNav(); renderInspector();
}
function openNav() { if (isPhone()) { app.classList.add('nav-open'); $('#scrim').hidden = false; $('.nrow.page.is-current')?.focus(); } else app.classList.toggle('no-nav'); renderHead(); requestAnimationFrame(() => { applyCam(); if (S.view === 'screen') layoutPanes(); }); }
function closeNav() { app.classList.remove('nav-open'); if (pal.hidden && $('#help').hidden) $('#scrim').hidden = true; }

function publishR5() {
  if (S.r5) return;
  const f = frames['selection-toolbar'];
  if (!f) return;
  f.revs.push(R5); f.fresh = true; S.r5 = Date.now();
  activity.splice(1, 1); activity.push({ by: 'Codex', text: 'published r5 of Selection toolbar', when: 'just now', frame: f.id });
  // Quiet: re-render only what shows this screen. The camera, the revision
  // lock of an open screen and any note draft are untouched.
  if (S.view === 'canvas' && !f.gone) renderFrame(f.id, 'just-updated');
  renderNav(); renderHead();
  if (S.view === 'screen') { renderScreenBar(); if (S.scr.frame === f.id) renderInspector(); } else renderInspector();
  syncSheet();
}

document.addEventListener('click', (e) => {
  const t = e.target;
  if (!menu.hidden && !menu.contains(t)) closeMenu();
  const b = t.closest('button, [data-act], .frame, .npin');
  if (!b) return;
  const act = b.dataset.act;
  if (b.dataset.toggle || t.closest('[data-toggle]')) {
    const id = (t.closest('[data-toggle]') || b).dataset.toggle;
    S.openPages.has(id) ? S.openPages.delete(id) : S.openPages.add(id); renderNav(); return;
  }
  if (b.dataset.page) { if (S.view === 'screen') closeScreen(); setPage(b.dataset.page); S.openPages.add(b.dataset.page); renderNav(); closeNav(); return; }
  if (b.dataset.locate) { if (S.view === 'screen') closeScreen(); closeNav(); locate(b.dataset.locate); return; }
  if (b.dataset.pin) { closeNav(); openPin(b.dataset.pin); return; }
  if (b.dataset.review) { reviewLatest(b.dataset.review); return; }
  if (b.dataset.note && S.view === 'canvas') { const n = notes.find((x) => x.id === b.dataset.note); openScreen(n.frame, { b: n.rev }); return; }
  if (b.dataset.note && S.view === 'screen') {
    const n = notes.find((x) => x.id === b.dataset.note);
    if (n.rev !== S.scr.b && n.rev !== S.scr.a) setScr({ b: n.rev });
    const p = $(`.npin[data-note="${n.id}"]`); p && p.animate([{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], 400);
    toast(`Note ${n.n} · ${n.by}: ${n.text}`); return;
  }
  if (b.dataset.rev) {
    const f = frames[S.view === 'screen' ? S.scr.frame : S.sel], n = +b.dataset.rev;
    if (S.view === 'screen') { if (e.altKey && S.scr.a) setScr({ a: n }); else setScr({ b: n }); }
    else openScreen(f.id, { b: n });
    return;
  }
  if (b.dataset.compRef) {
    const f = frames[S.sel], ref = refFor(f.id, shownRev(f), b.dataset.compRef);
    $$('[data-comp-ref]').forEach((x) => x.classList.toggle('is-on', x === b));
    $('#ref-code').innerHTML = refHTML(ref); $('[data-act="copy-ref"]').dataset.ref = ref; return;
  }
  if (b.dataset.hot) { setScr({ hot: b.dataset.hot === S.scr.hot ? null : b.dataset.hot }); return; }
  if (b.dataset.flip) { setScr({ flip: b.dataset.flip }); return; }
  if (b.dataset.mode) { setScr({ mode: b.dataset.mode }); return; }
  if (b.dataset.focus) { setScr({ focus: b.dataset.focus === '1' }); return; }
  switch (act) {
    case 'nav-toggle': openNav(); break;
    case 'nav-close': case 'scrim': closeNav(); if (!pal.hidden) closePalette(); if (!$('#help').hidden) toggleHelp(false); break;
    case 'insp-toggle': app.classList.toggle('no-insp'); renderHead(); setTimeout(() => { applyCam(); if (S.view === 'screen') layoutPanes(); }, 300); break;
    case 'palette': openPalette(); break;
    case 'help': toggleHelp(); break;
    case 'activity': activityMenu(b); break;
    case 'zoom-in': zoomStep(1); break;
    case 'zoom-out': zoomStep(-1); break;
    case 'zoom-100': { const c = cam(), vw = canvas.clientWidth, vh = canvas.clientHeight; animateCam({ z: 1, x: vw / 2 - (vw / 2 - c.x) / c.z, y: vh / 2 - (vh / 2 - c.y) / c.z }); break; }
    case 'fit': animateCam(fitCam()); break;
    case 'paste': clipPaste(); break;
    case 'open': closeNav(); openScreen(S.sel); break;
    case 'copy': clipCopy(); break;
    case 'feedback': openScreen(S.sel, { note: true, focus: false }); break;
    case 'more': frameMenu(b); break;
    case 'review-latest': reviewLatest(S.sel); break;
    case 'unlock': frames[S.sel].view = null; renderFrame(S.sel); renderInspector(); renderNav(); break;
    case 'copy-ref': copyRef(b.dataset.ref); break;
    case 'back': closeScreen(); break;
    case 'compare-toggle': { const sc = S.scr; setScr(sc.a ? { a: null, focus: false } : { a: Math.max(1, sc.b - 1) === sc.b ? null : sc.b - 1, focus: true }); break; }
    case 'note-mode': S.scr.note = !S.scr.note; $$('.viewport').forEach((v) => v.classList.toggle('note-mode', S.scr.note)); renderInspector(); syncSheet(); if (S.scr.note) { setSheet(false); toast('Click the place on the screen your note is about.'); } break;
    case 'pin': togglePin(); break;
    case 'view-latest': setScr({ b: head(frames[S.scr.frame]), a: S.scr.a ? S.scr.b : null }); frames[S.scr.frame].fresh = false; renderNav(); break;
    case 'note-post': postNote(); break;
    case 'note-cancel': hideComposer(false); if (S.view === 'screen') { $$('.viewport').forEach(renderPins); renderInspector(); } break;
    case 'resume-draft': if (S.draft) { if (S.view === 'screen' && S.draft.rev !== S.scr.b && S.draft.rev !== S.scr.a) setScr({ b: S.draft.rev }); showComposer(); } break;
    case 'sheet-toggle': setSheet(!S.sheetFull); break;
    case 'screen-more': {
      const sc = S.scr, f = frames[sc.frame];
      openMenu([
        { icon: 'link', label: 'Copy link to this view', fn: () => copyRef(linkFor(sc)) },
        { icon: 'copy', label: 'Copy reference', fn: () => copyRef(refFor(f.id, sc.b, sc.hot || revOf(f, sc.b).comps[0])) },
        { icon: 'pin', label: sc.a ? 'Pin / unpin this pair' : 'Pin needs a comparison', disabled: !sc.a, fn: togglePin },
        { icon: 'flip', label: sc.a ? 'Show one revision' : `Compare with r${sc.b - 1}`, disabled: sc.b === 1 && !sc.a, fn: () => setScr(sc.a ? { a: null, focus: false } : { a: sc.b - 1, focus: true, flip: 'b' }) },
      ], b);
      break;
    }
  }
});

/* screen view: hover/pick components, place notes */
screenEl.addEventListener('pointermove', (e) => {
  if (!S.scr || S.scr.note) return;
  const el = e.target.closest('.spec-host [data-wb-id]');
  const id = el ? el.dataset.wbId : null;
  if (screenEl._hover === id) return;
  screenEl._hover = id;
  $$('.spec-host [data-wb-id].is-hot', screenEl).forEach((x) => x.dataset.wbId !== S.scr.hot && x.classList.remove('is-hot'));
  if (id) $$(`.spec-host [data-wb-id="${id}"]`, screenEl).forEach((x) => x.classList.add('is-hot'));
});
screenEl.addEventListener('click', (e) => {
  const vp = e.target.closest('.viewport'); if (!vp || e.target.closest('.npin')) return;
  if (S.scr.note) { startDraft(vp, e.clientX, e.clientY, e.target); return; }
  const el = e.target.closest('.spec-host [data-wb-id]');
  if (el) setScr({ hot: el.dataset.wbId === S.scr.hot ? null : el.dataset.wbId });
});
screenEl.addEventListener('change', (e) => {
  const s = e.target.closest('[data-pick]'); if (!s) return;
  setScr({ [s.dataset.pick]: +s.value });
});
cmpText.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); postNote(); }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideComposer(true); if (S.view === 'screen') renderInspector(); toast('Draft kept. It stays on its pin.'); }
});
cmpText.addEventListener('input', () => { /* draft text lives in the textarea; nothing re-renders it */ });

/* ------------------------------------------------------------ canvas pointer */
let dragging = false;
const ptrs = new Map();
let gesture = null, spaceDown = false;
canvas.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.zoombar, .sel-toolbar')) return;
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const c = cam();
  if (ptrs.size === 2) {
    const [p1, p2] = [...ptrs.values()];
    gesture = { type: 'pinch', d: Math.hypot(p1.x - p2.x, p1.y - p2.y), z: c.z, mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2, cx: c.x, cy: c.y };
    return;
  }
  const fEl = e.target.closest('.frame');
  const pan = !fEl || spaceDown || e.button === 1;
  gesture = { type: pan ? 'pan' : 'press', id: fEl?.dataset.id, sx: e.clientX, sy: e.clientY, cx: c.x, cy: c.y, moved: false };
  if (!pan) { const f = frames[fEl.dataset.id]; gesture.fx = f.x; gesture.fy = f.y; }
  if (pan) canvas.classList.add('is-panning');
});
canvas.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const g = gesture, c = cam(); if (!g) return;
  if (g.type === 'pinch' && ptrs.size === 2) {
    const [p1, p2] = [...ptrs.values()], rect = canvas.getBoundingClientRect();
    const d = Math.hypot(p1.x - p2.x, p1.y - p2.y), z = Math.max(0.06, Math.min(4, g.z * d / g.d));
    const mx = (p1.x + p2.x) / 2 - rect.left, my = (p1.y + p2.y) / 2 - rect.top, ox = g.mx - rect.left, oy = g.my - rect.top;
    c.x = mx - ((ox - g.cx) * z) / g.z; c.y = my - ((oy - g.cy) * z) / g.z; c.z = z; applyCam(); return;
  }
  const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
  if (!g.moved && Math.hypot(dx, dy) < 4) return;
  g.moved = true;
  if (g.type === 'pan') { c.x = g.cx + dx; c.y = g.cy + dy; applyCam(); }
  else if (g.type === 'press') {
    if (isPhone()) { g.type = 'pan'; canvas.classList.add('is-panning'); return; } // on phone, one finger always pans
    if (!dragging) { dragging = true; pushUndo('move'); if (S.sel !== g.id) setSel(g.id); }
    const f = frames[g.id]; f.x = Math.round(g.fx + dx / c.z); f.y = Math.round(g.fy + dy / c.z);
    const el = world.querySelector(`[data-id="${g.id}"]`); el.style.left = f.x + 'px'; el.style.top = f.y + 'px'; el.classList.add('is-dragging');
    selbar.hidden = true;
  }
});
function endPointer(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  const g = gesture;
  canvas.classList.remove('is-panning');
  if (g && g.type === 'pinch') { if (ptrs.size === 0) gesture = null; return; }
  gesture = null;
  if (!g) return;
  if (dragging) { dragging = false; $$('.frame.is-dragging').forEach((x) => x.classList.remove('is-dragging')); placeSelbar(); return; }
  if (!g.moved) {
    if (g.id) { setSel(g.id); world.querySelector(`[data-id="${g.id}"]`)?.focus({ preventScroll: true }); }
    else if (g.type === 'pan' && !e.target.closest('.frame')) { setSel(null); }
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('dblclick', (e) => { const f = e.target.closest('.frame'); if (f) openScreen(f.dataset.id); });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01), e.clientX - r.left, e.clientY - r.top); // trackpad pinch and ctrl+wheel; one notch ≈ 1.5×
  else { const c = cam(); c.x -= e.deltaX; c.y -= e.deltaY; applyCam(); }
}, { passive: false });
world.addEventListener('focusin', (e) => {
  const f = e.target.closest('.frame');
  if (f && S.sel !== f.dataset.id) setSel(f.dataset.id);
});

/* ------------------------------------------------------------ keyboard */
function nearest(dir) {
  const list = framesOn(S.page), cur = frames[S.sel];
  if (!cur) return list[0];
  const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2;
  let best = null, bd = Infinity;
  list.forEach((f) => {
    if (f.id === cur.id) return;
    const dx = f.x + f.w / 2 - cx, dy = f.y + f.h / 2 - cy;
    const ok = { ArrowRight: dx > 10, ArrowLeft: dx < -10, ArrowDown: dy > 10, ArrowUp: dy < -10 }[dir];
    if (!ok) return;
    const along = dir === 'ArrowRight' || dir === 'ArrowLeft' ? Math.abs(dx) : Math.abs(dy);
    const across = dir === 'ArrowRight' || dir === 'ArrowLeft' ? Math.abs(dy) : Math.abs(dx);
    const d = along + across * 2;
    if (d < bd) { bd = d; best = f; }
  });
  return best;
}
let copyEventSeen = false, pasteEventSeen = false;
document.addEventListener('keydown', (e) => {
  const typing = e.target.matches('input, textarea, select');
  const k = e.key, cmd = e.metaKey || e.ctrlKey;
  if (cmd && k.toLowerCase() === 'k') { e.preventDefault(); pal.hidden ? openPalette() : closePalette(); return; }
  if (typing) return;
  if (k === ' ' && S.view === 'canvas') { spaceDown = true; canvas.classList.add('space-pan'); if (e.target === document.body || e.target.closest('.canvas')) e.preventDefault(); }
  if (k === 'Escape') {
    if (!menu.hidden) return closeMenu();
    if (!$('#help').hidden) return toggleHelp(false);
    if (app.classList.contains('nav-open')) return closeNav();
    if (S.view === 'screen' && S.scr.note) { S.scr.note = false; $$('.viewport').forEach((v) => v.classList.remove('note-mode')); renderInspector(); return; }
    if (S.view === 'screen') return closeScreen();
    if (S.sel) return setSel(null);
    return;
  }
  if (!menu.hidden || !pal.hidden || !$('#help').hidden) return;
  if (k === '?') { toggleHelp(); return; }
  if (k === '/') { e.preventDefault(); openPalette(); return; }
  if (cmd && k === '\\') { e.preventDefault(); openNav(); return; }
  if (cmd && k === '.') { e.preventDefault(); app.classList.toggle('no-insp'); renderHead(); setTimeout(applyCam, 300); return; }
  if (S.view === 'screen') {
    const sc = S.scr, f = frames[sc.frame], hn = head(f);
    if (k === 'c' && !cmd) return document.querySelector('[data-act="compare-toggle"]') ? setScr(sc.a ? { a: null, focus: false } : { a: Math.max(1, sc.b - 1), focus: true }) : setScr(sc.a ? { a: null } : { a: Math.max(1, sc.b - 1), focus: true });
    if (k === ']' || k === '}') { e.preventDefault(); return e.shiftKey && sc.a ? setScr({ a: Math.min(hn, sc.a + 1) }) : setScr({ b: Math.min(hn, sc.b + 1) }); }
    if (k === '[' || k === '{') { e.preventDefault(); return e.shiftKey && sc.a ? setScr({ a: Math.max(1, sc.a - 1) }) : setScr({ b: Math.max(1, sc.b - 1) }); }
    if (k === 'v' && sc.a) return setScr({ mode: sc.mode === 'split' ? 'flip' : 'split' });
    if (k === ' ' && sc.a) { e.preventDefault(); return setScr({ mode: sc.mode === 'split' && !isPhone() ? 'flip' : sc.mode, flip: sc.flip === 'a' ? 'b' : 'a' }); }
    if (k === 'z' && !cmd) return setScr({ focus: !sc.focus });
    if (k === 'n' || k === 'f') { $('[data-act="note-mode"]')?.click(); return; }
    if (k === 'p') return togglePin();
    if (k === 'r') return copyRef(refFor(f.id, sc.b, sc.hot || revOf(f, sc.b).comps[0]));
    return;
  }
  // canvas
  if (['1', '2', '3'].includes(k) && !cmd) return setPage(PAGES[+k - 1].id);
  if (k.startsWith('Arrow')) { e.preventDefault(); const n = nearest(k); if (n) { setSel(n.id); world.querySelector(`[data-id="${n.id}"]`)?.focus({ preventScroll: true }); ensureVisible(n); } return; }
  if (k === 'Enter' && S.sel) { e.preventDefault(); return openScreen(S.sel); }
  if (k === 'f' && S.sel && !cmd) return openScreen(S.sel, { note: true, focus: false });
  if (k === 'r' && S.sel && !cmd) return copyRef(refFor(S.sel, shownRev(frames[S.sel])));
  if ((k === '=' || k === '+') && !cmd) return zoomStep(1);
  if ((k === '-' || k === '_') && !cmd) return zoomStep(-1);
  if (k === '0' && !cmd) return $('[data-act="zoom-100"]').click();
  if (k === '!' || (e.shiftKey && e.code === 'Digit1')) return animateCam(fitCam());
  if (k === '@' || (e.shiftKey && e.code === 'Digit2')) return S.sel && locate(S.sel);
  if (cmd && k.toLowerCase() === 'z') { e.preventDefault(); return undo(); }
  if (cmd && k.toLowerCase() === 'd') { e.preventDefault(); return duplicate(); }
  // ⌘C / ⌘X / ⌘V arrive as copy/cut/paste events (they carry clipboardData even
  // inside the sandboxed preview). Fall back here if the browser sends none.
  if (cmd && ['c', 'x'].includes(k.toLowerCase()) && S.sel) { copyEventSeen = false; const m = k.toLowerCase(); setTimeout(() => { if (!copyEventSeen) m === 'c' ? clipCopy() : clipCut(); }, 60); }
  if (cmd && k.toLowerCase() === 'v') { pasteEventSeen = false; setTimeout(() => { if (!pasteEventSeen && S.clip) clipPaste(); }, 60); }
});
document.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; canvas.classList.remove('space-pan'); } });
function ensureVisible(f) {
  const c = cam(), x1 = c.x + f.x * c.z, y1 = c.y + f.y * c.z, x2 = x1 + f.w * c.z, y2 = y1 + f.h * c.z;
  if (x1 < 0 || y1 < 40 || x2 > canvas.clientWidth || y2 > canvas.clientHeight - 70) locate(f.id, { select: false, maxZ: c.z });
}
const editable = (t) => t && t.matches && t.matches('input, textarea, select');
document.addEventListener('copy', (e) => {
  if (editable(e.target) || S.view !== 'canvas' || !S.sel || String(getSelection())) return;
  copyEventSeen = true; e.preventDefault();
  e.clipboardData.setData('text/plain', refFor(S.sel, shownRev(frames[S.sel])));
  clipCopy(S.sel, true);
});
document.addEventListener('cut', (e) => {
  if (editable(e.target) || S.view !== 'canvas' || !S.sel) return;
  copyEventSeen = true; e.preventDefault();
  e.clipboardData.setData('text/plain', refFor(S.sel, shownRev(frames[S.sel])));
  clipCut(S.sel, true);
});
document.addEventListener('paste', (e) => {
  if (editable(e.target) || S.view !== 'canvas') return;
  pasteEventSeen = true;
  if (S.clip) { e.preventDefault(); clipPaste(); }
});

/* ------------------------------------------------------------ routing */
function writeHash() {
  const h = S.view === 'screen' ? linkFor(S.scr) : `#/page/${S.page}${S.sel ? '/' + S.sel : ''}`;
  try { history.replaceState(null, '', h); } catch {}
}
function readRoute() {
  const q = new URLSearchParams(location.search), st = q.get('state') || '';
  const m = location.hash.match(/^#\/review\/([\w-]+)\/(?:r(\d+)\.\.)?r(\d+)/) || (st.startsWith('link') ? [0, 'selection-toolbar', '3', '4'] : null);
  if (m && frames[m[1]]) return { review: { frame: m[1], a: m[2] ? +m[2] : null, b: +m[3] } };
  const p = location.hash.match(/^#\/page\/(\w+)(?:\/([\w-]+))?/) || (st.startsWith('page-') ? [0, st.slice(5)] : null);
  if (p && pageOf(p[1])) return { page: p[1], sel: p[2] && frames[p[2]] ? p[2] : null };
  if (st === 'selected') return { page: 'patterns', sel: 'selection-toolbar' };
  if (st === 'review') return { review: { frame: 'selection-toolbar', a: 3, b: 4 }, local: true };
  return { page: 'foundations' };
}

/* ------------------------------------------------------------ boot */
function boot() {
  const r = readRoute();
  if (r.review) {
    const f = frames[r.review.frame];
    S.page = f.page; S.cams[S.page] = camFor({ x: f.x, y: f.y - 40, w: f.w, h: f.h + 40 }, isPhone() ? 1 : 0.85);
    S.sel = f.id; renderWorld(); applyCam(); renderNav();
    openScreen(f.id, { a: r.review.a, b: r.review.b, focus: true, fromLink: !r.local });
  } else {
    S.page = r.page; S.sel = r.sel; S.cams[S.page] = r.sel ? camFor({ x: frames[r.sel].x, y: frames[r.sel].y - 40, w: frames[r.sel].w, h: frames[r.sel].h + 40 }, 0.85) : fitCam();
    if (r.sel) S.cams[S.page] = fitCam();
    renderWorld(); applyCam(); renderHead(); renderNav(); renderInspector(); syncSheet();
  }
  if (new URLSearchParams(location.search).get('publish') === 'now') publishR5();
  else setTimeout(publishR5, 40000);
}
let rT;
addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { renderHead(); renderInspector(); syncSheet(); applyCam(); if (S.view === 'screen') renderScreen(); }, 80); });
boot();
window.__wb = { S, frames, notes, pins, publishR5 }; // for scripted checks
})();
