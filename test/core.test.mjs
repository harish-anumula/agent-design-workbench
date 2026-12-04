import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { revisionDir, runOp } from '../src/core.mjs';

async function fixture(t) {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'adw-core-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const root = path.join(workspace, 'doc');
  const source = path.join(workspace, 'source');
  await mkdir(path.join(source, 'assets'), { recursive: true });
  await writeFile(path.join(source, 'index.html'), '<link rel="stylesheet" href="assets/base.css"><p>One</p>');
  await writeFile(path.join(source, 'assets', 'base.css'), 'p { color: red }');
  const op = (name, args) => runOp(root, name, args);
  await op('init', { title: 'Design review' });
  return { workspace, root, source, op };
}

test('page, scratch frame, immutable revisions, promotion, discussion, and comparison', async t => {
  const { op, root, source } = await fixture(t);
  const page = await op('page', { id: 'main', title: 'Main' });
  const frame = await op('frame', { id: 'hero', title: 'Hero', scratch: true });
  assert.ok(Number.isFinite(Date.parse(frame.createdAt)));
  assert.deepEqual(frame, { id: 'hero', title: 'Hero', page: null, scratch: true,createdAt:frame.createdAt });
  assert.deepEqual(await op('list'), {
    title: 'Design review',
    pages: [page],
    frames: [{ ...frame, revisions: [], latest: null }],
    comments: [],
  });

  const first = await op('save', { frame: frame.id, label: 'First', sourceDir: source });
  await writeFile(path.join(source, 'assets', 'base.css'), 'p { color: blue }');
  const second = await op('save', { frame: frame.id, label: 'Second', sourceDir: source, baseRevision: 'r1' });
  assert.deepEqual(first, { id: 'r1', frame: frame.id });
  assert.deepEqual(second, { id: 'r2', frame: frame.id });
  const firstDir = await revisionDir(root, frame.id, first.id);
  const latestDir = await revisionDir(root, frame.id, 'latest');
  assert.equal(latestDir, await revisionDir(root, frame.id));
  assert.match(await readFile(path.join(firstDir, 'index.html'), 'utf8'), /One/);
  assert.equal(await readFile(path.join(firstDir, 'assets', 'base.css'), 'utf8'), 'p { color: red }');
  assert.equal(await readFile(path.join(latestDir, 'assets', 'base.css'), 'utf8'), 'p { color: blue }');

  const promoted = await op('promote', { frame: frame.id, page: page.id });
  assert.deepEqual(promoted, { ...frame, page: page.id, scratch: false });
  assert.deepEqual(await op('promote', { frame: frame.id, page: page.id }), promoted);

  const note = {
    frame: frame.id, revision: first.id, text: 'Keep the spacing', x: 0.125, y: 0.06,
    viewport: { width: 320, height: 720 }, side: 'left', author: 'Reviewer', state: 'open',
  };
  const comment = await op('annotate', note);
  assert.deepEqual(comment, { ...note, id: comment.id, createdAt: comment.createdAt, version: 0, replies: [] });
  const reply = await op('reply', { comment: comment.id, text: 'Updated', revision: second.id });
  const comparison = {
    id: 'review', left: { frame: frame.id, revision: first.id },
    right: { frame: frame.id, revision: second.id }, width: 320, height: 720,
  };
  assert.deepEqual(await op('pin', comparison), comparison);
  assert.deepEqual(await op('pins'), [comparison]);
  assert.deepEqual(await op('comments'), [{ ...comment, replies: [reply] }]);
  const listed = (await op('list')).frames[0];
  assert.equal(listed.latest,'r2');
  assert.deepEqual(listed.revisions.map(r=>r.label), ['First','Second']);
  assert.deepEqual(listed.revisions.map(r=>r.changedFiles), [['assets/base.css','index.html'],['assets/base.css']]);
  assert.equal(listed.revisions[1].agent,'local');
  assert.equal(listed.revisions[1].baseRevision,'r1');
  assert.equal(listed.revisions[1].parentRevision,'r1');
});

