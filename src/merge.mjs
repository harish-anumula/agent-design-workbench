// Three-way merge of complete, immutable browser bundles. A file stays opaque unless
// both versions edit the same explicitly named HTML component document.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const keyPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
export function conflict(detail) {
  throw Object.assign(new Error(detail), { code: 'CONFLICT' });
}
function invalid(detail) {
  throw Object.assign(new Error(detail), { code: 'INVALID' });
}

// Retain every byte outside the markers. A structured array avoids collisions
// between literal HTML text and the special placeholders in the template.
function splitDocument(html, file) {
  const re = /<!--\s*(wb:component\s+([^\s]+)|\/wb:component)\s*-->/g;
  const template = [];
  const slots = new Map();
  let position = 0;
  let current;
  for (const match of html.matchAll(re)) {
    const name = match[2];
    if (name !== undefined) {
      if (!keyPattern.test(name) || current || slots.has(name))
        invalid(`Invalid or duplicate component "${name}" in ${file}`);
      template.push(html.slice(position, match.index), { name });
      current = { name, start: match.index, content: match.index + match[0].length };
    } else {
      if (!current) invalid(`Unexpected component closing marker in ${file}`);
      const end = match.index + match[0].length;
      slots.set(current.name, {
        ...current,
        end,
        contentEnd: match.index,
        raw: html.slice(current.start, end),
        body: html.slice(current.content, match.index),
      });
      position = end;
      current = undefined;
    }
  }
  if (current) invalid(`Unclosed component "${current.name}" in ${file}`);
  template.push(html.slice(position));
  return { template, slots };
}

export function componentNames(html, file) {
  return [...splitDocument(html, file).slots.keys()];
}

function choose(base, ours, theirs, context) {
  if (ours === theirs || theirs === base) return ours;
  if (ours === base) return theirs;
  conflict(context);
}

function appendAt(html) {
  const end = html.toLowerCase().lastIndexOf('</body>');
  return end === -1 ? html.length : end;
}

function mergeTemplate(base, docs, file) {
  const [original, ours, theirs] = docs;
  const shapes = docs.map((doc) => JSON.stringify(doc.template));
  if (shapes[1] === shapes[0]) return theirs.template;
  if (shapes[2] === shapes[0] || shapes[1] === shapes[2]) return ours.template;

  // Two complete checkouts can independently append named components at the
  // same trailing anchor. Match the original shell byte-for-byte after masking
  // edits inside existing named regions; all remaining added text must consist
  // entirely of new regions plus their interstitial whitespace.
  const at = appendAt(base);
  const prefix = base.slice(0, at);
  const suffix = base.slice(at);
  const additions = (doc) => {
    const normalized = doc.template
      .map((part) =>
        typeof part === 'string' ? part : (original.slots.get(part.name) ?? doc.slots.get(part.name)).raw
      )
      .join('');
    if (!normalized.startsWith(prefix) || !normalized.endsWith(suffix)) return null;
    const content = normalized.slice(prefix.length, normalized.length - suffix.length);
    const extra = splitDocument(content, file);
    if (
      !extra.slots.size ||
      extra.template.some((part) => typeof part === 'string' && part.trim()) ||
      [...extra.slots.keys()].some((name) => original.slots.has(name))
    )
      return null;
    return { content, slots: extra.slots };
  };
  const incoming = additions(ours);
  const current = additions(theirs);
  if (!incoming || !current) conflict(`Overlapping HTML structure change in ${file}`);
  for (const name of incoming.slots.keys()) {
    if (current.slots.has(name)) conflict(`Overlapping insertion in ${file}, component "${name}"`);
  }
  return splitDocument(prefix + current.content + incoming.content + suffix, file).template;
}

function mergeHtml(base, ours, theirs, file) {
  const docs = [base, ours, theirs].map((text) => splitDocument(text, file));
  const skeleton = mergeTemplate(base, docs, file);
  const result = new Map();
  for (const name of new Set(docs.flatMap((d) => [...d.slots.keys()]))) {
    result.set(
      name,
      choose(
        ...docs.map((d) => d.slots.get(name)?.raw),
        `Overlapping edit in ${file}, component "${name}"`
      )
    );
  }
  return skeleton.map((part) => (typeof part === 'string' ? part : result.get(part.name))).join('');
}

export function patchComponent(base, head, { component, html, create = false }, file) {
  if (typeof component !== 'string' || !keyPattern.test(component))
    invalid('Use a stable component ID of 1–80 letters, digits, underscores or dashes');
  if (typeof html !== 'string' || Buffer.byteLength(html) > 2 * 1024 * 1024)
    invalid('Provide an HTML fragment up to 2 MiB');
  if (/<!--\s*\/?wb:component\b/.test(html))
    invalid('A component fragment may not contain component markers');
  if (typeof create !== 'boolean') invalid('create must be a boolean');
  const starting = splitDocument(base, file).slots.get(component);
  const active = splitDocument(head, file).slots.get(component);
  if (create) {
    if (starting || active) conflict(`Component "${component}" already exists in ${file}`);
    const at = appendAt(head);
    return (
      head.slice(0, at) +
      `<!-- wb:component ${component} -->${html}<!-- /wb:component -->` +
      head.slice(at)
    );
  }
  if (!starting) invalid(`Component "${component}" does not exist at the base revision in ${file}`);
  if (!active || (active.body !== starting.body && active.body !== html))
    conflict(`Overlapping edit in ${file}, component "${component}"`);
  return head.slice(0, active.content) + html + head.slice(active.contentEnd);
}

