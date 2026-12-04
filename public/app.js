'use strict';

const icons = {
  all: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  page: '<path d="M7 3h7l4 4v14H6V3h1zM14 3v5h4"/>',
  scratch: '<path d="M5 16.5 16 5.5a2.1 2.1 0 0 1 3 3L8 19.5l-4 1 1-4zM14 7l3 3"/>',
  screen: '<rect x="3.5" y="5" width="17" height="12.5" rx="1.6"/>',
  compare: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  pin: '<path d="M8 4h8l-1 6 3 3v2H6v-2l3-3zM12 15v6"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  comment: '<path d="M4 5h16v11H9l-5 4z"/>',
  point: '<circle cx="12" cy="12" r="6"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
  refresh: '<path d="M20 9a8 8 0 1 0 .1 6M20 4v5h-5"/>',
  sidebar: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M9 5v14"/>',
  inspector: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M15 5v14"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  open: '<path d="M10 5H5v14h14v-5M13 4h7v7M20 4l-9 9"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>',
  component: '<path d="m12 3 3 3-3 3-3-3zM12 15l3 3-3 3-3-3zM6 9l3 3-3 3-3-3zM18 9l3 3-3 3-3-3z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  live: '<circle cx="12" cy="12" r="3"/><path d="M6.3 17.7a8 8 0 0 1 0-11.4M17.7 6.3a8 8 0 0 1 0 11.4"/>',
  loop: '<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/>',
  settings: '<rect x="3.5" y="5" width="17" height="12" rx="1.5"/><path d="M8 21h8m-4-4v4"/>',
  play: '<path d="M8.5 6.2v11.6a.6.6 0 0 0 .9.5l9.3-5.8a.6.6 0 0 0 0-1L9.4 5.7a.6.6 0 0 0-.9.5z"/>',
  edit: '<path d="M14.5 5.5l4 4L9 19H5v-4z"/><path d="M12.5 7.5l4 4"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
const app = document.querySelector('#app');
const main = document.querySelector('#main');
const rail = document.querySelector('#rail');
const inspector = document.querySelector('#inspector');
const scrim = document.querySelector('#scrim');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const presets = [
  {name: 'Desktop', width: 1280, height: 800},
  {name: 'Tablet', width: 768, height: 1024},
  {name: 'Phone', width: 375, height: 812},
];
const loopPeriods = [2, 3, 5, 8, 12, 20, 30];
const state = {
  doc: null, pins: [], pinsError: '', view: 'overview', scope: 'all', page: null,
  single: null, pair: null, pinId: null, width: presets[0].width, height: presets[0].height,
  zoom: 'fit', commentsOpen: false, marking: false, draft: null, selectedComment: null,
};
// Presentation-only state. Nothing here is persisted to the document.
const ui = {expanded: new Set(), sheetFull: false, flip: 'right', previewOptions: false};
let hitRequest = null;
let preferredViewport = null;
let loopPeriod = 5;
let motionLoop = false;
let motionTimer;
const phone = () => matchMedia('(max-width: 760px)').matches;
const overlayNav = () => matchMedia('(max-width: 1100px)').matches;
function applySingleViewport(width, height) {
  const fallback = preferredViewport || (matchMedia('(max-width: 650px)').matches ? presets[2] : presets[0]);
  state.width = width || fallback.width;
  state.height = height || fallback.height;
}
let pickRequest = null;
let pickerHover = null;
let pickerFrame = 0;
let pickerSequence = 0;
let componentTarget = null;
let pickMode = false;
let refreshQueued = false;
let refreshInProgress = false;
let liveEtag;
let refreshSequence = 0;
let writeVersion = 0;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

async function request(url, body) {
  const options = body ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  } : {};
  const response = await fetch(url, options);
  let result;
  try { result = await response.json(); } catch { result = null; }
  if (!response.ok) throw new Error(result?.error || `Request failed (${response.status}).`);
  return result;
}

function announce(text) {
  notice.textContent = text;
  clearTimeout(announce.timer);
  announce.timer = setTimeout(() => { notice.textContent = ''; }, 4500);
}

