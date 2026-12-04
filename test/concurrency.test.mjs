import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { listComponents, readFrame, revisionDir, runOp } from '../src/core.mjs';

const exec = promisify(execFile);
const childCore = new URL('../src/core.mjs', import.meta.url).href;
async function child(root, op, args) {
  const code = `import {runOp} from '${childCore}'; const [root,op,args]=process.argv.slice(1);try{console.log(JSON.stringify(await runOp(root,op,JSON.parse(args))))}catch(e){console.log(JSON.stringify({code:e.code,message:e.message}))}`;
  const result = await exec(process.execPath, [
    '--input-type=module',
    '-e',
    code,
    root,
    op,
    JSON.stringify(args),
  ]);
  return JSON.parse(result.stdout);
}
const slot = (name, text) => `<!-- wb:component ${name} -->${text}<!-- /wb:component -->`;
const doc = (title, action) => '<body>' + slot('title', title) + slot('action', action) + '</body>';
async function setup(t) {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'adw-merge-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'doc'),
    source = path.join(tmp, 'source'),
    frame = 'test';
  await mkdir(source);
  await writeFile(path.join(source, 'index.html'), doc('Hello', 'Save'));
  await writeFile(path.join(source, 'theme.css'), 'a{}');
  await runOp(root, 'init', { title: 'Merge test' });
  await runOp(root, 'frame', { id: frame, title: 'Screen', scratch: true });
  const args = { frame, label: 'edit', baseRevision: 'r1' };
  await runOp(root, 'save', { frame, label: 'base', sourceDir: source });
  const read = async (name = 'index.html', rev = 'latest') =>
    readFile(path.join(await revisionDir(root, frame, rev), name), 'utf8');
  return { tmp, root, source, args, read };
}

test('separate processes merge components in one HTML file and independent file edits', async (t) => {
  const { tmp, root, source, args, read } = await setup(t);
  const authors = await Promise.all(
    ['ana', 'ben', 'chi'].map(async (n) => {
      const dir = path.join(tmp, n);
      await cp(source, dir, { recursive: true });
      return dir;
    })
  );
  await writeFile(path.join(authors[0], 'index.html'), doc('Welcome', 'Save'));
  await writeFile(path.join(authors[1], 'index.html'), doc('Hello', 'Submit'));
  await writeFile(path.join(authors[2], 'theme.css'), 'a{color:red}');
  await writeFile(path.join(authors[2], '.workbench-checkout.json'), '{}');
  const published = await Promise.all(
    authors.map((sourceDir) => child(root, 'save', { ...args, sourceDir }))
  );
  assert.deepEqual(published.map((x) => x.id).sort(), ['r2', 'r3', 'r4']);
  assert.equal(await read(), doc('Welcome', 'Submit'));
  assert.equal(await read('theme.css'), 'a{color:red}');
  assert.equal(await read('index.html', 'r1'), doc('Hello', 'Save'));
  await assert.rejects(read('.workbench-checkout.json'), { code: 'ENOENT' });
  const latest = (await runOp(root, 'list')).frames[0].revisions.at(-1);
  assert.equal(latest.baseRevision, 'r1');
  assert.equal(latest.parentRevision, 'r3');
});

test('overlap and stale blind writes fail without changing head', async (t) => {
  const { root, source, args, read } = await setup(t);
  const writes = await Promise.all(
    ['First', 'Second'].map((html) => child(root, 'component', { ...args, component: 'title', html }))
  );
  assert.deepEqual(writes.map((r) => r.code ?? r.id).sort(), ['CONFLICT', 'r2']);
  assert.match(writes.find((r) => r.code).message, /title.*r2/);
  await writeFile(path.join(source, 'index.html'), '<body>' + slot('action', 'Save') + '</body>');
  await assert.rejects(runOp(root, 'save', { ...args, sourceDir: source }), { code: 'CONFLICT' });
  await assert.rejects(runOp(root, 'save', { frame: 'test', label: 'blind', sourceDir: source }), {
    code: 'CONFLICT',
  });
  await assert.rejects(runOp(root, 'save', { ...args, baseRevision: 'latest', sourceDir: source }), {
    code: 'INVALID',
  });
  assert.match(await read(), /First|Second/);
  assert.equal((await runOp(root, 'list')).frames[0].latest, 'r2');
});

