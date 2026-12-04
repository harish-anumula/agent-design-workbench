import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const exec = promisify(execFile);
const cliPath = fileURLToPath(new URL('../bin/workbench.mjs', import.meta.url));
const markup = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="assets/design.css"><button id="wide">Example</button>';
const initialCss = 'body { margin: 0 } button { width: 560px }';
const updatedCss = 'body { margin: 0 } button { width: 120px }';
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

async function setup(t) {
  const tmp = await realpath(await mkdtemp(path.join(os.tmpdir(), 'workbench-integration-')));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const doc = path.join(tmp, 'design document');
  const source = path.join(tmp, 'design source');
  const stylesheet = path.join(source, 'assets', 'design.css');
  await mkdir(path.dirname(stylesheet), { recursive: true });
  await writeFile(path.join(source, 'index.html'), markup);
  await writeFile(stylesheet, initialCss);

  function raw(name, ...args) {
    return exec(process.execPath, [cliPath, name, '--doc', doc, ...args], { timeout: 12_000 });
  }

  async function cli(name, args) {
    const flags = args ? ['--json', JSON.stringify(args)] : [];
    return JSON.parse((await raw(name, ...flags)).stdout);
  }

  async function baseline() {
    await cli('init', { title: 'Tapeout' });
    await cli('frame', { id: 'screen', title: 'Draft', scratch: true });
    await cli('save', { frame: 'screen', sourceDir: source, label: 'Overflowing' });
  }

  return { doc, source, stylesheet, tmp, raw, cli, baseline };
}

function serveProcess(t, doc) {
  const child = spawn(process.execPath, [cliPath, 'serve', '--doc', doc, '--port', '0'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
  });
  const started = new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => reject(new Error('Timed out starting the canvas server')), 8_000);
    child.stdout.setEncoding('utf8').on('data', chunk => {
      stdout += chunk;
      try {
        const { url } = JSON.parse(stdout);
        resolve(url);
      } catch (error) {
        if (!(error instanceof SyntaxError)) reject(error);
      }
    });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    closed.then(
      ([code]) => reject(new Error(`Canvas stopped at startup (exit ${code}): ${stderr}`)),
      reject,
    ).finally(() => clearTimeout(timer));
  });
  return { child, closed, started };
}

