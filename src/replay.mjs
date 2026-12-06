// Replayable capture: one Chromium, a fresh context per named case, a bounded
// list of deterministic steps, and per-case evidence (screenshots, layout
// findings, page errors, console errors, failed requests). Only the local
// preview origin is reachable; recipes cannot run script or open other URLs.
import http from 'node:http';
import { cp, lstat, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { LIMITS, buildTargetUrl, detectLayoutFindings } from './render.mjs';

export const REPLAY_BOUNDS = Object.freeze({
  cases: 12,
  steps: 25,
  snapshots: 5,
  stepTimeoutMs: 5000,
  caseTimeoutMs: 60000,
  draftBytes: 100 * 1024 * 1024,
  listed: 40,
});

const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css',
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.txt': 'text/plain',
};
const previewPolicy = "sandbox allow-scripts allow-downloads; frame-ancestors 'self'; object-src 'none'";

export function invalid(message) {
  return Object.assign(new Error(message), { code: 'INVALID' });
}

/** A relative HTML path inside a design bundle. */
export function checkRelativeHtml(file) {
  if (
    typeof file !== 'string' || file.length > 512 || /[\\?#\x00-\x1f]/.test(file) ||
    file.split('/').some((part) => !part || part === '.' || part === '..') || !/\.html?$/i.test(file)
  )
    throw invalid(`file must be a relative .html path inside the design, such as "index.html" or "screens/order.html"; got ${JSON.stringify(file)}`);
  return file;
}

function describeTarget(step) {
  if (step.selector) return step.selector;
  if (step.role) return `role=${step.role}${step.name ? `[name="${step.name}"]` : ''}`;
  return '';
}

/** Recipe checks the schema cannot express. Messages name the case and step. */
export function checkRecipe(cases) {
  // Every screenshot file name must be unique, ignoring case: "a--b.png" from case "a--b"
  // and from snapshot "b" of case "a" would otherwise overwrite each other.
  const files = new Map();
  const claim = (file, owner) => {
    const key = file.toLowerCase();
    if (files.has(key)) throw invalid(`${owner} would write ${file}, which ${files.get(key)} already writes (names are compared ignoring case). Rename one of them.`);
    files.set(key, owner);
  };
  for (const [ci, c] of cases.entries()) {
    claim(`${c.name}.png`, `case "${c.name}" (cases[${ci}])`);
    let snapshots = 0;
    for (const [si, step] of (c.steps || []).entries()) {
      const where = `case "${c.name}", step ${si + 1} (${step.action})`;
      const needsTarget = ['click', 'fill', 'select', 'hover', 'waitFor'].includes(step.action);
      if (step.selector && step.role) throw invalid(`${where}: give either selector or role, not both.`);
      if (step.action !== 'snapshot' && step.name !== undefined && !step.role) throw invalid(`${where}: "name" narrows a "role"; add the role, for example {"role":"button","name":"Save"}.`);
      if (needsTarget && !step.selector && !step.role) throw invalid(`${where}: add a CSS "selector" or an ARIA "role" (optionally with "name") to say which element to use.`);
      if (step.action === 'snapshot') {
        if (++snapshots > REPLAY_BOUNDS.snapshots) throw invalid(`${where}: at most ${REPLAY_BOUNDS.snapshots} snapshots per case.`);
        claim(`${c.name}--${step.name}.png`, where);
      }
    }
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const firstLine = (error) =>
  String(error?.message || error).replace(/\x1b\[[0-9;]*m/g, '').split('\n').find((line) => line.trim())?.trim().slice(0, 300) || 'Unknown error';

/** Serve a draft copy with the same sandbox policy as saved previews. */
async function draftServer(dir) {
  const root = await realpath(dir);
  const server = http.createServer(async (req, res) => {
    try {
      const authority = '127.0.0.1:' + server.address().port;
      if (req.headers.host !== authority || !['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(403).end();
        return;
      }
      const prefix = '/preview/draft/draft/';
      const pathname = new URL(req.url, 'http://' + authority).pathname;
      if (!pathname.startsWith(prefix)) { res.writeHead(404).end(); return; }
      const segments = pathname.slice(prefix.length).split('/').map(decodeURIComponent);
      if (segments.some((s) => !s || s === '.' || s === '..' || /[/\\\x00]/.test(s))) { res.writeHead(404).end(); return; }
      const file = await realpath(path.join(root, ...segments));
      if (!file.startsWith(root + path.sep) || !(await stat(file)).isFile()) { res.writeHead(404).end(); return; }
      const ext = path.extname(file).toLowerCase();
      const headers = { 'Content-Type': contentTypes[ext] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      if (['.html', '.htm', '.svg'].includes(ext)) headers['Content-Security-Policy'] = previewPolicy;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : await readFile(file));
    } catch {
      if (!res.headersSent) res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    base: '/preview/draft/draft/',
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** Copy a working directory to a transient sandbox so a replay can never touch it. */
export async function stageDraft(sourceDir) {
  const source = await realpath(path.resolve(sourceDir));
  if (source.split(path.sep).includes('.adw')) throw invalid('sourceDir must be a working copy, not a folder inside the document store.');
  if (!(await stat(source)).isDirectory()) throw invalid('sourceDir must be a directory.');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'workbench-replay-'));
  let bytes = 0;
  try {
    await cp(source, dir, {
      recursive: true,
      filter: async (from) => {
        const info = await lstat(from);
        if (info.isSymbolicLink()) return false; // A draft may not reach outside itself.
        if (from !== source && ['.adw', 'node_modules', '.git'].includes(path.basename(from))) return false;
        bytes += info.isFile() ? info.size : 0;
        if (bytes > REPLAY_BOUNDS.draftBytes) throw invalid(`sourceDir is larger than ${REPLAY_BOUNDS.draftBytes / 1024 / 1024} MB; stage only the design bundle.`);
        return true;
      },
    });
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
  const cleanup = () => rm(dir, { recursive: true, force: true });
  let server;
  try {
    server = await draftServer(dir);
  } catch (error) {
    await cleanup();
    throw error;
  }
  return { dir, server, cleanup };
}

/** Write evidence only as a new file in this run's own directory; never follow or replace an existing path. */
async function publish(file, bytes) {
  await writeFile(file, bytes, { flag: 'wx' });
  return file;
}

async function settle(page, network, live, quietFor = 120, cap = 2500) {
  // Wait for fonts, two frames, and a quiet network window. No recipe code runs here.
  // A page that never yields is bounded by the case deadline, which closes the context.
  await page.evaluate(async () => {
    await document.fonts?.ready?.catch?.(() => {});
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }).catch(() => {});
  const start = Date.now();
  let quietSince = Date.now();
  while (live() && Date.now() - start < cap) {
    if (network.inflight > 0) quietSince = Date.now();
    else if (Date.now() - quietSince >= quietFor) break;
    await sleep(20);
  }
  if (live()) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
}

function stepLocator(page, step) {
  if (step.selector) return page.locator(step.selector);
  return page.getByRole(step.role, step.name === undefined ? {} : { name: step.name, exact: true });
}

async function runStep(page, step, context) {
  const timeout = REPLAY_BOUNDS.stepTimeoutMs;
  if (step.action === 'wait') return page.waitForTimeout(step.ms);
  if (step.action === 'snapshot') {
    const bytes = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const file = await publish(path.join(context.runDir, `${context.caseName}--${step.name}.png`), bytes);
    context.snapshots.push({ name: step.name, path: file });
    return;
  }
  if (step.action === 'press' && !step.selector && !step.role) return page.keyboard.press(step.key);
  if (step.selector) {
    // Plain CSS only: reject Playwright-specific or malformed selectors with a clear message.
    const valid = await page.evaluate((sel) => { try { document.querySelector(sel); return true; } catch { return false; } }, step.selector);
    if (!valid) throw invalid(`"${step.selector}" is not a valid CSS selector.`);
  }
  const locator = stepLocator(page, step);
  const state = step.action === 'waitFor' ? step.state || 'visible' : 'attached';
  if (state === 'hidden' || state === 'detached') {
    await locator.first().waitFor({ state, timeout }).catch(() => {
      throw invalid(`${describeTarget(step)} is still ${state === 'hidden' ? 'visible' : 'attached'} after ${timeout} ms.`);
    });
    return;
  }
  await locator.first().waitFor({ state, timeout }).catch(() => {
    throw invalid(`no element matches ${describeTarget(step)} within ${timeout} ms. Check it against the page at this case's viewport, or add a waitFor step for content that appears later.`);
  });
  const count = await locator.count();
  if (count > 1) throw invalid(`${describeTarget(step)} matches ${count} elements; make it specific to one (for example add an id, data-wb-id or :nth-of-type).`);
  if (step.action === 'waitFor') return;
  try {
    if (step.action === 'click') await locator.click({ timeout });
    else if (step.action === 'hover') await locator.hover({ timeout });
    else if (step.action === 'fill') await locator.fill(step.value, { timeout });
    else if (step.action === 'select') await locator.selectOption(step.value, { timeout });
    else if (step.action === 'press') await locator.press(step.key, { timeout });
  } catch (error) {
    const reason = firstLine(error);
    const hint = /not visible|outside of the viewport|intercepts pointer/.test(reason)
      ? ' The element exists but cannot be used at this viewport; check overlays or scroll position.'
      : /not an <input>|not editable|Element is not/.test(reason) ? ' Pick an element that accepts this action.' : '';
    throw invalid(`${reason}.${hint}`);
  }
}

async function runCase(browser, run, c) {
  const { origin, targetPath, bundle, runDir, caseTimeoutMs, allowShared = false } = run;
  const result = {
    name: c.name, ok: true, clean: true, width: c.width, height: c.height,
    url: null, screenshot: null, snapshots: [], steps: [],
    failedStep: null, findings: [], truncated: false,
    errors: { page: [], console: [], requests: [], blocked: [] },
  };
  const cap = (list, item) => { if (list.length < REPLAY_BOUNDS.listed) list.push(item); };
  const local = (url) => (url.startsWith(origin) ? url.slice(origin.length) : url);
  const network = { inflight: 0 };
  const started = Date.now();
  let expired = false;
  let phase = { index: 0, action: 'open' };
  const live = () => !expired;
  const fail = (failure) => { if (!expired) { result.ok = false; result.failedStep ??= failure; } };
  const context = await browser.newContext({
    viewport: { width: c.width, height: c.height },
    deviceScaleFactor: 1,
    hasTouch: Boolean(c.touch),
    isMobile: Boolean(c.touch),
    reducedMotion: 'reduce',
    colorScheme: 'light',
    locale: 'en-US',
    timezoneId: 'UTC',
    serviceWorkers: 'block',
  });
  const work = async () => {
    if (c.direction) {
      await context.addInitScript((dir) => {
        const apply = () => { if (document.documentElement) document.documentElement.dir = dir; };
        apply();
        document.addEventListener('DOMContentLoaded', apply, { once: true });
      }, c.direction);
    }
    // Reads only, and only inside this preview bundle. Everything else is refused and listed.
    await context.route('**/*', (route) => {
      const request = route.request();
      const url = request.url();
      let inside = false;
      try {
        const parsed = new URL(url);
        inside =
          parsed.origin === origin &&
          (parsed.pathname.startsWith(bundle) ||
            (allowShared && parsed.pathname.startsWith('/preview/_shared/')));
      } catch { /* Unparseable URLs stay outside. */ }
      if (inside && ['GET', 'HEAD'].includes(request.method())) return route.continue();
      const shown = local(url).slice(0, 300);
      cap(result.errors.blocked, request.method() === 'GET' ? shown : `${request.method()} ${shown}`);
      return route.abort('blockedbyclient');
    });
    await context.routeWebSocket(/.*/, (socket) => {
      cap(result.errors.blocked, `WebSocket ${local(socket.url()).slice(0, 300)}`);
      socket.close({ code: 1008, reason: 'Replay is limited to the preview bundle' });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(REPLAY_BOUNDS.stepTimeoutMs);
    page.on('request', () => { network.inflight++; });
    page.on('requestfinished', () => { network.inflight = Math.max(0, network.inflight - 1); });
    page.on('requestfailed', (request) => {
      network.inflight = Math.max(0, network.inflight - 1);
      const failure = request.failure()?.errorText || 'failed';
      if (failure.includes('ERR_BLOCKED_BY_CLIENT')) return; // Already listed under blocked.
      cap(result.errors.requests, { url: local(request.url()).slice(0, 300), method: request.method(), resourceType: request.resourceType(), failure });
    });
    page.on('response', (response) => {
      if (response.status() >= 400)
        cap(result.errors.requests, { url: local(response.url()).slice(0, 300), method: response.request().method(), resourceType: response.request().resourceType(), status: response.status() });
    });
    page.on('pageerror', (error) => cap(result.errors.page, { message: firstLine(error), stack: String(error.stack || '').split('\n').slice(1, 4).map((l) => l.trim()).join(' | ').replaceAll(origin, '').slice(0, 400) }));
    page.on('console', (message) => {
      if (message.type() !== 'error' && message.type() !== 'warning') return;
      const location = message.location();
      cap(result.errors.console, { type: message.type(), text: message.text().slice(0, 400), source: location?.url ? `${local(location.url)}:${location.lineNumber}` : undefined });
    });
    page.on('crash', () => cap(result.errors.page, { message: 'The page crashed.' }));

    const url = buildTargetUrl(origin + targetPath, c.state ?? null);
    result.url = local(url);
    try {
      const response = await page.goto(url, { waitUntil: 'load', timeout: 15000 });
      if (!response || response.status() >= 400) throw new Error(`The page answered ${response?.status() ?? 'nothing'}.`);
    } catch (error) {
      fail({ index: 0, action: 'open', message: `Opening the page failed: ${firstLine(error)}` });
    }
    phase = { index: 0, action: 'settle' };
    if (result.ok) await settle(page, network, live);

    const ctx = { runDir, caseName: c.name, snapshots: result.snapshots };
    for (const [index, step] of (result.ok ? c.steps || [] : []).entries()) {
      if (!live()) return;
      const t0 = Date.now();
      const target = describeTarget(step);
      phase = { index: index + 1, action: step.action, target };
      const entry = { index: index + 1, action: step.action };
      if (target) entry.target = target;
      try {
        await runStep(page, step, ctx);
        if (step.action !== 'wait' && step.action !== 'snapshot') await settle(page, network, live, 80, 1500);
        entry.ok = true;
      } catch (error) {
        if (!live()) return;
        entry.ok = false;
        entry.error = firstLine(error);
        fail({ index: index + 1, action: step.action, target, message: `Step ${index + 1} (${step.action}${target ? ' ' + target : ''}): ${entry.error}` });
      }
      entry.ms = Date.now() - t0;
      if (!live()) return;
      result.steps.push(entry);
      if (!entry.ok) break;
    }
    phase = { index: 0, action: 'findings' };
    const layout = await page.evaluate(detectLayoutFindings, { selector: null, maxFindings: 50 }).catch(() => ({ findings: [], truncated: false }));
    if (!live()) return;
    result.findings = layout.findings;
    result.truncated = layout.truncated;
    phase = { index: 0, action: 'screenshot' };
    try {
      const bytes = await page.screenshot({ fullPage: Boolean(c.fullPage), animations: 'disabled', caret: 'hide' });
      if (!live()) return;
      result.screenshot = await publish(path.join(runDir, `${c.name}.png`), bytes);
    } catch (error) {
      fail({ index: 0, action: 'screenshot', message: `The screenshot could not be saved: ${firstLine(error)}` });
    }
  };
  let timer;
  const deadline = new Promise((resolve) => { timer = setTimeout(() => resolve('expired'), caseTimeoutMs); });
  const outcome = await Promise.race([
    work().then(() => 'done', (error) => {
      fail({ index: phase.index, action: phase.action, message: `The case stopped during ${phase.action}: ${firstLine(error)}` });
      return 'done';
    }),
    deadline,
  ]);
  clearTimeout(timer);
  if (outcome === 'expired') {
    result.ok = false;
    result.failedStep = {
      index: phase.index, action: phase.action, ...(phase.target ? { target: phase.target } : {}),
      message: `The case did not finish within ${caseTimeoutMs / 1000} s; it was stopped during ${phase.action}${phase.index ? ' (step ' + phase.index + ')' : ''} and its browser context was closed. A page script may be busy, or the case may need splitting.`,
    };
    expired = true;
  }
  // Closing the context also ends any evaluation still waiting on a stalled page.
  let closeTimer;
  try {
    await Promise.race([
      context.close().catch(() => {}),
      new Promise((resolve) => { closeTimer = setTimeout(resolve, 5000); }),
    ]);
  } finally {
    clearTimeout(closeTimer);
  }
  result.clean = result.errors.page.length === 0 && result.errors.requests.length === 0 &&
    !result.errors.console.some((m) => m.type === 'error') && result.errors.blocked.length === 0;
  result.durationMs = Date.now() - started;
  return result;
}

/** A new, empty directory for this run, so earlier files or links in outputDir are never written through. */
async function freshRunDirectory(outputDir) {
  await mkdir(outputDir, { recursive: true });
  const parent = await realpath(outputDir);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
  for (let attempt = 0; attempt < 5; attempt++) {
    const dir = path.join(parent, `replay-${stamp}-${randomBytes(3).toString('hex')}`);
    try {
      await mkdir(dir);
      return dir;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  throw new Error('Could not create a fresh run directory in ' + outputDir);
}

/**
 * Run every case in one browser. `origin` serves `targetPath` (a /preview/... path) and
 * `bundle` is the path prefix of the design bundle that cases may read.
 * A failing or stalled case never removes the evidence of its siblings.
 */
export async function replay({
  origin,
  targetPath,
  bundle,
  cases,
  outputDir,
  caseTimeoutMs = REPLAY_BOUNDS.caseTimeoutMs,
  allowShared = false,
}) {
  if (!bundle || !targetPath.startsWith(bundle)) throw new Error('The target must be inside its preview bundle.');
  const runDir = await freshRunDirectory(outputDir);
  const executablePath = process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined;
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const results = [];
  try {
    for (const c of cases) {
      try {
        results.push(await runCase(browser, { origin, targetPath, bundle, runDir, caseTimeoutMs, allowShared }, c));
      } catch (error) {
        results.push({ name: c.name, ok: false, clean: false, width: c.width, height: c.height, url: null, screenshot: null, snapshots: [], steps: [],
          failedStep: { index: 0, action: 'open', message: `The case could not start: ${firstLine(error)}` },
          findings: [], truncated: false, errors: { page: [], console: [], requests: [], blocked: [] } });
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return {
    runDir,
    ok: results.every((r) => r.ok),
    clean: results.every((r) => r.clean),
    cases: results,
    limits: [
      ...LIMITS,
      `Each case starts in a fresh browser context and must finish within ${caseTimeoutMs / 1000} s. Steps time out after ${REPLAY_BOUNDS.stepTimeoutMs} ms. Only GET and HEAD requests inside the preview bundle are allowed; other requests and WebSockets are blocked and listed.`,
      'Screenshots are written as new files in runDir, a fresh directory inside outputDir.',
    ],
  };
}
