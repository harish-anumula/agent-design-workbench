// Working-tree design storage for adw v1.0.
// Source of truth is plain files in frames/<id>/ + shared/ (git holds history).
// Supports upward discovery, tolerant per-frame reads, unique target IDs, and legacy .adw/ migration.
import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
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

/**
 * Walk upward from startDir looking for adw.json or legacy .adw/.
 * (Never matches an unrelated generic "frames/" folder without adw.json.)
 */
export async function discoverDoc(startDir = process.cwd()) {
  let cur = path.resolve(startDir);
  for (;;) {
    const hasConfig = await statSafe(path.join(cur, 'adw.json'));
    if (hasConfig?.isFile()) return { root: cur, mode: 'v1' };
    const hasLegacy = await statSafe(path.join(cur, '.adw'));
    if (hasLegacy?.isDirectory()) return { root: cur, mode: 'legacy' };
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
    const hasV1 =
      (await statSafe(path.join(root, 'adw.json')))?.isFile() ||
      (await statSafe(path.join(root, 'frames')))?.isDirectory();
    if (hasV1) return { root: await realpath(root), mode: 'v1' };
    const hasLegacy = (await statSafe(path.join(root, '.adw')))?.isDirectory();
    if (hasLegacy) return { root: await realpath(root), mode: 'legacy' };
    return { root: await realpath(root), mode: 'v1' };
  }
  const found = await discoverDoc(cwd);
  if (!found) {
    fail(
      'NOT_FOUND',
      `No adw workspace found in ${cwd} or parent directories. Run "adw init" or pass --doc <dir>.`
    );
  }
  return { root: await realpath(found.root), mode: found.mode };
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
  if (!(await statSafe(gitignorePath))) {
    await writeFile(gitignorePath, `.adw-out/\n`, 'utf8');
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
  // Never wipe an existing index.html on --force alone; require explicit --overwrite-html.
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

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Tolerant listing of v1 working-tree frames (and optional legacy .adw fallback). */
export async function listWorkspace(root, options = {}) {
  const config = await loadConfig(root);
  const frames = [];
  const errors = [];
  if (config._configError) {
    errors.push({ scope: 'config', path: path.join(root, 'adw.json'), error: config._configError });
  }

  const v1FramesDir = path.join(root, 'frames');
  const hasV1Dir = (await statSafe(v1FramesDir))?.isDirectory();

  if (hasV1Dir) {
    const entries = (await readdir(v1FramesDir)).sort();
    for (const name of entries) {
      if (name.startsWith('.')) continue;
      if (!ID_RE.test(name)) {
        errors.push({ frame: name, error: 'Invalid frame directory name' });
        continue;
      }
      const dir = path.join(v1FramesDir, name);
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
        source: 'v1',
      };
      if (options.page && frame.page !== options.page) continue;
      frames.push(frame);
    }
  } else {
    const legacyDir = path.join(root, '.adw', 'frames');
    if ((await statSafe(legacyDir))?.isDirectory()) {
      const entries = (await readdir(legacyDir)).sort();
      for (const name of entries) {
        if (name.startsWith('.') || !ID_RE.test(name)) continue;
        const dir = path.join(legacyDir, name);
        if (!(await statSafe(dir))?.isDirectory()) continue;
        const metaRes = await readJsonSafe(path.join(dir, 'meta.json'));
        const meta = metaRes.ok ? metaRes.data : {};
        if (!metaRes.ok) errors.push({ frame: name, error: `Legacy meta.json unreadable: ${metaRes.error}` });
        const revsDir = path.join(dir, 'revisions');
        const latest = await findLatestLegacyRev(revsDir, name, errors);
        if (!latest) continue;
        const frame = {
          id: name,
          title: meta.title || name,
          page: meta.page || 'main',
          width: meta.width || 1440,
          height: meta.height || 900,
          dir: latest.filesDir,
          entry: latest.entry,
          revision: latest.rev,
          source: 'legacy',
        };
        if (options.page && frame.page !== options.page) continue;
        frames.push(frame);
      }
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

async function findLatestLegacyRev(revsDir, frameId, errors) {
  if (!(await statSafe(revsDir))?.isDirectory()) {
    errors.push({ frame: frameId, error: 'Missing revisions directory' });
    return null;
  }
  const revNames = (await readdir(revsDir))
    .filter((n) => /^r\d+$/.test(n))
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  for (let i = revNames.length - 1; i >= 0; i--) {
    const rev = revNames[i];
    const sourceCandidate = path.join(revsDir, rev, 'source');
    const filesCandidate = path.join(revsDir, rev, 'files');
    const filesDir = (await statSafe(sourceCandidate))?.isDirectory()
      ? sourceCandidate
      : (await statSafe(filesCandidate))?.isDirectory()
        ? filesCandidate
        : null;
    if (!filesDir) {
      errors.push({ frame: frameId, revision: rev, error: `Missing source/ in ${rev}` });
      continue;
    }
    const entry = await findEntryHtml(filesDir);
    if (!entry) {
      errors.push({ frame: frameId, revision: rev, error: `No HTML entry in ${rev}/source` });
      continue;
    }
    const metaPath = path.join(revsDir, rev, 'meta.json');
    const metaRes = await readJsonSafe(metaPath);
    if (!metaRes.ok || metaRes.data?.id !== rev) {
      errors.push({
        frame: frameId,
        revision: rev,
        warning: true,
        error: metaRes.ok
          ? `Legacy meta.json id mismatch (${metaRes.data?.id} != ${rev}); recovered source anyway`
          : `Legacy ${rev}/meta.json missing; recovered source anyway`,
      });
    }
    return { rev, filesDir, entry };
  }
  errors.push({ frame: frameId, error: 'No usable revision found' });
  return null;
}

export async function findSharedDir(root) {
  const v1 = path.join(root, 'shared');
  if ((await statSafe(v1))?.isDirectory()) return v1;
  const legacyShared = path.join(root, '.adw', 'shared', 'revisions');
  if ((await statSafe(legacyShared))?.isDirectory()) {
    const revs = (await readdir(legacyShared))
      .filter((n) => /^s\d+$/.test(n))
      .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
    const latest = revs.at(-1);
    if (latest) {
      for (const sub of ['source', 'files']) {
        const filesDir = path.join(legacyShared, latest, sub);
        if ((await statSafe(filesDir))?.isDirectory()) return filesDir;
      }
    }
  }
  return null;
}

/**
 * Migrate a legacy .adw/ workspace into clean v1 working-tree frames/<id>/ + shared/.
 * Preserves .adw/ untouched; preserves existing adw.json unless --force is passed.
 */
export async function migrateLegacyAdw(root, options = {}) {
  const absRoot = path.resolve(root);
  const legacyRoot = path.join(absRoot, '.adw');
  if (!(await statSafe(legacyRoot))?.isDirectory()) {
    fail('NOT_FOUND', `No legacy .adw directory found in ${absRoot}`);
  }

  const warnings = [];
  const migratedFrames = [];
  let sharedMigrated = false;

  const framesOut = path.join(absRoot, 'frames');
  await mkdir(framesOut, { recursive: true });

  const legacySharedRevs = path.join(legacyRoot, 'shared', 'revisions');
  if ((await statSafe(legacySharedRevs))?.isDirectory()) {
    const revs = (await readdir(legacySharedRevs))
      .filter((n) => /^s\d+$/.test(n))
      .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
    const latest = revs.at(-1);
    if (latest) {
      const srcSource = path.join(legacySharedRevs, latest, 'source');
      const srcFiles = path.join(legacySharedRevs, latest, 'files');
      const src = (await statSafe(srcSource))?.isDirectory() ? srcSource : srcFiles;
      const dst = path.join(absRoot, 'shared');
      if ((await statSafe(src))?.isDirectory()) {
        await mkdir(dst, { recursive: true });
        await cp(src, dst, { recursive: true, force: Boolean(options.force) });
        sharedMigrated = latest;
      }
    }
  }

  const legacyFrames = path.join(legacyRoot, 'frames');
  if ((await statSafe(legacyFrames))?.isDirectory()) {
    const names = (await readdir(legacyFrames)).sort();
    for (const name of names) {
      if (name.startsWith('.') || !ID_RE.test(name)) continue;
      const fdir = path.join(legacyFrames, name);
      if (!(await statSafe(fdir))?.isDirectory()) continue;
      const metaRes = await readJsonSafe(path.join(fdir, 'meta.json'));
      const meta = metaRes.ok ? metaRes.data : {};
      const latest = await findLatestLegacyRev(path.join(fdir, 'revisions'), name, warnings);
      if (!latest) continue;

      const dest = path.join(framesOut, name);
      if ((await statSafe(dest)) && !options.force) {
        warnings.push({
          frame: name,
          warning: true,
          error: 'Destination frames/' + name + ' already exists; skipped (use --force to overwrite)',
        });
        continue;
      }
      await mkdir(dest, { recursive: true });
      await cp(latest.filesDir, dest, { recursive: true, force: true });
      await rewriteLegacyPreviewPaths(dest);
      await writeFile(
        path.join(dest, 'frame.json'),
        JSON.stringify(
          {
            id: name,
            title: meta.title || name,
            page: meta.page || 'main',
            width: meta.width || 1440,
            height: meta.height || 900,
            migratedFrom: latest.rev,
          },
          null,
          2
        ) + '\n',
        'utf8'
      );
      migratedFrames.push({ id: name, fromRevision: latest.rev, page: meta.page || 'main' });
    }
  }

  const darkMode = await detectDarkModeConvention(framesOut, path.join(absRoot, 'shared'));
  const docMetaRes = (await statSafe(path.join(legacyRoot, 'document.json')))?.isFile()
    ? await readJsonSafe(path.join(legacyRoot, 'document.json'))
    : await readJsonSafe(path.join(legacyRoot, 'meta.json'));
  const title = (docMetaRes.ok && docMetaRes.data?.title) || path.basename(absRoot);
  const tokensFile = (await statSafe(path.join(absRoot, 'shared', 'tokens.json')))?.isFile()
    ? 'shared/tokens.json'
    : (await statSafe(path.join(absRoot, 'shared', 'tokens.css')))?.isFile()
      ? 'shared/tokens.css'
      : null;

  const cfgPath = path.join(absRoot, 'adw.json');
  const cfgExists = Boolean(await statSafe(cfgPath));
  if (!cfgExists || options.force) {
    const config = {
      version: 1,
      title,
      darkMode,
      viewports: DEFAULT_VIEWPORTS,
      themes: ['light', 'dark'],
      ...(tokensFile ? { tokens: tokensFile } : {}),
    };
    await writeFile(cfgPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
  }
  await mkdir(path.join(absRoot, 'baselines'), { recursive: true });

  return {
    root: absRoot,
    migratedFrames: migratedFrames.length,
    frames: migratedFrames,
    sharedMigrated,
    darkMode,
    tokensFile,
    warnings,
    legacyPreserved: legacyRoot,
  };
}

async function rewriteLegacyPreviewPaths(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      await rewriteLegacyPreviewPaths(full);
    } else if (/\.(html|htm|css|js|mjs)$/i.test(e.name)) {
      const text = await readFile(full, 'utf8');
      const updated = text.replace(/\/preview\/_shared\/(?:s\d+|latest)\//g, '/shared/');
      if (updated !== text) await writeFile(full, updated, 'utf8');
    }
  }
}

async function detectDarkModeConvention(...dirs) {
  let hasDataTheme = false;
  let hasClassDark = false;
  let hasMedia = false;
  async function scan(d) {
    if (!(await statSafe(d))?.isDirectory()) return;
    for (const e of await readdir(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) await scan(full);
      else if (/\.(html|css|js)$/i.test(e.name)) {
        const txt = await readFile(full, 'utf8').catch(() => '');
        if (/data-theme\s*=\s*["']?dark/i.test(txt)) hasDataTheme = true;
        if (/\.dark\b|classList\.\w+\(['"]dark['"]\)/.test(txt)) hasClassDark = true;
        if (/prefers-color-scheme\s*:\s*dark/i.test(txt)) hasMedia = true;
      }
    }
  }
  for (const d of dirs) await scan(d);
  if (hasDataTheme) return 'attr:data-theme=dark';
  if (hasClassDark) return 'class:dark';
  if (hasMedia) return 'media';
  return 'auto';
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
        // If this directory IS frames/<id> inside a workspace, keep the clean frame id & metadata!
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

  // Guarantee unique target IDs even when two paths collapse to the same stem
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