function frameById(id) { return state.doc.frames.find((frame) => frame.id === id); }
function revisionById(frame, id) { return frame?.revisions.find((revision) => revision.id === id); }
function frameTitle(id) { return frameById(id)?.title || id; }
function describeRevision(revision) {
  if (!revision) return '';
  const label = revision.label && revision.label !== revision.id ? revision.id + ' · ' + revision.label : revision.id;
  return revision.agent ? label + ' · ' + revision.agent : label;
}
function revisionTitle(ref) { return describeRevision(revisionById(frameById(ref.frame),ref.revision)) || ref.revision; }
function latestRef(frame) {
  const latest = revisionById(frame, frame.latest) || frame.revisions.at(-1);
  return latest ? {frame: frame.id, revision: latest.id} : null;
}
function previousRevision(frame, id) {
  const index = frame.revisions.findIndex((revision) => revision.id === id);
  return index > 0 ? frame.revisions[index - 1] : null;
}
function revisionIndex(ref) { return frameById(ref.frame)?.revisions.findIndex((r) => r.id === ref.revision) ?? -1; }
function validDesignPath(path) {
  return typeof path === 'string' && path.length <= 1024 && path.endsWith('.html') &&
    !/[\\?#\x00]/.test(path) && path.split('/').every(part => part && part !== '.' && part !== '..');
}
function previewUrl(ref) {
  const file = state.view !== 'overview' && componentTarget ? componentTarget.file : 'index.html';
  return `/preview/${encodeURIComponent(ref.frame)}/${encodeURIComponent(ref.revision)}/${file.split('/').map(encodeURIComponent).join('/')}`;
}
function iframe(ref, title, thumbnail = false) {
  const url = previewUrl(ref);
  return `<iframe sandbox="allow-scripts allow-downloads" ${thumbnail ? 'tabindex="-1" aria-hidden="true" loading="lazy"' : ''}
    referrerpolicy="no-referrer" src="${escapeHtml(url)}" data-preview="${escapeHtml(url)}" data-bundle="${escapeHtml(bundlePrefix(ref))}" title="${escapeHtml(title)}"></iframe>`;
}
// A preview may navigate inside its own saved revision. Anything else is not its route.
function bundlePrefix(ref) { return `/preview/${encodeURIComponent(ref.frame)}/${encodeURIComponent(ref.revision)}/`; }
function routeInBundle(path, prefix) {
  if (typeof path !== 'string' || typeof prefix !== 'string' || !prefix || path.length > 2048) return null;
  let url;
  try { url = new URL(path, window.location.origin); } catch { return null; }
  if (url.origin !== window.location.origin || !url.pathname.startsWith(prefix)) return null;
  try {
    if (!validDesignPath(url.pathname.slice(prefix.length).split('/').map(decodeURIComponent).join('/'))) return null;
  } catch { return null; }
  return url.pathname + url.search + url.hash;
}
/**
 * Restart one preview: a fresh browsing context at its current route, so CSS, WAAPI, scripts,
 * media and scroll all start over. The canonical identity stays, so repaints keep reusing it.
 */
function replayFrame(old) {
  if (!old?.isConnected || state.marking || state.draft || dialog.open) return null;
  const location = annotationLocation({state: old.dataset.location});
  // Until a fresh replay's bridge reports, the route it was asked to open is still the intended one,
  // so a second replay in quick succession keeps it. Any report from that iframe clears this.
  const measured = routeInBundle(location?.path, old.dataset.bundle) || routeInBundle(old.dataset.pendingRoute, old.dataset.bundle);
  const route = measured || old.dataset.preview || old.getAttribute('src');
  const fresh = old.cloneNode(false);
  delete fresh.dataset.location;
  if (measured) fresh.dataset.pendingRoute = measured;
  else delete fresh.dataset.pendingRoute;
  fresh.setAttribute('src', route);
  old.replaceWith(fresh);
  componentTarget?.focused.add(fresh); // A replay starts at the top; it does not re-scroll to a linked component.
  if (fresh.closest('.viewport')) updateMarkerVisibility(fresh);
  return fresh;
}
function replayPreview(side, silent = false) {
  const sides = side === 'both' ? ['left', 'right'] : [side === 'visible' ? ui.flip : side];
  const frames = state.view === 'compare'
    ? sides.map((s) => main.querySelector(`.viewport[data-side="${s}"] iframe`))
    : [main.querySelector('.viewport iframe')];
  const replayed = frames.filter(Boolean).map(replayFrame).filter(Boolean);
  if (!silent && replayed.length) announce(replayed.length > 1 ? 'Replaying motion in both previews.' : 'Replaying motion from the start.');
  return replayed.length > 0;
}
function loopSide() {
  return state.view === 'compare' ? (phone() ? 'visible' : 'both') : 'single';
}
function syncLoopControl() {
  const button = main.querySelector('[data-action="loop-motion"]');
  if (!button) return;
  button.setAttribute('aria-pressed', motionLoop);
  button.title = motionLoop ? `Stop looping (every ${loopPeriod} s)` : `Loop motion every ${loopPeriod} s`;
}
function stopMotionLoop(message) {
  if (!motionLoop) return;
  motionLoop = false;
  clearTimeout(motionTimer);
  syncLoopControl();
  if (message) announce(message);
}
function scheduleMotionLoop() {
  clearTimeout(motionTimer);
  if (!motionLoop || document.hidden) return;
  motionTimer = setTimeout(() => {
    if (document.hidden) return;
    if (!replayPreview(loopSide(), true)) { stopMotionLoop(); return; }
    scheduleMotionLoop();
  }, loopPeriod * 1000);
}
function toggleMotionLoop() {
  if (motionLoop) { stopMotionLoop('Loop stopped.'); return; }
  if (!replayPreview(loopSide(), true)) return;
  motionLoop = true;
  syncLoopControl();
  scheduleMotionLoop();
  announce(`Looping motion every ${loopPeriod} seconds.`);
}
document.addEventListener('visibilitychange', scheduleMotionLoop);
function readPins(result) { return Array.isArray(result) ? result : result?.pins || []; }
function selection(condition) { return condition ? ' selected' : ''; }
function commentsFor(frameId) { return state.doc.comments.filter((comment) => comment.frame === frameId); }
function ago(value) {
  const time = new Date(value).valueOf();
  if (!Number.isFinite(time)) return '';
  const seconds = Math.round((Date.now() - time) / 1000);
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return Math.round(seconds / 60) + ' min ago';
  if (seconds < 86400) return Math.round(seconds / 3600) + ' h ago';
  return new Date(time).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
}
// A reference wraps after a slash and before a hash, never at a hyphen.
function referenceHtml(reference) {
  return reference.split(/(?<=\/)|(?=#)/).map((part) => `<span>${escapeHtml(part)}</span>`).join('<wbr>');
}
function componentReference(frameId, file, id) { return `${frameId}/${file || 'index.html'}#${id}`; }

function overviewTitle() {
  if (state.scope === 'scratch') return 'Scratch';
  if (state.scope === 'page') return state.doc.pages.find((page) => page.id === state.page)?.title || 'Page';
  return 'All frames';
}

/* ------------------------------------------------------------ activity */
function recentRevisions(limit = 5) {
  const items = [];
  for (const frame of state.doc.frames) for (const revision of frame.revisions)
    if (revision.createdAt) items.push({frame, revision});
  return items.sort((a, b) => b.revision.createdAt.localeCompare(a.revision.createdAt)).slice(0, limit);
}
function activityLines(limit = 3) {
  const lines = agentActivity.map((a) => ({live: true, who: a.agent || 'Agent',
    text: (a.label ? a.label + ' · ' : 'working on ') + frameTitle(a.frame), frame: a.frame}));
  for (const {frame, revision} of recentRevisions(limit))
    lines.push({live: false, who: revision.agent || 'Someone', text: `saved ${revision.id} of ${frame.title} · ${ago(revision.createdAt)}`, frame: frame.id});
  return lines.slice(0, limit);
}
function livePill() {
  const [line] = activityLines(1);
  if (!line) return '';
  const tag = line.live && activityTag(line.frame);
  return `<button class="live-pill quiet${line.live ? ' is-live' : ''}" data-action="locate-frame" data-id="${escapeHtml(line.frame)}"
    title="${escapeHtml(tag ? tag.full + ' · ' + frameTitle(line.frame) : line.who + ' ' + line.text)}">${tag ? icon('edit') : ''}<span>${escapeHtml(tag ? tag.short + ' · ' + frameTitle(line.frame) : line.who + ' ' + line.text)}</span></button>`;
}

/* ------------------------------------------------------------ sidebar */
function effectivePage(frame) {
  const placement = boardPlacements.find(p => p.frame === frame.id);
  return placement ? placement.page : frame.scratch ? null : frame.page;
}
function framesIn(page) { return state.doc.frames.filter((frame) => effectivePage(frame) === page); }
function focusedFrameId() {
  if (state.view === 'frame') return state.single.frame;
  if (state.view === 'compare') return state.pair.right.frame;
  return spatial.active ? spatial.selected?.id || null : null;
}
function renderRail() {
  const focused = rail.contains(document.activeElement) ? document.activeElement : null;
  const restore = focused && {action: focused.dataset.action, id: focused.dataset.id};
  const selectedFrame = focusedFrameId();
  const live = new Set(agentActivity.map((a) => a.frame));
  const screenRow = (frame) => {
    const notes = commentsFor(frame.id).length;
    const selected = selectedFrame === frame.id;
    return `<li><button class="tree-row screen${selected ? ' is-selected' : ''}" data-action="tree-frame" data-id="${escapeHtml(frame.id)}"
      ${selected ? 'aria-current="true"' : ''}>${icon('screen')}<span class="lbl">${escapeHtml(frame.title)}</span>
      ${live.has(frame.id) ? `<span class="tag-live" title="${escapeHtml(activityTag(frame.id).full)}">${icon('edit')}<span class="sr-only">${escapeHtml(activityTag(frame.id).full)}</span></span>` : ''}
      ${notes ? `<span class="tag-notes" title="${notes} comment${notes === 1 ? '' : 's'}">${notes}</span>` : ''}
      <span class="rev">${escapeHtml(frame.latest || '—')}</span></button></li>`;
  };
  const group = (key, action, id, title, iconName, frames) => {
    const current = state.view === 'overview' && (key === 'scratch' ? state.scope === 'scratch' : state.scope === 'page' && state.page === id);
    const open = ui.expanded.has(key);
    return `<li><div class="tree-head"><button class="tree-toggle" data-action="toggle-page" data-id="${escapeHtml(key)}"
      aria-expanded="${open}" aria-label="${open ? 'Collapse' : 'Expand'} ${escapeHtml(title)}">${icon('chev')}</button>
      <button class="tree-row page" data-action="${action}" data-id="${escapeHtml(id)}" ${current ? 'aria-current="page"' : ''}>
      ${icon(iconName)}<span class="lbl">${escapeHtml(title)}</span>
      ${frames.some((f) => live.has(f.id)) ? `<span class="tag-live" title="Being edited">${icon('edit')}</span>` : ''}<span class="cnt">${frames.length}</span></button></div>
      ${open && frames.length ? `<ul>${frames.map(screenRow).join('')}</ul>` : ''}</li>`;
  };
  const pages = state.doc.pages.map((page) => group('page:' + page.id, 'page', page.id, page.title, 'page', framesIn(page.id))).join('');
  const scratch = framesIn(null);
  const pinLinks = state.pins.map((pin) => `<li><button class="tree-row pin" data-action="open-pin" data-id="${escapeHtml(pin.id)}"
    ${state.pinId === pin.id && state.view === 'compare' ? 'aria-current="page"' : ''}>${icon('pin')}
    <span class="lbl">${escapeHtml(pin.title || (pin.left.frame === pin.right.frame ? frameTitle(pin.left.frame) : `${frameTitle(pin.left.frame)} ↔ ${frameTitle(pin.right.frame)}`))}
    <small>${escapeHtml(`${pin.left.revision} ↔ ${pin.right.revision} · ${pin.width || 1280}×${pin.height || 800}`)}</small></span></button></li>`).join('');
  const screens = state.doc.frames.length;
  const activity = activityLines(3).map((line) => `<div class="act-line${line.live ? ' is-live' : ''}"><i class="dot"></i>
    <span title="${escapeHtml(line.who + ' ' + line.text)}"><b>${escapeHtml(line.who)}</b> ${escapeHtml(line.text)}</span></div>`).join('');
  rail.innerHTML = `<div class="nav-top"><span class="doc-mark" aria-hidden="true"></span>
      <div class="doc-name"><div class="doc-title" title="${escapeHtml(state.doc.title)}">${escapeHtml(state.doc.title || 'Untitled document')}</div>
      <div class="doc-sub">${state.doc.pages.length} ${state.doc.pages.length === 1 ? 'page' : 'pages'} · ${screens} ${screens === 1 ? 'screen' : 'screens'}</div></div>
      <button class="icon-btn" data-action="refresh" aria-label="Refresh document" title="Refresh document">${icon('refresh')}</button>
      <button class="icon-btn nav-close" data-action="close-nav" aria-label="Close sidebar">${icon('close')}</button></div>
    <button class="locate-field" data-action="palette" aria-label="Go to a screen, page or pinned comparison">${icon('search')}<span>Go to screen</span><kbd>⌘K</kbd></button>
    <div class="nav-scroll">
      <section class="nav-section" aria-labelledby="pages-heading"><h2 id="pages-heading">Pages</h2><ul>
        ${pages}
        ${group('scratch', 'scratch', '', 'Scratch', 'scratch', scratch)}
        <li><div class="tree-head"><span class="tree-toggle" aria-hidden="true"></span><button class="tree-row page" data-action="all" ${state.view === 'overview' && state.scope === 'all' ? 'aria-current="page"' : ''}>${icon('all')}<span class="lbl">All frames</span><span class="cnt">${screens}</span></button></div></li>
      </ul></section>
      <section class="nav-section" aria-labelledby="saved-heading"><h2 id="saved-heading">Pinned comparisons</h2>
        ${pinLinks ? `<ul>${pinLinks}</ul>` : `<p class="section-note">${state.pinsError ? 'Couldn’t load pinned comparisons.' : 'Pin a comparison to keep it here.'}</p>`}</section>
    </div>
    <div class="nav-activity" aria-label="Recent activity">${activity}</div>`;
  if (restore?.action) {
    const selector = `[data-action="${restore.action}"]${restore.id ? `[data-id="${CSS.escape(restore.id)}"]` : ''}`;
    rail.querySelector(selector)?.focus({preventScroll: true});
  }
}

/* ------------------------------------------------------------ canvas */
let boardPlacements = [];
let agentActivity = [];
let followLatest = false;
const spatial = new WorkspaceBoard(main, {
  open: id => openFrame(id),
  feedback: id => openFrame(id, {mark: true}),
  compare: id => compareLatest(id),
  preview: previewUrl,
  notice: announce,
  request,
  showActivity,
  activityTag,
  noteCount: id => commentsFor(id).length,
  selectionChanged: () => { if (state.doc && state.view === 'overview') { renderRail(); renderInspector(); } },
  editing: () => dialog.open || state.marking,
  reload: () => refreshDocument(false, true)
});

// The soft wash marks a screen being edited; who and what are named outside the design.
function showActivity(container, frameId) {
  const agents = agentActivity.filter(a => a.frame === frameId);
  let wash = container.querySelector(':scope > .agent-activity');
  if (!agents.length) { wash?.remove(); return; }
  if (!wash) {
    wash = document.createElement('div');
    wash.className = 'agent-activity';
    wash.setAttribute('aria-hidden', 'true');
    container.append(wash);
  }
}
function activityTag(frameId) {
  const agents = agentActivity.filter((a) => a.frame === frameId);
  if (!agents.length) return null;
  const byAgent = new Map();
  for (const a of agents) {
    const who = String(a.agent || '').trim() || 'Agent';
    if (!byAgent.has(who)) byAgent.set(who, []);
    const task = String(a.label || '').trim();
    if (task && !byAgent.get(who).includes(task)) byAgent.get(who).push(task);
  }
  const [first, ...others] = byAgent.keys();
  const tasks = byAgent.get(first);
  const short = others.length ? `${first} +${others.length}` : tasks.length > 1 ? `${first} · ${tasks.length} tasks` : tasks[0] ? `${first} · ${tasks[0]}` : first;
  const full = [...byAgent].map(([who, list]) => `${who} is editing${list.length ? ': ' + list.join('; ') : ''}`).join('. ');
  return {short: short.length > 60 ? short.slice(0, 59) + '…' : short, full};
}
function editTagHtml(frameId) {
  const tag = activityTag(frameId);
  if (!tag) return '';
  return `<span class="edit-tag" title="${escapeHtml(tag.full)}">${icon('edit')}<span class="edit-tag-text" aria-hidden="true">${escapeHtml(tag.short)}</span><span class="sr-only">${escapeHtml(tag.full)}</span></span>`;
}

function navToggle() {
  const pressed = !overlayNav() && !app.classList.contains('no-nav');
  return `<button class="icon-btn" data-action="nav-toggle" aria-label="${overlayNav() ? 'Show pages' : 'Toggle sidebar'}" aria-pressed="${pressed}" title="Pages and screens">${icon('sidebar')}</button>`;
}
function inspectorToggle() {
  if (phone()) return `<button class="icon-btn" data-action="palette" aria-label="Go to screen">${icon('search')}</button>`;
  return `<button class="icon-btn" data-action="insp-toggle" aria-label="Toggle details" aria-pressed="${!app.classList.contains('no-insp')}" title="Details">${icon('inspector')}</button>`;
}
function decorateBoardHead() {
  const view = main.querySelector('.board-view');
  if (!view) return;
  view.querySelector('.board-lead').innerHTML = navToggle();
  view.querySelector('.board-extra').innerHTML = phone() ? '' : livePill();
  view.querySelector('.board-trail').innerHTML = inspectorToggle();
}
function renderOverview() {
  const frames = state.doc.frames.filter(frame => {
    if (state.scope === 'page') return effectivePage(frame) === state.page;
    if (state.scope === 'scratch') return effectivePage(frame) == null;
    return true;
  });
  if (state.scope !== 'all') {
    spatial.mount(state.scope === 'scratch' ? null : state.page,overviewTitle(),frames,boardPlacements,agentActivity);
    decorateBoardHead();
    return;
  }
  spatial.unmount();
  const cards = frames.map((frame) => {
    const latest = latestRef(frame);
    const details = [];
    const group = effectivePage(frame) == null ? 'Scratch' : state.doc.pages.find((page) => page.id === effectivePage(frame))?.title;
    if (group) details.push(group);
    details.push(latest ? revisionTitle(latest) : 'No revisions');
    return `<article class="card">
      <div class="thumbnail" data-frame="${escapeHtml(frame.id)}">${latest ? iframe(latest, `${frame.title} thumbnail`, true) : '<span class="thumbnail-placeholder">Preview unavailable</span>'}</div>
      <div class="card-copy"><span><button class="card-open" data-action="open-frame" data-id="${escapeHtml(frame.id)}">${escapeHtml(frame.title)}</button>
      <small>${escapeHtml(details.join(' · '))}</small></span></div></article>`;
  }).join('');
  const count = `${frames.length} ${frames.length === 1 ? 'screen' : 'screens'} across the document`;
  main.innerHTML = `<header class="stage-head">${navToggle()}<div class="sh-title"><h1>All frames</h1><p>${count}</p></div>
    ${phone() ? '' : livePill()}${inspectorToggle()}</header>
    <section class="overview">${cards ? `<div class="card-grid">${cards}</div>` :
    `<div class="empty"><h2>No frames yet</h2><p>Frames appear here when an agent or the CLI creates them.</p></div>`}</section>`;
}

/* ------------------------------------------------------------ screen view */
function isBeforeAfter() {
  return state.view === 'compare' && state.pair.left.frame === state.pair.right.frame && revisionIndex(state.pair.left) < revisionIndex(state.pair.right);
}
function replayButton(side, label) {
  const blocked = state.marking || state.draft;
  return `<button class="replay" data-action="replay" data-side="${side}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"${blocked ? ' disabled' : ''}>${icon('play')}</button>`;
}
function viewportSummary() {
  const preset = presets.find(item => item.width === state.width && item.height === state.height);
  const zoom = state.zoom === 'fit' ? 'Fit' : Number(state.zoom) * 100 + '%';
  return `${preset?.name || 'Custom'} · ${zoom}`;
}
function showPreviewSettings(open) {
  ui.previewOptions = open;
  const button = main.querySelector('[data-action="preview-options"]');
  const settings = main.querySelector('#preview-dimensions');
  if (!button || !settings) return;
  button.setAttribute('aria-expanded', open);
  settings.hidden = !open;
}
function updateViewportSummary() {
  const button = main.querySelector('[data-action="preview-options"]');
  if (button) button.querySelector('.viewport-summary').textContent = viewportSummary();
}
function toolbar() {
  const presetOptions = presets.map((preset) => `<option value="${preset.width}x${preset.height}"${selection(
    state.width === preset.width && state.height === preset.height)}>${preset.name} · ${preset.width} × ${preset.height}</option>`).join('');
  const isCustom = !presets.some((preset) => preset.width === state.width && preset.height === state.height);
  const zooms = [['fit', 'Fit'], ['1', '100%'], ['0.75', '75%'], ['0.5', '50%'], ['0.25', '25%']];
  const zoomOptions = zooms.map(([value, label]) => `<option value="${value}"${selection(state.zoom === value)}>${label}</option>`).join('');
  const loopOptions = loopPeriods.map(seconds => `<option value="${seconds}"${selection(loopPeriod === seconds)}>${seconds} seconds</option>`).join('');
  const comparing = state.view === 'compare';
  const hasPreview = comparing || state.single.revision;
  const blocked = state.marking || state.draft;
  let versionControls = '';
  let replayControl = '';
  if (comparing) {
    const names = isBeforeAfter() ? ['Before', 'After'] : ['Left', 'Right'];
    const visible = state.pair[ui.flip].revision;
    replayControl = `<span class="replay-wide">${replayButton('both', 'Replay both')}</span>` +
      `<span class="replay-narrow">${replayButton('visible', `Replay motion: ${names[ui.flip === 'left' ? 0 : 1]} ${visible}`)}</span>`;
    versionControls = `<div class="seg flip-seg" role="group" aria-label="Which side to show">
      <button data-action="flip" data-id="left" aria-pressed="${ui.flip === 'left'}">${escapeHtml(state.pair.left.revision)} ${names[0]}</button>
      <button data-action="flip" data-id="right" aria-pressed="${ui.flip === 'right'}">${escapeHtml(state.pair.right.revision)} ${names[1]}</button></div>`;
  } else if (hasPreview) {
    const frame = frameById(state.single.frame);
    const current = followLatest ? 'Live ' + frame.latest : state.single.revision;
    const prior = previousRevision(frame, state.single.revision);
    replayControl = replayButton('single', 'Replay motion');
    versionControls = `<label class="revision-select">
      <span aria-hidden="true">${escapeHtml(current)}${icon('chev')}</span>
      <select data-change="revision" aria-label="Revision">
        <option value="live"${selection(followLatest)}>Live · ${escapeHtml(frame.latest)}</option>
        ${frame.revisions.map(revision => `<option value="${escapeHtml(revision.id)}"${selection(!followLatest && state.single.revision === revision.id)}>${escapeHtml(describeRevision(revision))}</option>`).join('')}
      </select></label>`;
    if (prior) {
      const label = `Compare with ${prior.id}`;
      versionControls += `<button class="tool-quiet" data-action="compare-previous" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${icon('compare')}Compare</button>`;
    } else if (state.doc.frames.some(frame => frame.revisions.length)) {
      versionControls += `<button class="tool-quiet" data-action="compare">${icon('compare')}Compare</button>`;
    }
  }
  const comments = activeComments().length;
  const commentLabel = comments ? `Comments (${comments})` : 'Comments';
  return `<div class="toolbar">
    ${versionControls ? `<div class="control-group revision-tools">${versionControls}</div>` : ''}
    <div class="control-group preview-tools">
      ${hasPreview ? `<div class="motion-tools" role="group" aria-label="Motion playback">${replayControl}
        <button class="tool-quiet" data-action="loop-motion" aria-label="Loop motion" aria-pressed="${motionLoop}" title="${motionLoop ? `Stop looping (every ${loopPeriod} s)` : `Loop motion every ${loopPeriod} s`}"${blocked ? ' disabled' : ''}>${icon('loop')}</button></div>` : ''}
      <div class="viewport-control">
        <button class="tool-quiet preview-options-toggle" data-action="preview-options" aria-label="Size &amp; zoom" aria-controls="preview-dimensions" aria-expanded="${ui.previewOptions}" title="Size &amp; zoom">${icon('settings')}<span class="viewport-summary">${viewportSummary()}</span>${icon('chev')}</button>
        <div class="preview-dimensions" id="preview-dimensions"${ui.previewOptions ? '' : ' hidden'}>
          <label>Viewport <select data-change="preset" aria-label="Viewport preset">${presetOptions}<option value="custom"${selection(isCustom)}>Custom</option></select></label>
          <div class="viewport-size">
            <label>Width <input data-change="size" name="width" type="number" min="1" max="4096" value="${state.width}" aria-label="Viewport width in pixels"></label>
            <label>Height <input data-change="size" name="height" type="number" min="1" max="4096" value="${state.height}" aria-label="Viewport height in pixels"></label>
          </div>
          <div class="viewport-size">
            <label>Zoom <select data-change="zoom" aria-label="Zoom">${zoomOptions}</select></label>
            ${hasPreview ? `<label>Loop interval <select data-change="loop-period" aria-label="Loop interval">${loopOptions}</select></label>` : ''}
          </div>
        </div>
      </div>
    </div>
    <div class="control-group review-tools">
      ${hasPreview ? `<button data-action="mark" class="${state.marking && !pickMode ? '' : pickMode ? 'tool-quiet' : 'primary'}" aria-pressed="${state.marking&&!pickMode}">${icon('point')}${state.marking&&!pickMode ? 'Cancel placement' : 'Add comment'}</button>` : ''}
      <button class="tool-quiet" data-action="pick-component" title="Find and copy a stable component ID" aria-label="Pick component" aria-pressed="${pickMode}"${hasPreview ? '' : ' disabled'}>${icon('component')}<span>${pickMode ? 'Picking' : 'Pick'}</span></button>
      <button class="tool-quiet" data-action="comments" aria-controls="comments" aria-pressed="${commentsVisible()}" aria-label="${commentLabel}" title="${commentLabel}">${icon('comment')}${comments ? `<span aria-hidden="true">${comments}</span>` : ''}</button>
    </div>
  </div>`;
}

function activeRefs() { return state.view === 'compare' ? [state.pair.left, state.pair.right] : [state.single]; }
function activeComments() {
  return state.doc.comments.filter((comment) => activeRefs().some((ref) => ref.frame === comment.frame && ref.revision === comment.revision));
}
function commentSide(comment) {
  if (state.view !== 'compare') return '';
  const sides = ['left', 'right'].filter((side) => {
    const ref = state.pair[side];
    return ref.frame === comment.frame && ref.revision === comment.revision;
  });
  return sides.length === 1 ? sides[0] : sides.includes(comment.side) ? comment.side : '';
}
function percent(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.min(100, Math.max(0, numeric * 100)) : 50;
}
function markerAt(comment, label, action = '') {
  const selected = state.selectedComment === comment.id;
  const style = `left:${percent(comment.x)}%;top:${percent(comment.y)}%`;
  return action ? `<button class="marker${selected ? ' selected' : ''}" style="${style}" data-action="show-comment"
    data-id="${escapeHtml(comment.id)}" aria-label="Show comment ${label}">${label}</button>` :
    `<span class="marker draft" style="${style}" aria-hidden="true">+</span>`;
}
function panel(ref, side) {
  const comments = activeComments().map((comment, index) => ({comment, label: index + 1})).filter(({comment}) =>
    comment.frame === ref.frame && comment.revision === ref.revision &&
    (!side || !commentSide(comment) || commentSide(comment) === side));
  const beforeAfter = isBeforeAfter();
  const sideName = side === 'left' ? (beforeAfter ? 'Before' : 'Left') : (beforeAfter ? 'After' : 'Right');
  const revision = revisionById(frameById(ref.frame), ref.revision);
  const title = `${frameTitle(ref.frame)} – ${revisionTitle(ref)}`;
  const heading = side
    ? `<div class="panel-head"><h2><span class="side-label${side === 'right' ? ' is-b' : ''}">${sideName}</span><span class="revchip${side === 'right' ? ' is-b' : ''}">${escapeHtml(ref.revision)}</span>
      ${state.pair.left.frame !== state.pair.right.frame ? `<span>${escapeHtml(frameTitle(ref.frame))}</span>` : ''}
      <small>${escapeHtml([revision?.label, revision?.agent].filter(Boolean).join(' · '))}</small></h2>
      ${ref.revision ? replayButton(side, `Replay motion: ${sideName} ${ref.revision}`) : ''}</div>`
    : '';
  return `<section class="preview-panel" aria-label="${side ? `${side} preview` : 'Frame preview'}">
    ${heading}
    <div class="preview-scroll">
      ${ref.revision ? `<div class="viewport" data-side="${side}"><div class="viewport-content">${iframe(ref, title)}</div>
      ${comments.map(({comment, label}) => markerAt(comment, label, 'show')).join('')}
      ${state.draft?.side === side ? markerAt(state.draft) : ''}
      ${state.marking ? `<button class="point-layer${pickMode ? ' picking' : ''}" data-action="place-point" data-side="${side}"
      aria-label="${pickMode ? 'Pick a component in' : 'Place comment in'} ${side ? `the ${side} preview` : 'the preview'}" aria-describedby="comment-hint">${pickMode ? '<span class="pick-outline" aria-hidden="true" hidden><span></span></span>' : ''}</button>` : ''}</div>` :
      '<div class="empty"><h2>No revisions yet</h2><p>Previews appear when a revision is added to this frame.</p></div>'}
    </div></section>`;
}
function readableDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '' : date.toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'});
}
function commentInspector() {
  const comments = activeComments();
  const items = comments.map((comment, index) => {
    const date = readableDate(comment.createdAt || comment.created_at || comment.timestamp);
    const edited = comment.updatedAt ? 'Edited' : '';
    const location = annotationLocation(comment);
    const path = location?.path?.split('/').slice(4).join('/') || '';
    const replies = (comment.replies || []).map((reply) => `<div class="thread-reply"><strong>${escapeHtml(reply.author || 'Reply')}</strong>
      ${reply.revision ? `<small> · ${escapeHtml(reply.revision)}</small>` : ''}<p>${escapeHtml(reply.text || reply)}</p></div>`).join('');
    const side = commentSide(comment);
    const sideName = side ? (isBeforeAfter() ? (side === 'left' ? 'Before' : 'After') : (side === 'left' ? 'Left' : 'Right')) : '';
    const selected = comment.id === state.selectedComment;
    const id = escapeHtml(comment.id);
    const author = escapeHtml(comment.author || 'Reviewer');
    return `<article class="thread${selected ? ' selected' : ''}" data-comment="${id}" tabindex="-1" aria-label="Comment ${index + 1} by ${author}">
      <div class="thread-header"><button class="thread-select" data-action="select-comment" data-id="${id}" aria-pressed="${selected}">
        <span class="pin-dot">${index + 1}</span>${author}</button>
        <small>${escapeHtml([date, edited].filter(Boolean).join(' · '))}</small></div>
      <p class="thread-text">${escapeHtml(comment.text)}</p>
      <small class="thread-anchor">${escapeHtml([sideName, comment.revision, location?.componentId ? '#' + location.componentId : '', path === 'index.html' ? '' : path].filter(Boolean).join(' · '))}</small>
      ${replies}
      ${selected ? `<div class="thread-actions">
        <button data-action="edit-comment" data-id="${id}">Edit</button>
        <button data-action="delete-comment" data-id="${id}">Delete</button>
      </div>
      <details class="thread-location">
        <summary>Location details</summary>
        <small>${escapeHtml([path, comment.viewport && `${comment.viewport.width} × ${comment.viewport.height}`,
          `${percent(comment.x).toFixed(0)}%, ${percent(comment.y).toFixed(0)}%`,
          path && `Scroll ${Math.round(location.scrollX || 0)}, ${Math.round(location.scrollY || 0)}`].filter(Boolean).join(' · '))}</small>
        ${location?.label ? `<small>${escapeHtml(location.label)}</small>` : ''}
        ${location?.selector ? `<small><code>${escapeHtml(location.selector)}</code></small>` : ''}
      </details>` : ''}</article>`;
  }).join('');
  return `<section class="ins-sec comments" id="comments" tabindex="-1" aria-label="Comments">
    ${items ? `<div class="thread-list">${items}</div>` : '<p>No comments yet. Use Add comment to place one on the preview.</p>'}</section>`;
}

function workspaceMarkup() {
  const comparison = state.view === 'compare';
  const pin = comparison && state.pins.find((item) => item.id === state.pinId);
  const frameId = comparison ? state.pair.right.frame : state.single.frame;
  const frame = frameById(frameId);
  const page = effectivePage(frame);
  const pageTitle = page == null ? 'Scratch' : state.doc.pages.find((p) => p.id === page)?.title || 'Canvas';
  const sameFrame = comparison && state.pair.left.frame === state.pair.right.frame;
  const title = comparison ? (pin?.title || (sameFrame ? frameTitle(frameId) : `${frameTitle(state.pair.left.frame)} ↔ ${frameTitle(state.pair.right.frame)}`)) : frameTitle(frameId);
  const subtitle = comparison
    ? `${pin ? 'Pinned' : 'Temporary comparison'} · ${state.pair.left.revision} → ${state.pair.right.revision}`
    : !state.single.revision ? 'No revisions yet' : followLatest ? `Live · follows the latest revision (${state.single.revision})` : `Locked to ${state.single.revision}${state.single.revision === frame.latest ? '' : ` · latest is ${frame.latest}`}`;
  const left = comparison ? panel(state.pair.left, 'left') : panel(state.single, '');
  const right = comparison ? panel(state.pair.right, 'right') : '';
  return `<section class="workspace"><header class="workspace-header"><div class="workspace-heading">
    ${navToggle()}
    <button class="quiet back" data-action="back" aria-label="Back to frames on ${escapeHtml(pageTitle)}">${icon('back')}<span>${escapeHtml(pageTitle)}</span></button>
    <div class="heading-label"><h1>${escapeHtml(title)}</h1><p class="comparison-status"><span class="status-text">${escapeHtml(subtitle)}</span>${editTagHtml(frameId)}</p></div>
    ${comparison ? `<button data-action="compare">Edit pair</button><button data-action="pin"${pin ? ' disabled' : ''}>${icon('pin')}${pin ? 'Pinned' : 'Pin comparison'}</button>` : ''}
    ${inspectorToggle()}
    </div>${toolbar()}</header>
    ${state.marking ? `<p class="comment-hint${pickMode ? ' pick-hint' : ''}" id="comment-hint" role="status">${pickMode ? 'Choose an outlined component.' : 'Choose where to place your comment.'}<span>Arrows + Enter · Esc to cancel</span></p>` : ''}
    <div class="screen"><div class="stage${comparison ? ' compare' : ''}" data-flip="${ui.flip}">${left}${right}</div></div></section>`;
}

function renderWorkspace() {
  const template = document.createElement('template');
  template.innerHTML = workspaceMarkup();
  const next = template.content.querySelector('.workspace');
  const current = main.querySelector('.workspace');
  const previousPanels = [...(current?.querySelectorAll('.preview-panel') || [])];
  const nextPanels = [...next.querySelectorAll('.preview-panel')];
  const canReuse = current && previousPanels.length === nextPanels.length &&
    previousPanels.every((panel, index) => {
      const previous = panel.querySelector('iframe')?.dataset.preview;
      const next = nextPanels[index].querySelector('iframe')?.dataset.preview;
      return previous === next;
    });
  clearPickerHover();
  if (!canReuse) {
    main.replaceChildren(next);
    stopMotionLoop();
    return;
  }
  // Background repaints (activity, pins) must not take focus away from the control in use.
  const focused = current.contains(document.activeElement) && document.activeElement.closest('.workspace-header, .panel-head') ? document.activeElement : null;
  const focusKey = focused && ['action', 'side', 'id', 'change'].map((k) => focused.dataset[k] ? `[data-${k}="${CSS.escape(focused.dataset[k])}"]` : '').join('') + (focused.name ? `[name="${CSS.escape(focused.name)}"]` : '');
  current.querySelector('.workspace-header').replaceWith(next.querySelector('.workspace-header'));
  current.querySelector('.comment-hint')?.remove();
  const hint = next.querySelector('.comment-hint');
  if (hint) current.querySelector('.screen').before(hint);
  current.querySelector('.stage').className = next.querySelector('.stage').className;
  current.querySelector('.stage').dataset.flip = ui.flip;
  previousPanels.forEach((panel, index) => {
    const nextPanel = nextPanels[index];
    const label = panel.querySelector('.panel-head');
    if (label) label.replaceWith(nextPanel.querySelector('.panel-head'));
    const viewport = panel.querySelector('.viewport');
    if (!viewport) return;
    for (const item of viewport.querySelectorAll('.marker, .point-layer')) item.remove();
    viewport.append(...nextPanel.querySelectorAll('.marker, .point-layer'));
    updateMarkerVisibility(viewport.querySelector('iframe'));
  });
  if (focusKey) current.querySelector(focusKey)?.focus({preventScroll: true});
}

const resizeObserver = new ResizeObserver(() => scalePreviews());
function scalePreviews() {
  main.querySelectorAll('.thumbnail').forEach((element) => {
    const preview = element.querySelector('iframe');
    if (!preview) return;
    const {width, height} = presets[0];
    preview.style.width = `${width}px`;
    preview.style.height = `${height}px`;
    preview.style.transform = `scale(${element.clientWidth / width})`;
  });
  main.querySelectorAll('.viewport').forEach((element) => {
    const parent = element.parentElement;
    const style = getComputedStyle(parent);
    const available = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const scale = state.zoom === 'fit' ? Math.min(1, Math.max(1, available) / state.width) : Number(state.zoom);
    const preview = element.querySelector('.viewport-content');
    element.style.width = `${state.width * scale}px`;
    element.style.height = `${state.height * scale}px`;
    preview.style.width = `${state.width}px`;
    preview.style.height = `${state.height}px`;
    preview.style.transform = `scale(${scale})`;
  });
}

/* ------------------------------------------------------------ inspector */
function historyHtml(frame, mode) {
  const markers = (revision) => {
    if (mode === 'compare') {
      const out = [];
      if (state.pair.left.frame === frame.id && state.pair.left.revision === revision.id) out.push(`<span class="mk-a">${isBeforeAfter() ? 'Before' : 'Left'}</span>`);
      if (state.pair.right.frame === frame.id && state.pair.right.revision === revision.id) out.push(`<span class="mk-b">${isBeforeAfter() ? 'After' : 'Right'}</span>`);
      return out.join('');
    }
    if (mode === 'frame' && state.single.revision === revision.id) return `<span class="${followLatest ? 'mk-live' : 'mk-b'}">${followLatest ? 'Live' : 'Shown'}</span>`;
    return revision.id === frame.latest ? '<span class="mk-a">Latest</span>' : '';
  };
  const current = (revision) => (mode === 'frame' && state.single.revision === revision.id) ||
    (mode === 'compare' && state.pair.right.frame === frame.id && state.pair.right.revision === revision.id);
  return `<ul class="hist">${[...frame.revisions].reverse().map((revision) => `<li><button class="hrow${current(revision) ? ' is-current' : ''}"
      data-action="history-rev" data-id="${escapeHtml(frame.id)}" data-rev="${escapeHtml(revision.id)}"
      title="${mode === 'compare' ? 'Click to show on the right. Alt-click to show on the left.' : 'Open this exact revision'}">
      <span class="rv">${escapeHtml(revision.id)}</span><span class="lb">${escapeHtml(revision.label || revision.id)}</span>
      <span class="mk">${markers(revision)}</span>
      <span class="by">${escapeHtml([revision.agent, ago(revision.createdAt)].filter(Boolean).join(' · ') || 'Unknown author')}</span></button></li>`).join('')}</ul>`;
}
function referenceSection(frame, revisionId, heading = 'Reference for chat') {
  const revision = revisionById(frame, revisionId);
  const changed = revision?.changedComponents || [];
  const first = componentTarget && frame.id === focusedFrameId() ? {file: componentTarget.file, id: componentTarget.id} : changed[0];
  if (!first) return `<section class="ins-sec"><h2>${heading}</h2><p class="empty-line">${revision ? 'This revision names no changed components. Use Pick component on the open screen to copy any marked component.' : 'No revisions yet.'}</p></section>`;
  const reference = componentReference(frame.id, first.file, first.id);
  return `<section class="ins-sec"><h2>${heading}<button data-action="copy-ref" data-ref="${escapeHtml(reference)}">${icon('copy')}Copy</button></h2>
    <div class="refbox"><code>${referenceHtml(reference)}</code></div>
    ${changed.length > 1 || (changed.length && first !== changed[0]) ? `<ul class="comp-list">${changed.map((c) => `<li><button class="row" data-action="copy-ref" data-ref="${escapeHtml(componentReference(frame.id, c.file, c.id))}" title="Copy ${escapeHtml(componentReference(frame.id, c.file, c.id))}">${icon('component')}<code>${escapeHtml((c.file && c.file !== 'index.html' ? c.file : '') + '#' + c.id)}</code></button></li>`).join('')}</ul>` : ''}</section>`;
}
function frameNotesSection(frame) {
  const notes = commentsFor(frame.id);
  return `<section class="ins-sec"><h2>Comments <span class="hint">${notes.length || ''}</span></h2>${notes.length ? `<ul class="mini-list">${notes.slice(-6).reverse().map((comment) => `<li><button class="row" data-action="open-comment" data-id="${escapeHtml(comment.id)}">
    <span class="tag-notes">${escapeHtml(comment.revision)}</span><span class="lbl">${escapeHtml(comment.text.length > 90 ? comment.text.slice(0, 89) + '…' : comment.text)}<small>${escapeHtml([comment.author || 'Reviewer', (comment.replies || []).length ? comment.replies.length + ' repl' + (comment.replies.length === 1 ? 'y' : 'ies') : ''].filter(Boolean).join(' · '))}</small></span></button></li>`).join('')}</ul>` : '<p class="empty-line">No comments on this screen yet. Use Feedback to place one.</p>'}</section>`;
}
function pinsFor(frame) { return state.pins.filter((pin) => pin.left.frame === frame.id || pin.right.frame === frame.id); }
function insHead(kicker, title, meta, actions = '') {
  return `<button class="sheet-grab" data-action="sheet" aria-label="${ui.sheetFull ? 'Collapse details' : 'Expand details'}"><span></span></button>
    <div class="ins-head"><div class="ins-kicker">${kicker}</div><div class="ins-title">${escapeHtml(title)}</div>
    <div class="ins-meta">${meta}</div>${actions ? `<div class="ins-actions">${actions}</div>` : ''}</div>`;
}
function renderInspector() {
  if (!state.doc) return;
  const scroll = inspector.querySelector('.insp-body')?.scrollTop || 0;
  const active = document.activeElement;
  const focusedThread = inspector.contains(active) ? active.closest('.thread') : null;
  let html = '';
  if (state.view === 'overview') {
    const frame = spatial.active ? spatial.selected : null;
    if (frame) html = selectedFrameInspector(frame);
    else html = pageInspector();
  } else html = screenInspector();
  inspector.innerHTML = `<div class="insp-body">${html}</div>`;
  inspector.querySelector('.insp-body').scrollTop = scroll;
  syncShell();
  if (focusedThread) {
    const thread = inspector.querySelector(`[data-comment="${CSS.escape(focusedThread.dataset.comment)}"]`);
    const control = active.dataset.action && thread?.querySelector(`[data-action="${CSS.escape(active.dataset.action)}"]`);
    (control || thread || inspector.querySelector('#comments'))?.focus({preventScroll: true});
  }
}
function pageInspector() {
  const frames = state.scope === 'all' ? state.doc.frames : framesIn(state.scope === 'scratch' ? null : state.page);
  const ids = new Set(frames.map((f) => f.id));
  const revisions = frames.reduce((n, f) => n + f.revisions.length, 0);
  const comments = state.doc.comments.filter((c) => ids.has(c.frame)).length;
  const recent = recentRevisions(5);
  const kicker = state.scope === 'scratch' ? `${icon('scratch')} Scratchpads` : state.scope === 'all' ? `${icon('all')} Document` : `${icon('page')} Page`;
  return insHead(kicker, overviewTitle(), frames.length ? 'Nothing selected. Click a screen, or use the sidebar.' : 'No screens here yet.') +
    `<section class="ins-sec"><div class="stats"><div class="stat"><b>${frames.length}</b><span>Screens</span></div><div class="stat"><b>${revisions}</b><span>Revisions</span></div><div class="stat"><b>${comments}</b><span>Comments</span></div></div></section>
    ${frames.length ? `<section class="ins-sec"><h2>On this ${state.scope === 'all' ? 'document' : 'page'}</h2><ul class="mini-list">${frames.map((f) => `<li><button class="row" data-action="locate-frame" data-id="${escapeHtml(f.id)}">${icon('screen')}<span class="lbl">${escapeHtml(f.title)}</span><span class="rev">${escapeHtml(f.latest || '—')}</span></button></li>`).join('')}</ul></section>` : ''}
    ${recent.length ? `<section class="ins-sec"><h2>Recent changes</h2><ul class="mini-list">${recent.map(({frame, revision}) => `<li><button class="row" data-action="${previousRevision(frame, revision.id) ? 'review-revision' : 'history-rev'}" data-id="${escapeHtml(frame.id)}" data-rev="${escapeHtml(revision.id)}">${icon(previousRevision(frame, revision.id) ? 'compare' : 'screen')}<span class="lbl"><b>${escapeHtml(frame.title)}</b> <span class="rev">${escapeHtml(revision.id)}</span><small>${escapeHtml([revision.agent, revision.label, ago(revision.createdAt)].filter(Boolean).join(' · '))}</small></span></button></li>`).join('')}</ul></section>` : ''}
    ${state.pins.length ? `<section class="ins-sec"><h2>Pinned comparisons</h2><ul class="mini-list">${state.pins.map((pin) => `<li><button class="row" data-action="open-pinned" data-id="${escapeHtml(pin.id)}">${icon('pin')}<span class="lbl">${escapeHtml(pin.title || frameTitle(pin.right.frame))} <span class="rev">${escapeHtml(pin.left.revision)} ↔ ${escapeHtml(pin.right.revision)}</span></span></button></li>`).join('')}</ul></section>` : ''}
    ${phone() ? '' : `<section class="ins-sec"><div class="kbd-row"><span><kbd>⌘K</kbd> go to</span><span><kbd>↵</kbd> open</span><span><kbd>⇧1</kbd> fit</span><span><kbd>⇧2</kbd> zoom to screen</span><span><kbd>⌘C</kbd><kbd>⌘X</kbd><kbd>⌘V</kbd> screens</span><span><kbd>⌥</kbd>+arrows move</span></div></section>`}`;
}
function selectedFrameInspector(frame) {
  const latest = revisionById(frame, frame.latest);
  const prior = latest && previousRevision(frame, latest.id);
  const page = effectivePage(frame);
  const pageTitle = page == null ? 'Scratch' : state.doc.pages.find((p) => p.id === page)?.title || '';
  const live = agentActivity.filter((a) => a.frame === frame.id);
  const actions = phone() ? '' : (prior
    ? `<button class="primary" data-action="compare-latest" data-id="${escapeHtml(frame.id)}">${icon('compare')}Compare ${escapeHtml(prior.id)} → ${escapeHtml(latest.id)}</button><button data-action="open-frame" data-id="${escapeHtml(frame.id)}">${icon('open')}Open</button>`
    : `<button class="primary" data-action="open-frame" data-id="${escapeHtml(frame.id)}">${icon('open')}Open screen</button>`);
  const pins = pinsFor(frame);
  return insHead(`${icon(page == null ? 'scratch' : 'page')} ${escapeHtml(pageTitle)}`, frame.title,
      latest ? escapeHtml([latest.id, latest.agent, ago(latest.createdAt)].filter(Boolean).join(' · ')) : 'No revisions yet', actions) +
    (live.length ? `<section class="ins-sec"><h2>Editing now</h2>${live.map((a) => `<div class="act-line is-live">${icon('edit')}<span><b>${escapeHtml(a.agent || 'Agent')}</b> ${escapeHtml(a.label || 'editing')}</span></div>`).join('')}</section>` : '') +
    (latest ? `<section class="ins-sec"><h2>What changed in ${escapeHtml(latest.id)}</h2><div class="change-card"><div class="what">${escapeHtml(latest.label || latest.id)}</div>
      <div class="pair">${prior ? `<span class="revchip">${escapeHtml(prior.id)}</span>→` : ''}<span class="revchip is-b">${escapeHtml(latest.id)}</span>
      <span>${escapeHtml((latest.changedComponents || []).map((c) => '#' + c.id).join(', ') || (latest.changedFiles || []).join(', '))}</span></div>
      ${phone() && prior ? `<button class="primary" data-action="compare-latest" data-id="${escapeHtml(frame.id)}">${icon('compare')}Compare ${escapeHtml(prior.id)} → ${escapeHtml(latest.id)}</button>` : ''}
      ${pins.map((pin) => `<button data-action="open-pinned" data-id="${escapeHtml(pin.id)}" aria-pressed="true">${icon('pin')}Pinned: ${escapeHtml(pin.left.revision)} ↔ ${escapeHtml(pin.right.revision)}</button>`).join('')}</div></section>` : '') +
    (latest ? referenceSection(frame, latest.id) : '') +
    (frame.revisions.length ? `<section class="ins-sec"><h2>History <span class="hint">${frame.revisions.length} revision${frame.revisions.length === 1 ? '' : 's'}</span></h2>${historyHtml(frame, 'overview')}</section>` : '') +
    frameNotesSection(frame);
}
function screenInspector() {
  const comparison = state.view === 'compare';
  const ref = comparison ? state.pair.right : state.single;
  const frame = frameById(ref.frame);
  const revision = revisionById(frame, ref.revision);
  const kicker = comparison ? `${icon('lock')} Locked to ${escapeHtml(state.pair.left.revision)} → ${escapeHtml(state.pair.right.revision)}` :
    followLatest ? `${icon('live')} Live · follows the latest revision` : `${icon('lock')} Locked to ${escapeHtml(ref.revision || '—')}`;
  const meta = revision ? escapeHtml([revision.id, revision.agent, ago(revision.createdAt), (revision.changedComponents || []).length ? 'changed ' + revision.changedComponents.map((c) => '#' + c.id).join(', ') : ''].filter(Boolean).join(' · ')) : 'No revisions yet';
  const marking = state.marking && !pickMode;
  // Desktop keeps its single emphasized Add comment in the toolbar; the phone sheet carries it instead.
  const commentAction = revision && phone() ? `<button class="${marking ? '' : 'primary'}" data-action="ins-mark" aria-pressed="${marking}">${icon('point')}${marking ? 'Cancel placement' : 'Add comment'}</button>` : '';
  const actions = commentAction ? commentAction + `
    ${comparison && phone() ? `<button data-action="compare">Edit pair</button>` : ''}
    ${comparison && phone() ? `<button data-action="ins-pin"${state.pins.some((p) => p.id === state.pinId) ? ' disabled' : ''}>${icon('pin')}${state.pinId ? 'Pinned' : 'Pin'}</button>` : ''}
    ${!comparison && previousRevision(frame, revision.id) && phone() ? `<button data-action="compare-previous">${icon('compare')}Compare</button>` : ''}` : '';
  const otherFrame = comparison && state.pair.left.frame !== state.pair.right.frame ? frameById(state.pair.left.frame) : null;
  if (state.commentsOpen) {
    const count = activeComments().length;
    const commentActions = `<button class="quiet" data-action="close-comments">${icon('back')}Details</button>` + commentAction;
    return insHead(kicker, 'Comments', count === 1 ? '1 comment' : `${count} comments`, commentActions) + commentInspector();
  }
  return insHead(kicker, revision ? revision.label || revision.id : frame.title, meta, actions) +
    (revision ? referenceSection(frame, revision.id) : '') +
    `<section class="ins-sec"><h2>History <span class="hint">${comparison ? 'click: right · ⌥-click: left' : 'click to lock'}</span></h2>${historyHtml(frame, comparison ? 'compare' : 'frame')}</section>` +
    (otherFrame ? `<section class="ins-sec"><h2>${escapeHtml(otherFrame.title)}</h2>${historyHtml(otherFrame, 'compare')}</section>` : '') +
    (pinsFor(frame).length ? `<section class="ins-sec"><h2>Pinned comparisons</h2><ul class="mini-list">${pinsFor(frame).map((pin) => `<li><button class="row" data-action="open-pinned" data-id="${escapeHtml(pin.id)}" ${pin.id === state.pinId ? 'aria-current="true"' : ''}>${icon('pin')}<span class="lbl">${escapeHtml(pin.left.revision)} ↔ ${escapeHtml(pin.right.revision)} <span class="rev">${pin.width || 1280}×${pin.height || 800}</span></span></button></li>`).join('')}</ul></section>` : '');
}

/* ------------------------------------------------------------ shell (sidebar drawer, phone sheet) */
let peekObserved = null;
const peekObserver = new ResizeObserver(() => { if (app.classList.contains('has-sheet')) setPeek(inspector.querySelector('.ins-head')); });
function setPeek(head) {
  const peek = Math.min(Math.round(innerHeight * 0.6), (head?.offsetHeight || 96) + 26);
  if (app.style.getPropertyValue('--sheet-peek') === peek + 'px') return;
  app.style.setProperty('--sheet-peek', peek + 'px');
  requestAnimationFrame(() => { if (spatial.active) spatial.schedule(); scalePreviews(); });
}
function syncShell() {
  const hasSheet = phone() && Boolean(state.view !== 'overview' || (spatial.active && spatial.selected));
  app.classList.toggle('has-sheet', hasSheet);
  if (!hasSheet && ui.sheetFull) ui.sheetFull = false;
  app.classList.toggle('sheet-full', hasSheet && ui.sheetFull);
  main.querySelector('[data-action="comments"]')?.setAttribute('aria-pressed', commentsVisible());
  if (hasSheet) {
    const head = inspector.querySelector('.ins-head');
    // The peek always shows the whole head, including its actions, even when it reflows later.
    if (head && peekObserved !== head) { peekObserver.disconnect(); peekObserver.observe(head); peekObserved = head; }
    setPeek(head);
  } else if (app.style.getPropertyValue('--sheet-peek')) {
    peekObserver.disconnect(); peekObserved = null;
    app.style.removeProperty('--sheet-peek');
    requestAnimationFrame(() => { if (spatial.active) spatial.schedule(); });
  }
  const navOpen = app.classList.contains('nav-open');
  scrim.hidden = !navOpen;
}
function setNav(open) {
  app.classList.toggle('nav-open', open);
  syncShell();
  if (open) rail.querySelector('.tree-row[aria-current], .tree-row')?.focus({preventScroll: true});
}
function afterLayout() { setTimeout(() => { if (spatial.active) spatial.schedule(); scalePreviews(); }, 30); }

function render(focusMain = false) {
  if (!state.view || !state.doc) return;
  for (const frame of [focusedFrameId()].filter(Boolean)) {
    const page = effectivePage(frameById(frame) || {});
    ui.expanded.add(page == null ? 'scratch' : 'page:' + page);
  }
  if (state.scope === 'page') ui.expanded.add('page:' + state.page);
  if (state.scope === 'scratch') ui.expanded.add('scratch');
  renderRail();
  resizeObserver.disconnect();
  if (state.view === 'overview') renderOverview();
  else { spatial.unmount(); renderWorkspace(); }
  renderInspector();
  syncBadges();
  main.querySelectorAll('.thumbnail, .preview-scroll').forEach((element) => resizeObserver.observe(element));
  main.querySelectorAll('.viewport iframe').forEach(frame => {
    updateMarkerVisibility(frame);
    focusLinkedComponent(frame);
  });
  scalePreviews();
  if (focusMain) main.focus();
}

function visiblePointLayer() {
  return [...main.querySelectorAll('.point-layer')].find(element => element.getClientRects().length);
}
function resetInteraction() {
  stopMotionLoop();
  showPreviewSettings(false);
  componentTarget=null;
  pickMode = false;pickRequest=null;
  state.marking = false;
  state.draft = null;
  state.commentsOpen = false;
  state.selectedComment = null;
  ui.sheetFull = false;
}
function openOverview(scope = state.scope, page = state.page) {
  state.view = 'overview';
  state.scope = scope;
  state.page = page;
  state.pinId = null;
  resetInteraction();
  render(true);
  recordRoute();
}
function openFrame(id, options = {}) {
  const frame = frameById(id);
  if (!frame) return;
  const page = effectivePage(frame);
  state.scope = page == null ? 'scratch' : 'page';
  state.page = page;
  state.view = 'frame';
  applySingleViewport();
  state.pinId = null;
  const exact = options.revision && revisionById(frame, options.revision);
  followLatest = !exact && !options.mark;
  state.single = exact ? {frame: id, revision: exact.id} : latestRef(frame) || {frame: id, revision: ''};
  resetInteraction();
  if (options.mark && state.single.revision) state.marking = true;
  render(true);
  recordRoute();
  if (state.marking) visiblePointLayer()?.focus({preventScroll: true});
}
function openComparison(left, right, pin = null) {
  const frame = frameById(right.frame);
  const page = frame ? effectivePage(frame) : state.page;
  state.scope = page == null ? 'scratch' : 'page';
  state.page = page;
  state.view = 'compare';
  state.pair = {left, right};
  state.pinId = pin?.id ?? null;
  ui.flip = 'right';
  if (pin) {
    state.width = Number(pin.width) || presets[0].width;
    state.height = Number(pin.height) || presets[0].height;
  }
  resetInteraction();
  render(true);
  recordRoute();
}
function compareLatest(id) {
  const frame = frameById(id);
  const latest = frame && revisionById(frame, frame.latest);
  const prior = latest && previousRevision(frame, latest.id);
  if (!prior) { openFrame(id); return; }
  applySingleViewport(state.view === 'overview' ? undefined : state.width, state.view === 'overview' ? undefined : state.height);
  openComparison({frame: id, revision: prior.id}, {frame: id, revision: latest.id});
}
function backToCanvas() {
  const id = focusedFrameId();
  const frame = id && frameById(id);
  const page = frame ? effectivePage(frame) : state.page;
  const scope = frame ? (page == null ? 'scratch' : 'page') : state.scope;
  const known = spatial.cameras.has(scope === 'scratch' ? null : page);
  openOverview(scope, page);
  if (!frame || !spatial.active) return;
  if (!known) spatial.locate(frame.id);
  else { spatial.camera.selected = frame.id; spatial.draw(); }
  main.querySelector('.board-field')?.focus({preventScroll: true});
}

function reportFormError(message) {
  dialog.querySelector('.form-error').hidden = false;
  dialog.querySelector('.form-error').textContent = message;
}
function dialogFooter(submitLabel, danger = false) {
  return `<p class="form-error" role="alert" hidden></p><div class="dialog-actions">
    <button type="button" data-action="close-dialog">Cancel</button><button class="${danger ? 'danger' : 'primary'}" type="submit">${submitLabel}</button></div>`;
}
function compareDialog() {
  stopMotionLoop();
  const frames = state.doc.frames.filter((frame) => frame.revisions.length);
  if (!frames.length) return;
  dialog.classList.remove('palette');
  const defaults = state.view === 'compare' ? state.pair : {};
  const selected = state.view === 'overview' && spatial.active ? spatial.selected : null;
  const left = defaults.left || (state.view === 'frame' && state.single.revision ? state.single : (selected?.latest ? latestRef(selected) : latestRef(frames[0])));
  const leftFrame = frameById(left.frame);
  const prior = leftFrame.revisions.filter((revision) => revision.id !== left.revision).at(-1);
  const nextFrame = frames.find((frame) => frame.id !== left.frame);
  const right = defaults.right || (prior ? {frame: left.frame, revision: prior.id} : nextFrame ? latestRef(nextFrame) : left);
  const field = (side, ref) => {
    const frameOptions = frames.map((frame) => `<option value="${escapeHtml(frame.id)}"${selection(ref.frame === frame.id)}>${escapeHtml(frame.title)}</option>`).join('');
    return `<div><label>${side} frame <select name="${side.toLowerCase()}-frame" data-change="compare-frame" data-side="${side.toLowerCase()}">${frameOptions}</select></label>
      <label>${side} revision <select name="${side.toLowerCase()}-revision">${revisionOptions(ref)}</select></label></div>`;
  };
  dialog.innerHTML = `<form data-form="compare"><h2 id="dialog-heading">Compare revisions</h2>
    <div class="dialog-fields">${field('Left', left)}${field('Right', right)}</div>${dialogFooter('Open comparison')}</form>`;
  dialog.showModal();
}
function revisionOptions(ref) {
  return frameById(ref.frame).revisions.map((revision) =>
    `<option value="${escapeHtml(revision.id)}"${selection(ref.revision === revision.id)}>${escapeHtml(describeRevision(revision))}</option>`).join('');
}
function clearPickerHover() {
  if (!pickerHover) return;
  pickerHover.layer.querySelector('.pick-outline').hidden = true;
  pickerHover = null;
}
function queuePickerHover(layer, clientX, clientY) {
  if (!pickMode || !layer?.isConnected) return;
  if (pickerHover?.layer !== layer) {
    clearPickerHover();
    pickerHover = {layer};
  }
  Object.assign(pickerHover, {clientX, clientY});
  if (pickerFrame) return;
  pickerFrame = requestAnimationFrame(() => {
    pickerFrame = 0;
    if (!pickMode || !pickerHover?.layer.isConnected) return;
    const {layer, clientX, clientY} = pickerHover;
    const rect = layer.getBoundingClientRect();
    if (!rect.width || !rect.height) { clearPickerHover(); return; }
    const x = clientX == null ? Number(layer.dataset.x ?? 50) / 100 : (clientX - rect.left) / rect.width;
    const y = clientY == null ? Number(layer.dataset.y ?? 50) / 100 : (clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) { clearPickerHover(); return; }
    const source = layer.parentElement.querySelector('iframe')?.contentWindow;
    if (!source) return;
    const id = String(++pickerSequence);
    Object.assign(pickerHover, {id, source});
    source.postMessage({type: 'workbench-hover', requestId: id, x, y}, '*');
  });
}
function onPickerHover(event) {
  const hover = pickerHover;
  const {requestId, componentId, bounds} = event.data;
  if (!pickMode || !hover?.layer.isConnected || hover.source !== event.source || hover.id !== requestId) return;
  const outline = hover.layer.querySelector('.pick-outline');
  if (typeof componentId !== 'string' || !componentId || !Array.isArray(bounds) || bounds.length !== 4 ||
      bounds.some(value => !Number.isFinite(value) || value < 0 || value > 1)) {
    outline.hidden = true;
    return;
  }
  const [left, top, width, height] = bounds;
  Object.assign(outline.style, {left: `${left * 100}%`, top: `${top * 100}%`,
    width: `${Math.min(1 - left, width) * 100}%`, height: `${Math.min(1 - top, height) * 100}%`});
  outline.dataset.labelOutside = String(top * hover.layer.clientHeight >= 18);
  outline.firstElementChild.textContent = componentId.slice(0, 100);
  outline.hidden = false;
}
main.addEventListener('pointermove', event => {
  const layer = event.target.closest('.point-layer.picking');
  if (!layer || event.pointerType === 'touch') return;
  layer.removeAttribute('data-keyboard');
  queuePickerHover(layer, event.clientX, event.clientY);
});
main.addEventListener('pointerout', event => {
  const layer = event.target.closest('.point-layer.picking');
  if (layer === pickerHover?.layer && !layer.contains(event.relatedTarget)) clearPickerHover();
});
main.addEventListener('scroll', () => {
  if (pickerHover) queuePickerHover(pickerHover.layer, pickerHover.clientX, pickerHover.clientY);
}, {capture: true, passive: true});

function commentDialog(button, event) {
  const side = button.dataset.side;
  const ref = side ? state.pair[side] : state.single;
  const bounds = button.parentElement.getBoundingClientRect();
  const range = (value) => Math.max(0, Math.min(1, value));
  const x = event.detail ? range((event.clientX - bounds.left) / bounds.width) : Number(button.dataset.x ?? 50) / 100;
  const y = event.detail ? range((event.clientY - bounds.top) / bounds.height) : Number(button.dataset.y ?? 50) / 100;
  if (pickMode) {
    const frame = button.parentElement.querySelector('iframe');
    let file = 'index.html';
    const location = annotationLocation({state:frame.dataset.location});
    const pathname = new URL(location?.path || frame.src,window.location.origin).pathname;
    try {
      const path = pathname.split('/').slice(4).map(decodeURIComponent).join('/');
      if(validDesignPath(path))file=path;
    } catch { /* The source used a URL outside the revision. */ }
    pickRequest={id:makeId(),source:frame.contentWindow,frame:ref.frame,file};
    const id=pickRequest.id;
    pickRequest.source.postMessage({type:'workbench-hit',requestId:id,x,y},'*');
    setTimeout(()=>{if(pickRequest?.id===id){pickRequest=null;announce('The preview did not return a component. Try another point.');}},1500);
    return;
  }
  dialog.classList.remove('palette');
  state.draft = {...ref, x, y, side, viewport: {width: state.width, height: state.height}};
  const preview = button.parentElement.querySelector('iframe');
  const previewLocation = preview.dataset.location;
  if (previewLocation) state.draft.state = previewLocation;
  button.insertAdjacentHTML('beforebegin', markerAt(state.draft));
  dialog.innerHTML = `<form data-form="comment"><h2 id="dialog-heading">Add a comment</h2>
    <p>${escapeHtml(frameTitle(ref.frame))} · ${escapeHtml(revisionTitle(ref))} · ${state.width} × ${state.height}</p>
    <label>Comment <textarea name="text" required autofocus placeholder="What should change here?"></textarea></label>${dialogFooter('Post comment')}</form>`;
  dialog.showModal();
  hitRequest = {id: makeId(), source: preview.contentWindow};
  hitRequest.source.postMessage({type: 'workbench-hit', requestId: hitRequest.id, x, y}, '*');
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function matchingPin() {
  return state.pins.find((pin) => ['left', 'right'].every((side) =>
    pin[side].frame === state.pair[side].frame && pin[side].revision === state.pair[side].revision) &&
    Number(pin.width) === state.width && Number(pin.height) === state.height);
}
async function savePin(button) {
  const existing = matchingPin();
  if (existing) {
    openComparison(existing.left, existing.right, existing);
    announce('Opened the matching pinned comparison.');
    return;
  }
  const id = makeId();
  const payload = {id, ...state.pair, width: state.width, height: state.height};
  button.disabled = true;
  button.textContent = 'Pinning…';
  try {
    await request('/api/pin', payload);
    writeVersion++;
    const saved = await request('/api/pins').then(readPins).catch(() => [...state.pins, payload]);
    state.pins = saved;
    if (state.view === 'compare' && state.pair.left === payload.left && state.pair.right === payload.right &&
      state.width === payload.width && state.height === payload.height) {
      state.pinId = id;
    }
    render();
    recordRoute(true);
    announce('Comparison pinned. It stays in the sidebar.');
  } catch (error) {
    button.disabled = false;
    button.innerHTML = `${icon('pin')}Pin comparison`;
    announce(error.message);
  }
}

function commentsVisible() {
  return state.commentsOpen && (phone() ? ui.sheetFull : !app.classList.contains('no-insp'));
}
function showComments(id) {
  const notes = activeComments();
  const note = notes.find((comment) => comment.id === id) || (notes.length === 1 ? notes[0] : null);
  stopMotionLoop();
  state.marking = false;
  pickMode = false;
  pickRequest = null;
  state.selectedComment = note?.id ?? null;
  state.commentsOpen = true;
  if (phone()) {
    ui.sheetFull = true;
    const side = note && commentSide(note);
    if (side) ui.flip = side;
  } else app.classList.remove('no-insp');
  render();
  const body = inspector.querySelector('.insp-body');
  const target = note ? inspector.querySelector(`[data-comment="${CSS.escape(note.id)}"]`) : inspector.querySelector('#comments');
  if (!note || !target) body.scrollTop = 0;
  else {
    const view = body.getBoundingClientRect();
    const row = target.getBoundingClientRect();
    if (row.top < view.top || row.bottom > view.bottom) {
      body.scrollTop += Math.min(row.top - view.top - 10, row.bottom - view.bottom + 10);
    }
  }
  target?.focus({preventScroll: true});
}
function closeComments() {
  state.commentsOpen = false;
  state.selectedComment = null;
  render();
  inspector.querySelector('.insp-body').scrollTop = 0;
  main.querySelector('[data-action="comments"]')?.focus({preventScroll: true});
}

function commentChangeDialog(id, remove) {
  if (dialog.open) return;
  const comment = activeComments().find(item => item.id === id);
  if (!comment) return;
  stopMotionLoop();
  dialog.classList.remove('palette');
  dialog.dataset.returnAction = remove ? 'delete-comment' : 'edit-comment';
  dialog.dataset.returnComment = comment.id;
  const hasReplies = comment.replies?.length;
  dialog.innerHTML = `<form data-form="${remove ? 'delete-comment' : 'edit-comment'}" data-id="${escapeHtml(comment.id)}" data-version="${comment.version ?? 0}">
    <h2 id="dialog-heading">${remove ? 'Delete this comment?' : 'Edit comment'}</h2>
    ${remove
      ? `<p>${hasReplies ? 'The pin, comment and replies will be removed from the review.' : 'The pin and comment will be removed from the review.'}</p>`
      : `<label>Comment <textarea name="text" maxlength="10000" required autofocus>${escapeHtml(comment.text)}</textarea></label>`}
    ${dialogFooter(remove ? 'Delete comment' : 'Save changes', remove)}</form>`;
  dialog.showModal();
  if (remove) dialog.querySelector('[data-action="close-dialog"]').focus();
}

async function submitCommentChange(form, data) {
  const id = form.dataset.id;
  const remove = form.dataset.form === 'delete-comment';
  const text = remove ? '' : data.get('text').trim();
  if (!remove && !text) {
    reportFormError('Enter a comment.');
    form.elements.text.focus();
    return;
  }
  const index = activeComments().findIndex(comment => comment.id === id);
  const controls = form.querySelectorAll('button, textarea');
  for (const control of controls) control.disabled = true;
  dialog.dataset.pending = 'true';
  try {
    const result = await request(`/api/${form.dataset.form}`, {
      comment: id,
      version: Number(form.dataset.version),
      ...(remove ? {} : {text}),
    });
    writeVersion++;
    if (remove) state.doc.comments = state.doc.comments.filter(comment => comment.id !== id);
    else state.doc.comments = state.doc.comments.map(comment => comment.id === id ? result : comment);
    const remaining = activeComments();
    delete dialog.dataset.returnAction;
    delete dialog.dataset.returnComment;
    dialog.close();
    showComments(remove ? remaining[Math.min(index, remaining.length - 1)]?.id : id);
    announce(remove ? 'Comment deleted.' : 'Changes saved.');
  } catch (error) {
    refreshQueued = true;
    reportFormError(error.message);
  } finally {
    delete dialog.dataset.pending;
    for (const control of controls) control.disabled = false;
  }
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const field = document.createElement('textarea');
    field.value = text; field.setAttribute('readonly', ''); field.style.cssText = 'position:fixed;opacity:0;left:-9999px';
    document.body.append(field); field.select();
    const ok = document.execCommand('copy'); field.remove(); return ok;
  } catch { return false; }
}

/* ------------------------------------------------------------ palette */
let paletteItems = [];
let paletteIndex = 0;
let paletteReturn = null;
function openPalette() {
  stopMotionLoop();
  if (dialog.open) return;
  paletteReturn = document.activeElement;
  dialog.classList.add('palette');
  dialog.innerHTML = `<h2 id="dialog-heading" class="sr-only">Go to screen</h2><div class="pal-field">${icon('search')}<input id="palette-input" aria-label="Go to a screen, page or pinned comparison" placeholder="Go to screen, page or pinned comparison" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="palette-list"><kbd>esc</kbd></div>
    <ul class="pal-list" id="palette-list" role="listbox"></ul>`;
  dialog.showModal();
  const input = dialog.querySelector('#palette-input');
  input.addEventListener('input', filterPalette);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      paletteIndex = Math.max(0, Math.min(paletteItems.length - 1, paletteIndex + (event.key === 'ArrowDown' ? 1 : -1)));
      drawPalette();
    } else if (event.key === 'Enter') {
      // Focus returns to the canvas as the dialog closes; keep this Enter from also opening a screen.
      event.preventDefault();
      event.stopPropagation();
      choosePalette(paletteIndex);
    }
  });
  filterPalette();
  input.focus();
}
function filterPalette() {
  const query = dialog.querySelector('#palette-input')?.value.trim().toLowerCase() || '';
  const pageName = (frame) => effectivePage(frame) == null ? 'Scratch' : state.doc.pages.find((p) => p.id === effectivePage(frame))?.title || '';
  const all = [
    ...state.doc.frames.map((frame) => ({icon: 'screen', label: frame.title, sub: pageName(frame), rev: frame.latest || '', run: () => locateFrame(frame.id)})),
    ...state.doc.pages.map((page) => ({icon: 'page', label: page.title, sub: 'Page', rev: '', run: () => openOverview('page', page.id)})),
    {icon: 'scratch', label: 'Scratch', sub: 'Scratchpads', rev: '', run: () => openOverview('scratch', null)},
    ...state.pins.map((pin) => ({icon: 'pin', label: pin.title || frameTitle(pin.right.frame), sub: 'Pinned comparison', rev: `${pin.left.revision}↔${pin.right.revision}`, run: () => actions['open-pin']({dataset: {id: pin.id}})})),
  ];
  paletteItems = all.filter((item) => !query || `${item.label} ${item.sub}`.toLowerCase().includes(query));
  paletteIndex = 0;
  drawPalette();
}
function drawPalette() {
  const list = dialog.querySelector('#palette-list');
  if (!list) return;
  list.innerHTML = paletteItems.map((item, index) => `<li class="pal-item" role="option" id="pal-${index}" data-index="${index}" aria-selected="${index === paletteIndex}">
    ${icon(item.icon)}<span class="lbl">${escapeHtml(item.label)}<small>${escapeHtml(item.sub)}</small></span><span class="rev">${escapeHtml(item.rev)}</span></li>`).join('') ||
    '<li class="pal-item" aria-disabled="true"><span class="lbl">Nothing matches.</span></li>';
  dialog.querySelector('#palette-input').setAttribute('aria-activedescendant', paletteItems.length ? 'pal-' + paletteIndex : '');
  list.querySelector('[aria-selected="true"]')?.scrollIntoView({block: 'nearest'});
}
function choosePalette(index) {
  const item = paletteItems[index];
  if (!item) return;
  paletteReturn = null; // The destination takes focus instead.
  dialog.close();
  setNav(false);
  item.run();
}
function locateFrame(id) {
  const frame = frameById(id);
  if (!frame) return;
  const page = effectivePage(frame);
  const scope = page == null ? 'scratch' : 'page';
  if (state.view !== 'overview' || state.scope !== scope || state.page !== page) openOverview(scope, page);
  if (spatial.active) {
    spatial.locate(id);
    main.querySelector('.board-field')?.focus({preventScroll: true});
  }
  setNav(false);
}

