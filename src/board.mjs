import { createHash, randomUUID } from 'node:crypto';
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { revisionDir, runOp } from './core.mjs';

const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const tokenPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const day = 24 * 60 * 60 * 1000;

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function id(value, name) {
  if (typeof value !== 'string' || !idPattern.test(value)) fail('INVALID', 'Invalid ' + name);
  return value;
}

async function directory(dir) {
  const stat = await lstat(dir).catch((error) => {
    if (error.code === 'ENOENT') fail('NOT_FOUND', 'Missing directory: ' + path.basename(dir));
    throw error;
  });
  if (!stat.isDirectory()) fail('INVALID', 'Expected a regular directory: ' + path.basename(dir));
  return dir;
}

async function readRecord(file) {
  const stat = await lstat(file);
  if (!stat.isFile()) fail('INVALID', 'Expected a regular metadata file');
  return JSON.parse(await readFile(file, 'utf8'));
}

async function storeRoot(root) {
  if (!path.isAbsolute(root)) fail('INVALID', 'Expected an absolute document path');
  await directory(root);
  return directory(path.join(await realpath(root), '.adw'));
}

async function frameDirectory(store, frame) {
  const dir = await directory(
    path.join(await directory(path.join(store, 'frames')), id(frame, 'frame'))
  );
  const meta = await readRecord(path.join(dir, 'meta.json'));
  if (meta.id !== frame) fail('NOT_FOUND', 'Unknown frame');
  return { dir, meta };
}

async function destination(store, { page, x, y }) {
  if (page !== null) {
    const pages = await directory(path.join(store, 'pages'));
    const file = path.join(pages, id(page, 'page') + '.json');
    const record = await readRecord(file).catch((error) => {
      if (error.code === 'ENOENT') fail('NOT_FOUND', 'Unknown destination page');
      throw error;
    });
    if (record.id !== page) fail('NOT_FOUND', 'Unknown destination page');
  }
  if (![x, y].every((n) => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER))
    fail('INVALID', 'Canvas coordinates must be finite numbers within the safe integer range');
  return { page, x, y };
}

