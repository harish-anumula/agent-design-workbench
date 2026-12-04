import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { workspace } from '../src/commands.mjs';
import { replay, stageDraft } from '../src/replay.mjs';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../bin/workbench.mjs', import.meta.url));
const example = fileURLToPath(new URL('./fixtures/replay-example/', import.meta.url));
const recipe = path.join(example, 'recipe.json');
const pngSize = (bytes) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
const leftovers = async () => (await readdir(os.tmpdir())).filter((n) => n.startsWith('workbench-replay-')).length;

async function setup(t) {
  const tmp = await realpath(await mkdtemp(path.join(os.tmpdir(), 'wb-replay-test-')));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const doc = path.join(tmp, 'doc');
  const run = (op, ...args) => exec(process.execPath, [cli, op, '--doc', doc, ...args], { timeout: 90_000 });
  await run('init', '--title', 'Replay');
  await run('frame', '--id', 'plan', '--title', 'Plan picker', '--scratch', 'true');
  await run('save', '--frame', 'plan', '--sourceDir', example, '--label', 'Plan picker');
  return { tmp, doc, run };
}

test('CLI replays a saved revision recipe: fresh pages, deliberate JS failure and a failed step keep sibling evidence', { timeout: 90_000 }, async (t) => {
  const { tmp, run } = await setup(t);
  const out = path.join(tmp, 'evidence');
  const { stdout } = await run('replay', '--recipe', recipe, '--outputDir', out);
  const result = JSON.parse(stdout);
  assert.equal(result.source, 'revision');
  assert.equal(result.revision, 'r1');
  assert.equal(result.ok, false, 'one case has a failing step');
  const byName = Object.fromEntries(result.cases.map((c) => [c.name, c]));
  assert.deepEqual(Object.keys(byName), ['desktop-quote', 'phone-quote', 'phone-problem', 'missing-control']);

  const desktop = byName['desktop-quote'];
  assert.equal(desktop.ok, true);
  assert.equal(desktop.clean, true);
  assert.deepEqual(desktop.steps.map((s) => s.ok), [true, true, true, true]);
  assert.deepEqual(pngSize(await readFile(desktop.screenshot)), [1280, 800]);

  // Each case starts from a fresh context: phone-quote sees the default seat count, not desktop's 3.
  const phone = byName['phone-quote'];
  assert.equal(phone.ok, true);
  assert.deepEqual(pngSize(await readFile(phone.screenshot)), [390, 844]);
  assert.equal(phone.snapshots.length, 1);
  assert.equal(phone.snapshots[0].path, path.join(result.runDir, 'phone-quote--quoted.png'));
  assert.equal(path.dirname(result.runDir), out, 'each run writes into a fresh directory inside outputDir');
  assert.deepEqual(pngSize(await readFile(phone.snapshots[0].path)), [390, 844]);

  const broken = byName['phone-problem'];
  assert.equal(broken.ok, true, 'the click itself succeeded');
  assert.equal(broken.clean, false);
  assert.match(broken.errors.page[0].message, /reading 'open'/);
  assert.doesNotMatch(broken.errors.page[0].stack, /127\.0\.0\.1/, 'transient origins are stripped');

  const missing = byName['missing-control'];
  assert.equal(missing.ok, false);
  assert.equal(missing.failedStep.index, 1);
  assert.match(missing.failedStep.message, /Step 1 \(click #does-not-exist\): no element matches #does-not-exist/);
  assert.ok((await readFile(missing.screenshot)).length > 0, 'a failed case still has a screenshot');
});

test('replay of a draft folder serves a nested file from a transient copy and reports blocked, failed and ambiguous targets', { timeout: 90_000 }, async (t) => {
  const { tmp, doc } = await setup(t);
  const draft = path.join(tmp, 'draft');
  await mkdir(path.join(draft, 'screens'), { recursive: true });
  const page = `<!doctype html><meta charset="utf-8"><title>Draft</title>
    <h1>Draft detail</h1><button>One</button><button>Two</button>
    <img src="https://example.invalid/remote.png" alt=""><img src="../missing.png" alt="">`;
  await writeFile(path.join(draft, 'screens', 'detail.html'), page);
  const before = createHash('sha256').update(page).digest('hex');
  const leftoversBefore = await leftovers();
  const ws = workspace(doc);
  t.after(() => ws.close());
  const out = path.join(tmp, 'draft-evidence');
  const result = await ws.execute('replay', {
    sourceDir: draft,
    file: 'screens/detail.html',
    outputDir: out,
    cases: [
      { name: 'ambiguous', width: 800, height: 600, steps: [{ action: 'click', selector: 'button' }] },
      { name: 'bad-css', width: 800, height: 600, steps: [{ action: 'click', selector: 'button[' }] },
      { name: 'by-role', width: 390, height: 844, steps: [{ action: 'click', role: 'button', name: 'Two' }, { action: 'waitFor', role: 'heading', name: 'Draft detail' }] },
    ],
  });
  assert.equal(result.source, 'draft');
  assert.equal(result.file, 'screens/detail.html');
  const [ambiguous, badCss, byRole] = result.cases;
  assert.match(ambiguous.failedStep.message, /matches 2 elements/);
  assert.match(badCss.failedStep.message, /not a valid CSS selector/);
  assert.equal(byRole.ok, true);
  assert.deepEqual(byRole.errors.blocked, ['https://example.invalid/remote.png']);
  assert.ok(byRole.errors.requests.some((r) => r.url === '/preview/draft/draft/missing.png' && r.status === 404));
  for (const c of result.cases) assert.ok((await readFile(c.screenshot)).length > 0);
  assert.equal(createHash('sha256').update(await readFile(path.join(draft, 'screens', 'detail.html'))).digest('hex'), before);
  assert.equal(await leftovers(), leftoversBefore, 'the transient copy is removed');
});

test('malformed recipes fail before a browser starts, with the case, step and field named', async (t) => {
  const { tmp, doc } = await setup(t);
  const ws = workspace(doc);
  t.after(() => ws.close());
  const base = { frame: 'plan', outputDir: path.join(tmp, 'never') };
  const reject = (args, pattern) => assert.rejects(ws.execute('replay', { ...base, ...args }), pattern);
  const one = (steps) => ({ cases: [{ name: 'a', width: 400, height: 400, steps }] });
  await reject(one([{ action: 'click', selector: 'text=Save' }]), /cases\[0\]\.steps\[0\]\.selector: Use a plain CSS selector/);
  await reject(one([{ action: 'click', selector: '#a >> #b' }]), /plain CSS selector/);
  await reject(one([{ action: 'evaluate', script: 'alert(1)' }]), /cases\[0\]\.steps\[0\]\.action/);
  await reject(one([{ action: 'press', key: 'Enter; rm -rf' }]), /Use a key such as/);
  await reject(one([{ action: 'wait', ms: 60000 }]), /steps\[0\]\.ms/);
  await reject(one([{ action: 'click' }]), /case "a", step 1 \(click\): add a CSS "selector" or an ARIA "role"/);
  await reject(one([{ action: 'click', name: 'Save' }]), /"name" narrows a "role"/);
  await reject({ cases: [{ name: 'x', width: 400, height: 400 }, { name: 'x', width: 500, height: 400 }] }, /case "x" \(cases\[1\]\) would write x\.png, which case "x" \(cases\[0\]\) already writes/);
  await reject({ cases: [{ name: '../x', width: 400, height: 400 }] }, /cases\[0\]\.name/);
  await reject({ cases: [{ name: 'Plan', width: 400, height: 400 }, { name: 'plan', width: 500, height: 400 }] }, /plan\.png.*ignoring case/);
  await reject({ cases: [
    { name: 'a', width: 400, height: 400, steps: [{ action: 'snapshot', name: 'b' }] },
    { name: 'A--B', width: 400, height: 400 },
  ] }, /case "A--B".*would write A--B\.png, which case "a", step 1 \(snapshot\) already writes/);
  await reject({ ...one(), url: 'https://example.com' }, /Unrecognized key/);
  await reject({ ...one(), file: '../secret.html' }, /relative \.html path/);
  await reject({ ...one(), file: 'missing.html' }, /plan r1 has no missing\.html/);
  await reject({ ...one(), sourceDir: tmp, revision: 'r1' }, /either a saved revision or a draft sourceDir/);
  await reject({ ...one(), outputDir: path.join(doc, '.adw', 'out') }, /outside the immutable document store/);
  await reject({ cases: Array.from({ length: 13 }, (_, i) => ({ name: 'c' + i, width: 400, height: 400 })) }, /cases/);
  await assert.rejects(readdir(path.join(tmp, 'never')), { code: 'ENOENT' });
});

test('stdio MCP replay returns JSON evidence with a bounded number of inline screenshots; single capture is unchanged', { timeout: 90_000 }, async (t) => {
  const { tmp, doc } = await setup(t);
  const transport = new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp', '--doc', doc] });
  const client = new Client({ name: 'replay-test', version: '1.0.0' });
  t.after(() => client.close());
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.ok(tools.some((tool) => tool.name === 'workbench_replay'));
  const result = await client.callTool({
    name: 'workbench_replay',
    arguments: {
      frame: 'plan',
      outputDir: path.join(tmp, 'mcp'),
      inlineImages: 1,
      cases: [
        { name: 'wide', width: 1280, height: 800 },
        { name: 'narrow', width: 390, height: 844, steps: [{ action: 'click', selector: '#quote' }] },
      ],
    },
  });
  assert.equal(result.isError, undefined, JSON.stringify(result));
  const text = JSON.parse(result.content.find((c) => c.type === 'text').text);
  assert.deepEqual(text.cases.map((c) => [c.name, c.ok, c.clean]), [['wide', true, true], ['narrow', true, true]]);
  assert.deepEqual(text.inlinedImages, ['wide']);
  assert.equal(client.getServerVersion().version, JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version);
  const images = result.content.filter((c) => c.type === 'image');
  assert.equal(images.length, 1);
  assert.deepEqual(pngSize(Buffer.from(images[0].data, 'base64')), [1280, 800]);

  const invalid = await client.callTool({ name: 'workbench_replay', arguments: { frame: 'plan', outputDir: path.join(tmp, 'x'), cases: [{ name: 'a', width: 400, height: 400, steps: [{ action: 'click', selector: 'xpath=//a' }] }] } });
  assert.equal(invalid.isError, true);

  const single = await client.callTool({ name: 'workbench_capture', arguments: { frame: 'plan', output: path.join(tmp, 'single.png'), width: 390, height: 844 } });
  assert.equal(single.isError, undefined);
  assert.equal(single.content.filter((c) => c.type === 'image').length, 1);
  assert.equal(JSON.parse(single.content[0].text).revision, 'r1');
});

test('replay never writes through existing files or links in outputDir, including links into the document store', { timeout: 60_000 }, async (t) => {
  const { tmp, doc } = await setup(t);
  const ws = workspace(doc);
  t.after(() => ws.close());
  const { dir } = await ws.execute('inspect', { frame: 'plan', revision: 'r1' });
  const archived = path.join(dir, 'index.html');
  const original = await readFile(archived, 'utf8');
  const out = path.join(tmp, 'shared-output');
  await mkdir(out);
  await symlink(archived, path.join(out, 'phone.png'));
  await writeFile(path.join(out, 'wide.png'), 'keep me');
  await mkdir(path.join(out, 'nested'));
  await symlink(archived, path.join(out, 'nested', 'phone--open.png'));
  const cases = [
    { name: 'phone', width: 390, height: 844, steps: [{ action: 'snapshot', name: 'open' }] },
    { name: 'wide', width: 1280, height: 800 },
  ];
  const first = await ws.execute('replay', { frame: 'plan', outputDir: out, cases });
  const second = await ws.execute('replay', { frame: 'plan', outputDir: out, cases });
  assert.equal(await readFile(archived, 'utf8'), original, 'the archived revision is untouched');
  assert.equal(await readlink(path.join(out, 'phone.png')), archived);
  assert.equal(await readFile(path.join(out, 'wide.png'), 'utf8'), 'keep me');
  assert.notEqual(first.runDir, second.runDir);
  for (const run of [first, second]) {
    assert.equal(path.dirname(run.runDir), await realpath(out));
    for (const c of run.cases) {
      assert.equal(c.ok, true);
      assert.equal(path.dirname(c.screenshot), run.runDir);
      assert.ok((await lstat(c.screenshot)).isFile());
    }
    assert.equal(run.cases[0].snapshots[0].path, path.join(run.runDir, 'phone--open.png'));
  }
});

test('a stalled case is stopped at its deadline with its context closed, and the next case still runs', { timeout: 60_000 }, async (t) => {
  const tmp = await realpath(await mkdtemp(path.join(os.tmpdir(), 'wb-replay-stall-')));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const source = path.join(tmp, 'source');
  await mkdir(source);
  // On ?state=stall the page script never yields, so every page.evaluate would wait forever.
  await writeFile(path.join(source, 'index.html'), `<!doctype html><title>Stall</title><h1>Ready</h1><button id="spin">Spin</button>
    <script>if (location.search.includes('state=stall')) addEventListener('load', () => { for (;;) {} });
    document.querySelector('#spin').addEventListener('click', () => setTimeout(() => { for (;;) {} }, 0));</script>`);
  const draft = await stageDraft(source);
  t.after(async () => { await draft.server.close(); await draft.cleanup(); });
  const started = Date.now();
  const result = await replay({
    origin: draft.server.url, targetPath: draft.server.base + 'index.html', bundle: draft.server.base,
    outputDir: path.join(tmp, 'out'), caseTimeoutMs: 2500,
    cases: [
      { name: 'stalls-on-load', width: 400, height: 400, state: 'state=stall' },
      { name: 'stalls-in-step', width: 400, height: 400, steps: [{ action: 'click', selector: '#spin' }, { action: 'waitFor', role: 'heading', name: 'Ready' }] },
      { name: 'after', width: 400, height: 400, steps: [{ action: 'waitFor', role: 'heading', name: 'Ready' }] },
    ],
  });
  assert.ok(Date.now() - started < 30_000, 'the deadline bounds the whole run');
  const [onLoad, inStep, after] = result.cases;
  for (const stalled of [onLoad, inStep]) {
    assert.equal(stalled.ok, false);
    assert.match(stalled.failedStep.message, /did not finish within 2\.5 s.*browser context was closed/);
    assert.ok(stalled.durationMs < 9000, `stopped promptly (${stalled.durationMs} ms)`);
  }
  assert.ok(['settle', 'open'].includes(onLoad.failedStep.action), onLoad.failedStep.action);
  assert.ok(inStep.failedStep.index >= 1, 'names the step that was running');
  assert.equal(after.ok, true);
  assert.ok((await readFile(after.screenshot)).length > 0);
});

test('replay only reads inside its own preview bundle: other paths, writes and sockets are blocked and listed', { timeout: 60_000 }, async (t) => {
  const { tmp, doc, run } = await setup(t);
  const source = path.join(tmp, 'scoped');
  await mkdir(path.join(source, 'screens'), { recursive: true });
  await writeFile(path.join(source, 'screens', 'next.html'), '<!doctype html><title>Next</title><h1>Next screen</h1>');
  await writeFile(path.join(source, 'index.html'), `<!doctype html><title>Scoped</title><h1>Scoped</h1><a href="screens/next.html">Next</a>
    <script>
      fetch('/api/doc').catch(() => {});
      fetch('../../plan/r1/index.html').catch(() => {});
      fetch('index.html', { method: 'POST', body: 'x' }).catch(() => {});
      try { new WebSocket('ws://' + location.host + '/socket'); } catch {}
    </script>`);
  await run('frame', '--id', 'scoped', '--title', 'Scoped', '--scratch', 'true');
  await run('save', '--frame', 'scoped', '--sourceDir', source, '--label', 'Scoped');
  const ws = workspace(doc);
  t.after(() => ws.close());
  const result = await ws.execute('replay', {
    frame: 'scoped', outputDir: path.join(tmp, 'scoped-out'),
    cases: [{ name: 'scoped', width: 800, height: 600, steps: [{ action: 'wait', ms: 300 }, { action: 'click', role: 'link', name: 'Next' }, { action: 'waitFor', role: 'heading', name: 'Next screen' }] }],
  });
  const [c] = result.cases;
  assert.equal(c.ok, true, JSON.stringify(c.failedStep));
  const blocked = c.errors.blocked;
  assert.ok(blocked.includes('/api/doc'), JSON.stringify(blocked));
  assert.ok(blocked.includes('/preview/plan/r1/index.html'), JSON.stringify(blocked));
  assert.ok(blocked.includes('POST /preview/scoped/r1/index.html'), JSON.stringify(blocked));
  assert.ok(blocked.some((b) => /^WebSocket ws:\/\/127\.0\.0\.1:\d+\/socket$/.test(b)), JSON.stringify(blocked));
  assert.equal(c.clean, false);
});