/* ------------------------------------------------------------ actions */
const actions = {
  replay: (button) => {
    if (replayPreview(button.dataset.side) && motionLoop) scheduleMotionLoop();
  },
  'loop-motion': toggleMotionLoop,
  'preview-options': () => showPreviewSettings(!ui.previewOptions),
  all: () => { setNav(false); openOverview('all'); },
  page: (button) => { setNav(false); openOverview('page', button.dataset.id); },
  scratch: () => { setNav(false); openOverview('scratch', null); },
  back: backToCanvas,
  'open-frame': (button) => openFrame(button.dataset.id),
  'tree-frame': (button) => locateFrame(button.dataset.id),
  'locate-frame': (button) => locateFrame(button.dataset.id),
  'toggle-page': (button) => {
    const key = button.dataset.id;
    ui.expanded.has(key) ? ui.expanded.delete(key) : ui.expanded.add(key);
    renderRail();
  },
  'nav-toggle': () => {
    if (overlayNav()) setNav(!app.classList.contains('nav-open'));
    else { app.classList.toggle('no-nav'); render(); afterLayout(); }
  },
  'close-nav': () => setNav(false),
  'insp-toggle': () => { app.classList.toggle('no-insp'); render(); afterLayout(); },
  sheet: () => { ui.sheetFull = !ui.sheetFull; syncShell(); },
  flip: (button) => { stopMotionLoop(); ui.flip = button.dataset.id === 'left' ? 'left' : 'right'; render(); },
  palette: openPalette,
  compare: compareDialog,
  'compare-latest': (button) => compareLatest(button.dataset.id),
  'compare-previous': () => {
    const frame = frameById(state.single.frame);
    const prior = previousRevision(frame, state.single.revision);
    if (prior) openComparison({frame: frame.id, revision: prior.id}, {...state.single});
  },
  'review-revision': (button) => {
    const frame = frameById(button.dataset.id);
    const prior = frame && previousRevision(frame, button.dataset.rev);
    if (prior) { applySingleViewport(); openComparison({frame: frame.id, revision: prior.id}, {frame: frame.id, revision: button.dataset.rev}); }
  },
  'history-rev': (button, event) => {
    const frame = frameById(button.dataset.id);
    const revision = frame && revisionById(frame, button.dataset.rev);
    if (!revision) return;
    if (state.view === 'compare') {
      const side = event.altKey ? 'left' : 'right';
      const pair = {...state.pair, [side]: {frame: frame.id, revision: revision.id}};
      if (pair.left.frame === pair.right.frame && pair.left.revision === pair.right.revision) { announce('Both sides would show the same revision.'); return; }
      const keep = {width: state.width, height: state.height};
      openComparison(pair.left, pair.right);
      Object.assign(state, keep); scalePreviews(); recordRoute(true);
      return;
    }
    if (state.view === 'frame' && state.single.frame === frame.id) {
      followLatest = false;
      state.single = {frame: frame.id, revision: revision.id};
      resetInteraction(); render(); recordRoute();
      return;
    }
    openFrame(frame.id, {revision: revision.id});
  },
  'open-comment': (button) => {
    const comment = state.doc.comments.find((item) => item.id === button.dataset.id);
    if (!comment || !revisionById(frameById(comment.frame), comment.revision)) return;
    openFrame(comment.frame, {revision: comment.revision});
    if (comment.viewport) setViewport(Number(comment.viewport.width) || state.width, Number(comment.viewport.height) || state.height);
    showComments(comment.id);
  },
  'copy-ref': async (button) => {
    const reference = button.dataset.ref;
    announce(await copyText(reference) ? `Copied ${reference}` : `Select and copy: ${reference}`);
  },
  refresh: () => refreshDocument(true),
  'open-pin': (button) => {
    const pin = state.pins.find((item) => item.id === button.dataset.id);
    if (!pin || !validRef(pin.left) || !validRef(pin.right)) {
      announce('A revision in this comparison is unavailable.');
      return;
    }
    setNav(false);
    openComparison(pin.left, pin.right, pin);
  },
  'open-pinned': (button) => actions['open-pin'](button),
  pin: savePin,
  'ins-pin': () => main.querySelector('[data-action="pin"]')?.click(),
  'pick-component': (_, event) => {
    pickMode = !pickMode;
    state.marking = pickMode;
    pickRequest = null;
    if (pickMode) {
      stopMotionLoop();
      ui.sheetFull = false;
    }
    render();
    const target = pickMode ? visiblePointLayer() : main.querySelector('[data-action="pick-component"]');
    target?.focus({preventScroll: true});
    if (pickMode && !event.detail && target) {
      target.dataset.keyboard = 'true';
      queuePickerHover(target);
    }
  },
  'copy-component': async () => {
    const field=dialog.querySelector('input[readonly]');
    if(!field)return;
    try {
      await navigator.clipboard.writeText(field.dataset.reference || field.value);
      announce('Component ID copied.');dialog.close();
    } catch {field.value=field.dataset.reference || field.value;field.focus();field.select();announce('Component reference selected. Use your copy shortcut.');}
  },
  mark: () => {
    state.marking = pickMode || !state.marking;pickMode=false;pickRequest=null;
    if (state.marking) {
      stopMotionLoop();
      ui.sheetFull = false;
    }
    render();
    const target = state.marking ? visiblePointLayer() : app.querySelector(phone() ? '[data-action="ins-mark"]' : '[data-action="mark"]');
    target?.focus({preventScroll: true});
    if (!state.marking && refreshQueued) refreshDocument();
  },
  'ins-mark': () => actions.mark(),
  'place-point': commentDialog,
  'show-comment': (button) => showComments(button.dataset.id),
  'select-comment': (button) => showComments(button.dataset.id),
  'edit-comment': (button) => commentChangeDialog(button.dataset.id, false),
  'delete-comment': (button) => commentChangeDialog(button.dataset.id, true),
  'close-dialog': () => dialog.close(),
  'close-comments': closeComments,
  comments: () => commentsVisible() ? closeComments() : showComments(state.selectedComment),
  retry: initialize,
};