// Each numbered file is immutable. Linking a complete temporary file to the
// next number commits a compare-and-swap without an interprocess lock.
async function publish(dir, version, value) {
  const staging = path.join(dir, '.stage-' + randomUUID());
  await writeFile(staging, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  try {
    await link(staging, path.join(dir, version + '.json'));
  } catch (error) {
    if (error.code === 'EEXIST')
      fail('CONFLICT', 'The record changed; read its current version and retry');
    throw error;
  } finally {
    await rm(staging, { force: true });
  }
}

async function latest(dir) {
  const names = await readdir(await directory(dir));
  let n = 0;
  for (const name of names) {
    if (/^[1-9]\d{0,14}\.json$/.test(name)) n = Math.max(n, Number(name.slice(0, -5)));
  }
  return n === 0 ? null : readRecord(path.join(dir, n + '.json'));
}

async function place(store, args) {
  const { dir } = await frameDirectory(store, args.frame);
  const position = await destination(store, args);
  const previous = args.version ?? 0;
  if (!Number.isSafeInteger(previous) || previous < 0 || previous >= 999999999999999)
    fail('INVALID', 'Expected a nonnegative placement version');
  const layout = path.join(dir, 'layout');
  await mkdir(layout, { recursive: true });
  const current = await latest(layout);
  if (previous !== (current?.version ?? 0))
    fail('CONFLICT', 'Frame placement changed; read its current position');
  const result = { frame: args.frame, ...position, version: previous + 1 };
  await publish(layout, result.version, {
    ...result,
    agent: text(args.agent ?? 'local', 'agent'),
    createdAt: new Date().toISOString(),
  });
  return result;
}

async function board(store) {
  const frames = await directory(path.join(store, 'frames'));
  const names = await readdir(frames, { withFileTypes: true });
  const visible = names.filter((entry) => entry.isDirectory() && idPattern.test(entry.name));
  const records = await Promise.all(
    visible.map(async (entry) => {
      const layout = path.join(frames, entry.name, 'layout');
      try {
        return await latest(layout);
      } catch (error) {
        if (error.code === 'NOT_FOUND') return null; // Existing frames receive a layout on their first move.
        throw error;
      }
    })
  );
  return records
    .filter(Boolean)
    .map(({ frame, page, x, y, version }) => ({ frame, page, x, y, version }))
    .sort((a, b) => a.frame.localeCompare(b.frame));
}

// Promotion is a page move on the same version chain as drag and paste. The old
// promotion.json records remain valid base metadata for documents without a layout.
async function promote(root, store, args) {
  const frameId = id(args.frame, 'frame');
  const page = id(args.page, 'page');
  await destination(store, { page, x: 0, y: 0 });
  const [doc, positions] = await Promise.all([runOp(root, 'list'), board(store)]);
  const frame = doc.frames.find((item) => item.id === frameId);
  if (!frame) fail('NOT_FOUND', 'Unknown frame');
  const byId = new Map(positions.map((p) => [p.frame, p]));
  const current = byId.get(frameId);
  const currentPage = current ? current.page : frame.page;
  const scratch = current ? current.page === null : frame.scratch;
  const record = { id: frameId, title: frame.title, page, scratch: false };
  if (args.version !== undefined && args.version !== (current?.version ?? 0)) {
    fail('CONFLICT', 'Frame placement changed; read its current position');
  }
  if (!scratch) {
    if (currentPage === page) return record;
    fail('CONFLICT', 'Only scratch frames can be promoted');
  }
  let x = 0,
    y = 0;
  if (current) {
    ({ x, y } = current);
  } else {
    // Reserve room for the viewer's automatic first row plus explicitly positioned screens.
    const unplaced = doc.frames.filter((f) => !byId.has(f.id) && !f.scratch && f.page === page).length;
    x = Math.min(unplaced, 3) * 1460;
    for (const p of positions) if (p.page === page) x = Math.max(x, p.x + 1460);
  }
  await place(store, { frame: frameId, page, x, y, version: current?.version ?? 0, agent: args.agent });
  return record;
}

// Read at most the requested number of records per frame. Old records have no
// recorded author or timestamp; they sort behind attributable events.
export async function placementHistory(root, frame, limit = 20) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 200)
    fail('INVALID', 'History limit must be 1–200');
  const store = await storeRoot(root);
  const framesDir = await directory(path.join(store, 'frames'));
  const dirs =
    frame == null
      ? (await readdir(framesDir, { withFileTypes: true }))
          .filter((e) => e.isDirectory() && idPattern.test(e.name))
          .map((e) => path.join(framesDir, e.name))
      : [(await frameDirectory(store, frame)).dir];
  const histories = await Promise.all(
    dirs.map(async (dir) => {
      const layout = path.join(dir, 'layout');
      let names;
      try {
        names = await readdir(await directory(layout));
      } catch (error) {
        if (error.code === 'NOT_FOUND') return [];
        throw error;
      }
      names = names
        .filter((n) => /^[1-9]\d{0,14}\.json$/.test(n))
        .sort((a, b) => Number(b.slice(0, -5)) - Number(a.slice(0, -5)))
        .slice(0, limit);
      return Promise.all(
        names.map(async (n) => {
          const {
            frame,
            page,
            x,
            y,
            version,
            agent = null,
            createdAt = null,
          } = await readRecord(path.join(layout, n));
          return { frame, page, x, y, version, agent, createdAt };
        })
      );
    })
  );
  return histories
    .flat()
    .sort(
      (a, b) =>
        (b.createdAt ?? '').localeCompare(a.createdAt ?? '') ||
        b.version - a.version ||
        a.frame.localeCompare(b.frame)
    )
    .slice(0, limit);
}