test('different agents can append components; duplicate names fail and old snapshots stay readable', async (t) => {
  const { root, args, read } = await setup(t);
  const names = ['banner', 'toolbar', 'help', 'footer'];
  const added = await Promise.all(
    names.map((component) =>
      child(root, 'component', { ...args, component, html: '<p>' + component + '</p>', create: true })
    )
  );
  assert.deepEqual(added.map((x) => x.id).sort(), ['r2', 'r3', 'r4', 'r5']);
  for (const name of names) assert.ok((await read()).includes(slot(name, '<p>' + name + '</p>')));
  assert.equal(await read('index.html', 'r1'), doc('Hello', 'Save'));
  await assert.rejects(
    runOp(root, 'component', { ...args, component: 'help', create: true, html: 'x' }),
    { code: 'CONFLICT' }
  );
});

test('directory deletion versus addition and incompatible HTML reorders conflict', async (t) => {
  const { root, source, args, read } = await setup(t);
  await mkdir(path.join(source, 'images'));
  await writeFile(path.join(source, 'images', 'a'), 'one');
  await writeFile(
    path.join(source, 'index.html'),
    '<body>' + slot('a', '1') + slot('b', '2') + slot('c', '3') + '</body>'
  );
  const first = await runOp(root, 'save', { ...args, sourceDir: source });
  const baseRevision = first.id;
  await writeFile(path.join(source, 'images', 'b'), 'two');
  await writeFile(
    path.join(source, 'index.html'),
    '<body>' + slot('b', '2') + slot('a', '1') + slot('c', '3') + '</body>'
  );
  await runOp(root, 'save', { ...args, sourceDir: source, baseRevision });
  await rm(path.join(source, 'images'), { recursive: true });
  await writeFile(
    path.join(source, 'index.html'),
    '<body>' + slot('a', '1') + slot('b', '2') + slot('c', '3') + '</body>'
  );
  await assert.rejects(
    runOp(root, 'save', { ...args, sourceDir: source, baseRevision }),
    /Overlapping changes in images/
  );
  await mkdir(path.join(source, 'images'));
  await writeFile(path.join(source, 'images', 'a'), 'one');
  await writeFile(
    path.join(source, 'index.html'),
    '<body>' + slot('c', '3') + slot('b', '2') + slot('a', '1') + '</body>'
  );
  await assert.rejects(
    runOp(root, 'save', { ...args, sourceDir: source, baseRevision }),
    /structure change/
  );
  assert.equal(await read('images/b'), 'two');
});

test(
  'killing a writer during staging leaves the current head readable and does not block a subsequent writer',
  { timeout: 10000 },
  async (t) => {
    const { root, source, args, read } = await setup(t);
    // Keep the publisher busy after staging begins; a real separate process dies
    // before it can rename a complete revision into place.
    await writeFile(path.join(source, 'asset.bin'), Buffer.alloc(16 * 1024 * 1024));
    const revisions = path.join(root, '.adw', 'frames', 'test', 'revisions');
    const watcher = watch(revisions);
    t.after(() => watcher.close());
    const code = `import {runOp} from '${childCore}'; await runOp(process.argv[1],'save',JSON.parse(process.argv[2]));`;
    const proc = spawn(
      process.execPath,
      ['--input-type=module', '-e', code, root, JSON.stringify({ ...args, sourceDir: source })],
      { stdio: 'ignore' }
    );
    t.after(() => {
      if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
    });
    watcher.on('change', (event, filename) => {
      if (filename?.startsWith('.stage-')) proc.kill('SIGKILL');
    });
    const [exitCode, signal] = await once(proc, 'exit');
    watcher.close();
    assert.equal(exitCode, null);
    assert.equal(signal, 'SIGKILL');
    assert.equal((await runOp(root, 'list')).frames[0].latest, 'r1');
    assert.equal(await read(), doc('Hello', 'Save'));
    const repaired = await child(root, 'component', { ...args, component: 'action', html: 'Continue' });
    assert.equal(repaired.id, 'r2');
    assert.equal(await read(), doc('Hello', 'Continue'));
  }
);