document.addEventListener('click', (event) => {
  if (ui.previewOptions && !event.target.closest('.viewport-control')) showPreviewSettings(false);
  const target = event.target.closest('[data-action]');
  if (target?.classList.contains('pal-item') || event.target.closest('.pal-item')) return;
  if (!target || !Object.hasOwn(actions, target.dataset.action)) return;
  event.preventDefault();
  actions[target.dataset.action](target, event);
});
dialog.addEventListener('click', (event) => {
  const item = event.target.closest('.pal-item[data-index]');
  if (item) choosePalette(Number(item.dataset.index));
});

document.addEventListener('change', (event) => {
  const control = event.target;
  switch (control.dataset.change) {
    case 'zoom':
      state.zoom = control.value;
      scalePreviews();
      updateViewportSummary();
      return;
    case 'loop-period': {
      const seconds = Number(control.value);
      if (!loopPeriods.includes(seconds)) return;
      loopPeriod = seconds;
      syncLoopControl();
      scheduleMotionLoop();
      return;
    }
    case 'preset': {
      if (control.value === 'custom') {
        showPreviewSettings(true);
        main.querySelector('[name="width"]').focus();
        return;
      }
      const [width, height] = control.value.split('x').map(Number);
      setViewport(width, height);
      return;
    }
    case 'size': {
      const value = clampSize(control.value);
      const width = control.name === 'width' ? value || state.width : state.width;
      const height = control.name === 'height' ? value || state.height : state.height;
      setViewport(width, height);
      return;
    }
    case 'revision':
      followLatest = control.value === 'live';
      state.single = {frame: state.single.frame, revision: followLatest ? frameById(state.single.frame).latest : control.value};
      resetInteraction();recordRoute();
      break;
    case 'compare-frame': {
      const ref = latestRef(frameById(control.value));
      dialog.querySelector(`[name="${control.dataset.side}-revision"]`).innerHTML = revisionOptions(ref);
      return;
    }
    default: return;
  }
  const activeName = control.name;
  const activeChange = control.dataset.change;
  render();
  main.querySelector(activeName ? `[name="${activeName}"]` : `[data-change="${activeChange}"]`)?.focus();
});

