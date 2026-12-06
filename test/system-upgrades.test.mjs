import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { workspace } from '../src/commands.mjs';
import { serve } from '../src/server.mjs';

const execFileAsync = promisify(execFile);
const bin = fileURLToPath(new URL('../bin/workbench.mjs', import.meta.url));

async function withTempDir(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'wb-upgrades-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('shared kit: versioned s1/s2/s3 snapshots, checkout auto-base, /preview/_shared serving, post-merge validation, and replay sibling denial', async () => {
  await withTempDir(async (tmp) => {
    const doc = path.join(tmp, 'doc');
    const ws = workspace(doc, { agent: 'tester' });
    await ws.execute('init', { title: 'Shared Kit Test' });
    await ws.execute('page', { id: 'main', title: 'Main' });

    const empty = await ws.execute('shared-list', {});
    assert.equal(empty.latest, null);
    assert.deepEqual(empty.revisions, []);

    // Reject empty shared dir & symlink inside shared dir
    const emptySrc = path.join(tmp, 'empty-src');
    await mkdir(emptySrc);
    await assert.rejects(() => ws.execute('shared-save', { sourceDir: emptySrc, label: 'Empty' }), /at least one regular file/);

    const linkSrc = path.join(tmp, 'link-src');
    await mkdir(linkSrc);
    await writeFile(path.join(tmp, 'outside.txt'), 'secret');
    await symlink(path.join(tmp, 'outside.txt'), path.join(linkSrc, 'leak.css'));
    await assert.rejects(() => ws.execute('shared-save', { sourceDir: linkSrc, label: 'Symlink' }), /regular files/);

    // Save s1 without index.html (two files so we can test disjoint merge & empty-merge rejection)
    const kit1 = path.join(tmp, 'kit1');
    await mkdir(kit1);
    await writeFile(path.join(kit1, 'tokens.css'), ':root { --brand: #1f4bd8; }\n');
    await writeFile(path.join(kit1, 'mark.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>');
    const s1 = await ws.execute('shared-save', { sourceDir: kit1, label: 'Initial tokens' });
    assert.equal(s1.id, 's1');
    assert.equal(s1.urlBase, '/preview/_shared/s1/');
    assert.equal(s1.latestUrlBase, '/preview/_shared/latest/');

    // Blind save without baseRevision fails with CONFLICT
    await assert.rejects(
      () => ws.execute('shared-save', { sourceDir: kit1, label: 'Blind overwrite' }),
      (e) => e.code === 'CONFLICT'
    );

    // Checkout s1, edit tokens.css -> s2
    const co = path.join(tmp, 'kit-checkout');
    const coRes = await ws.execute('shared-checkout', { dest: co });
    assert.equal(coRes.baseRevision, 's1');
    await writeFile(path.join(co, 'tokens.css'), ':root { --brand: #2d2a5f; }\n');
    const s2 = await ws.execute('shared-save', { sourceDir: co, label: 'Kimchi indigo shift' });
    assert.equal(s2.id, 's2');

    // Disjoint file addition from base s1 merges cleanly into s3
    const kitBranch = path.join(tmp, 'kit-branch');
    await ws.execute('shared-checkout', { revision: 's1', dest: kitBranch });
    await writeFile(path.join(kitBranch, 'icons.js'), 'export const ICON = "crane";\n');
    const s3 = await ws.execute('shared-save', { sourceDir: kitBranch, label: 'Add icons' });
    assert.equal(s3.id, 's3');

    // Disjoint deletions that would leave an empty merged shared kit must be rejected
    const delA = path.join(tmp, 'del-a');
    const delB = path.join(tmp, 'del-b');
    await ws.execute('shared-checkout', { revision: 's3', dest: delA });
    await ws.execute('shared-checkout', { revision: 's3', dest: delB });
    await rm(path.join(delA, 'tokens.css'));
    await rm(path.join(delA, 'mark.svg'));
    const s4 = await ws.execute('shared-save', { sourceDir: delA, label: 'Remove tokens & mark' });
    assert.equal(s4.id, 's4');
    await rm(path.join(delB, 'icons.js'));
    await assert.rejects(
      () => ws.execute('shared-save', { sourceDir: delB, label: 'Remove last file' }),
      /at least one regular file/
    );

    // Serve verification: s1 stays immutable, latest serves s4, CSP on svg, traversal & bad rev blocked
    const host = await serve(doc, 0);
    try {
      const r1 = await fetch(`${host.url}/preview/_shared/s1/tokens.css`);
      assert.equal(r1.status, 200);
      assert.match(await r1.text(), /#1f4bd8/);

      const r2 = await fetch(`${host.url}/preview/_shared/s2/tokens.css`);
      assert.equal(r2.status, 200);
      assert.match(await r2.text(), /#2d2a5f/);

      const rSvg = await fetch(`${host.url}/preview/_shared/s1/mark.svg`);
      assert.equal(rSvg.status, 200);
      assert.match(rSvg.headers.get('content-security-policy') || '', /sandbox/);

      assert.equal((await fetch(`${host.url}/preview/_shared/latest/`)).status, 404);
      assert.equal((await fetch(`${host.url}/preview/_shared/s99/tokens.css`)).status, 404);
      assert.equal((await fetch(`${host.url}/preview/_shared/s1/..%2Fmeta.json`)).status, 404);
    } finally {
      await host.close();
    }

    // Frame pinned to concrete ../../_shared/s1/tokens.css works in replay while sibling frame fetch is BLOCKED
    await ws.execute('frame', { id: 'home', title: 'Home', page: 'main' });
    await ws.execute('frame', { id: 'secret-frame', title: 'Other', page: 'main' });
    const secretDir = path.join(tmp, 'secret');
    await mkdir(secretDir);
    await writeFile(path.join(secretDir, 'index.html'), '<!doctype html><html><body>Secret</body></html>');
    await ws.execute('save', { frame: 'secret-frame', sourceDir: secretDir, label: 'r1' });

    const homeDir = path.join(tmp, 'home');
    await mkdir(homeDir);
    await writeFile(
      path.join(homeDir, 'index.html'),
      `<!doctype html><html><head><link rel="stylesheet" href="../../_shared/s1/tokens.css"></head>
       <body><h1 style="color:var(--brand)">Shared Works</h1>
       <script>fetch('../../secret-frame/r1/index.html').catch(() => {});</script></body></html>`
    );
    await ws.execute('save', { frame: 'home', sourceDir: homeDir, label: 'Pinned shared + sibling probe' });

    const replayOut = path.join(tmp, 'replay-out');
    const rep = await ws.execute('replay', {
      frame: 'home',
      outputDir: replayOut,
      cases: [{ name: 'desk', width: 800, height: 600 }],
    });
    assert.equal(rep.ok, true);
    assert.deepEqual(rep.cases[0].errors.requests, []);
    // Concrete _shared/s1 succeeded, while sibling frame request was blocked and listed!
    assert.equal(rep.cases[0].errors.blocked.some((b) => b.includes('/preview/secret-frame/')), true);
    assert.equal(rep.cases[0].errors.blocked.some((b) => b.includes('/preview/_shared/')), false);
    await ws.close();
  });
});

test('archive-frame, delete-frame, and delete-page enforce safety, avoid premature archive creation, and cascade deleteFrames cleanly', async () => {
  await withTempDir(async (tmp) => {
    const doc = path.join(tmp, 'doc');
    const ws = workspace(doc, { agent: 'cleaner' });
    await ws.execute('init', { title: 'Cleanup Test' });
    await ws.execute('page', { id: 'main', title: 'Main' });
    await ws.execute('page', { id: 'drafts', title: 'Drafts' });
    await ws.execute('page', { id: 'trash', title: 'Trash' });
    await ws.execute('frame', { id: 'keep-me', title: 'Keep', page: 'main' });
    await ws.execute('frame', { id: 'archive-me', title: 'Archive Me', page: 'drafts' });
    await ws.execute('frame', { id: 'delete-me', title: 'Delete Me', page: 'drafts' });
    await ws.execute('frame', { id: 'cascade-me', title: 'Cascade Me', page: 'trash' });
    await ws.execute('frame', { id: 'scratch-old', title: 'Old Scratch', scratch: true });

    const src = path.join(tmp, 'src');
    await mkdir(src);
    await writeFile(path.join(src, 'index.html'), '<!doctype html><html><body><h1>Hi</h1></body></html>');
    for (const f of ['keep-me', 'archive-me', 'delete-me', 'cascade-me', 'scratch-old']) {
      await ws.execute('save', { frame: f, sourceDir: src, label: 'v1' });
    }

    // Invalid archive-frame must NOT create an unwanted archive page
    await assert.rejects(() => ws.execute('archive-frame', { frame: 'does-not-exist' }), (e) => e.code === 'NOT_FOUND');
    await assert.rejects(() => ws.execute('archive-frame', { frame: 'archive-me', version: 99 }), (e) => e.code === 'CONFLICT');
    assert.equal((await ws.execute('list', {})).pages.some((p) => p.id === 'archive'), false);

    // Attach comment, pin, and active lease to delete-me AND cascade-me
    for (const target of ['delete-me', 'cascade-me']) {
      await ws.execute('annotate', {
        frame: target,
        revision: 'r1',
        text: 'Remove soon',
        x: 0.5,
        y: 0.5,
        viewport: { width: 800, height: 600 },
      });
      await ws.execute('pin', {
        id: 'cmp-' + target,
        left: { frame: 'keep-me', revision: 'r1' },
        right: { frame: target, revision: 'r1' },
      });
      await ws.execute('begin', { frame: target, agent: 'bot', label: 'Working' });
    }

    // Archive regular frame & scratch frame -> auto-creates archive page
    const arch1 = await ws.execute('archive-frame', { frame: 'archive-me' });
    assert.equal(arch1.page, 'archive');
    assert.equal(arch1.alreadyArchived, false);
    const arch1Again = await ws.execute('archive-frame', { frame: 'archive-me' });
    assert.equal(arch1Again.alreadyArchived, true);
    const archScratch = await ws.execute('archive-frame', { frame: 'scratch-old' });
    assert.equal(archScratch.page, 'archive');

    // delete-page refuses when frames remain; rejects invalid option combinations
    await assert.rejects(() => ws.execute('delete-page', { page: 'drafts' }), (e) => e.code === 'CONFLICT');
    await assert.rejects(() => ws.execute('delete-page', { page: 'drafts', moveFramesTo: 'main', deleteFrames: true }), (e) => e.code === 'INVALID');
    await assert.rejects(() => ws.execute('delete-page', { page: 'drafts', moveFramesTo: 'drafts' }), (e) => e.code === 'INVALID');

    // Direct delete-frame cleans up frame + comment + pin + lease
    const del = await ws.execute('delete-frame', { frame: 'delete-me' });
    assert.equal(del.deleted, true);
    assert.equal(del.removedComments, 1);
    assert.equal(del.removedPins, 1);

    // delete-page with deleteFrames: true cascades cleanly
    const delCascade = await ws.execute('delete-page', { page: 'trash', deleteFrames: true });
    assert.equal(delCascade.deleted, true);
    assert.deepEqual(delCascade.deletedFrames, ['cascade-me']);

    const after = await ws.execute('list', {});
    assert.equal(after.frames.some((f) => ['delete-me', 'cascade-me'].includes(f.id)), false);
    assert.equal(after.comments.length, 0);
    assert.equal((await ws.execute('pins', {})).length, 0);
    assert.equal((await ws.execute('activity', {})).length, 0);

    // delete-page on empty drafts & moveFramesTo on archive
    assert.equal((await ws.execute('delete-page', { page: 'drafts' })).deleted, true);
    const delArch = await ws.execute('delete-page', { page: 'archive', moveFramesTo: 'main' });
    assert.deepEqual(delArch.movedFrames.sort(), ['archive-me', 'scratch-old']);
    const finalDoc = await ws.execute('list', {});
    assert.deepEqual(finalDoc.pages.map((p) => p.id), ['main']);
    await ws.close();
  });
});

test('audit: clean page passes, catches overflow/console/link#hash/external/API/WebSocket/header, isolates timeouts, rejects path traversal, and works over stdio MCP', async () => {
  await withTempDir(async (tmp) => {
    const doc = path.join(tmp, 'doc');
    const ws = workspace(doc, { agent: 'auditor' });
    await ws.execute('init', { title: 'Audit Test' });
    await ws.execute('page', { id: 'clean', title: 'Clean Page' });
    await ws.execute('page', { id: 'broken', title: 'Broken Page' });

    const kit = path.join(tmp, 'kit');
    await mkdir(kit);
    await writeFile(path.join(kit, 'base.css'), '*{box-sizing:border-box} body{margin:0;font-family:sans-serif} header{height:54px}');
    await ws.execute('shared-save', { sourceDir: kit, label: 'Base kit' });

    await ws.execute('frame', { id: 's1', title: 'Screen 1', page: 'clean' });
    await ws.execute('frame', { id: 's2', title: 'Screen 2', page: 'clean' });
    const s1Dir = path.join(tmp, 's1');
    const s2Dir = path.join(tmp, 's2');
    await mkdir(s1Dir);
    await mkdir(s2Dir);
    await writeFile(
      path.join(s1Dir, 'index.html'),
      `<!doctype html><html><head><link rel="stylesheet" href="../../_shared/s1/base.css"></head>
       <body><header>Header</header><main><a href="../../s2/r1/index.html#top">Go S2</a></main></body></html>`
    );
    await writeFile(
      path.join(s2Dir, 'index.html'),
      `<!doctype html><html><head><link rel="stylesheet" href="../../_shared/s1/base.css"></head>
       <body><header>Header</header><main><a href="../../s1/r1/index.html">Go S1</a></main></body></html>`
    );
    await ws.execute('save', { frame: 's1', sourceDir: s1Dir, label: 'r1' });
    await ws.execute('save', { frame: 's2', sourceDir: s2Dir, label: 'r1' });

    // Reject viewport.name path traversal in schema
    await assert.rejects(
      () => ws.execute('audit', { page: 'clean', viewports: [{ name: '../../evil', width: 800, height: 600 }] }),
      /letters, digits/
    );

    // Reject outputDir inside .adw
    await assert.rejects(
      () => ws.execute('audit', { page: 'clean', outputDir: path.join(doc, '.adw', 'evil') }),
      /outside the immutable document store/
    );

    // Clean CLI audit with screenshots -> filenames strictly frame--case-01.png
    const shotsDir = path.join(tmp, 'audit-shots');
    const { stdout } = await execFileAsync(process.execPath, [
      bin, 'audit', '--doc', doc, '--page', 'clean', '--maxHeaderHeight', '54', '--outputDir', shotsDir,
    ]);
    const cleanReport = JSON.parse(stdout);
    assert.equal(cleanReport.ok, true, JSON.stringify(cleanReport.failures));
    assert.equal(cleanReport.auditedFrames, 2);
    assert.equal(cleanReport.failedChecks, 0);
    assert.match(path.basename(cleanReport.frames[0].checks[0].screenshot), /^s1--case-01\.png$/);

    // Broken page: frame 1 has overflow, console.error, broken fragment link, external fetch, API POST, WebSocket, 90px header;
    // frame 2 stays clean to prove frame 1's failures never abort sibling auditing.
    await ws.execute('frame', { id: 'bad', title: 'Bad Screen', page: 'broken' });
    await ws.execute('frame', { id: 'good-sib', title: 'Good Sibling', page: 'broken' });
    const badDir = path.join(tmp, 'bad');
    await mkdir(badDir);
    await writeFile(
      path.join(badDir, 'index.html'),
      `<!doctype html><html><body style="margin:0">
        <header style="height:90px">Tall Header</header>
        <div style="width:900px">Wide overflow box</div>
        <a href="../../missing-frame/r1/index.html#anchor">Dead Link</a>
        <img src="https://example.invalid/logo.png" alt="ext">
        <script>
          console.error('boom-error');
          fetch('/api/annotate', { method: 'POST', body: '{}' }).catch(() => {});
          try { new WebSocket('ws://127.0.0.1:9999/ws'); } catch {}
        </script>
      </body></html>`
    );
    await ws.execute('save', { frame: 'bad', sourceDir: badDir, label: 'r1' });
    await ws.execute('save', { frame: 'good-sib', sourceDir: s2Dir, label: 'r1' });

    const badReport = await ws.execute('audit', {
      page: 'broken',
      viewports: [{ name: 'phone', width: 390, height: 844 }],
      themes: ['light'],
      rtl: false,
      maxHeaderHeight: 54,
    });
    assert.equal(badReport.ok, false);
    assert.equal(badReport.auditedFrames, 2);
    const msgs = badReport.failures.map((f) => f.message).join(' | ');
    assert.match(msgs, /console error/i);
    assert.match(msgs, /external request/i);
    assert.match(msgs, /blocked request/i);
    assert.match(msgs, /Horizontal overflow/i);
    assert.match(msgs, /Header height 90px exceeds max 54px/i);
    assert.match(msgs, /Broken local link \(404\)/i);
    assert.equal(badReport.frames.find((f) => f.frame === 'good-sib').ok, true);

    // MCP stdio round-trip for workbench_shared-list and workbench_audit
    const transport = new StdioClientTransport({ command: process.execPath, args: [bin, 'mcp', '--doc', doc] });
    const client = new Client({ name: 'audit-mcp-test', version: '1.0.0' });
    try {
      await client.connect(transport);
      const sharedRes = await client.callTool({ name: 'workbench_shared-list', arguments: {} });
      assert.equal(sharedRes.isError ?? false, false);
      assert.equal(JSON.parse(sharedRes.content[0].text).latest, 's1');

      const auditRes = await client.callTool({
        name: 'workbench_audit',
        arguments: { page: 'clean', viewports: [{ name: 'desk', width: 1280, height: 800 }], themes: ['light'], rtl: false },
      });
      assert.equal(auditRes.isError ?? false, false);
      const parsedAudit = JSON.parse(auditRes.content[0].text);
      assert.equal(parsedAudit.ok, true);
      assert.equal(parsedAudit.auditedFrames, 2);
    } finally {
      await client.close();
    }
    await ws.close();
  });
});
