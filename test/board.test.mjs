import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { boardOp, placementHistory } from '../src/board.mjs';
import { revisionDir, runOp } from '../src/core.mjs';
import { documentView } from '../src/document-view.mjs';

async function fixture(t) {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'board-proof-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'doc');
  const src = path.join(tmp, 'bundle');
  await mkdir(src);
  await writeFile(path.join(src, 'index.html'), '<h1>First</h1>');
  await runOp(root, 'init', { title: 'Designs' });
  await runOp(root, 'page', { id: 'one', title: 'Page one' });
  await runOp(root, 'page', { id: 'two', title: 'Page two' });
  await runOp(root, 'frame', { id: 'alpha', title: 'Alpha', page: 'one' });
  await runOp(root, 'save', { frame: 'alpha', sourceDir: src, label: 'Initial' });
  return { tmp, root, src };
}

const boardURL = new URL('../src/board.mjs', import.meta.url).href;
function processOp(root, op, args) {
  const script = `
    import { boardOp, placementHistory } from ${JSON.stringify(boardURL)};
    const [root, op, args] = process.argv.slice(1);
    try { console.log(JSON.stringify({result:await boardOp(root,op,JSON.parse(args))})); }
    catch (error) { console.log(JSON.stringify({code:error.code,error:error.message})); }
  `;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      '--input-type=module',
      '-e',
      script,
      root,
      op,
      JSON.stringify(args),
    ]);
    let stdout = '',
      stderr = '';
    child.stdout.on('data', (text) => {
      stdout += text;
    });
    child.stderr.on('data', (text) => {
      stderr += text;
    });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code !== 0) return reject(new Error(stderr));
      try {
        resolve(JSON.parse(stdout));
      } catch (error) {
        reject(error);
      }
    });
  });
}

test('competing processes can never publish two placements with the same base', async (t) => {
  const { root } = await fixture(t);
  const move = { frame: 'alpha', page: 'two', x: -120, y: 48.5, version: 0 };
  const writes = await Promise.all(
    Array.from({ length: 8 }, (_, i) => processOp(root, 'place', { ...move, x: i }))
  );
  assert.equal(writes.filter((write) => write.result).length, 1);
  assert.equal(writes.filter((write) => write.code === 'CONFLICT').length, 7);
  const previous = writes.find((write) => write.result).result;
  assert.deepEqual(await boardOp(root, 'board'), [previous]);
  assert.deepEqual(await boardOp(root, 'place', { ...move, version: previous.version }), {
    ...move,
    version: 2,
  });
  await assert.rejects(boardOp(root, 'place', move), { code: 'CONFLICT' });
  await assert.rejects(boardOp(root, 'place', { ...move, page: 'missing', version: 2 }), {
    code: 'NOT_FOUND',
  });
});

test('duplicate publishes an independently editable r1 and placement atomically', async (t) => {
  const { root, src } = await fixture(t);
  const copy = { frame: 'alpha', revision: 'r1', page: 'two', id: 'beta', x: 80, y: -160 };
  const results = await Promise.all(Array.from({ length: 4 }, () => processOp(root, 'duplicate', copy)));
  assert.equal(results.filter((result) => result.result?.id === 'beta').length, 1);
  assert.equal(results.filter((result) => result.code === 'CONFLICT').length, 3);
  assert.deepEqual(await boardOp(root, 'board'), [
    { frame: 'beta', page: 'two', x: 80, y: -160, version: 1 },
  ]);
  const doc = await runOp(root, 'list');
  assert.equal(doc.frames.find((frame) => frame.id === 'beta').title, 'Alpha copy');
  assert.deepEqual(doc.frames.find((frame) => frame.id === 'beta').revisions[0].source, {
    frame: 'alpha',
    revision: 'r1',
  });
  const source = await revisionDir(root, 'alpha', 'r1'),
    independent = await revisionDir(root, 'beta', 'r1');
  assert.notEqual(
    (await lstat(path.join(source, 'index.html'))).ino,
    (await lstat(path.join(independent, 'index.html'))).ino
  );
  await writeFile(path.join(src, 'index.html'), '<h1>Independent revision</h1>');
  await runOp(root, 'save', { frame: 'beta', sourceDir: src, label: 'Next', baseRevision: 'r1' });
  assert.equal(await readFile(path.join(source, 'index.html'), 'utf8'), '<h1>First</h1>');

  const scratch = await boardOp(root, 'duplicate', { ...copy, id: 'scratch', page: null });
  assert.equal(scratch.page, null);
  assert.equal((await runOp(root, 'list')).frames.find((frame) => frame.id === 'scratch').scratch, true);
  await symlink('/tmp', path.join(source, 'bad-asset'));
  await assert.rejects(boardOp(root, 'duplicate', { ...copy, id: 'broken' }), { code: 'INVALID' });
  assert.equal(
    (await readdir(path.join(root, '.adw', 'frames'))).some(
      (name) => name === 'broken' || name.startsWith('.stage-copy-')
    ),
    false
  );
});