function validRef(ref) { return Boolean(ref && revisionById(frameById(ref.frame), ref.revision)); }
function clampSize(raw) {
  const size = Number(raw);
  return Number.isInteger(size) && size > 0 && size <= 4096 ? size : null;
}

function setViewport(width, height) {
  preferredViewport = {width, height};
  const changed = state.width !== width || state.height !== height;
  state.width = width;
  state.height = height;
  const widthField = main.querySelector('[name="width"]');
  if (!widthField) return;
  widthField.value = width;
  main.querySelector('[name="height"]').value = height;
  const preset = presets.some((item) => item.width === width && item.height === height);
  main.querySelector('[data-change="preset"]').value = preset ? `${width}x${height}` : 'custom';
  if (changed && state.pinId) {
    state.pinId = null;
    main.querySelector('.comparison-status .status-text').textContent = `Temporary comparison · ${state.pair.left.revision} → ${state.pair.right.revision}`;
    const pin = main.querySelector('[data-action="pin"]');
    pin.disabled = false;
    pin.className = '';
    pin.innerHTML = `${icon('pin')}Pin comparison`;
    renderRail();
    renderInspector();
  }
  scalePreviews();
  updateViewportSummary();
  main.querySelectorAll('.viewport iframe').forEach(updateMarkerVisibility);
  recordRoute(true);
}