test('CLI stores revision assets, checks out edits, and keeps pinned comparisons immutable', { timeout: 30_000 }, async t => {
  const { raw, cli, source, stylesheet, tmp } = await setup(t);
  assert.deepEqual(JSON.parse((await raw('init', '--title', '123')).stdout), { title: '123' });
  assert.deepEqual(JSON.parse((await raw('page', '--id', '007', '--title', '456')).stdout), { id: '007', title: '456' });
  await cli('frame', { id: 'screen', title: 'Draft', scratch: true });
  assert.deepEqual(
    await cli('save', { frame: 'screen', sourceDir: source, label: 'First' }),
    { id: 'r1', frame: 'screen' },
  );

  const checkout = path.join(tmp, 'checkout');
  assert.deepEqual(await cli('checkout', { frame: 'screen', revision: 'r1', dest: checkout }), { dest: checkout, baseRevision:'r1', head:'r1', activity:[], recent:[] });
  const checkedOutCss = path.join(checkout, 'assets', 'design.css');
  assert.equal(await readFile(checkedOutCss, 'utf8'), initialCss);
  await writeFile(checkedOutCss, updatedCss);
  assert.deepEqual(
    await cli('save', { frame: 'screen', sourceDir: checkout, label: 'Second' }),
    { id: 'r2', frame: 'screen' },
  );

  const compareArgs = {
    left: { frame: 'screen', revision: 'r1' }, right: { frame: 'screen', revision: 'r2' },
    width: 320, height: 240,
  };
  const comparison = await cli('compare', compareArgs);
  assert.deepEqual(comparison.changed, ['assets/design.css']);
  const view = new URL(comparison.view, 'http://127.0.0.1');
  assert.equal(view.searchParams.get('lr'), 'r1');
  assert.equal(view.searchParams.get('rr'), 'r2');
  assert.deepEqual(await cli('compare', {
    ...compareArgs, right: { frame: 'screen', revision: 'latest' },
  }), comparison);
  const pin = { id: 'baseline', ...compareArgs };
  assert.deepEqual(await cli('pin', pin), pin);

  await writeFile(stylesheet, 'body { background: #fff }');
  await cli('save', { frame: 'screen', sourceDir: source, label: 'Third', baseRevision: 'r2' });
  assert.deepEqual(await cli('compare', { ...compareArgs, left: comparison.left, right: comparison.right }), comparison);
  assert.deepEqual(await cli('pins'), [pin]);
  const { dir, files } = await cli('inspect', compareArgs.left);
  assert.deepEqual(files.map(file => file.path).sort(), ['assets/design.css', 'index.html']);
  assert.equal(await readFile(path.join(dir, 'assets', 'design.css'), 'utf8'), initialCss);
  const archiveAlias = path.join(tmp, 'archive alias');
  await symlink(dir, archiveAlias, 'dir');
  await assert.rejects(cli('checkout', {
    ...compareArgs.left, dest: path.join(archiveAlias, 'nested checkout'),
  }), { code: 1 });
  await assert.rejects(readFile(path.join(dir, 'nested checkout', 'index.html')), { code: 'ENOENT' });

  const comment = await cli('annotate', {
    ...compareArgs.left, text: 'Button is clipped', x: 0.9, y: 0.2,
    viewport: { width: 320, height: 240 }, side: 'left',
  });
  const reply = await cli('reply', { comment: comment.id, revision: 'r2', text: 'Fixed in the second version' });
  assert.deepEqual(await cli('comments'), [{ ...comment, replies: [reply] }]);
  await cli('promote', { frame: 'screen', page: '007' });
  const { frames } = await cli('list');
  assert.equal(frames[0].latest, 'r3');
  assert.equal(frames[0].page, '007');

  await assert.rejects(raw('list', '--extra', 'value'), error => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, /extra/);
    return true;
  });
  await assert.rejects(raw('inspect', '--frame', 'missing'), { code: 1 });
  await assert.rejects(raw('checkout', '--frame', 'screen', '--dest', checkout), { code: 1 });
  assert.equal(await readFile(checkedOutCss, 'utf8'), updatedCss);
});

test('CLI serves document data and revision assets until interrupted', { timeout: 20_000 }, async t => {
  const { baseline, doc } = await setup(t);
  await baseline();
  const { child, started, closed } = serveProcess(t, doc);
  const url = await started;
  assert.match(url, /^http:\/\/127\.0\.0\.1:[1-9]\d*$/);
  const response = await fetch(url + '/api/doc');
  assert.equal(response.status, 200);
  assert.equal((await response.json()).frames[0].latest, 'r1');

  const asset = await fetch(url + '/preview/screen/r1/assets/design.css');
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type'), /^text\/css/);
  assert.equal(await asset.text(), initialCss);
  const page = await fetch(url + '/preview/screen/r1/index.html');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<button id="wide">/);
  assert.equal((await fetch(url + '/preview/screen/r9/index.html')).status, 404);
  assert.equal((await fetch(url + '/preview/screen/r1/assets%2Fdesign.css')).status, 404);

  assert.equal(child.kill('SIGTERM'), true);
  assert.deepEqual(await closed, [0, null]);
  await assert.rejects(fetch(url + '/api/doc'));
});

