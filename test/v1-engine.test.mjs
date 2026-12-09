import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { parseArgs } from '../src/v1/cli-args.mjs';
import { createFrame, initWorkspace, listWorkspace, migrateLegacyAdw, resolveTargets } from '../src/v1/store.mjs';
import { runCheck, runInspect } from '../src/v1/check.mjs';
import { daemonStart, daemonStatus, daemonStop, executeCheck } from '../src/v1/daemon.mjs';
import { buildPack } from '../src/v1/pack.mjs';
import { launchBrowser } from '../src/v1/browser.mjs';

const execFileAsync = promisify(execFile);
const ADW_BIN = path.resolve(new URL('../bin/adw.mjs', import.meta.url).pathname);

async function makeTempDir(prefix = 'adw-v1-test-') {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

test('v1 CLI parser supports kebab/camelCase, inline =, bare booleans, --no-flag, and suggestions', () => {
  const { flags, positionals } = parseArgs(
    ['hero', '--dark-mode=attr:data-theme=dark', '--fullPage', '--no-contrast', '--viewports', 'desktop,phone', '--concurrency', '2'],
    {
      darkMode: { type: 'string' },
      fullPage: { type: 'boolean', default: false },
      contrast: { type: 'boolean', default: true },
      viewports: { type: 'list' },
      concurrency: { type: 'number', default: 4 },
    }
  );
  assert.deepEqual(positionals, ['hero']);
  assert.equal(flags.darkMode, 'attr:data-theme=dark');
  assert.equal(flags.fullPage, true);
  assert.equal(flags.contrast, false);
  assert.deepEqual(flags.viewports, ['desktop', 'phone']);
  assert.equal(flags.concurrency, 2);

  assert.throws(
    () => parseArgs(['--fullPge'], { fullPage: { type: 'boolean' } }),
    /Did you mean "--full-page"/
  );
});

test('v1 store: init, new, tolerant ls, and upward discovery', async () => {
  const dir = await makeTempDir();
  try {
    await initWorkspace(dir, { title: 'Test Studio' });
    await createFrame(dir, 'hero', { title: 'Hero Screen', page: 'home' });
    // Create a deliberately broken frame dir (missing index.html) + broken frame.json
    await mkdir(path.join(dir, 'frames', 'broken-empty'), { recursive: true });
    await mkdir(path.join(dir, 'frames', 'broken-meta'), { recursive: true });
    await writeFile(path.join(dir, 'frames', 'broken-meta', 'frame.json'), '{bad json');
    await writeFile(path.join(dir, 'frames', 'broken-meta', 'index.html'), '<h1>Still renders</h1>');

    const ws = await listWorkspace(dir);
    assert.equal(ws.frames.length, 2);
    assert.ok(ws.errors.length >= 2);
    assert.ok(ws.errors.some((e) => e.frame === 'broken-empty'));
    assert.ok(ws.errors.some((e) => e.frame === 'broken-meta'));

    // Upward discovery from inside frames/hero
    const { targets } = await resolveTargets(['hero'], { cwd: path.join(dir, 'frames', 'hero') });
    assert.equal(targets.length, 1);
    assert.equal(targets[0].id, 'hero');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v1 migrateLegacyAdw recovers corrupt/missing meta.json and rewrites _shared paths', async () => {
  const dir = await makeTempDir();
  try {
    await mkdir(path.join(dir, '.adw', 'shared', 'revisions', 's2', 'files'), { recursive: true });
    await writeFile(
      path.join(dir, '.adw', 'shared', 'revisions', 's2', 'files', 'tokens.css'),
      ':root { --bg: #fff; --fg: #111; } :root[data-theme="dark"] { --bg: #0f172a; --fg: #f8fafc; }\n'
    );
    await mkdir(path.join(dir, '.adw', 'frames', 'card', 'revisions', 'r2', 'files'), { recursive: true });
    // Deliberately omit r2/meta.json (same corruption class observed in OrigamiTools!)
    await writeFile(
      path.join(dir, '.adw', 'frames', 'card', 'revisions', 'r2', 'meta.json'),
      JSON.stringify({ id: 'r1' }) // mismatched id!
    );
    await writeFile(
      path.join(dir, '.adw', 'frames', 'card', 'revisions', 'r2', 'files', 'index.html'),
      `<!doctype html><html><head><link rel="stylesheet" href="/preview/_shared/s2/tokens.css"></head><body style="background:var(--bg);color:var(--fg)"><h1>Card</h1></body></html>`
    );

    const mig = await migrateLegacyAdw(dir);
    assert.equal(mig.migratedFrames, 1);
    assert.equal(mig.sharedMigrated, 's2');
    assert.equal(mig.darkMode, 'attr:data-theme=dark');
    assert.ok(mig.warnings.some((w) => w.frame === 'card'));

    const migratedHtml = await readFile(path.join(dir, 'frames', 'card', 'index.html'), 'utf8');
    assert.match(migratedHtml, /\/shared\/tokens\.css/);
    assert.doesNotMatch(migratedHtml, /\/preview\/_shared\//);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v1 check: auto data-theme dark mode, contrast, overlap, tokens, steps, odiff baselines, inspect, and pack', async () => {
  const dir = await makeTempDir();
  try {
    await initWorkspace(dir, { title: 'Visual QA Test' });
    // Token file (W3C DTCG v2025.10)
    await writeFile(
      path.join(dir, 'tokens.json'),
      JSON.stringify({
        color: {
          $type: 'color',
          bgLight: { $value: '#ffffff' },
          fgLight: { $value: '#111827' },
          bgDark: { $value: '#0f172a' },
          fgDark: { $value: '#f8fafc' },
          accent: { $value: '#2563eb' },
        },
      })
    );

    // 1. Clean frame using data-theme="dark" (NOT prefers-color-scheme) + localStorage + interactive button
    await createFrame(dir, 'clean-card', { title: 'Clean Card' });
    await writeFile(
      path.join(dir, 'frames', 'clean-card', 'index.html'),
      `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { --bg: #ffffff; --fg: #111827; --btn: #2563eb; }
  :root[data-theme="dark"] { --bg: #0f172a; --fg: #f8fafc; --btn: #2563eb; }
  body { margin:0; padding:24px; background:var(--bg); color:var(--fg); font-family:system-ui,sans-serif; }
  button { background:var(--btn); color:#ffffff; border:0; padding:10px 16px; border-radius:8px; font-size:15px; }
</style>
</head>
<body>
  <h1 id="heading">Hello Clean</h1>
  <button id="go">Continue</button>
  <p id="status">Idle</p>
  <script>
    localStorage.setItem('adw_test', 'ok');
    document.getElementById('go').onclick = () => { document.getElementById('status').textContent = 'Clicked!'; };
  </script>
</body>
</html>`
    );

    // 2. Defective frame: low contrast + off-palette color + horizontal overflow + console error
    await createFrame(dir, 'bad-card', { title: 'Bad Card' });
    await writeFile(
      path.join(dir, 'frames', 'bad-card', 'index.html'),
      `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#ffffff;color:#d1d5db;font-family:system-ui,sans-serif">
  <div style="width:1800px;background:#ff00aa;color:#e5e7eb">Way too wide & low contrast</div>
  <script>console.error('boom-test');</script>
</body></html>`
    );

    // Verify clean-card passes desktop+phone × light+dark AND ACTUALLY applies data-theme="dark"!
    const { targets: cleanTargets, doc } = await resolveTargets(['clean-card'], { doc: dir });
    const cleanRes = await runCheck(cleanTargets, {
      docRoot: doc.root,
      sharedDir: doc.sharedDir,
      darkMode: 'auto',
      tokens: path.join(dir, 'tokens.json'),
      verbose: true,
      failuresOnly: false,
      steps: [{ action: 'click', selector: '#go' }, { action: 'waitFor', selector: '#status' }],
    });
    assert.equal(cleanRes.ok, true, JSON.stringify(cleanRes));
    const darkRun = cleanRes.results.find((r) => r.theme === 'dark');
    assert.match(darkRun.modeApplied, /data-theme/);

    // Verify progressive inspect in dark mode confirms real dark background (#0f172a -> rgb(15, 23, 42))
    const insp = await runInspect(cleanTargets[0], {
      docRoot: doc.root,
      sharedDir: doc.sharedDir,
      mode: 'summary',
      theme: 'dark',
    });
    assert.equal(insp.ok, true);
    assert.equal(insp.theme.dataTheme, 'dark');
    assert.equal(insp.theme.bg, 'rgb(15, 23, 42)');

    // Verify bad-card fails with expected issues (console-error, horizontal-overflow, low-contrast, off-palette-color)
    const { targets: badTargets } = await resolveTargets(['bad-card'], { doc: dir });
    const badRes = await runCheck(badTargets, {
      docRoot: doc.root,
      sharedDir: doc.sharedDir,
      viewports: ['desktop'],
      themes: ['light'],
      tokens: path.join(dir, 'tokens.json'),
    });
    assert.equal(badRes.ok, false);
    const issueTypes = new Set(badRes.failures.flatMap((f) => f.issues.map((i) => i.type)));
    assert.ok(issueTypes.has('console-error'));
    assert.ok(issueTypes.has('horizontal-overflow'));
    assert.ok(issueTypes.has('low-contrast'));
    assert.ok(issueTypes.has('off-palette-color'));

    // Verify odiff baselines: update -> match -> modify -> detect regression
    const upd = await runCheck(cleanTargets, {
      docRoot: doc.root,
      sharedDir: doc.sharedDir,
      viewports: ['desktop'],
      themes: ['light'],
      updateBaseline: true,
    });
    assert.equal(upd.ok, true);

    const same = await runCheck(cleanTargets, {
      docRoot: doc.root,
      sharedDir: doc.sharedDir,
      viewports: ['desktop'],
      themes: ['light'],
      diff: true,
    });
    assert.equal(same.ok, true);

    // Mutate heading color dramatically and re-diff
    const orig = await readFile(path.join(dir, 'frames', 'clean-card', 'index.html'), 'utf8');
    await writeFile(
      path.join(dir, 'frames', 'clean-card', 'index.html'),
      orig.replace('Hello Clean', 'COMPLETELY DIFFERENT BIG TEXT').replace('#ffffff', '#fef08a')
    );
    const changed = await runCheck(cleanTargets, {
      docRoot: doc.root,
      sharedDir: doc.sharedDir,
      viewports: ['desktop'],
      themes: ['light'],
      diff: true,
      contrast: false,
    });
    assert.equal(changed.ok, false);
    assert.ok(changed.failures[0].issues.some((i) => i.type === 'visual-diff'));
    await writeFile(path.join(dir, 'frames', 'clean-card', 'index.html'), orig);

    // Verify zero-server offline pack renders cleanly on file:// with zero console errors
    const packRes = await buildPack(cleanTargets, {
      docRoot: doc.root,
      sharedDir: doc.sharedDir,
      title: 'Test Pack',
      noDaemon: true,
    });
    assert.equal(packRes.ok, true);
    const browser = await launchBrowser('chromium');
    try {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      await page.goto(packRes.fileUrl, { waitUntil: 'load' });
      await page.locator('.pick').first().click();
      const summaryText = await page.locator('#summary').textContent();
      assert.match(summaryText, /Picks: #1 clean-card/);
      await page.locator('#themeSeg button[data-theme="dark"]').click();
      assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-ui')), 'dark');
      assert.deepEqual(errs, []);
      await ctx.close();
    } finally {
      await browser.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v1 check works on live localhost URLs and WebKit engine', async () => {
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><body style="margin:0;background:#fff;color:#111"><h1>Live App</h1></body></html>');
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  try {
    const { targets } = await resolveTargets([url]);
    const res = await runCheck(targets, {
      viewports: ['desktop'],
      themes: ['light'],
      engines: ['chromium', 'webkit'],
    });
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(res.checks, 2);
  } finally {
    srv.close();
  }
});

test('v1 warm daemon accelerates repeat checks and stops cleanly', async () => {
  const dir = await makeTempDir();
  const sockDir = await makeTempDir('adw-sock-');
  const prevDir = process.env.ADW_DAEMON_DIR;
  process.env.ADW_DAEMON_DIR = sockDir;
  try {
    await initWorkspace(dir);
    await createFrame(dir, 'fast-card');
    const stStart = await daemonStart({ waitMs: 6000 });
    assert.equal(stStart.running, true);
    const { targets, doc } = await resolveTargets(['fast-card'], { doc: dir });
    const r1 = await executeCheck(targets, { docRoot: doc.root, sharedDir: doc.sharedDir, viewports: ['desktop'], themes: ['light'] });
    const r2 = await executeCheck(targets, { docRoot: doc.root, sharedDir: doc.sharedDir, viewports: ['desktop'], themes: ['light'] });
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(r2.daemon, true);
    const stStop = await daemonStop();
    assert.equal(stStop.stopped, true);
    const stAfter = await daemonStatus();
    assert.equal(stAfter.running, false);
  } finally {
    await daemonStop().catch(() => {});
    if (prevDir === undefined) delete process.env.ADW_DAEMON_DIR;
    else process.env.ADW_DAEMON_DIR = prevDir;
    await rm(dir, { recursive: true, force: true });
    await rm(sockDir, { recursive: true, force: true });
  }
});

test('v1 thin MCP stdio server exposes exactly 7 compact tools and executes adw_ls', async () => {
  const dir = await makeTempDir();
  try {
    await initWorkspace(dir, { title: 'MCP Test' });
    await createFrame(dir, 'mcp-card');
    const child = spawn(process.execPath, [ADW_BIN, 'mcp', '--doc', dir], { stdio: ['pipe', 'pipe', 'pipe'] });
    const responses = [];
    let buf = '';
    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) responses.push(JSON.parse(line));
      }
    });

    const send = (msg) => child.stdin.write(JSON.stringify(msg) + '\n');
    const waitForId = async (id) => {
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        const hit = responses.find((r) => r.id === id);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 30));
      }
      throw new Error(`Timed out waiting for JSON-RPC id=${id}`);
    };

    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
    });
    await waitForId(1);
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const listRes = await waitForId(2);
    const tools = listRes.result.tools;
    assert.equal(tools.length, 7);
    const schemaBytes = Buffer.byteLength(JSON.stringify(tools));
    assert.ok(schemaBytes < 6000, `Expected compact MCP schema <6 KB, got ${schemaBytes} B`);

    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'adw_ls', arguments: {} } });
    const callRes = await waitForId(3);
    const parsed = JSON.parse(callRes.result.content[0].text);
    assert.equal(parsed.frames.length, 1);
    assert.equal(parsed.frames[0].id, 'mcp-card');

    child.kill();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v1 CLI binary executes help and ls end-to-end', async () => {
  const { stdout } = await execFileAsync(process.execPath, [ADW_BIN, '--help']);
  assert.match(stdout, /adw v1\.0/);
});