dialog.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  if (form.dataset.form === 'compare') {
    const left = {frame: data.get('left-frame'), revision: data.get('left-revision')};
    const right = {frame: data.get('right-frame'), revision: data.get('right-revision')};
    if (!validRef(left) || !validRef(right)) {
      reportFormError('Select two available revisions.');
      return;
    }
    if (left.frame === right.frame && left.revision === right.revision) {
      reportFormError('Select a different frame or revision for one side.');
      return;
    }
    dialog.close();
    openComparison(left, right);
    return;
  }
  if (form.dataset.form === 'edit-comment' || form.dataset.form === 'delete-comment') {
    await submitCommentChange(form, data);
    return;
  }
  const text = data.get('text').trim();
  if (!text) {
    reportFormError('Enter a comment.');
    form.elements.text.focus();
    return;
  }
  const draft = state.draft;
  const submitButton = form.querySelector('[type="submit"]');
  const cancelButton = form.querySelector('[data-action="close-dialog"]');
  const posting = dialog.querySelector('textarea');
  for (const control of [submitButton, cancelButton, posting]) control.disabled = true;
  dialog.dataset.pending = 'true';
  try {
    const payload = {...draft, text};
    if (!payload.side) delete payload.side;
    const result = await request('/api/annotate', payload);
    writeVersion++;
    const doc = await request('/api/doc').catch(() => null);
    if (doc) state.doc.comments = doc.comments || [];
    else if (result?.comment?.id || result?.id) state.doc.comments.push(result.comment || result);
    state.marking = false;
    followLatest = false; // Keep the comment on the revision the reviewer just marked.
    recordRoute(true);
    dialog.close();
    showComments(result?.comment?.id || result?.id);
    if (refreshQueued) refreshDocument();
    announce('Comment posted.');
  } catch (error) {
    reportFormError(error.message);
  } finally {
    delete dialog.dataset.pending;
    for (const control of [submitButton, cancelButton, posting]) control.disabled = false;
  }
});

