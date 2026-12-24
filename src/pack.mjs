// Zero-server offline HTML review gallery ("Human <5% Taste Gate").
// Hardened: constructs all cards strictly via DOM textContent/setAttribute (zero XSS),
// URL-encodes relative screenshot/HTML links, uses pathToFileURL, and adds a random suffix
// to pack folders so concurrent packs never collide.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { executeCheck } from './daemon.mjs';

const execFileAsync = promisify(execFile);

async function gitSha(cwd) {
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], { cwd, timeout: 2000 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function encodeRelPath(rel) {
  if (!rel) return null;
  if (/^https?:\/\//i.test(rel)) return rel;
  return rel.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

function renderGalleryHtml(manifest) {
  const safeJson = JSON.stringify(manifest).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(manifest.title)} — Review Pack</title>
<style>
  :root { --bg:#f8fafc; --surface:#ffffff; --fg:#0f172a; --muted:#64748b; --border:#e2e8f0; --accent:#2563eb; --ok:#16a34a; --fail:#dc2626; }
  [data-ui="dark"] { --bg:#0b1120; --surface:#111827; --fg:#f1f5f9; --muted:#94a3b8; --border:#1e293b; --accent:#60a5fa; --ok:#22c55e; --fail:#f87171; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:ui-sans-serif,system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--fg); padding-bottom:84px; }
  header { position:sticky; top:0; z-index:20; background:var(--surface); border-bottom:1px solid var(--border); padding:12px 20px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; }
  .brand { display:flex; align-items:baseline; gap:10px; }
  .brand h1 { margin:0; font-size:16px; font-weight:700; }
  .meta { font-size:12px; color:var(--muted); font-family:ui-monospace,SFMono-Regular,monospace; }
  .controls { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
  .seg { display:inline-flex; border:1px solid var(--border); border-radius:8px; overflow:hidden; background:var(--bg); }
  .seg button { border:0; background:transparent; color:var(--muted); padding:6px 12px; font-size:13px; font-weight:600; cursor:pointer; }
  .seg button.active { background:var(--accent); color:#fff; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(420px, 1fr)); gap:18px; padding:20px; max-width:1800px; margin:0 auto; }
  .grid.phone { grid-template-columns:repeat(auto-fill, minmax(290px, 1fr)); }
  .card { background:var(--surface); border:2px solid var(--border); border-radius:12px; overflow:hidden; display:flex; flex-direction:column; transition:border-color .15s; }
  .card.picked { border-color:var(--ok); box-shadow:0 0 0 2px color-mix(in srgb, var(--ok) 25%, transparent); }
  .card.rejected { opacity:.58; border-color:var(--fail); }
  .card-head { padding:10px 14px; border-bottom:1px solid var(--border); display:flex; align-items:center; justify-content:space-between; gap:8px; }
  .card-title { font-size:14px; font-weight:700; display:flex; align-items:center; gap:8px; min-width:0; }
  .card-title span.idx { font-size:11px; padding:2px 6px; border-radius:6px; background:var(--bg); border:1px solid var(--border); font-family:ui-monospace,monospace; }
  .card-title span.name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .pill { font-size:11px; font-weight:700; padding:2px 7px; border-radius:99px; white-space:nowrap; }
  .pill.ok { background:color-mix(in srgb, var(--ok) 15%, transparent); color:var(--ok); }
  .pill.fail { background:color-mix(in srgb, var(--fail) 15%, transparent); color:var(--fail); }
  .shot-wrap { background:#0f172a10; cursor:zoom-in; overflow:hidden; max-height:540px; display:flex; justify-content:center; align-items:flex-start; }
  .shot-wrap img { width:100%; height:auto; display:block; }
  .grid.phone .shot-wrap img { max-width:340px; }
  .card-foot { padding:10px 14px; border-top:1px solid var(--border); display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  .btn { border:1px solid var(--border); background:var(--bg); color:var(--fg); border-radius:7px; padding:5px 10px; font-size:12px; font-weight:600; cursor:pointer; text-decoration:none; }
  .btn.pick.on { background:var(--ok); border-color:var(--ok); color:#fff; }
  .btn.rej.on { background:var(--fail); border-color:var(--fail); color:#fff; }
  .note { flex:1; min-width:130px; border:1px solid var(--border); background:var(--bg); color:var(--fg); border-radius:7px; padding:5px 8px; font-size:12px; }
  .issues { padding:8px 14px; background:color-mix(in srgb, var(--fail) 8%, transparent); border-top:1px solid var(--border); font-size:12px; color:var(--fail); font-family:ui-monospace,monospace; }
  .bar { position:fixed; left:0; right:0; bottom:0; background:var(--surface); border-top:1px solid var(--border); padding:10px 20px; display:flex; align-items:center; justify-content:space-between; gap:12px; z-index:30; }
  .bar-summary { font-size:13px; color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .copy-btn { border:0; background:var(--accent); color:#fff; font-weight:700; font-size:13px; padding:9px 16px; border-radius:8px; cursor:pointer; }
  .lightbox { position:fixed; inset:0; background:rgba(2,6,23,.88); z-index:50; display:none; align-items:center; justify-content:center; padding:24px; }
  .lightbox.open { display:flex; }
  .lightbox-inner { max-width:96vw; max-height:92vh; overflow:auto; background:var(--surface); border-radius:12px; padding:12px; }
  .lightbox-inner img { max-width:100%; height:auto; display:block; }
  .lb-head { display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; font-size:13px; font-weight:700; }
</style>
</head>
<body>
<header>
  <div class="brand">
    <h1>${esc(manifest.title)}</h1>
    <span class="meta">${esc(manifest.stamp)}${manifest.gitSha ? ' · git ' + esc(manifest.gitSha) : ''} · ${manifest.items.length} options</span>
  </div>
  <div class="controls">
    <div class="seg" id="themeSeg">
      <button data-theme="light" class="active">Light (d)</button>
      <button data-theme="dark">Dark (d)</button>
    </div>
    <div class="seg" id="vpSeg">
      ${manifest.viewports.map((v, i) => `<button data-vp="${esc(v)}" class="${i === 0 ? 'active' : ''}">${esc(v)}</button>`).join('')}
    </div>
  </div>
</header>
<main class="grid" id="grid"></main>
<div class="bar">
  <div class="bar-summary" id="summary">Click Pick / Reject or add a note, then Copy picks for chat. Shortcuts: [d] light/dark, [m] viewport, [Esc] close zoom.</div>
  <button class="copy-btn" id="copyBtn">Copy picks for chat</button>
</div>
<div class="lightbox" id="lb">
  <div class="lightbox-inner">
    <div class="lb-head"><span id="lbTitle"></span><button class="btn" id="lbClose">Close (Esc)</button></div>
    <img id="lbImg" alt="">
  </div>
</div>
<script>
const M = ${safeJson};
let curTheme = M.themes[0] || 'light';
let curVp = M.viewports[0] || 'desktop';
const state = {};

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}
function shotFor(item) {
  return item.shots[curVp + ':' + curTheme] || Object.values(item.shots)[0] || null;
}
function render() {
  document.documentElement.setAttribute('data-ui', curTheme);
  const grid = document.getElementById('grid');
  grid.className = 'grid' + (curVp === 'phone' || curVp === 'compact' ? ' phone' : '');
  grid.textContent = '';
  M.items.forEach((item, idx) => {
    const st = state[item.id] || { status: '', note: '' };
    const shot = shotFor(item);
    const issues = shot?.issues || [];
    const card = el('section', 'card' + (st.status === 'pick' ? ' picked' : st.status === 'reject' ? ' rejected' : ''));

    const head = el('div', 'card-head');
    const titleWrap = el('div', 'card-title');
    titleWrap.appendChild(el('span', 'idx', '#' + (idx + 1)));
    const nameEl = el('span', 'name', item.title);
    nameEl.setAttribute('title', item.id);
    titleWrap.appendChild(nameEl);
    head.appendChild(titleWrap);
    head.appendChild(el('span', 'pill ' + (issues.length === 0 ? 'ok' : 'fail'), issues.length === 0 ? 'PASS' : issues.length + ' issues'));
    card.appendChild(head);

    const shotWrap = el('div', 'shot-wrap');
    if (shot?.rel) {
      const img = el('img');
      img.setAttribute('src', shot.rel);
      img.setAttribute('alt', item.id);
      shotWrap.appendChild(img);
    } else {
      const empty = el('div', '', 'No screenshot');
      empty.style.padding = '32px';
      empty.style.color = 'var(--muted)';
      shotWrap.appendChild(empty);
    }
    shotWrap.onclick = () => {
      if (!shot?.rel) return;
      document.getElementById('lbTitle').textContent = '#' + (idx + 1) + ' ' + item.title + ' (' + curVp + ' / ' + curTheme + ')';
      document.getElementById('lbImg').setAttribute('src', shot.rel);
      document.getElementById('lb').classList.add('open');
    };
    card.appendChild(shotWrap);

    if (issues.length) {
      const issText = issues.slice(0, 3).map(x => x.type + (x.selector ? ' ' + x.selector : '')).join(' · ');
      card.appendChild(el('div', 'issues', issText));
    }

    const foot = el('div', 'card-foot');
    const pickBtn = el('button', 'btn pick' + (st.status === 'pick' ? ' on' : ''), 'Pick');
    pickBtn.onclick = () => {
      const cur = state[item.id] || { status: '', note: '' };
      state[item.id] = { ...cur, status: cur.status === 'pick' ? '' : 'pick' };
      render();
    };
    const rejBtn = el('button', 'btn rej' + (st.status === 'reject' ? ' on' : ''), 'Reject');
    rejBtn.onclick = () => {
      const cur = state[item.id] || { status: '', note: '' };
      state[item.id] = { ...cur, status: cur.status === 'reject' ? '' : 'reject' };
      render();
    };
    const noteInput = el('input', 'note');
    noteInput.setAttribute('placeholder', 'Quick note...');
    noteInput.value = st.note || '';
    noteInput.oninput = (e) => {
      const cur = state[item.id] || { status: '', note: '' };
      state[item.id] = { ...cur, note: e.target.value };
      updateSummary();
    };
    foot.append(pickBtn, rejBtn, noteInput);
    if (item.rawHref && !/^javascript:/i.test(item.rawHref)) {
      const link = el('a', 'btn', 'HTML');
      link.setAttribute('href', item.rawHref);
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener');
      foot.appendChild(link);
    }
    card.appendChild(foot);
    grid.appendChild(card);
  });
  updateSummary();
}
function formatPicks() {
  const picks = [], rejects = [], notes = [];
  M.items.forEach((it, idx) => {
    const st = state[it.id];
    if (!st) return;
    const label = '#' + (idx + 1) + ' ' + it.id + (st.note ? ' (' + st.note.trim() + ')' : '');
    if (st.status === 'pick') picks.push(label);
    else if (st.status === 'reject') rejects.push(label);
    else if (st.note?.trim()) notes.push(label);
  });
  const parts = [];
  if (picks.length) parts.push('Picks: ' + picks.join(', '));
  if (rejects.length) parts.push('Reject: ' + rejects.join(', '));
  if (notes.length) parts.push('Notes: ' + notes.join(', '));
  return parts.join(' | ') || 'No picks selected yet.';
}
function updateSummary() {
  document.getElementById('summary').textContent = formatPicks();
}
document.querySelectorAll('#themeSeg button').forEach(b => b.onclick = () => {
  curTheme = b.dataset.theme;
  document.querySelectorAll('#themeSeg button').forEach(x => x.classList.toggle('active', x === b));
  render();
});
document.querySelectorAll('#vpSeg button').forEach(b => b.onclick = () => {
  curVp = b.dataset.vp;
  document.querySelectorAll('#vpSeg button').forEach(x => x.classList.toggle('active', x === b));
  render();
});
document.getElementById('lbClose').onclick = () => document.getElementById('lb').classList.remove('open');
document.getElementById('lb').onclick = (e) => { if (e.target.id === 'lb') e.target.classList.remove('open'); };
document.getElementById('copyBtn').onclick = async () => {
  const txt = formatPicks();
  try { await navigator.clipboard.writeText(txt); } catch { prompt('Copy picks:', txt); }
  const btn = document.getElementById('copyBtn');
  btn.textContent = 'Copied!';
  setTimeout(() => btn.textContent = 'Copy picks for chat', 1200);
};
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape') document.getElementById('lb').classList.remove('open');
  if (e.key === 'd') {
    curTheme = curTheme === 'light' ? 'dark' : 'light';
    document.querySelectorAll('#themeSeg button').forEach(x => x.classList.toggle('active', x.dataset.theme === curTheme));
    render();
  }
  if (e.key === 'm') {
    const i = (M.viewports.indexOf(curVp) + 1) % M.viewports.length;
    curVp = M.viewports[i];
    document.querySelectorAll('#vpSeg button').forEach(x => x.classList.toggle('active', x.dataset.vp === curVp));
    render();
  }
});
render();
</script>
</body>
</html>`;
}

export async function buildPack(targets, options = {}) {
  const docRoot = options.docRoot || process.cwd();
  const stamp =
    new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-') +
    '-' +
    randomBytes(2).toString('hex');
  const packDir = options.outputDir ? path.resolve(options.outputDir) : path.join(docRoot, 'pack', stamp);
  const shotsDir = path.join(packDir, 'shots');
  await mkdir(shotsDir, { recursive: true });

  const viewports = options.viewports?.length ? options.viewports : ['desktop', 'phone'];
  const themes = options.themes?.length ? options.themes : ['light', 'dark'];

  const checkRes = await executeCheck(targets, {
    ...options,
    viewports,
    themes,
    outputDir: shotsDir,
    fullPage: options.fullPage !== false,
    verbose: true,
    failuresOnly: false,
  });

  const sha = await gitSha(docRoot);
  const byTarget = new Map();
  for (const t of targets) {
    const rawRel =
      t.kind === 'url' ? t.url : path.relative(packDir, path.join(t.dir, t.entry || 'index.html')).replace(/\\/g, '/');
    byTarget.set(t.id, {
      id: t.id,
      title: t.title || t.id,
      page: t.page || 'main',
      rawHref: encodeRelPath(rawRel),
      shots: {},
    });
  }

  for (const r of checkRes.results || []) {
    const item = byTarget.get(r.target);
    if (!item) continue;
    const rel = r.screenshot ? encodeRelPath(path.relative(packDir, r.screenshot).replace(/\\/g, '/')) : null;
    item.shots[`${r.viewport}:${r.theme}`] = {
      rel,
      ok: r.ok,
      issues: (r.issues || []).slice(0, 6),
    };
  }

  const vpNames = [...new Set((checkRes.results || []).map((r) => r.viewport))];
  const manifest = {
    version: 1,
    title: options.title || path.basename(docRoot),
    stamp,
    gitSha: sha,
    viewports: vpNames.length ? vpNames : viewports,
    themes,
    ok: checkRes.ok,
    passed: checkRes.passed,
    failed: checkRes.failed,
    items: [...byTarget.values()],
  };

  const indexHtml = path.join(packDir, 'index.html');
  await writeFile(path.join(packDir, 'pack.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  await writeFile(indexHtml, renderGalleryHtml(manifest), 'utf8');

  if (options.open && process.platform === 'darwin') {
    await execFileAsync('open', [indexHtml]).catch(() => {});
  }

  return {
    ok: true,
    packDir,
    indexHtml,
    fileUrl: pathToFileURL(indexHtml).href,
    options: manifest.items.length,
    checks: checkRes.checks,
    passed: checkRes.passed,
    failed: checkRes.failed,
    ms: checkRes.ms,
  };
}
