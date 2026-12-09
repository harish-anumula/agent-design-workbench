import { z } from 'zod/v4';
import { cp, lstat, mkdir, readFile, readdir, realpath, rm, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { runOp, revisionDir, sharedRevisionDir, listComponents, readFrame } from './core.mjs';
import { serve } from './server.mjs';
import { boardOp, clearFrameActivity } from './board.mjs';
import { documentView } from './document-view.mjs';
import { status, log, checkoutInfo, checkoutFile } from './history.mjs';

const str = z.string().min(1),
  opt = str.optional(),
  size = z.number().int().min(100).max(7680);
const dims = { width: size.optional(), height: size.optional() };
const ref = z.strictObject({ frame: str, revision: str });
const point = { page: z.string().nullable(), x: z.number().finite(), y: z.number().finite() };
const session = { frame: str, token: str };
const ttl = z.number().int().min(1).max(300).optional();
const boardEntries = {
  board: ['Read persisted artboard positions and placement versions.', {}],
  place: [
    'Move one artboard within or between pages. Supply the observed placement version.',
    { frame: str, agent: opt, ...point, version: z.number().int().nonnegative().optional() },
  ],
  duplicate: [
    'Create an independent frame from a revision at a canvas position.',
    { frame: str, revision: str, agent: opt, ...point, title: opt, id: opt },
  ],
  activity: ['Read current agent activity on this document.', {}],
  begin: [
    'Show work in progress on a frame. Keep the returned token for heartbeat and finish.',
    {
      frame: str,
      agent: str,
      label: opt.describe('Describe the current task in a short plain-language phrase, such as Tuning feedback spacing.'),
      ttl,
    },
  ],
  heartbeat: [
    'Renew a live activity and optionally update its label.',
    {
      ...session,
      label: opt.describe('Supply a label when the task changes, such as Checking phone layout. Omit it to keep the current label.'),
      ttl,
    },
  ],
  finish: ['Clear this agent activity when the work ends.', session],
};
const limit = z.number().int().min(1).max(100).optional();
// Replay recipes: bounded, declarative, and limited to the local preview.
const caseName = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/, 'Use 1-48 letters, digits, "-" or "_", starting with a letter or digit');
const cssSelector = z
  .string()
  .min(1)
  .max(300)
  .refine((v) => !/[\x00-\x1f]/.test(v), 'Selectors cannot contain control characters')
  .refine(
    (v) => !/^\s*(?:[a-z_-]+=|internal:|xpath\b|\/\/|\.\.)/i.test(v) && !v.includes('>>'),
    'Use a plain CSS selector, or role and name; Playwright engines such as text=, xpath= or >> are not accepted'
  );
const ariaRole = z.enum([
  'alert', 'article', 'banner', 'button', 'cell', 'checkbox', 'columnheader', 'combobox', 'complementary',
  'dialog', 'form', 'grid', 'gridcell', 'heading', 'img', 'link', 'list', 'listbox', 'listitem', 'main',
  'menu', 'menuitem', 'navigation', 'option', 'progressbar', 'radio', 'region', 'row', 'search',
  'searchbox', 'slider', 'spinbutton', 'status', 'switch', 'tab', 'tablist', 'tabpanel', 'textbox',
  'toolbar', 'tooltip',
]);
const target = { selector: cssSelector.optional(), role: ariaRole.optional(), name: z.string().min(1).max(200).optional() };
const keyName = z
  .string()
  .regex(
    /^(?:(?:Shift|Control|Alt|Meta|ControlOrMeta)\+){0,3}(?:[A-Za-z0-9]|F(?:[1-9]|1[0-2])|Enter|Escape|Tab|Backspace|Delete|Space|Home|End|PageUp|PageDown|Arrow(?:Up|Down|Left|Right))$/,
    'Use a key such as "Enter", "Escape", "Tab", "ArrowDown", "a" or "Shift+Tab"'
  );