dialog.addEventListener('cancel', (event) => {
  if (dialog.dataset.pending) event.preventDefault();
});
dialog.addEventListener('close', () => {
  if (dialog.classList.contains('palette') && paletteReturn?.isConnected) paletteReturn.focus({preventScroll: true});
  paletteReturn = null;
  dialog.classList.remove('palette');
  const {returnAction, returnComment} = dialog.dataset;
  delete dialog.dataset.returnAction;
  delete dialog.dataset.returnComment;
  if (returnAction === 'pick-component') {
    main.querySelector('[data-action="pick-component"]')?.focus({preventScroll: true});
  } else if (returnComment) {
    inspector.querySelector(`[data-comment="${CSS.escape(returnComment)}"] [data-action="${CSS.escape(returnAction)}"]`)?.focus({preventScroll: true});
  }
  if (state.draft) {
    state.draft = null;
    hitRequest = null;
    main.querySelector('.draft')?.remove();
  }
  if (refreshQueued) refreshDocument();
});
document.addEventListener('keydown', (event) => {
  const mod = event.metaKey || event.ctrlKey;
  if (mod && event.key.toLowerCase() === 'k' && state.doc && !dialog.open) { event.preventDefault(); openPalette(); return; }
  if (event.key === 'Escape' && ui.previewOptions && !dialog.open) {
    showPreviewSettings(false);
    main.querySelector('[data-action="preview-options"]')?.focus({preventScroll: true});
    return;
  }
  if (event.key === 'Escape' && app.classList.contains('nav-open') && !dialog.open) { setNav(false); return; }
  if (event.key === 'Escape' && motionLoop && !dialog.open) {
    event.preventDefault();
    stopMotionLoop('Loop stopped.');
    return;
  }
  if (!dialog.open && !state.marking && !event.defaultPrevented && event.key === 'Escape' &&
    state.commentsOpen && (inspector.contains(event.target) || event.target.dataset?.action === 'comments')) {
    event.preventDefault();
    if (phone()) ui.sheetFull = false;
    closeComments();
    return;
  }
  if (!dialog.open && !state.marking && !event.defaultPrevented && event.key === 'Escape' && state.view !== 'overview' &&
    !event.target.matches?.('input,textarea,select')) { backToCanvas(); return; }
  if (dialog.open || !state.marking || event.defaultPrevented) return;
  if (event.key === 'Escape') {
    const action = pickMode ? 'pick-component' : phone() ? 'ins-mark' : 'mark';
    pickMode = false;
    pickRequest = null;
    state.marking = false;
    render();
    app.querySelector(`[data-action="${action}"]`)?.focus({preventScroll: true});
    if (refreshQueued) refreshDocument();
    return;
  }
  if (event.target.dataset.action !== 'place-point') return;
  const movement = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  const direction = movement[event.key];
  if (!direction) return;
  event.preventDefault();
  const distance = event.shiftKey ? 10 : 2;
  const limit = (value) => Math.max(0, Math.min(100, value));
  const point = event.target;
  const x = limit(Number(point.dataset.x ?? 50) + direction[0] * distance);
  const y = limit(Number(point.dataset.y ?? 50) + direction[1] * distance);
  point.dataset.x = x;
  point.dataset.y = y;
  point.style.setProperty('--point-x', `${x}%`);
  point.style.setProperty('--point-y', `${y}%`);
  if (pickMode) {
    point.dataset.keyboard = 'true';
    queuePickerHover(point);
  }
});