async function duplicate(root, store, args) {
  const { meta } = await frameDirectory(store, args.frame);
  const sourceDir = await revisionDir(root, args.frame, args.revision);
  const sourceRevision = path.basename(path.dirname(sourceDir));
  const position = await destination(store, args);
  const newId = id(args.id ?? 'copy-' + randomUUID(), 'new frame ID');
  const title = args.title ?? meta.title.slice(0, 295) + ' copy';
  const frames = path.join(store, 'frames');
  const stage = await mkdtemp(path.join(frames, '.stage-copy-'));
  try {
    // Build through the normal core entry points. Nothing is visible to readers
    // until the finished frame, its initial position and its assets move together.
    await runOp(stage, 'init', { title: 'Staging' });
    if (position.page !== null) await runOp(stage, 'page', { id: position.page, title: position.page });
    await runOp(stage, 'frame', {
      id: newId,
      title,
      page: position.page,
      scratch: position.page === null,
    });
    await runOp(stage, 'save', {
      frame: newId,
      sourceDir,
      label: 'Copy of ' + args.frame + ' at ' + sourceRevision,
    });
    const stagedStore = path.join(stage, '.adw');
    const revisionMeta = path.join(stagedStore, 'frames', newId, 'revisions', 'r1', 'meta.json');
    const meta = await readRecord(revisionMeta);
    meta.source = { frame: args.frame, revision: sourceRevision };
    meta.agent = text(args.agent ?? 'local', 'agent');
    meta.createdAt = new Date().toISOString();
    await writeFile(revisionMeta, JSON.stringify(meta, null, 2) + '\n');
    await place(stagedStore, { frame: newId, ...position, agent: meta.agent });
    try {
      await rename(path.join(stagedStore, 'frames', newId), path.join(frames, newId));
    } catch (error) {
      if (['ENOTEMPTY', 'EEXIST', 'ENOTDIR'].includes(error.code))
        fail('CONFLICT', 'Frame ID already exists');
      throw error;
    }
    return { id: newId, ...position, version: 1, revision: 'r1' };
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

async function sessionRoot(store) {
  const { dev, ino } = await lstat(store);
  const key = createHash('sha256')
    .update(JSON.stringify([store, dev, ino]))
    .digest('hex');
  const base = path.join(os.tmpdir(), 'design-workbench-' + (process.getuid?.() ?? 'local'));
  await mkdir(base, { recursive: true, mode: 0o700 });
  await directory(base);
  const dir = path.join(base, key);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  return directory(dir);
}

function text(value, name) {
  if (typeof value !== 'string' || !value.trim() || value.length > 300)
    fail('INVALID', 'Invalid ' + name);
  return value;
}

function expiration(ttl = 30) {
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > 300) fail('INVALID', 'TTL must be 1–300 seconds');
  return new Date(Date.now() + ttl * 1000).toISOString();
}

function publicLease({ frame, agent, label, expiresAt }) {
  return { frame, agent, label, expiresAt };
}

async function activity(sessions) {
  const names = (await readdir(sessions)).filter((name) => tokenPattern.test(name));
  const results = await Promise.all(
    names.map(async (token) => {
      const dir = path.join(sessions, token);
      try {
        const lease = await latest(dir);
        if (!lease) return null;
        const expiry = Date.parse(lease.expiresAt);
        if (!lease.finished && expiry > Date.now()) return publicLease(lease);
        // An expired lease cannot renew. Leave a grace period for in-flight readers.
        if (expiry < Date.now() - day) await rm(dir, { recursive: true, force: true });
        return null;
      } catch (error) {
        if (['ENOENT', 'NOT_FOUND'].includes(error.code)) return null;
        throw error;
      }
    })
  );
  return results
    .filter(Boolean)
    .sort((a, b) => a.frame.localeCompare(b.frame) || a.agent.localeCompare(b.agent));
}

async function changeLease(store, sessions, op, args) {
  await frameDirectory(store, args.frame);
  if (op === 'begin') {
    const token = randomUUID();
    const lease = {
      frame: args.frame,
      agent: text(args.agent, 'agent'),
      label: text(args.label ?? 'Designing', 'label'),
      expiresAt: expiration(args.ttl),
      version: 1,
    };
    const staged = await mkdtemp(path.join(sessions, '.stage-'));
    try {
      await publish(staged, 1, lease);
      await rename(staged, path.join(sessions, token));
    } finally {
      await rm(staged, { recursive: true, force: true });
    }
    return { ...publicLease(lease), token };
  }

  if (typeof args.token !== 'string' || !tokenPattern.test(args.token))
    fail('INVALID', 'Invalid activity token');
  const dir = path.join(sessions, args.token);
  const old = await latest(dir);
  if (!old || old.frame !== args.frame) fail('NOT_FOUND', 'Unknown activity for this frame');
  if (op === 'finish' && old.finished) return { frame: old.frame, finished: true };
  if (old.finished || Date.parse(old.expiresAt) <= Date.now())
    fail('CONFLICT', 'Activity ended; start a new session');
  const lease = { ...old, version: old.version + 1, expiresAt: expiration(args.ttl) };
  if (op === 'finish') {
    lease.finished = true;
    lease.expiresAt = new Date().toISOString();
  } else if (args.label !== undefined) lease.label = text(args.label, 'label');
  await publish(dir, lease.version, lease);
  return op === 'finish' ? { frame: lease.frame, finished: true } : publicLease(lease);
}

async function archiveFrame(root, store, args) {
  const frameId = id(args.frame, 'frame');
  const page = id(args.page ?? 'archive', 'page');
  const pageTitle = text(args.pageTitle ?? 'Archive', 'pageTitle');
  // Validate frame existence and placement version BEFORE creating any archive page.
  const [doc, positions] = await Promise.all([runOp(root, 'list'), board(store)]);
  const frame = doc.frames.find((item) => item.id === frameId);
  if (!frame) fail('NOT_FOUND', 'Unknown frame');
  const byId = new Map(positions.map((p) => [p.frame, p]));
  const current = byId.get(frameId);
  const currentPage = current ? current.page : frame.page;
  if (args.version !== undefined && args.version !== (current?.version ?? 0)) {
    fail('CONFLICT', 'Frame placement changed; read its current position');
  }
  if (currentPage === page && !(current ? current.page === null : frame.scratch)) {
    return {
      frame: frameId,
      page,
      archived: true,
      alreadyArchived: true,
      version: current?.version ?? 0,
    };
  }
  // Ensure target archive page exists idempotently only after frame + version validation passes.
  try {
    await runOp(root, 'page', { id: page, title: pageTitle });
  } catch (error) {
    if (error.code !== 'CONFLICT') throw error;
  }
  const unplaced = doc.frames.filter((f) => !byId.has(f.id) && !f.scratch && f.page === page).length;
  let x = Math.min(unplaced, 3) * 1460;
  for (const p of positions) if (p.page === page && p.frame !== frameId) x = Math.max(x, p.x + 1460);
  const placement = await place(store, {
    frame: frameId,
    page,
    x,
    y: 0,
    version: current?.version ?? 0,
    agent: args.agent,
  });
  return { frame: frameId, page, archived: true, alreadyArchived: false, version: placement.version };
}

export async function clearFrameActivity(root, frameId) {
  const store = await storeRoot(root);
  const sessions = await sessionRoot(store);
  const names = (await readdir(sessions)).filter((name) => tokenPattern.test(name));
  await Promise.all(
    names.map(async (token) => {
      const dir = path.join(sessions, token);
      try {
        const lease = await latest(dir);
        if (lease?.frame === frameId) await rm(dir, { recursive: true, force: true });
      } catch (error) {
        if (!['ENOENT', 'NOT_FOUND'].includes(error.code)) throw error;
      }
    })
  );
}

export async function boardOp(root, op, args = {}) {
  const store = await storeRoot(root);
  if (op === 'board') return board(store);
  if (op === 'place') return place(store, args);
  if (op === 'promote') return promote(root, store, args);
  if (op === 'archive-frame') return archiveFrame(root, store, args);
  if (op === 'duplicate') return duplicate(root, store, args);
  if (!['activity', 'begin', 'heartbeat', 'finish'].includes(op))
    fail('INVALID', 'Unknown board operation');
  const sessions = await sessionRoot(store);
  return op === 'activity' ? activity(sessions) : changeLease(store, sessions, op, args);
}
