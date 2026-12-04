import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { runOp, readFrame, revisionDir } from './core.mjs';
import { boardOp, placementHistory } from './board.mjs';

export const checkoutFile = '.workbench-checkout.json';
export async function checkoutInfo(root, sourceDir, frame) {
  let data;
  try {
    data = JSON.parse(await readFile(path.join(sourceDir, checkoutFile), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  if (data.document !== (await realpath(root)) || (frame && data.frame !== frame))
    throw new Error('Checkout belongs to a different document or frame');
  return data;
}

function revisionEvent(frame, revision) {
  return {
    type: 'revision',
    frame,
    revision: revision.id,
    label: revision.label,
    agent: revision.agent ?? null,
    createdAt: revision.createdAt ?? null,
    base: revision.baseRevision ?? null,
    parent: revision.parentRevision ?? null,
    files: revision.changedFiles ?? null,
    components: revision.changedComponents ?? null,
    fileCount: revision.changedFileCount ?? null,
    componentCount: revision.changedComponentCount ?? null,
    ...(revision.source ? { copiedFrom: revision.source } : {}),
  };
}

function after(frame, since) {
  if (!since) return frame.revisions;
  const i = frame.revisions.findIndex((r) => r.id === since);
  if (i < 0) throw new Error('Unknown starting revision ' + since + ' in ' + frame.id);
  return frame.revisions.slice(i + 1);
}

export async function log(root, { frame, since, until, limit = 12 }) {
  if ((since || until) && !frame) throw new Error('Supply a frame when using a starting revision');
  const frames = frame ? [await readFrame(root, frame)] : (await runOp(root, 'list')).frames;
  const events = frames.flatMap((f) => {
    const end = until ? f.revisions.findIndex((r) => r.id === until) : f.revisions.length - 1;
    if (until && end < 0) throw new Error('Unknown end revision ' + until);
    return after({ ...f, revisions: f.revisions.slice(0, end + 1) }, since).map((r) =>
      revisionEvent(f.id, r)
    );
  });
  if (!since && !until) {
    const moves = await placementHistory(root, frame, limit);
    events.push(...moves.map((m) => ({ ...m, type: 'placement' })));
  }
  events.sort(
    (a, b) =>
      (b.createdAt ?? '').localeCompare(a.createdAt ?? '') ||
      (b.frame === a.frame
        ? Number((b.revision ?? 'r0').slice(1)) - Number((a.revision ?? 'r0').slice(1))
        : a.frame.localeCompare(b.frame))
  );
  return { events: events.slice(0, limit) };
}

export async function status(root, args, inventory) {
  const { sourceDir, limit = 6 } = args;
  const checkout = sourceDir ? await checkoutInfo(root, sourceDir, args.frame) : null;
  if (sourceDir && !checkout) throw new Error('This directory has no workbench checkout metadata');
  const frame = args.frame ?? checkout?.frame,
    base = args.baseRevision ?? checkout?.baseRevision;
  if (base && !frame) throw new Error('Supply a frame or checkout with baseRevision');
  const active = await boardOp(root, 'activity', {});
  if (!frame) {
    const doc = await runOp(root, 'list');
    return {
      document: doc.title,
      activity: active,
      frames: doc.frames.map((f) => ({
        frame: f.id,
        head: f.latest,
        agent: f.revisions.at(-1)?.agent ?? null,
        label: f.revisions.at(-1)?.label ?? null,
      })),
    };
  }
  const current = await readFrame(root, frame);
  const changes = after(current, base);
  const result = {
    frame,
    head: current.latest,
    base: base ?? null,
    behind: base ? changes.length : null,
    activity: active.filter((e) => e.frame === frame),
    recent: changes
      .slice(-limit)
      .reverse()
      .map((r) => revisionEvent(frame, r)),
  };
  if (checkout) {
    const baseDir = await revisionDir(root, frame, checkout.baseRevision);
    const [original, working] = await Promise.all([
      inventory(baseDir),
      inventory(path.resolve(sourceDir)),
    ]);
    const before = new Map(original.map((f) => [f.path, f.sha256]));
    const now = new Map(working.filter((f) => f.path !== checkoutFile).map((f) => [f.path, f.sha256]));
    result.workingChanges = [...new Set([...before.keys(), ...now.keys()])]
      .sort()
      .filter((f) => before.get(f) !== now.get(f))
      .map((file) => ({
        file,
        change: !now.has(file) ? 'removed' : !before.has(file) ? 'added' : 'modified',
      }));
  }
  return result;
}

export function shortHistory(op, result) {
  const describe = (e) => {
    if (e.type === 'placement')
      return [
        e.frame,
        'layout #' + e.version,
        e.agent ?? 'unknown',
        e.page ?? 'scratch',
        '(' + e.x + ', ' + e.y + ')',
      ].join('  ');
    const targets = (e.components ?? []).map((c) => c.file + '#' + c.id);
    for (const file of e.files ?? [])
      if (!(e.components ?? []).some((c) => c.file === file)) targets.push(file);
    return [
      e.frame + '@' + e.revision,
      e.agent ?? 'unknown',
      e.label,
      targets.slice(0, 5).join(', ') + (targets.length > 5 ? ' …' : ''),
    ]
      .filter(Boolean)
      .join('  ');
  };
  if (op === 'log')
    return result.events.length ? result.events.map(describe).join('\n') : 'No changes in this range.';
  const text = result.frames
    ? result.frames.map((f) =>
        [f.frame, f.head ?? 'empty', f.agent ?? '', f.label ?? ''].join('  ').trimEnd()
      )
    : [
        result.frame +
          '  head ' +
          (result.head ?? 'empty') +
          (result.base ? '  checkout ' + result.base + '  ' + result.behind + ' behind' : ''),
        ...(result.workingChanges ?? []).map((f) => f.change + '  ' + f.file),
        ...result.recent.map(describe),
      ];
  for (const actor of result.activity)
    text.push('working  ' + actor.agent + '  ' + actor.frame + '  ' + actor.label);
  return text.join('\n');
}