test('stdio MCP tools report errors and return actual Chromium captures with layout diagnostics', { timeout: 45_000 }, async t => {
  const { baseline, doc, tmp } = await setup(t);
  await baseline();
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [cliPath, 'mcp', '--doc', doc],
    env: process.env.WORKBENCH_CHROMIUM_EXECUTABLE
      ? { WORKBENCH_CHROMIUM_EXECUTABLE: process.env.WORKBENCH_CHROMIUM_EXECUTABLE }
      : undefined,
  });
  const client = new Client({ name: 'workbench-integration', version: '1.0.0' });
  t.after(() => client.close());
  await client.connect(transport);

  const { tools } = await client.listTools();
  const toolNames = tools.map(tool => tool.name);
  assert.ok(toolNames.includes('workbench_capture'));
  assert.ok(toolNames.includes('workbench_serve'));
  assert.ok(toolNames.includes('workbench_comments'));

  async function call(name, args = {}) {
    return client.callTool({ name: 'workbench_' + name, arguments: args });
  }

  function textResult(result) {
    assert.equal(result.isError, undefined, JSON.stringify(result));
    const content = result.content.find(item => item.type === 'text');
    assert.ok(content);
    return JSON.parse(content.text);
  }

  const missing = await call('inspect', { frame: 'missing' });
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /does not exist/);
  const invalid = await call('capture', { frame: 'screen', output: path.join(tmp, 'ignored.png'), width: 20 });
  assert.equal(invalid.isError, true);

  const output = path.join(tmp, 'captures', 'screen.png');
  const captured = await call('capture', { frame: 'screen', revision: 'r1', output, width: 320, height: 240 });
  const result = textResult(captured);
  assert.equal(result.output, output);
  assert.equal(result.width, 320);
  assert.equal(result.height, 240);
  assert.ok(result.findings.some(finding => finding.type === 'document-horizontal-overflow' && finding.overflowPx >= 200));
  assert.ok(result.findings.some(finding => finding.type === 'viewport-clipped-control' && finding.selector === '#wide'));

  const image = captured.content.find(item => item.type === 'image');
  assert.equal(image?.mimeType, 'image/png');
  const bytes = Buffer.from(image.data, 'base64');
  assert.deepEqual(bytes, await readFile(output));
  assert.deepEqual(bytes.subarray(0, pngSignature.length), pngSignature);
  assert.equal(bytes.readUInt32BE(16), 320);
  assert.equal(bytes.readUInt32BE(20), 240);

  const { dir } = textResult(await call('inspect', { frame: 'screen', revision: 'r1' }));
  const index = path.join(dir, 'index.html');
  const outputAlias = path.join(tmp, 'archive alias.png');
  await symlink(index, outputAlias);
  const archiveWrite = await call('capture', {
    frame: 'screen', revision: 'r1', output: outputAlias, width: 320, height: 240,
  });
  assert.equal(archiveWrite.isError, true);
  assert.equal(await readFile(index, 'utf8'), markup);

  const update=textResult(await call('component',{frame:'screen',component:'new-note',html:'<p>A note</p>',label:'Add note',create:true,baseRevision:'r1'}));
  assert.equal(update.id,'r2');
  const contextual=textResult(await call('status',{frame:'screen',baseRevision:'r1'}));
  assert.equal(contextual.behind,1);
  assert.match(contextual.recent[0].agent,/^workbench-integration-/);
  assert.deepEqual(textResult(await call('components',{frame:'screen'})).components,['new-note']);
  const handoff=textResult(await call('review',{ref:'screen/index.html#new-note',since:'r1'}));
  assert.equal(handoff.focus,'index.html#new-note');

  const note = textResult(await call('annotate', {
    frame: 'screen', revision: 'r1', text: 'Check the button', x: 0.25, y: 0.25,
    viewport: { width: 320, height: 240 },
  }));
  const edited = textResult(await call('edit-comment', { comment: note.id, text: 'Check the button label', version: note.version }));
  assert.equal(edited.text, 'Check the button label');
  assert.equal(edited.revision, 'r1');
  const deleted = textResult(await call('delete-comment', { comment: note.id, version: edited.version }));
  assert.equal(deleted.deleted, true);
  assert.deepEqual(textResult(await call('comments')), []);

  const { url } = textResult(await call('serve', { port: 0 }));
  const docResponse = await fetch(url + '/api/doc');
  assert.equal(docResponse.status, 200);
  assert.equal((await docResponse.json()).title, 'Tapeout');
  await client.close();
  await assert.rejects(fetch(url + '/api/doc'));
});