test('comment edits preserve the anchor and replies, reject stale writes and remove deleted threads', async t => {
  const { op, source } = await fixture(t);
  await op('frame', { id: 'hero', title: 'Hero', scratch: true });
  await op('save', { frame: 'hero', label: 'First', sourceDir: source });
  const anchor = { frame: 'hero', revision: 'r1', x: 0.35, y: 0.02, viewport: { width: 390, height: 844 }, state: '{"scrollY":50}' };
  const comment = await op('annotate', { ...anchor, text: 'Original' });
  const reply = await op('reply', { comment: comment.id, text: 'Acknowledged' });
  const attempts = await Promise.allSettled(['First edit', 'Second edit'].map(text =>
    op('edit-comment', { comment: comment.id, version: 0, text })));
  assert.deepEqual(attempts.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(attempts.find(result => result.status === 'rejected').reason.code, 'CONFLICT');

  const [edited] = await op('comments');
  for (const [key, value] of Object.entries(anchor)) assert.deepEqual(edited[key], value);
  assert.equal(edited.id, comment.id);
  assert.equal(edited.version, 1);
  assert.deepEqual(edited.replies, [reply]);
  assert.ok(edited.updatedAt);
  await assert.rejects(op('delete-comment', { comment: comment.id, version: 0 }), { code: 'CONFLICT' });
  const removed = await op('delete-comment', { comment: comment.id, version: 1 });
  assert.deepEqual(removed, { id: comment.id, version: 2, deleted: true });
  assert.deepEqual(await op('delete-comment', { comment: comment.id, version: 1 }), removed);
  assert.deepEqual(await op('comments'), []);
  await assert.rejects(op('edit-comment', { comment: comment.id, text: 'Don’t revive' }), { code: 'NOT_FOUND' });
  await assert.rejects(op('reply', { comment: comment.id, text: 'Late reply' }), { code: 'NOT_FOUND' });
});

test('exclusive creation and concurrent revision, promotion, and reply writes', async t => {
  const { op, root, workspace, source } = await fixture(t);
  const newRoot = path.join(workspace, 'concurrent');
  const inits = await Promise.allSettled(['A', 'B'].map(title => runOp(newRoot, 'init', { title })));
  assert.deepEqual(inits.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(inits.find(result => result.status === 'rejected').reason.code, 'CONFLICT');

  const page = { id: 'main', title: 'Main' };
  const pages = await Promise.allSettled([op('page', page), op('page', page)]);
  assert.deepEqual(pages.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(pages.find(result => result.status === 'rejected').reason.code, 'CONFLICT');
  await op('page', { id: 'other', title: 'Other' });
  const frame = { id: 'shared', title: 'Shared', scratch: true };
  const frames = await Promise.allSettled([op('frame', frame), op('frame', frame)]);
  assert.deepEqual(frames.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(frames.find(result => result.status === 'rejected').reason.code, 'CONFLICT');

  await op('save', {frame:frame.id,label:'base',sourceDir:source});
  const [results, promotions] = await Promise.all([
    Promise.all(Array.from({ length: 15 }, (_, index) => (
      op('save', { frame: frame.id, label: `Save ${index}`, sourceDir: source, baseRevision: 'r1' })
    ))),
    Promise.allSettled(['main', 'other'].map(pageId => (
      op('promote', { frame: frame.id, page: pageId })
    ))),
  ]);
  const { latest, revisions } = (await op('list')).frames[0];
  assert.deepEqual(revisions.map(item => item.id), Array.from({ length: 16 }, (_, index) => `r${index + 1}`));
  assert.equal(latest, 'r16');
  for (const [index, result] of results.entries()) {
    assert.equal(revisions.find(item => item.id === result.id).label, `Save ${index}`);
  }

  const firstRevision = await revisionDir(root, frame.id, 'r1');
  assert.match(await readFile(path.join(firstRevision, 'index.html'), 'utf8'), /One/);
  assert.equal(await revisionDir(root, frame.id), await revisionDir(root, frame.id, 'r16'));
  assert.deepEqual(promotions.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(promotions.find(result => result.status === 'rejected').reason.code, 'CONFLICT');
  assert.equal((await op('list')).frames[0].page, promotions.find(result => result.status === 'fulfilled').value.page);

  const comment = await op('annotate', { frame: frame.id, revision: 'r1', text: 'Check', x: 1, y: 0, viewport: { width: 10, height: 10 } });
  await Promise.all(Array.from({ length: 10 }, (_, index) => (
    op('reply', { comment: comment.id, text: String(index) })
  )));
  const saved = (await op('comments'))[0];
  assert.deepEqual(saved.replies.map(reply => reply.text).sort(), ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
});

test('unsafe paths, symlinks, unusable bundles, and bad references leave no revision', async t => {
  const { op, root, source, workspace } = await fixture(t);
  await assert.rejects(op('page', { id: '../escape', title: 'Escape' }), { code: 'INVALID' });
  await assert.rejects(op('frame', { id: 'main', title: 'Main', page: 'missing' }), { code: 'NOT_FOUND' });
  await op('frame', { id: 'main', title: 'Main', scratch: true });
  await assert.rejects(revisionDir(root, 'main', '../../escape'), { code: 'INVALID' });
  await assert.rejects(revisionDir(root, 'main'), { code: 'NOT_FOUND' });

  const outside = path.join(workspace, 'outside.css');
  await writeFile(outside, 'secret');
  const asset = path.join(source, 'assets', 'escape.css');
  await symlink(outside, asset);
  const args = { frame: 'main', label: 'Save', sourceDir: source };
  await assert.rejects(op('save', args), { code: 'INVALID' });
  await assert.rejects(op('save', { ...args, sourceDir: root }), { code: 'INVALID' });
  await assert.rejects(op('save', { ...args, sourceDir: path.join(source, 'assets') }), { code: 'INVALID' });
  assert.deepEqual((await op('list')).frames[0].revisions, []);
  await rm(asset);
  await op('save', args);
  await assert.rejects(op('annotate', { frame: 'main', revision: 'r1', text: 'Invalid', x: 1.01, y: 1, viewport: { width: 10, height: 10 } }), { code: 'INVALID' });
  await assert.rejects(op('pin', { id: 'invalid', left: { frame: 'main', revision: 'r1' }, right: { frame: 'main', revision: 'r9' } }), { code: 'NOT_FOUND' });

  const alternate = path.join(workspace, 'alternate');
  await symlink(root, alternate, 'dir');
  await assert.rejects(runOp(alternate, 'list'), { code: 'INVALID' });

  const saved = await revisionDir(root, 'main');
  await rm(saved, { recursive: true });
  await symlink(source, saved, 'dir');
  await assert.rejects(revisionDir(root, 'main'), { code: 'INVALID' });
});
