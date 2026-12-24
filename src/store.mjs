// Working-tree design storage for adw v1.0.
// Source of truth is plain files in frames/<id>/ + shared/ (git holds history).
// Supports upward discovery (adw.json), tolerant per-frame reads, unique target IDs, and create/delete.
import { createHash } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

export const DEFAULT_VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
];

export const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  title: 'Design Workbench',
  darkMode: 'auto', // 'auto' | 'media' | 'attr:data-theme=dark' | 'class:dark' | 'none'
  viewports: DEFAULT_VIEWPORTS,
  themes: ['light', 'dark'],
  tokens: null,
});

function fail(code, message, details) {
  throw Object.assign(new Error(message), { code, ...(details ? { details } : {}) });
}

async function statSafe(p) {
  try {
    return await lstat(p);
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw e;
  }
}

async function readJsonSafe(filePath) {
  try {
    const raw = await readFile(filePath, 'utf8');
    return { ok: true, data: JSON.parse(raw) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export function validateId(id, label = 'frame id') {
  if (typeof id !== 'string' || !ID_RE.test(id) || id === '.' || id === '..') {
    fail('INVALID', `Invalid ${label} "${id}": use 1-80 alphanumeric, dot, underscore, or dash characters`);
  }
  return id;
}

function slugWithHash(raw, baseSlug) {
  const clean = baseSlug.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'target';
  const hash = createHash('sha256').update(raw).digest('hex').slice(0, 6);
  return `${clean}-${hash}`;
}

/** Walk upward from startDir looking for adw.json. */
export async function discoverDoc(startDir = process.cwd()) {
  let cur = path.resolve(startDir);
  for (;;) {
    const hasConfig = await statSafe(path.join(cur, 'adw.json'));
    if (hasConfig?.isFile()) return { root: cur };
    const parent = path.dirname(cur);
    if (parent === cur) return null;
    cur = parent;
  }
}

export async function resolveDocRoot(explicitDoc, cwd = process.cwd()) {
  if (explicitDoc) {
    const root = path.resolve(cwd, explicitDoc);
    const st = await statSafe(root);
    if (!st || !st.isDirectory()) fail('NOT_FOUND', `Document directory does not exist: ${root}`);
    return { root: await realpath(root) };
  }
  const found = await discoverDoc(cwd);
  if (!found) {
    fail(
      'NOT_FOUND',
      `No adw workspace (adw.json) found in ${cwd} or parent directories. Run "adw init" or pass --doc <dir>.`
    );
  }
  return { root: await realpath(found.root) };
}

export async function loadConfig(root) {
  const cfgPath = path.join(root, 'adw.json');
  const st = await statSafe(cfgPath);
  if (!st?.isFile()) return { ...DEFAULT_CONFIG };
  const parsed = await readJsonSafe(cfgPath);
  if (!parsed.ok || !parsed.data || typeof parsed.data !== 'object') {
    return { ...DEFAULT_CONFIG, _configError: parsed.error || 'Invalid adw.json' };
  }
  return { ...DEFAULT_CONFIG, ...parsed.data };
}

export async function initWorkspace(dir, options = {}) {
  const root = path.resolve(dir);
  await mkdir(path.join(root, 'frames'), { recursive: true });
  await mkdir(path.join(root, 'shared'), { recursive: true });
  await mkdir(path.join(root, 'baselines'), { recursive: true });
  const cfgPath = path.join(root, 'adw.json');
  const exists = await statSafe(cfgPath);
  const config = {
    version: 1,
    title: options.title || path.basename(root),
    darkMode: options.darkMode || 'auto',
    viewports: DEFAULT_VIEWPORTS,
    themes: ['light', 'dark'],
    tokens: 'shared/tokens.css',
  };
  if (!exists || options.force) {
    await writeFile(cfgPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
  }
  const tokensCss = path.join(root, 'shared', 'tokens.css');
  if (!(await statSafe(tokensCss))) {
    await writeFile(
      tokensCss,
      `:root {\n  --bg: #ffffff;\n  --fg: #111827;\n  --muted: #6b7280;\n  --accent: #2563eb;\n  --surface: #f8fafc;\n  --border: #e5e7eb;\n}\n:root[data-theme="dark"], .dark {\n  --bg: #0f172a;\n  --fg: #f8fafc;\n  --muted: #94a3b8;\n  --accent: #60a5fa;\n  --surface: #1e293b;\n  --border: #334155;\n}\n`,
      'utf8'
    );
  }
  const gitignorePath = path.join(root, '.gitignore');
  const requiredIgnores = ['.adw-out/', 'pack/'];
  if (!(await statSafe(gitignorePath))) {
    await writeFile(gitignorePath, `${requiredIgnores.join('\n')}\n`, 'utf8');
  } else {
    const existingGi = await readFile(gitignorePath, 'utf8');
    const lines = new Set(existingGi.split(/\r?\n/).map((l) => l.trim()));
    const missing = requiredIgnores.filter((entry) => !lines.has(entry));
    if (missing.length) {
      const prefix = existingGi.length && !existingGi.endsWith('\n') ? '\n' : '';
      await writeFile(gitignorePath, `${existingGi}${prefix}${missing.join('\n')}\n`, 'utf8');
    }
  }
  return { root, created: !exists, config };
}

export async function createFrame(root, id, options = {}) {
  validateId(id);
  const framesDir = path.join(root, 'frames');
  await mkdir(framesDir, { recursive: true });
  const dir = path.join(framesDir, id);
  const existing = await statSafe(dir);
  if (existing && !options.force && !options.overwriteHtml) {
    fail(
      'CONFLICT',
      `Frame "${id}" already exists at ${dir}. Edit files directly, pass --force to update frame.json only, or --overwrite-html to reset index.html.`
    );
  }
  await mkdir(dir, { recursive: true });
  const title = options.title || id.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const meta = {
    id,
    title,
    page: options.page || 'main',
    width: options.width || 1440,
    height: options.height || 900,
    ...(options.notes ? { notes: options.notes } : {}),
  };
  await writeFile(path.join(dir, 'frame.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');
  const htmlPath = path.join(dir, 'index.html');
  const htmlExists = Boolean(await statSafe(htmlPath));
  if (!htmlExists || options.overwriteHtml) {
    await writeFile(
      htmlPath,
      `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>${escapeHtml(title)}</title>\n  <link rel="stylesheet" href="/shared/tokens.css">\n  <style>\n    * { box-sizing: border-box; }\n    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg, #fff); color: var(--fg, #111); padding: 24px; }\n    main { max-width: 960px; margin: 0 auto; }\n    h1 { margin: 0 0 8px; font-size: 1.75rem; }\n    p { color: var(--muted, #555); line-height: 1.5; }\n  </style>\n</head>\n<body>\n  <main>\n    <h1>${escapeHtml(title)}</h1>\n    <p>Edit <code>frames/${escapeHtml(id)}/index.html</code> directly with your file tools, then run <code>adw check ${escapeHtml(id)}</code>.</p>\n  </main>\n</body>\n</html>\n`,
      'utf8'
    );
  }
  return { id, dir, indexHtml: htmlPath, meta, htmlOverwritten: !htmlExists || Boolean(options.overwriteHtml) };
}

export async function deleteFrame(root, id) {
  validateId(id);
  const framesDir = path.join(root, 'frames');
  const dir = path.join(framesDir, id);
  const st = await statSafe(dir);
  if (!st || !st.isDirectory()) {
    fail('NOT_FOUND', `Frame "${id}" does not exist in ${framesDir}`);
  }
  const realFrames = await realpath(framesDir);
  const realTarget = await realpath(dir);
  if (!realTarget.startsWith(realFrames + path.sep)) {
    fail('INVALID', `Refusing to delete path outside frames/: ${realTarget}`);
  }
  await rm(realTarget, { recursive: true, force: true });

  // Also clean any matching baseline PNGs for this exact frame id (anchor engine suffix so `foo` never deletes `foo-`)
  const baselinesDir = path.join(root, 'baselines');
  let removedBaselines = 0;
  if ((await statSafe(baselinesDir))?.isDirectory()) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`^${escaped}--(?:chromium|webkit)-.+\\.png$`);
    for (const name of await readdir(baselinesDir)) {
      if (rx.test(name)) {
        await rm(path.join(baselinesDir, name), { force: true });
        removedBaselines++;
      }
    }
  }
  return { deleted: id, dir: realTarget, removedBaselines };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Tolerant listing of working-tree frames under frames/<id>/. */
export async function listWorkspace(root, options = {}) {
  const config = await loadConfig(root);
  const frames = [];
  const errors = [];
  if (config._configError) {
    errors.push({ scope: 'config', path: path.join(root, 'adw.json'), error: config._configError });
  }

  const framesDir = path.join(root, 'frames');
  if ((await statSafe(framesDir))?.isDirectory()) {
    const entries = (await readdir(framesDir)).sort();
    for (const name of entries) {
      if (name.startsWith('.')) continue;
      if (!ID_RE.test(name)) {
        errors.push({ frame: name, error: 'Invalid frame directory name' });
        continue;
      }
      const dir = path.join(framesDir, name);
      const st = await statSafe(dir);
      if (!st?.isDirectory()) continue;
      const entryFile = await findEntryHtml(dir);
      const metaPath = path.join(dir, 'frame.json');
      let meta = {};
      if ((await statSafe(metaPath))?.isFile()) {
        const res = await readJsonSafe(metaPath);
        if (res.ok && res.data && typeof res.data === 'object') meta = res.data;
        else errors.push({ frame: name, error: `Invalid frame.json: ${res.error}` });
      }
      if (!entryFile) {
        errors.push({ frame: name, error: 'Missing index.html (or any .html file)' });
        continue;
      }
      const files = await countFiles(dir);
      const frame = {
        id: name,
        title: typeof meta.title === 'string' && meta.title.trim() ? meta.title : name,
        page: typeof meta.page === 'string' && meta.page.trim() ? meta.page : 'main',
        width: Number.isInteger(meta.width) ? meta.width : 1440,
        height: Number.isInteger(meta.height) ? meta.height : 900,
        dir,
        entry: entryFile,
        files,
      };
      if (options.page && frame.page !== options.page) continue;
      frames.push(frame);
    }
  }

  const sharedDir = await findSharedDir(root);
  const pages = [...new Set(frames.map((f) => f.page))].sort();
  return { root, title: config.title, config, pages, frames, sharedDir, errors };
}

async function findEntryHtml(dir) {
  const index = path.join(dir, 'index.html');
  if ((await statSafe(index))?.isFile()) return 'index.html';
  try {
    const names = (await readdir(dir)).filter((n) => n.endsWith('.html')).sort();
    return names[0] || null;
  } catch {
    return null;
  }
}

async function countFiles(dir) {
  try {
    const entries = await readdir(dir);
    return entries.filter((n) => !n.startsWith('.')).length;
  } catch {
    return 0;
  }
}

export async function findSharedDir(root) {
  const v1 = path.join(root, 'shared');
  return (await statSafe(v1))?.isDirectory() ? v1 : null;
}

/**
 * Resolve arbitrary CLI targets into concrete checkable items with guaranteed-unique IDs
 * AND automatic workspace attachment whenever a path target lives inside an adw workspace.
 */
export async function resolveTargets(rawTargets, options = {}) {
  const cwd = options.cwd || process.cwd();
  const resolved = [];
  const needsDoc = [];
  let discoveredDoc = null;

  const ensureDiscovered = async (dir) => {
    if (discoveredDoc) return discoveredDoc;
    const found = await discoverDoc(dir);
    if (found) discoveredDoc = await listWorkspace(await realpath(found.root));
    return discoveredDoc;
  };

  for (const raw of rawTargets || []) {
    if (/^https?:\/\//i.test(raw)) {
      const u = new URL(raw);
      const pathSlug = u.pathname.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'home';
      const base = `${u.hostname}-${u.port || (u.protocol === 'https:' ? '443' : '80')}-${pathSlug}`;
      const id = u.search ? slugWithHash(raw, base) : base.slice(0, 64);
      resolved.push({ kind: 'url', id, title: raw, url: raw });
      continue;
    }

    const maybePath = path.resolve(cwd, raw);
    const st = await statSafe(maybePath);
    if (st?.isFile() && /\.(html?|svg)$/i.test(maybePath)) {
      const realFile = await realpath(maybePath);
      const parentDir = path.dirname(realFile);
      const ws = options.doc ? null : await ensureDiscovered(parentDir);
      const rel = path.relative(ws?.root || cwd, realFile);
      const stem = rel.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
      resolved.push({
        kind: 'file',
        id: stem || path.basename(realFile, path.extname(realFile)),
        title: path.basename(realFile),
        dir: parentDir,
        entry: path.basename(realFile),
        _rawKey: realFile,
      });
      continue;
    }

    if (st?.isDirectory()) {
      const entry = await findEntryHtml(maybePath);
      if (entry) {
        const realDir = await realpath(maybePath);
        const ws = options.doc ? null : await ensureDiscovered(realDir);
        const matchedFrame = ws?.frames.find((f) => f.dir === realDir);
        if (matchedFrame) {
          resolved.push({ kind: 'frame', ...matchedFrame });
        } else {
          const rel = path.relative(ws?.root || cwd, realDir);
          const stem = rel.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
          resolved.push({
            kind: 'file',
            id: stem || path.basename(realDir),
            title: path.basename(realDir),
            dir: realDir,
            entry,
            _rawKey: realDir,
          });
        }
        continue;
      }
    }
    needsDoc.push(raw);
  }

  let docInfo = discoveredDoc;
  if (needsDoc.length > 0 || (rawTargets || []).length === 0) {
    const doc = await resolveDocRoot(options.doc, cwd);
    docInfo = await listWorkspace(doc.root, { page: options.page });
    if (needsDoc.length === 0 || (needsDoc.length === 1 && needsDoc[0] === 'all')) {
      for (const f of docInfo.frames) {
        resolved.push({ kind: 'frame', ...f });
      }
    } else {
      const byId = new Map(docInfo.frames.map((f) => [f.id, f]));
      for (const id of needsDoc) {
        const hit = byId.get(id);
        if (!hit) {
          const allIds = [...byId.keys()];
          fail('NOT_FOUND', `Frame "${id}" not found in ${doc.root}. Available: ${allIds.join(', ') || '(none)'}`);
        }
        resolved.push({ kind: 'frame', ...hit });
      }
    }
  } else if (options.doc) {
    const doc = await resolveDocRoot(options.doc, cwd);
    docInfo = await listWorkspace(doc.root);
  }

  const seen = new Map();
  for (const t of resolved) {
    const count = (seen.get(t.id) || 0) + 1;
    seen.set(t.id, count);
    if (count > 1) {
      t.id = slugWithHash(t._rawKey || t.url || `${t.id}-${count}`, t.id);
    }
    delete t._rawKey;
  }

  return { targets: resolved, doc: docInfo };
}