test('component inventory resolves exact revision and preserves source order', async (t) => {
  const { root, args } = await setup(t);
  await runOp(root, 'component', {
    ...args,
    component: 'footer',
    create: true,
    html: '<footer>Fine print</footer>',
  });
  assert.deepEqual(await listComponents(root, 'test', 'latest'), {
    frame: 'test',
    file: 'index.html',
    revision: 'r2',
    components: ['title', 'action', 'footer'],
  });
  assert.deepEqual((await listComponents(root, 'test', 'r1')).components, ['title', 'action']);
  await assert.rejects(listComponents(root, 'test', 'r1', 'missing.html'), { code: 'NOT_FOUND' });
  await assert.rejects(listComponents(root, 'test', 'r1', '../index.html'), { code: 'INVALID' });
});

test('revision attribution follows the actual parent and conflicts identify the latest revision', async (t) => {
  const { root, args, source } = await setup(t);
  const component = await runOp(root, 'component', {
    ...args,
    agent: 'Ada',
    component: 'action',
    html: 'Send',
  });
  await writeFile(path.join(source, 'index.html'), doc('Bonjour', 'Save'));
  await runOp(root, 'save', { ...args, agent: 'Ben', sourceDir: source });
  const records = (await readFrame(root, 'test')).revisions;
  assert.equal(records[0].agent, 'local');
  assert.deepEqual(records[0].changedComponents, [
    { file: 'index.html', id: 'title' },
    { file: 'index.html', id: 'action' },
  ]);
  for (const [i, agent, id] of [
    [1, 'Ada', 'action'],
    [2, 'Ben', 'title'],
  ]) {
    assert.equal(records[i].agent, agent);
    assert.deepEqual(records[i].changedFiles, ['index.html']);
    assert.equal(records[i].changedFileCount, 1);
    assert.deepEqual(records[i].changedComponents, [{ file: 'index.html', id }]);
    assert.equal(records[i].changedComponentCount, 1);
    assert.equal(records[i].createdAt, new Date(records[i].createdAt).toISOString());
  }
  assert.equal(records[2].parentRevision, component.id);
  assert.equal(records[2].baseRevision, 'r1');
  await assert.rejects(runOp(root, 'component', { ...args, component: 'title', html: 'Extra' }), {
    code: 'CONFLICT',
    details: { frame: 'test', baseRevision: 'r1', headRevision: 'r3' },
  });
  await assert.rejects(runOp(root, 'save', { frame: 'test', sourceDir: source, label: 'blind' }), {
    code: 'CONFLICT',
    details: { frame: 'test', baseRevision: null, headRevision: 'r3' },
  });
});

test('full snapshots append disjoint component groups in publication order and merge existing edits', async (t) => {
  const { tmp, root, source, args, read } = await setup(t);
  const writers = [
    ['notice', 'sidebar'],
    ['legend', 'caption'],
  ];
  const folders = await Promise.all(
    writers.map(async (names, index) => {
      const dir = path.join(tmp, 'author-' + index);
      await cp(source, dir, { recursive: true });
      const existing = index === 0 ? doc('Welcome', 'Save') : doc('Hello', 'Send');
      await writeFile(
        path.join(dir, 'index.html'),
        existing.replace('</body>', names.map((n) => slot(n, n)).join('\n') + '\n</body>')
      );
      return dir;
    })
  );
  const result = await Promise.all(
    folders.map((sourceDir) => child(root, 'save', { ...args, sourceDir }))
  );
  assert.deepEqual(result.map((r) => r.id).sort(), ['r2', 'r3']);
  const ordered = result[0].id === 'r2' ? writers : writers.slice().reverse();
  const expected = doc('Welcome', 'Send').replace(
    '</body>',
    ordered
      .flat()
      .map((n) => slot(n, n))
      .join('\n') + '\n</body>'
  );
  assert.equal(await read(), expected);
  // Adding prose alongside a new component makes the concurrent layout ambiguous.
  await writeFile(
    path.join(source, 'index.html'),
    doc('Hello', 'Save').replace('</body>', '<hr>' + slot('contact', 'Call') + '</body>')
  );
  await assert.rejects(runOp(root, 'save', { ...args, sourceDir: source }), /structure change/);
  await writeFile(
    path.join(source, 'index.html'),
    doc('Hello', 'Save').replace('</body>', slot('legend', 'Different') + '</body>')
  );
  await assert.rejects(runOp(root, 'save', { ...args, sourceDir: source }), /legend/);
  assert.equal((await readFrame(root, 'test')).latest, 'r3');
});