async function tree(filename) {
  const st = await lstat(filename);
  const hash = createHash('sha256');
  if (st.isFile()) {
    for await (const chunk of createReadStream(filename)) hash.update(chunk);
    return { filename, kind: 'file', key: 'f' + hash.digest('hex') };
  }
  if (!st.isDirectory()) invalid('Revision bundles must contain regular files and directories');
  const children = new Map();
  for (const name of (await readdir(filename)).sort()) {
    const child = await tree(path.join(filename, name));
    children.set(name, child);
    hash.update(JSON.stringify([name, child.key]));
  }
  return { filename, kind: 'dir', key: 'd' + hash.digest('hex'), children };
}

async function materialize(node, target) {
  if (!node) return;
  if (node.kind === 'file') return copyFile(node.filename, target);
  await mkdir(target);
  for (const [name, child] of node.children) await materialize(child, path.join(target, name));
}

async function mergeNode(base, ours, theirs, target, rel) {
  if (ours?.key === theirs?.key || theirs?.key === base?.key) return materialize(ours, target);
  if (ours?.key === base?.key) return materialize(theirs, target);
  if (ours?.kind === 'dir' && theirs?.kind === 'dir' && (!base || base.kind === 'dir')) {
    await mkdir(target);
    const names = new Set([...ours.children.keys(), ...theirs.children.keys()]);
    for (const name of names) {
      await mergeNode(
        base?.children.get(name),
        ours.children.get(name),
        theirs.children.get(name),
        path.join(target, name),
        path.join(rel, name)
      );
    }
    return;
  }
  if (/\.html?$/i.test(rel) && [base, ours, theirs].every((n) => n?.kind === 'file')) {
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    const texts = await Promise.all(
      [base, ours, theirs].map(async (n) => {
        const bytes = await readFile(n.filename);
        try {
          return decoder.decode(bytes);
        } catch {
          conflict(`Overlapping binary changes in ${rel}`);
        }
      })
    );
    return writeFile(target, mergeHtml(...texts, rel));
  }
  conflict(`Overlapping changes in ${rel || 'document root'}`);
}

export async function mergeBundles(base, ours, theirs, dest) {
  // Walk in order so a large bundle opens one descriptor at a time.
  const snapshots = [];
  for (const dir of [base, ours, theirs]) snapshots.push(await tree(dir));
  await mergeNode(...snapshots, dest, '');
}

const LOG_LIMIT = 100;

// Read actual parent and result. Reporting a stale writer's base would
// incorrectly attribute other agents' intervening changes to that writer.
export async function revisionChanges(parent, result) {
  async function index(dir) {
    const files = new Map();
    function visit(node, name) {
      if (node.kind === 'file') files.set(name, node);
      else for (const [child, entry] of node.children) visit(entry, path.join(name, child));
    }
    if (dir) visit(await tree(dir), '');
    return files;
  }
  async function regions(node, file) {
    if (!node) return new Map();
    // A generic HTML design can be saved without component markup. If its
    // marker syntax is malformed, still record the file-level change.
    try {
      return splitDocument(await readFile(node.filename, 'utf8'), file).slots;
    } catch (error) {
      if (error.code === 'INVALID') return null;
      throw error;
    }
  }
  const before = await index(parent);
  const after = await index(result);
  const changedFiles = [...new Set([...before.keys(), ...after.keys()])]
    .sort()
    .filter((file) => before.get(file)?.key !== after.get(file)?.key);
  const changedComponents = [];
  let changedComponentCount = 0;
  let componentScanIncomplete = false;
  for (const file of changedFiles.filter((name) => /\.html?$/i.test(name))) {
    const old = await regions(before.get(file), file);
    const next = await regions(after.get(file), file);
    if (!old || !next) {
      componentScanIncomplete = true;
      continue;
    }
    for (const id of new Set([...old.keys(), ...next.keys()])) {
      if (old.get(id)?.raw === next.get(id)?.raw) continue;
      changedComponentCount++;
      if (changedComponents.length < LOG_LIMIT) changedComponents.push({ file, id });
    }
  }
  return {
    changedFiles: changedFiles.slice(0, LOG_LIMIT),
    changedFileCount: changedFiles.length,
    changedComponents,
    changedComponentCount,
    ...(componentScanIncomplete ? { componentScanIncomplete } : {}),
  };
}