test('activities are ephemeral per writer, expire, and cannot be revived after finish', async (t) => {
  const { root } = await fixture(t);
  const begin = { frame: 'alpha', agent: 'One', label: 'Adding toolbar', ttl: 30 };
  const writers = await Promise.all(
    ['One', 'Two'].map((agent) => processOp(root, 'begin', { ...begin, agent }))
  );
  const [one, two] = writers.map((write) => write.result);
  assert.ok(one.token && two.token);
  assert.notEqual(one.token, two.token);
  const active = await boardOp(root, 'activity');
  assert.equal(active.length, 2);
  assert.ok(active.every((record) => !('token' in record)));
  await runOp(root, 'frame', { id: 'other', page: 'two', title: 'Other' });
  await assert.rejects(boardOp(root, 'heartbeat', { frame: 'other', token: one.token }), {
    code: 'NOT_FOUND',
  });
  await assert.rejects(boardOp(root, 'heartbeat', { frame: 'alpha', token: '../path' }), {
    code: 'INVALID',
  });
  const contenders = await Promise.all(
    ['heartbeat', 'finish'].map((op) => processOp(root, op, { frame: 'alpha', token: one.token }))
  );
  assert.ok(contenders.some((result) => result.result));
  await boardOp(root, 'finish', { frame: 'alpha', token: one.token });
  await assert.rejects(boardOp(root, 'heartbeat', { frame: 'alpha', token: one.token }), {
    code: 'CONFLICT',
  });
  await boardOp(root, 'heartbeat', { frame: 'alpha', token: two.token, label: 'Rendering', ttl: 1 });
  assert.deepEqual(
    (await boardOp(root, 'activity')).map((x) => x.label),
    ['Rendering']
  );
  await delay(1100);
  assert.deepEqual(await boardOp(root, 'activity'), []);
  await assert.rejects(boardOp(root, 'heartbeat', { frame: 'alpha', token: two.token }), {
    code: 'CONFLICT',
  });
  assert.deepEqual((await readdir(root)).sort(), ['.adw']);
});

test('placement history records actors and time across frames and reads legacy files', async (t) => {
  const { root } = await fixture(t);
  await boardOp(root, 'place', { frame: 'alpha', page: 'one', x: -8, y: 2 });
  const legacyPath = path.join(root, '.adw', 'frames', 'alpha', 'layout', '1.json');
  const legacy = JSON.parse(await readFile(legacyPath, 'utf8'));
  delete legacy.createdAt;
  delete legacy.agent;
  await writeFile(legacyPath, JSON.stringify(legacy));
  await boardOp(root, 'place', { frame: 'alpha', page: 'one', x: 25, y: 20, version: 1, agent: 'Ada' });
  await delay(4);
  await boardOp(root, 'duplicate', {
    frame: 'alpha',
    revision: 'r1',
    page: 'two',
    id: 'beta',
    x: 25,
    y: 25,
    agent: 'Lin',
  });
  const history = await placementHistory(root, undefined, 2);
  assert.deepEqual(
    history.map((x) => [x.frame, x.version, x.agent]),
    [
      ['beta', 1, 'Lin'],
      ['alpha', 2, 'Ada'],
    ]
  );
  assert.ok(history.every((x) => Number.isFinite(Date.parse(x.createdAt))));
  const frameHistory = await placementHistory(root, 'alpha');
  assert.deepEqual(
    frameHistory.map((x) => x.agent),
    ['Ada', null]
  );
  assert.equal(frameHistory[1].createdAt, null);
  await assert.rejects(placementHistory(root, '../path'), { code: 'INVALID' });
});

test('a scratch promotion and a stale human move share one atomic placement chain', async (t) => {
  const { root } = await fixture(t);
  const op = (name, args) => boardOp(root, name, args);
  await runOp(root, 'frame', { id: 'pad', title: 'Draft study', scratch: true });
  await op('place', { frame: 'pad', page: null, x: -15, y: 25, version: 0 });
  const [promotion, move] = await Promise.all([
    processOp(root, 'promote', { frame: 'pad', page: 'one', agent: 'Designer', version: 1 }),
    processOp(root, 'place', {
      frame: 'pad',
      page: 'two',
      x: 100,
      y: 250,
      agent: 'Reviewer',
      version: 1,
    }),
  ]);
  assert.equal([promotion, move].filter((r) => r.result).length, 1);
  assert.equal([promotion, move].filter((r) => r.code === 'CONFLICT').length, 1);
  const expected = promotion.result ? 'one' : 'two';
  const frame = (await documentView(root)).frames.find((f) => f.id === 'pad');
  assert.equal(frame.page, expected);
  assert.equal(frame.scratch, false);
  const history = await placementHistory(root, 'pad');
  assert.equal(history.length, 2);
  assert.equal(history[0].agent, promotion.result ? 'Designer' : 'Reviewer');
  assert.deepEqual(await op('promote', { frame: 'pad', page: expected }), {
    id: 'pad',
    title: 'Draft study',
    scratch: false,
    page: expected,
  });
  assert.equal((await placementHistory(root, 'pad')).length, 2);
  await assert.rejects(op('promote', { frame: 'pad', page: expected === 'one' ? 'two' : 'one' }), {
    code: 'CONFLICT',
  });
  await runOp(root, 'frame', { id: 'unplaced', title: 'Unplaced', scratch: true });
  await op('promote', { frame: 'unplaced', page: 'one' });
  const unplaced = (await op('board')).find((p) => p.frame === 'unplaced');
  assert.ok(unplaced.x >= 1460);
  assert.equal(unplaced.version, 1);
  await runOp(root, 'frame', { id: 'legacy', title: 'Old scratch', scratch: true });
  await runOp(root, 'promote', { frame: 'legacy', page: 'one' });
  assert.equal((await op('promote', { frame: 'legacy', page: 'one' })).page, 'one');
  assert.equal((await placementHistory(root, 'legacy')).length, 0);
});