window.addEventListener('message', (event) => {
  if (event.origin !== 'null') return;
  if (event.data?.type === 'workbench-hover-result') { onPickerHover(event); return; }
  if (event.data?.type === 'workbench-preview-interaction') {
    if ((motionLoop || ui.previewOptions) &&
      [...main.querySelectorAll('.viewport iframe')].some(iframe => iframe.contentWindow === event.source)) {
      showPreviewSettings(false);
      stopMotionLoop('Loop stopped so you can use the preview.');
    }
    return;
  }
  if (event.data?.type === 'workbench-hit-result') {
    if (pickMode && pickRequest?.source===event.source && event.data.requestId===pickRequest.id) {
      const id=typeof event.data.componentId==='string'?event.data.componentId:'';
      const reference=pickRequest.frame+'/'+pickRequest.file+'#'+id;
      pickRequest=null;pickMode=false;state.marking=false;render();
      dialog.classList.remove('palette');
      dialog.dataset.returnAction = 'pick-component';
      dialog.innerHTML=`<h2 id="dialog-heading">Component ID</h2>${id?'<p>Paste this reference into chat so an agent can find the exact component.</p><label>Stable ID<input readonly value="'+escapeHtml(id)+'" data-reference="'+escapeHtml(reference)+'" title="'+escapeHtml(reference)+'"></label>':'<p>This element has no stable component ID.</p>'}<div class="dialog-actions"><button data-action="close-dialog">Close</button>${id?'<button class="primary" data-action="copy-component">Copy ID</button>':''}</div>`;
      dialog.showModal();
      return;
    }
    if (!state.draft || !dialog.open || !hitRequest || event.source !== hitRequest.source ||
      event.data.requestId !== hitRequest.id) return;
    const info = annotationLocation(state.draft) || {};
    if(typeof event.data.componentId === 'string')info.componentId=event.data.componentId.slice(0,300);
    if (typeof event.data.selector === 'string') info.selector = event.data.selector.slice(0, 512);
    if (typeof event.data.label === 'string') info.label = event.data.label.slice(0, 160);
    state.draft.state = JSON.stringify(info);
    hitRequest = null;
    return;
  }
  if (event.data?.type !== 'workbench-location') return;
  const {path, scrollX, scrollY} = event.data;
  // Shape only here: a well-formed report from a known preview that has left /preview/ must still
  // reach that iframe below and clear its route.
  if (typeof path !== 'string' || path.length > 2048 || !Number.isFinite(scrollX) || !Number.isFinite(scrollY)) return;
  for (const iframe of main.querySelectorAll('.viewport iframe')) {
    if (iframe.contentWindow !== event.source) continue;
    // A preview that leaves its saved revision no longer has a trustworthy location.
    delete iframe.dataset.pendingRoute; // The bridge has spoken; only measured routes count from here.
    const route = routeInBundle(path, iframe.dataset.bundle);
    if (route) iframe.dataset.location = JSON.stringify({path: route, scrollX, scrollY});
    else delete iframe.dataset.location;
    updateMarkerVisibility(iframe);
    if (route) focusLinkedComponent(iframe);
    if (iframe.contentWindow === pickerHover?.source) {
      queuePickerHover(pickerHover.layer, pickerHover.clientX, pickerHover.clientY);
    }
    break;
  }
});

function focusLinkedComponent(frame) {
  if(!componentTarget || componentTarget.focused.has(frame) || !frame.dataset.location)return;
  const location=annotationLocation({state:frame.dataset.location});
  if(!location?.path || new URL(location.path,window.location.origin).pathname!==new URL(frame.src).pathname)return;
  componentTarget.focused.add(frame);
  frame.contentWindow.postMessage({type:'workbench-focus-component',id:componentTarget.id},'*');
}

function annotationLocation(comment) {
  if (!comment.state) return null;
  try {
    const location = typeof comment.state === 'string' ? JSON.parse(comment.state) : comment.state;
    return location && typeof location === 'object' ? location : null;
  } catch { return null; }
}
function updateMarkerVisibility(iframe) {
  const current = iframe.dataset.location;
  const {path, scrollX, scrollY} = current ? JSON.parse(current) : {};
  const panel = iframe.closest('.viewport');
  for (const marker of panel.querySelectorAll('[data-action="show-comment"]')) {
    const comment = state.doc.comments.find((item) => item.id === marker.dataset.id);
    const location = annotationLocation(comment || {});
    const sizeMatches = !comment?.viewport ||
      (Number(comment.viewport.width) === state.width && Number(comment.viewport.height) === state.height);
    // A pin recorded at a route and scroll position shows only once this preview has reported
    // that exact place; until then (fresh replay, or a preview outside its bundle) it stays hidden.
    // Older pins without a route keep the viewport check alone.
    const scoped = Boolean(location?.path);
    marker.hidden = !sizeMatches || (scoped && (!current || location.path !== path ||
      Math.abs(location.scrollX - scrollX) > 3 || Math.abs(location.scrollY - scrollY) > 3));
  }
}

function recordRoute(replace=false) {
  const q=new URLSearchParams();
  if(state.scope==='page')q.set('page',state.page);
  else q.set('scope',state.scope);
  if(state.view==='frame'){
    q.set('left',state.single.frame);
    if(!followLatest)q.set('lr',state.single.revision);
  } else if(state.view==='compare'){
    q.set('left',state.pair.left.frame);q.set('lr',state.pair.left.revision);
    q.set('right',state.pair.right.frame);q.set('rr',state.pair.right.revision);
    if(state.pinId)q.set('pin',state.pinId);
  }
  if(state.view!=='overview'){
    if(componentTarget){q.set('component',componentTarget.id);if(componentTarget.file!=='index.html')q.set('file',componentTarget.file);}
    q.set('w',String(state.width));q.set('h',String(state.height));
  }
  const search='?'+q.toString();
  if(search!==location.search) history[replace?'replaceState':'pushState'](null,'',search);
}
window.addEventListener('popstate',()=>{
  if(!state.doc)return;
  if(dialog.open)dialog.close();
  state.view='overview';state.scope=state.doc.pages.length?'page':'scratch';state.page=state.doc.pages[0]?.id||null;state.pinId=null;
  resetInteraction();applyDeepLink();render(true);
});
function applyDeepLink() {
  const query = new URLSearchParams(location.search);
  if (query.get('scope') === 'all' || query.get('scope') === 'scratch') { state.scope=query.get('scope'); state.page=null; }
  if (query.has('page') && state.doc.pages.some(p=>p.id===query.get('page'))) {
    state.scope='page';state.page=query.get('page');
  }
  if (!query.has('left')) return;
  const frame = frameById(query.get('left'));
  const left = query.get('lr') ? {frame: query.get('left'), revision: query.get('lr')} : frame && latestRef(frame);
  const rightFrame = frameById(query.get('right'));
  const right = query.get('rr') ? {frame: query.get('right'), revision: query.get('rr')} : rightFrame && latestRef(rightFrame);
  if (!validRef(left) || (query.has('right') && !validRef(right))) {
    announce('A revision in this link is unavailable.');
    return;
  }
  const componentId=query.get('component');
  const file=query.get('file') || 'index.html';
  if(componentId && componentId.length<=300 && validDesignPath(file))componentTarget={id:componentId,file,focused:new WeakSet()};
  const width = clampSize(query.get('w')), height = clampSize(query.get('h'));
  if (!right) applySingleViewport(width,height);
  // A focused link still belongs to its canvas: Back returns to that screen's page.
  const homeFrame = right ? rightFrame : frame;
  const homePage = effectivePage(homeFrame);
  state.scope = homePage ? 'page' : 'scratch';
  state.page = homePage;
  if (right) {
    state.width=width || state.width;
    state.height=height || state.height;
    state.view = 'compare';
    state.pair = {left, right};
    state.pinId=state.pins.find(p=>p.id===query.get('pin'))?.id||null;
  } else {
    state.view = 'frame';
    state.single = left;
    followLatest = !query.has('lr');
  }
}

async function initialize() {
  main.setAttribute('aria-busy', 'true');
  main.innerHTML = '<div class="empty"><p>Loading design workbench…</p></div>';
  const [documentResult, pinsResult] = await Promise.allSettled([request('/api/doc'), request('/api/pins')]);
  main.setAttribute('aria-busy', 'false');
  if (documentResult.status === 'rejected' || !documentResult.value) {
    const message = documentResult.reason?.message || 'The document could not be loaded.';
    main.innerHTML = `<div class="empty"><h2>Couldn’t load the document</h2><p>${escapeHtml(message)}</p><button data-action="retry">Retry</button></div>`;
    return;
  }
  state.doc = documentResult.value;
  state.doc.pages ||= [];
  state.doc.frames ||= [];
  state.doc.comments ||= [];
  state.pinsError = pinsResult.status === 'rejected' ? pinsResult.reason.message : '';
  state.pins = pinsResult.status === 'fulfilled' ? readPins(pinsResult.value) : [];
  document.title = state.doc.title ? `${state.doc.title} · Design Workbench` : 'Design Workbench';
  try {
    const live = await request('/api/live');
    boardPlacements = live.board || [];agentActivity = live.activity || [];
    if(live.doc)state.doc=live.doc;
  } catch { /* The manual refresh remains available if a transient request fails. */ }
  if (state.doc.pages.length) {state.scope='page';state.page=state.doc.pages[0].id;}
  else {state.scope='scratch';state.page=null;}
  applyDeepLink();
  render();
}

function syncBadges() {
  if(state.view==='overview' && state.scope==='all'){
    main.querySelectorAll('.thumbnail[data-frame]').forEach(n=>showActivity(n,n.dataset.frame));
  }
  if (state.view !== 'overview') {
    const refs = activeRefs();
    main.querySelectorAll('.preview-panel').forEach((panel,index) => {
      const view = panel.querySelector('.viewport');
      if (view && refs[index].revision === frameById(refs[index].frame)?.latest && state.view === 'frame' && followLatest) showActivity(view,refs[index].frame);
      else view?.querySelector('.agent-activity')?.remove();
    });
  }
}
async function refreshDocument(manual = false, force = false) {
  if (!state.doc || (refreshInProgress && !force) || (spatial.busy && !force)) return;
  if (dialog.open || state.marking) {
    refreshQueued = true;
    return;
  }
  refreshQueued = false;
  refreshInProgress = true;
  const version = writeVersion;
  const sequence = ++refreshSequence;
  try {
    const res = await fetch('/api/live',{headers:liveEtag && !force && !manual ? {'If-None-Match':liveEtag} : {}});
    if(res.status===304)return;
    if(!res.ok)throw new Error('Could not refresh the canvas ('+res.status+').');
    const live = await res.json();
    const doc = live.doc;
    const pinsResult = live.pins || (manual || force ? await request('/api/pins') : state.pins);
    if(sequence!==refreshSequence)return;
    if (dialog.open || state.marking || (!force && spatial.busy) || version !== writeVersion) {
      refreshQueued = true;
      return;
    }
    liveEtag=res.headers.get('ETag');
    doc.pages ||= [];
    doc.frames ||= [];
    doc.comments ||= [];
    const pins = readPins(pinsResult);
    const boardChanged = JSON.stringify(boardPlacements) !== JSON.stringify(live.board || []);
    const activityChanged = JSON.stringify(agentActivity) !== JSON.stringify(live.activity || []);
    boardPlacements=live.board || [];
    agentActivity=live.activity || [];
    if (JSON.stringify(state.doc) !== JSON.stringify(doc) || boardChanged || JSON.stringify(state.pins) !== JSON.stringify(pins)) {
      state.doc = doc;
      state.pins = pins;
      state.pinsError = '';
      if (state.view === 'frame' && followLatest && frameById(state.single.frame)?.latest) {
        state.single = latestRef(frameById(state.single.frame));
      }
      if ((state.view === 'frame' && !frameById(state.single.frame)) ||
        (state.view === 'compare' && (!validRef(state.pair.left) || !validRef(state.pair.right)))) {
        openOverview();
      } else {
        render();
      }
    }
    else if (activityChanged) {
      if (state.view === 'overview' && spatial.active) {spatial.activity=agentActivity;spatial.draw();decorateBoardHead();}
      if (state.view !== 'overview') {
        // Only the who-is-editing tag changes; previews, inputs and focus stay as they are.
        const status = main.querySelector('.comparison-status');
        status?.querySelector('.edit-tag')?.remove();
        status?.insertAdjacentHTML('beforeend', editTagHtml(focusedFrameId()));
      }
      renderRail();
      syncBadges();
    }
    if (manual) {
      main.setAttribute('aria-busy', 'false');
      rail.querySelector('[data-action="refresh"]')?.focus({preventScroll: true});
      announce('Document refreshed.');
    }
  } catch (error) {
    if (manual) announce(error.message);
  } finally {
    if(sequence===refreshSequence) refreshInProgress = false;
    if (refreshQueued && !dialog.open && !state.marking) refreshDocument();
  }
}

window.addEventListener('focus', () => refreshDocument());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshDocument();
});
let resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!state.doc) return;
    if (!overlayNav()) setNav(false);
    if (state.view === 'overview') decorateBoardHead();
    renderInspector();
  }, 120);
});

initialize();
setInterval(() => {
  if (document.visibilityState === 'visible') refreshDocument();
}, 1100);
