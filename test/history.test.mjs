import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { workspace } from '../src/commands.mjs';

test('two named agents see activity, dirty files, intervening authors and scoped conflict history', async (t) => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'workbench-status-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const root = path.join(temp, 'doc'),
    source = path.join(temp, 'first'),
    checkout = path.join(temp, 'working');
  await mkdir(source);
  await writeFile(
    path.join(source, 'index.html'),
    '<body><!-- wb:component title --><h1>Title</h1><!-- /wb:component --><!-- wb:component action -->OK<!-- /wb:component --></body>'
  );
  const a = workspace(root, { agent: 'type-agent' }).execute,
    b = workspace(root, { agent: 'control-agent' }).execute;
  await a('init', { title: 'Two writers' });
  await a('page', { id: 'main', title: 'Main' });
  await a('frame', { id: 'review', page: 'main', title: 'Review' });
  await a('save', { frame: 'review', sourceDir: source, label: 'Create screen' });
  const activity = await b('begin', {
    frame: 'review',
    agent: 'control-agent',
    label: 'Designing action',
  });
  t.after(() => b('finish', { frame: 'review', token: activity.token }).catch(() => {}));
  const initial = await a('checkout', { frame: 'review', dest: checkout });
  assert.equal(initial.activity[0].agent, 'control-agent');
  await b('component', {
    frame: 'review',
    baseRevision: 'r1',
    component: 'action',
    html: 'Accept',
    label: 'Clarify action',
  });
  const f = path.join(checkout, 'index.html');
  await writeFile(f, (await readFile(f, 'utf8')).replace('<h1>Title</h1>', '<h1>Review</h1>'));
  const state = await a('status', { sourceDir: checkout });
  assert.equal(state.behind, 1);
  assert.equal(state.recent[0].agent, 'control-agent');
  assert.deepEqual(state.workingChanges, [{ file: 'index.html', change: 'modified' }]);
  const merged = await a('save', { frame: 'review', sourceDir: checkout, label: 'Name review' });
  assert.equal(merged.id, 'r3');
  assert.equal(merged.mergedOver[0].agent, 'control-agent');
  const changes = (await b('log', { frame: 'review', since: 'r1' })).events;
  assert.deepEqual(
    changes.map((r) => r.agent),
    ['type-agent', 'control-agent']
  );
  assert.deepEqual(changes[0].components, [{ file: 'index.html', id: 'title' }]);
  await assert.rejects(
    b('component', {
      frame: 'review',
      component: 'title',
      baseRevision: 'r1',
      html: 'Wrong',
      label: 'Stale title',
    }),
    (e) =>
      e.code === 'CONFLICT' &&
      e.details.headRevision === 'r3' &&
      e.details.recent.some((row) => row.agent === 'type-agent')
  );
  await b('place', { frame: 'review', page: 'main', x: 12, y: 25 });
  assert.ok(
    (await a('log', { frame: 'review' })).events.some(
      (e) => e.type === 'placement' && e.agent === 'control-agent'
    )
  );
  assert.equal((await a('status', {})).frames[0].head, 'r3');
  const handoff = await a('review', { ref: 'review/index.html#title', since: 'r1' });
  assert.equal(handoff.to, 'r3');
  assert.equal(handoff.focus, 'index.html#title');
  const link = new URL(handoff.view, 'http://localhost');
  assert.equal(link.searchParams.get('component'), 'title');
  assert.equal(link.searchParams.get('lr'), 'r1');
  assert.equal(link.searchParams.get('rr'), 'r3');
  const auto = await b('review', { frame: 'review', since: 'r2' });
  assert.equal(auto.focus, 'index.html#title');
});