const replayStep = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('click'), ...target }),
  z.strictObject({ action: z.literal('hover'), ...target }),
  z.strictObject({ action: z.literal('fill'), ...target, value: z.string().max(2000) }),
  z.strictObject({ action: z.literal('select'), ...target, value: z.string().max(500) }),
  z.strictObject({ action: z.literal('press'), key: keyName, ...target }),
  z.strictObject({
    action: z.literal('waitFor'),
    ...target,
    state: z.enum(['visible', 'hidden', 'attached', 'detached']).optional(),
  }),
  z.strictObject({ action: z.literal('wait'), ms: z.number().int().min(0).max(2000) }),
  z.strictObject({ action: z.literal('snapshot'), name: caseName }),
]);
const replayCase = z.strictObject({
  name: caseName,
  width: size,
  height: size,
  touch: z.boolean().optional(),
  state: z.string().max(500).optional(),
  direction: z.enum(['ltr', 'rtl']).optional(),
  fullPage: z.boolean().optional(),
  steps: z.array(replayStep).max(25).optional(),
});
const entries = {
  review: [
    'Build an immutable human handoff, optionally focusing one component across revisions.',
    { frame: opt, ref: opt, since: opt, revision: opt, component: opt, file: opt, ...dims },
  ],
  status: [
    'See active writers, local working changes and revisions published since a checkout.',
    { frame: opt, sourceDir: opt, baseRevision: opt, limit },
  ],
  log: [
    'Recent design and placement changes with author and targets. A frame with since returns only newer design revisions.',
    { frame: opt, since: opt, until: opt, limit },
  ],
  ...boardEntries,
  components: [
    'List named components in one HTML file and revision.',
    { frame: str, revision: opt, file: opt },
  ],
  component: [
    'Publish one named HTML component. Independent component edits merge from the same base.',
    {
      frame: str,
      agent: opt,
      baseRevision: str,
      file: opt,
      component: str,
      html: z.string(),
      label: str,
      create: z.boolean().optional(),
    },
  ],
  guide: ['Read the workbench design and visual review skill.', {}],
  init: ['Create a design document in the selected folder.', { title: str }],
  list: ['Read the document outline, scratchpads, revisions and feedback.', {}],
  page: ['Add a named document page.', { id: str, title: str }],
  frame: [
    'Create a design frame or a scratchpad. A normal frame needs a page.',
    { id: str, title: str, page: opt, scratch: z.boolean().optional() },
  ],
  save: [
    'Save a new immutable version from a directory containing index.html and its local assets.',
    { frame: str, sourceDir: str, label: str, baseRevision: opt, agent: opt },
  ],
  checkout: [
    'Copy a saved version into a new directory for editing.',
    { frame: str, revision: opt, dest: str, agent: opt },
  ],
  inspect: [
    'Find the local source, files and hashes of a design revision.',
    { frame: str, revision: opt },
  ],
  promote: [
    'Move a scratchpad and its history onto a document page.',
    { frame: str, page: str, agent: opt, version: z.number().int().nonnegative().optional() },
  ],
  'archive-frame': [
    'Move any frame or scratchpad onto an archive page (creating the archive page if needed).',
    {
      frame: str,
      page: opt,
      pageTitle: opt,
      agent: opt,
      version: z.number().int().nonnegative().optional(),
    },
  ],
  'delete-frame': [
    'Permanently delete a frame and clean up its orphaned comments, pins and active leases.',
    { frame: str },
  ],
  'delete-page': [
    'Delete a document page. Refuses if frames are on the page unless moveFramesTo or deleteFrames is supplied.',
    {
      page: str,
      moveFramesTo: opt,
      deleteFrames: z.boolean().optional(),
      agent: opt,
    },
  ],
  'shared-save': [
    'Save a new immutable version (s1, s2, ...) of the shared design-system kit served at /preview/_shared/<rev>/.',
    { sourceDir: str, label: str, baseRevision: opt, agent: opt },
  ],
  'shared-list': [
    'List saved versions and latest files of the shared design-system kit.',
    {},
  ],
  'shared-checkout': [
    'Copy a saved shared design-system kit revision into a new directory for editing.',
    { revision: opt, dest: str, agent: opt },
  ],
  audit: [
    'Audit one frame, a whole page, or all published frames in Chromium for HTTP status, console/page errors, external/API/WebSocket requests, overflow, local links, dark mode and RTL.',
    {
      page: opt,
      frame: opt,
      revision: opt,
      viewports: z.array(z.strictObject({ name: caseName.optional(), width: size, height: size })).min(1).max(8).optional(),
      themes: z.array(z.enum(['light', 'dark'])).min(1).max(2).optional(),
      rtl: z.boolean().optional(),
      checkLinks: z.boolean().optional(),
      allowExternal: z.boolean().optional(),
      failOnLayoutFindings: z.boolean().optional(),
      maxHeaderHeight: z.number().int().min(1).max(400).optional(),
      outputDir: opt,
      caseTimeoutMs: z.number().int().min(1000).max(60_000).optional(),
    },
  ],
  annotate: [
    'Attach a comment to an exact rendered revision. Coordinates are fractions of the viewport.',
    {
      frame: str,
      revision: str,
      text: str,
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      viewport: z.strictObject({ width: size, height: size }),
      side: opt,
      author: opt,
      state: opt,
    },
  ],
  'edit-comment': [
    'Update the text of a comment at its existing anchor. Use its observed version.',
    { comment: str, text: str, version: z.number().int().nonnegative().optional() },
  ],
  'delete-comment': [
    'Remove a comment and its thread from review. Use its observed version.',
    { comment: str, version: z.number().int().nonnegative().optional() },
  ],
  reply: [
    'Respond to a comment, optionally with a revision of the same frame.',
    { comment: str, text: str, revision: opt, author: opt },
  ],
  comments: ['Read annotation threads and their original render context.', {}],
  pin: [
    'Save a comparison across two exact design revisions.',
    { id: str, left: ref, right: ref, ...dims },
  ],
  pins: ['List saved comparisons.', {}],
  compare: [
    'Compare revision source trees and return a deep link for visual review.',
    { left: ref, right: ref, ...dims },
  ],
  capture: [
    'Render a saved revision in Chromium. Return a screenshot and layout diagnostics.',
    {
      frame: str,
      revision: opt,
      output: str,
      selector: opt,
      direction: z.enum(['ltr', 'rtl']).optional(),
      state: opt,
      ...dims,
    },
  ],
  replay: [
    'Replay named cases (viewport plus click, fill, select, press, hover, waitFor, wait and snapshot steps) against a saved revision or a draft folder in one browser. Each case gets a fresh page and returns its screenshot, layout findings, page and console errors and failed requests; a failing case keeps the evidence of the others.',
    {
      frame: opt,
      revision: opt,
      sourceDir: opt,
      file: opt,
      outputDir: str,
      cases: z.array(replayCase).min(1).max(12),
      inlineImages: z.number().int().min(0).max(4).optional(),
    },
  ],
  serve: [
    'Open the local human review canvas. The CLI stays running until interrupted.',
    { port: z.number().int().min(0).max(65535).optional() },
  ],
};
export const catalog = Object.fromEntries(
  Object.entries(entries).map(([name, [description, fields]]) => [
    name,
    { description, schema: z.strictObject(fields) },
  ])
);