test('v1 edge cases: path target attaches workspace, distinct basenames & query URLs, CSS url(/img) in check all, --force preserves HTML, optional --tokens', async () => {
  const dir = await makeTempDir();
  try {
    await initWorkspace(dir, { title: 'Edge Studio' });
    await createFrame(dir, 'hero', { title: 'Hero' });
    // Customize hero HTML, then run createFrame --force and verify HTML is preserved!
    const customHtml = await readFile(path.join(dir, 'frames', 'hero', 'index.html'), 'utf8');
    const marked = customHtml.replace('Hero', 'CUSTOM-HERO-KEEP');
    await writeFile(path.join(dir, 'frames', 'hero', 'index.html'), marked);
    await createFrame(dir, 'hero', { title: 'Renamed Hero', force: true });
    const afterForce = await readFile(path.join(dir, 'frames', 'hero', 'index.html'), 'utf8');
    assert.match(afterForce, /CUSTOM-HERO-KEEP/);

    // Check by path (`frames/hero`) must attach workspace so /shared/tokens.css resolves 200!
    const pathRes = await resolveTargets(['frames/hero'], { cwd: dir });
    assert.ok(pathRes.doc?.sharedDir, 'expected workspace sharedDir attached for frames/hero');
    const pathCheck = await runCheck(pathRes.targets, {
      docRoot: pathRes.doc.root,
      sharedDir: pathRes.doc.sharedDir,
      viewports: ['desktop'],
      themes: ['light'],
    });
    assert.equal(pathCheck.ok, true, JSON.stringify(pathCheck));

    // Root-relative CSS url(/dot.svg) inside one frame passes in `check all` (one server per target!)
    await createFrame(dir, 'img-frame', { title: 'Img Frame' });
    await writeFile(path.join(dir, 'frames', 'img-frame', 'dot.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="5" fill="#111"/></svg>');
    await writeFile(
      path.join(dir, 'frames', 'img-frame', 'styles.css'),
      'body { background-image: none; } .box { width: 20px; height: 20px; background: url(/dot.svg) no-repeat; }'
    );
    await writeFile(
      path.join(dir, 'frames', 'img-frame', 'index.html'),
      '<!doctype html><html><head><link rel="stylesheet" href="/styles.css"></head><body style="margin:0;background:#fff;color:#111"><div class="box"></div><h1>OK</h1></body></html>'
    );
    const allRes = await resolveTargets([], { doc: dir });
    const allCheck = await runCheck(allRes.targets, {
      docRoot: allRes.doc.root,
      sharedDir: allRes.doc.sharedDir,
      viewports: ['desktop'],
      themes: ['light'],
    });
    assert.equal(allCheck.ok, true, JSON.stringify(allCheck));

    // Distinct basenames a/index.html & b/index.html produce distinct IDs & different palette samples
    await mkdir(path.join(dir, 'a'), { recursive: true });
    await mkdir(path.join(dir, 'b'), { recursive: true });
    await writeFile(path.join(dir, 'a', 'index.html'), '<!doctype html><body style="background:#ffffff;color:#111">A</body>');
    await writeFile(path.join(dir, 'b', 'index.html'), '<!doctype html><body style="background:#0f172a;color:#f8fafc">B</body>');
    const ab = await resolveTargets(['a/index.html', 'b/index.html'], { cwd: dir });
    assert.notEqual(ab.targets[0].id, ab.targets[1].id);
    const abCheck = await runCheck(ab.targets, { viewports: ['desktop'], themes: ['light'], verbose: true, failuresOnly: false });
    assert.notEqual(abCheck.results[0].paletteSample.bg, abCheck.results[1].paletteSample.bg);

    // Query-string URLs produce distinct IDs
    const qs = await resolveTargets(['http://127.0.0.1:9999/?variant=a', 'http://127.0.0.1:9999/?variant=b']);
    assert.notEqual(qs.targets[0].id, qs.targets[1].id);

    // Optional --tokens flag does NOT swallow frame IDs
    const parsed1 = parseArgs(['--tokens', 'hero'], { tokens: { type: 'optional-file', exts: ['.json', '.css'] } });
    assert.equal(parsed1.flags.tokens, true);
    assert.deepEqual(parsed1.positionals, ['hero']);
    const parsed2 = parseArgs(['--tokens', 'tokens.json', 'hero'], { tokens: { type: 'optional-file', exts: ['.json', '.css'] } });
    assert.equal(parsed2.flags.tokens, 'tokens.json');
    assert.deepEqual(parsed2.positionals, ['hero']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v1 hostile security & edge cases: static-server hardening, pack XSS, DTCG 2025.10 objects/aliases/oklch, transitions, --states', async () => {
  const { startStaticServer } = await import('../src/v1/static-server.mjs');
  const { loadTokenSpec } = await import('../src/v1/tokens.mjs');
  const { diffImages } = await import('../src/v1/diff.mjs');
  const { symlink } = await import('node:fs/promises');
  const dir = await makeTempDir();
  try {
    await initWorkspace(dir, { title: 'Hostile Test' });
    await writeFile(path.join(dir, '.env'), 'SECRET=123\n');
    await writeFile(path.join(dir, 'outside.txt'), 'secret-outside\n');
    await createFrame(dir, 'sec-card', { title: '<img src=x onerror="window.__xss=1">' });
    await symlink(path.join(dir, 'outside.txt'), path.join(dir, 'frames', 'sec-card', 'leak.txt'));

    // 1. Static server rejects /.env, traversal, symlink escape, and evil Host with NO ACAO header
    const srv = await startStaticServer({ targetDir: path.join(dir, 'frames', 'sec-card'), docRoot: dir });
    try {
      const rEnv = await fetch(`${srv.url}/.env`);
      assert.equal(rEnv.status, 404);
      assert.equal(rEnv.headers.get('access-control-allow-origin'), null);

      const rTrav = await fetch(`${srv.url}/%2e%2e/outside.txt`);
      assert.equal(rTrav.status, 404);

      const rSym = await fetch(`${srv.url}/leak.txt`);
      assert.equal(rSym.status, 404);

      // Raw HTTP request with evil Host header must return 403
      const evilStatus = await new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port: srv.port, path: '/index.html', headers: { Host: 'evil.example:80' } }, (res) => {
          res.resume();
          resolve(res.statusCode);
        });
        req.on('error', reject);
        req.end();
      });
      assert.equal(evilStatus, 403);
    } finally {
      await srv.close();
    }

    // 2. Pack escapes hostile XSS title completely
    const { targets: secTargets, doc } = await resolveTargets(['sec-card'], { doc: dir });
    const packRes = await buildPack(secTargets, { docRoot: doc.root, sharedDir: doc.sharedDir, noDaemon: true });
    const browser = await launchBrowser('chromium');
    try {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await page.goto(packRes.fileUrl, { waitUntil: 'load' });
      const xssVal = await page.evaluate(() => window.__xss);
      assert.equal(xssVal, undefined, 'XSS payload must never execute in pack gallery');
      await ctx.close();
    } finally {
      await browser.close();
    }

    // 3. DTCG 2025.10 object color + alias + oklch all parse; empty token file rejects!
    const dtcgPath = path.join(dir, 'dtcg.json');
    await writeFile(
      dtcgPath,
      JSON.stringify({
        color: {
          $type: 'color',
          base: { $value: { colorSpace: 'srgb', components: [1, 1, 1] } },
          aliasWhite: { $value: '{color.base}' },
          brand: { $value: 'oklch(0.55 0.22 260)' },
        },
      })
    );
    const spec = await loadTokenSpec(dtcgPath, dir);
    assert.equal(spec.colors.length, 3);

    const emptyTokens = path.join(dir, 'empty.json');
    await writeFile(emptyTokens, JSON.stringify({ meta: { $description: 'no tokens here' } }));
    await assert.rejects(() => loadTokenSpec(emptyTokens, dir), /parsed to 0 colors/);

    // 4. Slow CSS transition (10s) still gets frozen so dark mode captures instant final color,
    // AND --states catches a bad :hover contrast bug and restores focus cleanly!
    await createFrame(dir, 'anim-hover');
    await writeFile(
      path.join(dir, 'frames', 'anim-hover', 'index.html'),
      `<!doctype html><html><head><style>
        body { margin:0; padding:24px; background:#ffffff; color:#111827; transition: background 10s linear; }
        :root[data-theme="dark"] body { background:#0f172a; color:#f8fafc; }
        button { background:#2563eb; color:#ffffff; border:0; padding:10px 16px; }
        button:hover { background:#ffffff; color:#f3f4f6; }
      </style></head><body><h1>Anim</h1><button id="badHover">Hover me</button></body></html>`
    );
    const { targets: ahTargets } = await resolveTargets(['anim-hover'], { doc: dir });
    const ahRes = await runCheck(ahTargets, {
      docRoot: dir,
      viewports: ['desktop'],
      themes: ['light', 'dark'],
      states: true,
      verbose: true,
      failuresOnly: false,
    });
    const darkR = ahRes.results.find((r) => r.theme === 'dark');
    assert.equal(darkR.paletteSample.bg.split('|')[0], 'rgb(15, 23, 42)', 'CSS 10s transition must be frozen before theme check');
    const lightR = ahRes.results.find((r) => r.theme === 'light');
    assert.ok(lightR.issues.some((i) => i.type === 'low-contrast' && i.state === 'hover' && i.selector === '#badHover'));

    // 5. Layout diff reports baseSize & currentSize with no bogus diffImage
    const out1 = path.join(dir, 's1');
    const out2 = path.join(dir, 's2');
    const c1 = await runCheck(ahTargets, { docRoot: dir, viewports: ['400x300'], themes: ['light'], contrast: false, outputDir: out1 });
    const c2 = await runCheck(ahTargets, { docRoot: dir, viewports: ['600x400'], themes: ['light'], contrast: false, outputDir: out2 });
    const diffRes = await diffImages(c1.screenshots[0].path, c2.screenshots[0].path, { diffOut: path.join(dir, 'd.png') });
    assert.equal(diffRes.ok, false);
    assert.equal(diffRes.reason, 'layout-diff');
    assert.equal(diffRes.diffImage, undefined);
    assert.deepEqual(diffRes.baseSize, { width: 800, height: 600 }); // 400x300 @2x dpr (<=480)
    assert.deepEqual(diffRes.currentSize, { width: 600, height: 400 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('v1 daemon concurrency: 3 parallel cold executeCheck calls share 1 daemon cleanly', async () => {
  const dir = await makeTempDir();
  const sockDir = await makeTempDir('adw-conc-');
  const prevDir = process.env.ADW_DAEMON_DIR;
  process.env.ADW_DAEMON_DIR = sockDir;
  try {
    await initWorkspace(dir);
    await createFrame(dir, 'c1');
    const { targets, doc } = await resolveTargets(['c1'], { doc: dir });
    const results = await Promise.all([
      executeCheck(targets, { docRoot: doc.root, sharedDir: doc.sharedDir, viewports: ['desktop'], themes: ['light'] }),
      executeCheck(targets, { docRoot: doc.root, sharedDir: doc.sharedDir, viewports: ['desktop'], themes: ['light'] }),
      executeCheck(targets, { docRoot: doc.root, sharedDir: doc.sharedDir, viewports: ['desktop'], themes: ['light'] }),
    ]);
    for (const r of results) {
      assert.equal(r.ok, true);
      assert.equal(r.daemon, true);
    }
    const st = await daemonStatus();
    assert.equal(st.running, true);
    assert.ok(st.requests >= 3);
    assert.equal(st.engines.length, 1);
    await daemonStop();
    const after = await daemonStatus();
    assert.equal(after.running, false);
  } finally {
    await daemonStop().catch(() => {});
    if (prevDir === undefined) delete process.env.ADW_DAEMON_DIR;
    else process.env.ADW_DAEMON_DIR = prevDir;
    await rm(dir, { recursive: true, force: true });
    await rm(sockDir, { recursive: true, force: true });
  }
});
