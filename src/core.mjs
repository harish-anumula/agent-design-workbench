import { randomUUID } from 'node:crypto';
import { constants, createWriteStream } from 'node:fs';
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { componentNames, mergeBundles, patchComponent, revisionChanges } from './merge.mjs';

const DIRS = ['pages', 'frames', 'comments', 'pins'];
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const REVISION = /^r[1-9][0-9]{0,14}$/;
const SHARED_REVISION = /^s[1-9][0-9]{0,14}$/;
const NOFOLLOW = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const MAX_SOURCE_BYTES = 256 * 1024 * 1024;

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function id(value, name = 'id') {
  if (typeof value !== 'string' || !ID.test(value)) {
    fail(
      'INVALID',
      `${name} must contain 1–80 letters, numbers, underscores, or dashes and start with a letter or number`
    );
  }
  return value;
}

function string(value, name, max = 300) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    fail('INVALID', `${name} must be nonempty text of at most ${max} characters`);
  }
  return value;
}

function object(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail('INVALID', `${name} must be an object`);
  }
  return value;
}

function dimension(value, name) {
  if (!Number.isInteger(value) || value < 1 || value > 16_384) {
    fail('INVALID', `${name} must be an integer from 1 to 16384`);
  }
  return value;
}

async function statIfPresent(filename) {
  try {
    return await lstat(filename);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function directory(dirname, description) {
  const stat = await statIfPresent(dirname);
  if (!stat) fail('NOT_FOUND', `${description} does not exist`);
  if (!stat.isDirectory()) fail('INVALID', `${description} must be a real directory`);
  return dirname;
}

async function storeDir(root, initializing = false) {
  if (typeof root !== 'string' || !path.isAbsolute(root)) {
    fail('INVALID', 'Document root must be absolute');
  }
  const normalized = path.resolve(root);
  if (initializing) await mkdir(normalized, { recursive: true });
  await directory(normalized, 'Document root');
  const store = path.join(await realpath(normalized), '.adw');
  if (!initializing) await directory(store, 'Document store');
  return store;
}

async function readJson(filename, description, expectedId) {
  const stat = await statIfPresent(filename);
  if (!stat) fail('NOT_FOUND', `${description} does not exist`);
  if (!stat.isFile()) fail('INVALID', `${description} must be a regular file`);
  const handle = await open(filename, NOFOLLOW);
  try {
    const record = JSON.parse(await handle.readFile('utf8'));
    if (expectedId !== undefined && record?.id !== expectedId) {
      fail('NOT_FOUND', `${description} does not exist`);
    }
    return record;
  } finally {
    await handle.close();
  }
}

function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function publishJson(filename, value) {
  const staging = path.join(path.dirname(filename), `.stage-${randomUUID()}`);
  await writeFile(staging, json(value), { flag: 'wx' });
  try {
    await link(staging, filename);
  } catch (error) {
    if (error.code === 'EEXIST') fail('CONFLICT', `${value.id} already exists`);
    throw error;
  } finally {
    await rm(staging, { force: true });
  }
}

async function publishDirectory(staging, target) {
  try {
    await rename(staging, target);
    return true;
  } catch (error) {
    if (error.code === 'EEXIST' || error.code === 'ENOTEMPTY') return false;
    throw error;
  }
}

async function createCollection(parent, name) {
  const dirname = path.join(parent, name);
  await mkdir(dirname);
  await writeFile(path.join(dirname, '.gitkeep'), '');
}

async function collection(store, name) {
  return directory(path.join(store, name), `${name} collection`);
}

async function readRecord(collectionDir, key, name) {
  return readJson(path.join(collectionDir, `${key}.json`), `${name} ${key}`, key);
}

async function listRecords(collectionDir) {
  const entries = await readdir(collectionDir);
  const keys = entries
    .filter((entry) => entry.endsWith('.json'))
    .map((entry) => entry.slice(0, -5))
    .filter((key) => ID.test(key))
    .sort();
  return Promise.all(keys.map((key) => readRecord(collectionDir, key, 'Record')));
}

async function entityDir(collectionDir, key, name) {
  const dirname = await directory(path.join(collectionDir, key), `${name} ${key}`);
  const record = await readJson(path.join(dirname, 'meta.json'), `${name} ${key}`, key);
  return { dirname, record };
}

async function listEntities(collectionDir, name) {
  const entries = await readdir(collectionDir);
  return Promise.all(
    entries
      .filter((entry) => ID.test(entry))
      .sort()
      .map((key) => entityDir(collectionDir, key, name))
  );
}

async function createEntity(parent, record, child) {
  const staging = await mkdtemp(path.join(parent, '.stage-'));
  try {
    await createCollection(staging, child);
    await writeFile(path.join(staging, 'meta.json'), json(record));
    const target = path.join(parent, record.id);
    if ((await statIfPresent(target)) || !(await publishDirectory(staging, target))) {
      fail('CONFLICT', `${record.id} already exists`);
    }
    return record;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function init(store, args) {
  const title = string(args.title, 'title');
  const staging = await mkdtemp(path.join(path.dirname(store), '.adw-stage-'));
  try {
    await Promise.all(DIRS.map((name) => createCollection(staging, name)));
    await writeFile(path.join(staging, 'document.json'), json({ title }));
    if (!(await statIfPresent(store)) && (await publishDirectory(staging, store))) return { title };

    await directory(store, 'Document store');
    const document = await readJson(path.join(store, 'document.json'), 'Document');
    if (document.title !== title)
      fail('CONFLICT', 'This root already contains a document with a different title');
    return document;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function frameMetadata(frame) {
  const promotion = path.join(frame.dirname, 'promotion.json');
  if (await statIfPresent(promotion)) {
    const record = await readJson(promotion, 'Frame promotion', frame.record.id);
    return { dirname: frame.dirname, record };
  }
  return frame;
}

async function frameDir(store, frame) {
  const entry = await entityDir(await collection(store, 'frames'), id(frame, 'frame'), 'Frame');
  return frameMetadata(entry);
}

async function revisionsDir(frame) {
  return directory(path.join(frame.dirname, 'revisions'), `Revisions for ${frame.record.id}`);
}

async function revisionIds(revisions) {
  const entries = await readdir(revisions);
  return entries
    .filter((key) => REVISION.test(key))
    .sort((left, right) => Number(left.slice(1)) - Number(right.slice(1)));
}

async function resolveRevision(store, frame, revision) {
  const revisions = await revisionsDir(await frameDir(store, frame));
  const key =
    revision === undefined || revision === 'latest' ? (await revisionIds(revisions)).at(-1) : revision;
  if (key === undefined) fail('NOT_FOUND', `Frame ${frame} has no revisions`);
  if (typeof key !== 'string' || !REVISION.test(key)) fail('INVALID', 'Invalid revision ID');
  const target = await directory(path.join(revisions, key), `Revision ${key}`);
  const record = await readJson(path.join(target, 'meta.json'), `Revision ${key}`, key);
  const dirname = await directory(path.join(target, 'source'), `Source for revision ${key}`);
  return { dirname, record };
}

export async function revisionDir(root, frame, revision) {
  const store = await storeDir(root);
  return (await resolveRevision(store, frame, revision)).dirname;
}

async function sharedRevisionsDir(store, create = false) {
  const shared = path.join(store, 'shared');
  const revisions = path.join(shared, 'revisions');
  if (create) {
    try {
      await mkdir(shared);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    await directory(shared, 'Shared kit');
    try {
      await mkdir(revisions);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    await directory(revisions, 'Shared kit revisions');
    const keep = path.join(revisions, '.gitkeep');
    if (!(await statIfPresent(keep))) {
      await writeFile(keep, '', { flag: 'wx' }).catch((e) => { if (e.code !== 'EEXIST') throw e; });
    }
    return revisions;
  }
  await directory(shared, 'Shared kit');
  return directory(revisions, 'Shared kit revisions');
}

async function sharedRevisionIds(revisions) {
  const entries = await readdir(revisions);
  return entries
    .filter((key) => SHARED_REVISION.test(key))
    .sort((left, right) => Number(left.slice(1)) - Number(right.slice(1)));
}

async function resolveSharedRevision(store, revision) {
  const revisions = await sharedRevisionsDir(store, false);
  const key =
    revision === undefined || revision === 'latest'
      ? (await sharedRevisionIds(revisions)).at(-1)
      : revision;
  if (key === undefined) fail('NOT_FOUND', 'Shared kit has no revisions');
  if (typeof key !== 'string' || !SHARED_REVISION.test(key)) fail('INVALID', 'Invalid shared revision ID');
  const target = await directory(path.join(revisions, key), `Shared revision ${key}`);
  const record = await readJson(path.join(target, 'meta.json'), `Shared revision ${key}`, key);
  const dirname = await directory(path.join(target, 'source'), `Source for shared revision ${key}`);
  return { dirname, record };
}

export async function sharedRevisionDir(root, revision) {
  const store = await storeDir(root);
  return (await resolveSharedRevision(store, revision)).dirname;
}

async function bundleStats(dir) {
  let bytes = 0;
  let entries = 0;
  let files = 0;
  async function walk(cur, depth) {
    if (++entries > 10_000 || depth > 48)
      fail('INVALID', 'Merged shared bundle has too many entries or is too deeply nested');
    for (const entry of await readdir(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      const st = await lstat(full);
      if (st.isDirectory()) {
        await walk(full, depth + 1);
      } else if (st.isFile()) {
        files++;
        bytes += st.size;
        if (bytes > MAX_SOURCE_BYTES) fail('INVALID', 'Merged shared bundle exceeds 256 MiB');
      } else {
        fail('INVALID', 'Merged shared bundle entries must be regular files and directories');
      }
    }
  }
  await walk(dir, 0);
  return { files, bytes, entries };
}

async function sharedSave(store, args) {
  const label = string(args.label, 'label');
  const agent = string(args.agent ?? 'local', 'agent', 100);
  const base = args.baseRevision;
  if (base !== undefined && (typeof base !== 'string' || !SHARED_REVISION.test(base))) {
    fail('INVALID', 'baseRevision must name a specific shared revision such as s1');
  }
  const sourcePath = path.resolve(string(args.sourceDir, 'sourceDir', 4096));
  const source = await realpath(await directory(sourcePath, 'Source directory'));
  const relativeStore = path.relative(source, store);
  if (
    !relativeStore ||
    (!path.isAbsolute(relativeStore) &&
      relativeStore !== '..' &&
      !relativeStore.startsWith(`..${path.sep}`))
  ) {
    fail('INVALID', 'Source directory cannot contain the document store');
  }
  const revisions = await sharedRevisionsDir(store, true);
  const original = base ? await resolveSharedRevision(store, base) : null;
  const tmp = await mkdtemp(path.join(revisions, '.stage-'));
  const frozen = path.join(tmp, 'source');
  try {
    await copySource(source, frozen, true);
    if ((await bundleStats(frozen)).files === 0) {
      fail('INVALID', 'Shared source directory must contain at least one regular file');
    }
    for (;;) {
      const latest = (await sharedRevisionIds(revisions)).at(-1);
      const details = { shared: true, baseRevision: base ?? null, headRevision: latest ?? null };
      if (latest && !base) {
        throw Object.assign(
          new Error(
            `Shared kit already has ${latest}; supply the baseRevision your changes were based on`
          ),
          { code: 'CONFLICT', details }
        );
      }
      const next = latest ? Number(latest.slice(1)) + 1 : 1;
      if (next >= 1e15) fail('CONFLICT', 'No shared revision IDs remain available');
      const key = `s${next}`;
      const head = latest ? await resolveSharedRevision(store, latest) : null;
      const staging = await mkdtemp(path.join(revisions, '.stage-'));
      try {
        let changes;
        try {
          const dest = path.join(staging, 'source');
          if (!head || base === latest) {
            await copySource(frozen, dest);
          } else {
            await mergeBundles(original.dirname, frozen, head.dirname, dest);
            if ((await bundleStats(dest)).files === 0) {
              fail('INVALID', 'Merged shared bundle must contain at least one regular file');
            }
          }
          changes = await revisionChanges(head?.dirname, dest);
        } catch (error) {
          if (error.code === 'CONFLICT') {
            error.details = details;
            error.message += ` (base ${base}, current ${latest}). Inspect the current shared revision and reconcile before retrying.`;
          }
          throw error;
        }
        const meta = { id: key, label, agent, createdAt: new Date().toISOString(), ...changes };
        if (latest) meta.parentRevision = latest;
        if (base) meta.baseRevision = base;
        await writeFile(path.join(staging, 'meta.json'), json(meta));
        if (await publishDirectory(staging, path.join(revisions, key))) {
          return { id: key, shared: true, urlBase: `/preview/_shared/${key}/`, latestUrlBase: '/preview/_shared/latest/' };
        }
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

async function sharedList(store) {
  const sharedPath = path.join(store, 'shared');
  if (!(await statIfPresent(sharedPath))) return { latest: null, revisions: [] };
  await directory(sharedPath, 'Shared kit');
  const revisionsPath = path.join(sharedPath, 'revisions');
  if (!(await statIfPresent(revisionsPath))) return { latest: null, revisions: [] };
  const revisionsDirPath = await directory(revisionsPath, 'Shared kit revisions');
  const keys = await sharedRevisionIds(revisionsDirPath);
  const revisions = await Promise.all(
    keys.map(async (key) => {
      const dirname = await directory(path.join(revisionsDirPath, key), `Shared revision ${key}`);
      return readJson(path.join(dirname, 'meta.json'), `Shared revision ${key}`, key);
    })
  );
  return { latest: keys.at(-1) ?? null, revisions };
}

async function deleteFrame(store, args) {
  const frameId = id(args.frame, 'frame');
  const entry = await frameDir(store, frameId);

  // Clean up dependent comments and pins BEFORE removing the frame so any partial failure stays retryable.
  let removedComments = 0;
  const commentsDir = await collection(store, 'comments');
  const commentEntries = await listEntities(commentsDir, 'Comment');
  for (const c of commentEntries) {
    if (c.record.frame === frameId) {
      await rm(c.dirname, { recursive: true, force: true });
      removedComments++;
    }
  }
  let removedPins = 0;
  const pinsDir = await collection(store, 'pins');
  const pinRecords = await listRecords(pinsDir);
  for (const p of pinRecords) {
    if (p.left?.frame === frameId || p.right?.frame === frameId) {
      await rm(path.join(pinsDir, `${p.id}.json`), { force: true });
      removedPins++;
    }
  }
  await rm(entry.dirname, { recursive: true, force: false });
  return { frame: frameId, deleted: true, removedComments, removedPins };
}

async function deletePageRecord(store, args) {
  const pageId = id(args.page, 'page');
  const pagesDir = await collection(store, 'pages');
  await readRecord(pagesDir, pageId, 'Page');
  await rm(path.join(pagesDir, `${pageId}.json`), { force: false });
  return { page: pageId, deleted: true };
}

async function copySource(source, target, omitCheckoutInfo = false) {
  let bytes = 0;
  let entries = 0;

  async function copy(from, to, depth) {
    if (++entries > 10_000 || depth > 48)
      fail('INVALID', 'Source directory has too many entries or is too deeply nested');
    const stat = await lstat(from);
    if (stat.isDirectory()) {
      await mkdir(to);
      for (const entry of await readdir(from)) {
        if (omitCheckoutInfo && depth === 0 && entry === '.workbench-checkout.json') continue;
        await copy(path.join(from, entry), path.join(to, entry), depth + 1);
      }
      return;
    }

    if (!stat.isFile()) fail('INVALID', 'Source entries must be regular files and directories');
    if (bytes + stat.size > MAX_SOURCE_BYTES) fail('INVALID', 'Source directory exceeds 256 MiB');
    const handle = await open(from, NOFOLLOW);
    try {
      const before = await handle.stat();
      if (!before.isFile()) fail('INVALID', 'Source entries must be regular files');
      const meter = new Transform({
        transform(chunk, encoding, callback) {
          bytes += chunk.length;
          if (bytes > MAX_SOURCE_BYTES) {
            callback(Object.assign(new Error('Source directory exceeds 256 MiB'), { code: 'INVALID' }));
          } else {
            callback(null, chunk);
          }
        },
      });
      await pipeline(
        handle.createReadStream({ autoClose: false }),
        meter,
        createWriteStream(to, { flags: 'wx' })
      );
      const after = await handle.stat();
      if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
        fail('CONFLICT', 'A source file changed while the revision was being saved');
      }
    } finally {
      await handle.close();
    }
  }

  await copy(source, target, 0);
}

async function appendRevision(store, args, prepare) {
  const label = string(args.label, 'label');
  const agent = string(args.agent ?? 'local', 'agent', 100);
  const revisions = await revisionsDir(await frameDir(store, args.frame));
  const base = args.baseRevision;
  if (base !== undefined && (typeof base !== 'string' || !REVISION.test(base))) {
    fail('INVALID', 'baseRevision must name a specific revision such as r1');
  }
  const original = base ? await resolveRevision(store, args.frame, base) : null;
  // rename() to a nonempty, numbered revision directory is compare-and-swap.
  // Losing writers re-read head and recompute their merge against the same base.
  for (;;) {
    const latest = (await revisionIds(revisions)).at(-1);
    const details = { frame: args.frame, baseRevision: base ?? null, headRevision: latest ?? null };
    if (latest && !base) {
      throw Object.assign(
        new Error(
          `Frame ${args.frame} already has ${latest}; supply the revision your changes were based on`
        ),
        { code: 'CONFLICT', details }
      );
    }
    const next = latest ? Number(latest.slice(1)) + 1 : 1;
    if (next >= 1e15) fail('CONFLICT', 'No revision IDs remain available');
    const key = `r${next}`;
    const head = latest ? await resolveRevision(store, args.frame, latest) : null;
    const staging = await mkdtemp(path.join(revisions, '.stage-'));
    try {
      let changes;
      try {
        const dest = path.join(staging, 'source');
        changes = await prepare(dest, original?.dirname, head?.dirname, base === latest);
        changes ??= await revisionChanges(head?.dirname, dest);
      } catch (error) {
        if (error.code === 'CONFLICT') {
          error.details = details;
          error.message += ` (base ${base}, current ${latest}). Inspect the current revision and reconcile before retrying.`;
        }
        throw error;
      }
      const meta = { id: key, label, agent, createdAt: new Date().toISOString(), ...changes };
      if (latest) meta.parentRevision = latest;
      if (base) meta.baseRevision = base;
      await writeFile(path.join(staging, 'meta.json'), json(meta));
      if (await publishDirectory(staging, path.join(revisions, key)))
        return { id: key, frame: args.frame };
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }
}

async function save(store, args) {
  const revisions = await revisionsDir(await frameDir(store, args.frame));
  const sourcePath = path.resolve(string(args.sourceDir, 'sourceDir', 4096));
  const source = await realpath(await directory(sourcePath, 'Source directory'));
  const relativeStore = path.relative(source, store);
  if (
    !relativeStore ||
    (!path.isAbsolute(relativeStore) &&
      relativeStore !== '..' &&
      !relativeStore.startsWith(`..${path.sep}`))
  ) {
    fail('INVALID', 'Source directory cannot contain the document store');
  }
  if (!(await statIfPresent(path.join(source, 'index.html')))?.isFile())
    fail('INVALID', 'Source directory must contain a regular index.html file');
  // Snapshot the working copy once, even if another writer wins publication.
  const tmp = await mkdtemp(path.join(revisions, '.stage-'));
  const frozen = path.join(tmp, 'source');
  try {
    await copySource(source, frozen, true);
    if (!(await statIfPresent(path.join(frozen, 'index.html')))?.isFile())
      fail('CONFLICT', 'index.html changed while saving');
    return await appendRevision(store, args, (dest, base, head, fresh) =>
      fresh ? copySource(frozen, dest) : mergeBundles(base, frozen, head, dest)
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

function validateComponentFile(file) {
  if (
    typeof file !== 'string' ||
    !/\.html?$/i.test(file) ||
    file.split(/[\\/]/).some((n) => !n || n === '.' || n === '..') ||
    path.isAbsolute(file)
  ) {
    fail('INVALID', 'file must be a relative HTML file in the revision');
  }
}

async function loadComponentFile(dir, file, missingCode) {
  const expected = path.join(dir, file);
  const found = await realpath(expected).catch((error) => {
    if (error.code === 'ENOENT') fail(missingCode, `No ${file} in revision`);
    throw error;
  });
  if (found !== expected || !(await lstat(found)).isFile()) {
    fail('INVALID', 'Component source must be a regular file inside its revision');
  }
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readFile(found));
}

export async function listComponents(root, frame, revision, file = 'index.html') {
  validateComponentFile(file);
  const store = await storeDir(root);
  const snapshot = await resolveRevision(store, frame, revision);
  const source = await loadComponentFile(snapshot.dirname, file, 'NOT_FOUND');
  return { frame, revision: snapshot.record.id, file, components: componentNames(source, file) };
}

async function component(store, args) {
  const file = args.file ?? 'index.html';
  validateComponentFile(file);
  if (!args.baseRevision) fail('INVALID', 'component requires a concrete baseRevision');
  return appendRevision(store, args, async (dest, base, head, fresh) => {
    const current = await loadComponentFile(head, file, 'CONFLICT');
    const initial = fresh ? current : await loadComponentFile(base, file, 'CONFLICT');
    const updated = patchComponent(initial, current, args, file);
    await copySource(head, dest);
    await writeFile(path.join(dest, file), updated);
    const changed = updated !== current;
    return {
      changedFiles: changed ? [file] : [],
      changedFileCount: changed ? 1 : 0,
      changedComponents: changed ? [{ file, id: args.component }] : [],
      changedComponentCount: changed ? 1 : 0,
    };
  });
}

async function pageExists(store, key) {
  await readRecord(await collection(store, 'pages'), id(key, 'page'), 'Page');
}

async function frameView(entry) {
  const frame = await frameMetadata(entry);
  const base = await revisionsDir(frame);
  const keys = await revisionIds(base);
  const revisions = await Promise.all(
    keys.map(async (key) => {
      const dirname = await directory(path.join(base, key), `Revision ${key}`);
      return readJson(path.join(dirname, 'meta.json'), `Revision ${key}`, key);
    })
  );
  return { ...frame.record, revisions, latest: keys.at(-1) ?? null };
}

export async function readFrame(root, id) {
  const store = await storeDir(root);
  return frameView(await frameDir(store, id));
}

async function commentEntry(store, key) {
  return entityDir(await collection(store, 'comments'), id(key, 'comment'), 'Comment');
}

async function latestCommentChange(dirname) {
  const changes = path.join(dirname, 'changes');
  if (!(await statIfPresent(changes))) return null;
  const entries = await readdir(await directory(changes, 'Comment changes'));
  let latest = 0;
  for (const name of entries) {
    if (/^[1-9]\d{0,14}\.json$/.test(name)) latest = Math.max(latest, Number(name.slice(0, -5)));
  }
  return latest ? readRecord(changes, String(latest), 'Comment change') : null;
}

async function commentView(entry, change) {
  const { dirname, record } = entry;
  return {
    ...record,
    ...(change ? { text: change.text, updatedAt: change.updatedAt } : {}),
    version: Number(change?.id ?? 0),
    replies: await listRecords(await directory(path.join(dirname, 'replies'), 'Comment replies')),
  };
}

async function listComments(store) {
  const entries = await listEntities(await collection(store, 'comments'), 'Comment');
  const comments = await Promise.all(entries.map(async (entry) => {
    const change = await latestCommentChange(entry.dirname);
    return change?.deleted ? null : commentView(entry, change);
  }));
  return comments.filter(Boolean);
}

async function changeComment(store, args, deleted) {
  const entry = await commentEntry(store, args.comment);
  const current = await latestCommentChange(entry.dirname);
  const version = Number(current?.id ?? 0);
  if (current?.deleted) {
    if (deleted) return { id: entry.record.id, version, deleted: true };
    fail('NOT_FOUND', 'This comment has been deleted');
  }
  if (args.version !== undefined && args.version !== version)
    fail('CONFLICT', 'This comment changed. Close this dialog and reopen the latest comment.');
  const change = {
    id: String(version + 1),
    updatedAt: new Date().toISOString(),
    ...(deleted ? { deleted: true } : { text: string(args.text, 'text', 10_000) }),
  };

  // Keep the anchor immutable. Competing writers must win the same next version.
  const changes = path.join(entry.dirname, 'changes');
  await mkdir(changes, { recursive: true });
  await directory(changes, 'Comment changes');
  try {
    await publishJson(path.join(changes, change.id + '.json'), change);
  } catch (error) {
    if (error.code === 'CONFLICT') fail('CONFLICT', 'This comment changed. Close this dialog and reopen the latest comment.');
    throw error;
  }
  return deleted ? { id: entry.record.id, version: version + 1, deleted: true } : commentView(entry, change);
}

function eventId() {
  return `${Date.now()}-${randomUUID()}`;
}

async function annotate(store, args) {
  const { frame, revision, x, y } = args;
  const { width, height } = object(args.viewport, 'viewport');
  const viewport = {
    width: dimension(width, 'viewport.width'),
    height: dimension(height, 'viewport.height'),
  };
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
    fail('INVALID', 'Comment coordinates must be normalized fractions from 0 to 1');
  }
  const resolved = await resolveRevision(store, frame, revision);
  const record = {
    id: eventId(),
    frame,
    revision: resolved.record.id,
    text: string(args.text, 'text', 10_000),
    x,
    y,
    viewport,
    createdAt: new Date().toISOString(),
  };
  for (const name of ['side', 'author', 'state']) {
    if (args[name] !== undefined) record[name] = string(args[name], name, name === 'state' ? 4096 : 300);
  }
  await createEntity(await collection(store, 'comments'), record, 'replies');
  return { ...record, version: 0, replies: [] };
}

async function pinSide(store, side, name) {
  const { frame, revision } = object(side, name);
  const resolved = await resolveRevision(store, frame, revision);
  return { frame, revision: resolved.record.id };
}

export async function runOp(root, op, args = {}) {
  object(args, 'args');
  const store = await storeDir(root, op === 'init');
  switch (op) {
    case 'init':
      return init(store, args);
    case 'list': {
      const [document, pages, frameEntries, comments] = await Promise.all([
        readJson(path.join(store, 'document.json'), 'Document'),
        collection(store, 'pages').then(listRecords),
        collection(store, 'frames').then((dir) => listEntities(dir, 'Frame')),
        listComments(store),
      ]);
      return {
        title: document.title,
        pages,
        frames: await Promise.all(frameEntries.map(frameView)),
        comments,
      };
    }
    case 'page': {
      const record = { id: id(args.id), title: string(args.title, 'title') };
      const pages = await collection(store, 'pages');
      await publishJson(path.join(pages, `${record.id}.json`), record);
      return record;
    }
    case 'frame': {
      const record = {
        id: id(args.id),
        title: string(args.title, 'title'),
        page: null,
        scratch: args.scratch ?? false,
        createdAt: new Date().toISOString(),
      };
      if (typeof record.scratch !== 'boolean') fail('INVALID', 'scratch must be a boolean');
      if (args.page != null || !record.scratch) {
        await pageExists(store, args.page);
        record.page = args.page;
      }
      return createEntity(await collection(store, 'frames'), record, 'revisions');
    }
    case 'component':
      return component(store, args);
    case 'save':
      return save(store, args);
    case 'promote': {
      const frame = await frameDir(store, args.frame);
      await pageExists(store, args.page);
      if (!frame.record.scratch) {
        if (frame.record.page === args.page) return frame.record;
        fail('CONFLICT', 'Only scratch frames can be promoted');
      }
      const record = { ...frame.record, page: args.page, scratch: false };
      const promotion = path.join(frame.dirname, 'promotion.json');
      try {
        await publishJson(promotion, record);
        return record;
      } catch (error) {
        if (error.code !== 'CONFLICT') throw error;
        const existing = await readJson(promotion, 'Frame promotion', record.id);
        if (existing.page !== args.page) fail('CONFLICT', 'This frame was promoted to another page');
        return existing;
      }
    }
    case 'annotate':
      return annotate(store, args);
    case 'edit-comment':
      return changeComment(store, args, false);
    case 'delete-comment':
      return changeComment(store, args, true);
    case 'reply': {
      const comment = await commentEntry(store, args.comment);
      if ((await latestCommentChange(comment.dirname))?.deleted) fail('NOT_FOUND', 'This comment has been deleted');
      const record = {
        id: eventId(),
        comment: args.comment,
        text: string(args.text, 'text', 10_000),
        createdAt: new Date().toISOString(),
      };
      if (args.revision !== undefined) {
        const revision = await resolveRevision(store, comment.record.frame, args.revision);
        record.revision = revision.record.id;
      }
      if (args.author !== undefined) record.author = string(args.author, 'author');
      const replies = await directory(path.join(comment.dirname, 'replies'), 'Comment replies');
      await publishJson(path.join(replies, `${record.id}.json`), record);
      return record;
    }
    case 'comments':
      return listComments(store);
    case 'pin': {
      const record = { id: id(args.id) };
      [record.left, record.right] = await Promise.all([
        pinSide(store, args.left, 'left'),
        pinSide(store, args.right, 'right'),
      ]);
      for (const name of ['width', 'height']) {
        if (args[name] !== undefined) record[name] = dimension(args[name], name);
      }
      const pins = await collection(store, 'pins');
      await publishJson(path.join(pins, `${record.id}.json`), record);
      return record;
    }
    case 'pins':
      return listRecords(await collection(store, 'pins'));
    case 'shared-save':
      return sharedSave(store, args);
    case 'shared-list':
      return sharedList(store);
    case 'delete-frame':
      return deleteFrame(store, args);
    case 'delete-page':
      return deletePageRecord(store, args);
    default:
      fail('INVALID', `Unknown operation: ${op}`);
  }
}