async function inventory(root, relative = '') {
  const files = [];
  const names = await readdir(path.join(root, relative), { withFileTypes: true });
  for (const name of names.sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(relative, name.name);
    if (name.isDirectory()) files.push(...(await inventory(root, file)));
    else if (name.isFile()) {
      const bytes = await readFile(path.join(root, file));
      files.push({
        path: file,
        size: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      });
    }
  }
  return files;
}

// Resolve existing symlinked ancestors even when the output itself is new.
async function writableDestination(input) {
  const target = path.resolve(input);
  let ancestor = target;
  while (true) {
    let exists = true;
    try {
      await lstat(ancestor);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      exists = false;
    }
    if (exists) break;
    ancestor = path.dirname(ancestor);
  }
  const physical = path.resolve(await realpath(ancestor), path.relative(ancestor, target));
  if ([target, physical].some((p) => p.split(path.sep).includes('.adw')))
    throw new Error('Output must be outside the immutable document store');
  return physical;
}

export function workspace(root, { agent = process.env.WORKBENCH_AGENT } = {}) {
  const sessionAgent = agent || 'local-' + process.ppid;
  let active;
  async function publish(name, a) {
    let result;
    try {
      result = await runOp(root, name, a);
    } catch (error) {
      if (error.code === 'CONFLICT' && error.details?.headRevision) {
        try {
          error.details.recent = (
            await log(root, {
              frame: a.frame,
              since: a.baseRevision,
              until: error.details.headRevision,
              limit: 6,
            })
          ).events;
        } catch {
          /* Preserve the original conflict even if the context cannot be read. */
        }
      }
      throw error;
    }
    if (a.baseRevision) {
      const merged = Number(result.id.slice(1)) - Number(a.baseRevision.slice(1)) - 1;
      if (merged > 0) {
        result.mergedOverCount = merged;
        try {
          result.mergedOver = (
            await log(root, {
              frame: a.frame,
              since: a.baseRevision,
              until: 'r' + (Number(result.id.slice(1)) - 1),
              limit: 6,
            })
          ).events;
        } catch {
          result.contextHint = 'Revision saved. Use log to read intervening changes.';
        }
      }
    }
    return result;
  }
  async function execute(name, input = {}) {
    if (!Object.hasOwn(catalog, name)) throw new Error('Unknown operation: ' + name);
    let a;
    try {
      a = catalog[name].schema.parse(input);
    } catch (error) {
      // Recipes are long; name the exact case, step and field instead of dumping JSON.
      if (name !== 'replay' || !error?.issues) throw error;
      const where = (p) => p.map((k, i) => (typeof k === 'number' ? `[${k}]` : (i ? '.' : '') + k)).join('');
      throw Object.assign(
        new Error('Invalid replay recipe:\n' + error.issues.map((i) => `- ${where(i.path) || 'recipe'}: ${i.message}`).join('\n')),
        { code: 'INVALID' }
      );
    }
    if (name === 'review') {
      if (a.ref) {
        const match = /^([A-Za-z0-9][A-Za-z0-9_-]{0,79})\/([^#]+)#(.+)$/.exec(a.ref);
        if (!match) throw new Error('Expected frame/file.html#component');
        if (
          (a.frame && a.frame !== match[1]) ||
          (a.file && a.file !== match[2]) ||
          (a.component && a.component !== match[3])
        )
          throw new Error('Conflicting review reference');
        [, a.frame, a.file, a.component] = match;
      }
      if (!a.frame)
        throw new Error('Supply --frame or the component reference copied from the canvas with --ref');
      const frame = await readFrame(root, a.frame);
      const head = frame.revisions.find(
        (r) => r.id === (a.revision && a.revision !== 'latest' ? a.revision : frame.latest)
      );
      if (!head) throw new Error('Select an available revision');
      const headIndex = frame.revisions.indexOf(head);
      const base = a.since ?? frame.revisions[headIndex - 1]?.id;
      const start = base ? frame.revisions.findIndex((r) => r.id === base) : -1;
      if (base && (start === -1 || start > headIndex))
        throw new Error('Select a baseline at or before the review revision');
      const delta = frame.revisions.slice(start + 1, headIndex + 1);
      const targets = new Map();
      for (const revision of delta)
        for (const c of revision.changedComponents ?? []) targets.set(c.file + '#' + c.id, c);
      const automatic = targets.size === 1 ? [...targets.values()][0] : undefined;
      const explicitFile = a.file ?? (a.component ? undefined : automatic?.file);
      const file = explicitFile ?? 'index.html';
      let component = a.component ?? (file === automatic?.file ? automatic?.id : undefined);
      const left = base ?? head.id;
      const query = new URLSearchParams({
        left: a.frame,
        lr: left,
        w: String(a.width ?? 1280),
        h: String(a.height ?? 800),
      });
      if (left !== head.id) {
        query.set('right', a.frame);
        query.set('rr', head.id);
      }
      if (component) {
        if (
          file.split(/[\\/]/).some((part) => !part || part === '.' || part === '..') ||
          !/\.html?$/i.test(file)
        )
          throw new Error('Choose a relative HTML file');
        // Only auto-focus source pages present in both revisions.
        const haveFile = await Promise.all(
          [left, head.id].map(async (r) => {
            const dir = await revisionDir(root, a.frame, r);
            return lstat(path.join(dir, file)).then(
              (x) => x.isFile(),
              () => false
            );
          })
        );
        if (haveFile.every(Boolean)) {
          query.set('component', component);
          query.set('file', file);
        } else if (a.component)
          throw new Error(
            'The requested page is missing from one revision; compare the full frames instead'
          );
        else component = undefined;
      }
      return {
        frame: a.frame,
        from: left,
        to: head.id,
        reason: head.label,
        authors: [...new Set(delta.map((r) => r.agent).filter(Boolean))],
        changes: delta.length,
        focus: component ? file + '#' + component : null,
        view: '/?' + query,
      };
    }
    if (name === 'status') return status(root, a, inventory);
    if (name === 'log') return log(root, a);
    if (['place', 'duplicate', 'component', 'promote', 'archive-frame', 'delete-page'].includes(name)) a.agent ??= sessionAgent;
    if (name === 'promote' || name === 'archive-frame') return boardOp(root, name, a);
    if (name === 'delete-frame') {
      await clearFrameActivity(root, a.frame);
      return runOp(root, 'delete-frame', a);
    }
    if (name === 'delete-page') {
      if (a.moveFramesTo && a.deleteFrames) {
        throw Object.assign(new Error('Supply either moveFramesTo or deleteFrames, not both'), { code: 'INVALID' });
      }
      if (a.moveFramesTo === a.page) {
        throw Object.assign(new Error('moveFramesTo must be a different page than the one being deleted'), { code: 'INVALID' });
      }
      const doc = await documentView(root);
      if (!doc.pages.some((p) => p.id === a.page)) {
        throw Object.assign(new Error(`Page ${a.page} does not exist`), { code: 'NOT_FOUND' });
      }
      if (a.moveFramesTo && !doc.pages.some((p) => p.id === a.moveFramesTo)) {
        throw Object.assign(new Error(`Target page ${a.moveFramesTo} does not exist`), { code: 'NOT_FOUND' });
      }
      const onPage = doc.frames.filter((f) => f.page === a.page);
      const movedFrames = [];
      const deletedFrames = [];
      if (onPage.length) {
        if (a.moveFramesTo) {
          for (const f of onPage) {
            await boardOp(root, 'archive-frame', { frame: f.id, page: a.moveFramesTo, agent: a.agent });
            movedFrames.push(f.id);
          }
        } else if (a.deleteFrames) {
          for (const f of onPage) {
            await clearFrameActivity(root, f.id);
            await runOp(root, 'delete-frame', { frame: f.id });
            deletedFrames.push(f.id);
          }
        } else {
          throw Object.assign(
            new Error(
              `Page ${a.page} still contains ${onPage.length} frame(s) (${onPage.map((f) => f.id).join(', ')}). Supply moveFramesTo or deleteFrames: true.`
            ),
            { code: 'CONFLICT', details: { page: a.page, frames: onPage.map((f) => f.id) } }
          );
        }
      }
      // Recheck membership right before unlinking page to guard against concurrent arrivals.
      const remaining = (await documentView(root)).frames.filter((f) => f.page === a.page);
      if (remaining.length) {
        throw Object.assign(
          new Error(`Page ${a.page} received concurrent frame(s) (${remaining.map((f) => f.id).join(', ')}); retry delete-page.`),
          { code: 'CONFLICT', details: { page: a.page, frames: remaining.map((f) => f.id) } }
        );
      }
      await runOp(root, 'delete-page', { page: a.page });
      return { page: a.page, deleted: true, movedFrames, deletedFrames };
    }
    if (name === 'shared-list') {
      const list = await runOp(root, 'shared-list', {});
      const files = list.latest ? await inventory(await sharedRevisionDir(root, list.latest)) : [];
      return {
        ...list,
        urlBase: list.latest ? `/preview/_shared/${list.latest}/` : null,
        latestUrlBase: list.latest ? '/preview/_shared/latest/' : null,
        files,
      };
    }
    if (name === 'shared-checkout') {
      const dir = await sharedRevisionDir(root, a.revision ?? 'latest');
      const baseRevision = path.basename(path.dirname(dir));
      const dest = await writableDestination(a.dest);
      if (dest.startsWith(dir + path.sep))
        throw new Error('Choose a destination outside the source revision');
      await mkdir(dest);
      try {
        for (const entry of await readdir(dir)) {
          await cp(path.join(dir, entry), path.join(dest, entry), {
            recursive: true,
            errorOnExist: true,
            force: false,
          });
        }
        await writeFile(
          path.join(dest, checkoutFile),
          JSON.stringify({
            document: await realpath(root),
            shared: true,
            agent: a.agent ?? sessionAgent,
            baseRevision,
          }) + '\n'
        );
      } catch (e) {
        await rm(dest, { recursive: true, force: true });
        throw e;
      }
      return { dest, shared: true, baseRevision };
    }
    if (name === 'shared-save') {
      a.sourceDir = path.resolve(a.sourceDir);
      let meta = null;
      try {
        const raw = JSON.parse(await readFile(path.join(a.sourceDir, checkoutFile), 'utf8'));
        if (raw.document !== (await realpath(root)) || !raw.shared) {
          throw new Error('Checkout belongs to a different document or is not a shared-kit checkout');
        }
        meta = raw;
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      if (meta && a.baseRevision && meta.baseRevision !== a.baseRevision)
        throw new Error('Base revision differs from the shared checkout. Check out the current revision before reconciling.');
      a.baseRevision ??= meta?.baseRevision;
      a.agent ??= agent || meta?.agent || sessionAgent;
      const result = await runOp(root, 'shared-save', a);
      if (meta && Number(result.id.slice(1)) === Number(meta.baseRevision.slice(1)) + 1) {
        const marker = path.join(a.sourceDir, checkoutFile),
          tmp = marker + '.' + randomUUID();
        try {
          await writeFile(tmp, JSON.stringify({ ...meta, baseRevision: result.id }) + '\n');
          await rename(tmp, marker);
        } catch { /* Non-fatal checkout marker advance failure */ } finally {
          await rm(tmp, { force: true }).catch(() => {});
        }
      }
      return result;
    }
    if (name === 'audit') {
      const outputDir = a.outputDir ? await writableDestination(a.outputDir) : null;
      const { audit } = await import('./audit.mjs');
      return audit(root, { ...a, outputDir });
    }
    if (name === 'component') return publish(name, a);
    if (name === 'components')
      return listComponents(root, a.frame, a.revision ?? 'latest', a.file ?? 'index.html');
    if (name === 'list') return documentView(root);
    if (Object.hasOwn(boardEntries, name)) return boardOp(root, name, a);
    if (name === 'guide') {
      let skill;
      try {
        skill = await readFile(new URL('../SKILL.md', import.meta.url), 'utf8');
      } catch {
        skill = await readFile(new URL('../.agents/skills/design-workbench/SKILL.md', import.meta.url), 'utf8');
      }
      let project = null;
      try {
        project = await readFile(path.join(root, 'DESIGN.md'), 'utf8');
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
      return { skill, project };
    }
    if (name === 'serve') {
      active ??= serve(root, a.port ?? 0).catch((e) => {
        active = undefined;
        throw e;
      });
      return { url: (await active).url };
    }
    if (name === 'checkout' || name === 'inspect') {
      const dir = await revisionDir(root, a.frame, a.revision ?? 'latest');
      if (name === 'inspect')
        return { dir, revision: path.basename(path.dirname(dir)), files: await inventory(dir) };
      const dest = await writableDestination(a.dest);
      if (dest.startsWith(dir + path.sep))
        throw new Error('Choose a destination outside the source revision');
      await mkdir(dest);
      try {
        for (const entry of await readdir(dir)) {
          await cp(path.join(dir, entry), path.join(dest, entry), {
            recursive: true,
            errorOnExist: true,
            force: false,
          });
        }
        await writeFile(
          path.join(dest, '.workbench-checkout.json'),
          JSON.stringify({
            document: await realpath(root),
            frame: a.frame,
            agent: a.agent ?? sessionAgent,
            baseRevision: path.basename(path.dirname(dir)),
          }) + '\n'
        );
      } catch (e) {
        await rm(dest, { recursive: true, force: true });
        throw e;
      }
      const baseRevision = path.basename(path.dirname(dir));
      const context = await status(root, { frame: a.frame, baseRevision, limit: 3 }, inventory);
      return {
        dest,
        baseRevision,
        head: context.head,
        activity: context.activity,
        recent: context.recent,
      };
    }
    if (name === 'compare') {
      const maps = await Promise.all(
        [a.left, a.right].map(async (ref) => {
          const dir = await revisionDir(root, ref.frame, ref.revision);
          ref.revision = path.basename(path.dirname(dir));
          return new Map((await inventory(dir)).map((f) => [f.path, f.sha256]));
        })
      );
      const [left, right] = maps;
      const changed = [...new Set([...left.keys(), ...right.keys()])]
        .sort()
        .filter((f) => left.get(f) !== right.get(f));
      const query = new URLSearchParams({
        left: a.left.frame,
        lr: a.left.revision,
        right: a.right.frame,
        rr: a.right.revision,
        w: String(a.width ?? 1280),
        h: String(a.height ?? 800),
      });
      return { left: a.left, right: a.right, changed, view: '/?' + query };
    }
    if (name === 'capture') {
      const dir = await revisionDir(root, a.frame, a.revision ?? 'latest');
      const revision = path.basename(path.dirname(dir));
      const output = await writableDestination(a.output);
      const { capture } = await import('./render.mjs');
      const tmp = await serve(root);
      try {
        const result = await capture(
          tmp.url + '/preview/' + encodeURIComponent(a.frame) + '/' + revision + '/index.html',
          { ...a, output }
        );
        return { ...result, frame: a.frame, revision };
      } finally {
        await tmp.close();
      }
    }
    if (name === 'replay') {
      const { replay, stageDraft, checkRecipe, checkRelativeHtml, invalid } = await import('./replay.mjs');
      checkRecipe(a.cases);
      const file = checkRelativeHtml(a.file ?? 'index.html');
      if (a.sourceDir && a.revision) throw invalid('Choose either a saved revision or a draft sourceDir, not both.');
      if (!a.sourceDir && !a.frame) throw invalid('Supply the frame of a saved revision, or a draft sourceDir.');
      const outputDir = await writableDestination(a.outputDir);
      const encoded = file.split('/').map(encodeURIComponent).join('/');
      if (a.sourceDir) {
        const draft = await stageDraft(a.sourceDir);
        try {
          const exists = await lstat(path.join(draft.dir, file)).then((x) => x.isFile(), () => false);
          if (!exists) throw invalid(`The draft has no ${file}.`);
          const result = await replay({ origin: draft.server.url, targetPath: draft.server.base + encoded, bundle: draft.server.base, cases: a.cases, outputDir });
          return { frame: a.frame ?? null, revision: null, source: 'draft', sourceDir: path.resolve(a.sourceDir), file, outputDir, ...result };
        } finally {
          await draft.server.close();
          await draft.cleanup();
        }
      }
      const dir = await revisionDir(root, a.frame, a.revision ?? 'latest');
      const revision = path.basename(path.dirname(dir));
      const exists = await lstat(path.join(dir, file)).then((x) => x.isFile(), () => false);
      if (!exists) throw invalid(`${a.frame} ${revision} has no ${file}.`);
      const host = await serve(root);
      try {
        const bundle = '/preview/' + encodeURIComponent(a.frame) + '/' + encodeURIComponent(revision) + '/';
        const result = await replay({ origin: host.url, targetPath: bundle + encoded, bundle, cases: a.cases, outputDir, allowShared: true });
        return { frame: a.frame, revision, source: 'revision', file, outputDir, ...result };
      } finally {
        await host.close();
      }
    }
    if (name === 'save') {
      a.sourceDir = path.resolve(a.sourceDir);
      const meta = await checkoutInfo(root, a.sourceDir, a.frame);
      if (meta && a.baseRevision && meta.baseRevision !== a.baseRevision)
        throw new Error(
          'Base revision differs from the checkout. Check out the current revision before reconciling.'
        );
      a.baseRevision ??= meta?.baseRevision;
      a.agent ??= agent || meta?.agent || sessionAgent;
      const result = await publish(name, a);
      // An intervening merge may have added files absent from this working copy.
      // Advance only if this snapshot directly follows its own starting revision.
      if (meta && Number(result.id.slice(1)) === Number(meta.baseRevision.slice(1)) + 1) {
        const marker = path.join(a.sourceDir, checkoutFile),
          tmp = marker + '.' + randomUUID();
        try {
          await writeFile(tmp, JSON.stringify({ ...meta, baseRevision: result.id }) + '\n');
          await rename(tmp, marker);
        } catch {
          result.checkoutHint =
            'Saved ' +
            result.id +
            '. Refresh your working copy before continuing; its base marker could not be advanced.';
        } finally {
          await rm(tmp, { force: true }).catch(() => {});
        }
      }
      return result;
    }
    return runOp(root, name, a);
  }
  return {
    execute,
    async close() {
      if (active) await (await active).close();
      active = undefined;
    },
  };
}
