import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { boardOp } from '../src/board.mjs';
import { runOp } from '../src/core.mjs';
import { serve } from '../src/server.mjs';

// A design with real motion: a CSS animation, a script-driven loader that marks each boot,
// and a nested route with a query and hash. Reduced motion is honoured by the design itself.
const page = (rev, title, extra = '') => `<!doctype html><meta charset="utf-8"><title>${title}</title>
<style>body{margin:0;font:16px sans-serif}.bar{height:8px;width:10px;background:#2c48dc;animation:grow 20s linear forwards}
@keyframes grow{to{width:300px}}@media (prefers-reduced-motion: reduce){.bar{animation:none}}.tall{height:1600px}</style>
<div class="bar"></div><h1>${title}</h1><p id="status">Loading</p><p id="rev">${rev}</p>${extra}<div class="tall"></div><p id="panel">Panel</p>
<script>document.documentElement.dataset.boot = Math.random().toString(36).slice(2);
setTimeout(() => { document.querySelector('#status').textContent = 'Ready'; }, 700);</script>`;

async function fixture(t) {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'preview-motion-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'doc');
  const op = (name, args) => runOp(root, name, args);
  await op('init', { title: 'Motion' });
  await op('page', { id: 'motion', title: 'Motion' });
  await op('frame', { id: 'loader', title: 'Loader', page: 'motion' });
  for (const rev of ['r1', 'r2']) {
    const src = path.join(tmp, rev);
    await mkdir(path.join(src, 'screens'), { recursive: true });
    await writeFile(path.join(src, 'index.html'), page(rev, 'Loading screen', '<a id="next" href="screens/detail.html?step=2#panel">Details</a>'));
    await writeFile(path.join(src, 'screens', 'detail.html'), page(rev, 'Detail screen', '<a id="escape" href="../../r2/index.html">Other revision</a>'));
    await op('save', { frame: 'loader', sourceDir: src, label: 'Loader ' + rev, ...(rev === 'r2' ? { baseRevision: 'r1' } : {}) });
  }
  const host = await serve(root);
  t.after(() => host.close());
  const browser = await chromium.launch({ executablePath: process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined });
  t.after(() => browser.close());
  return { root, op, host, browser };
}

const frameOf = async (locator) => (await locator.elementHandle()).contentFrame();
const runtime = (frame) =>
  frame.evaluate(() => ({
    boot: document.documentElement.dataset.boot,
    route: location.pathname + location.search + location.hash,
    status: document.querySelector('#status')?.textContent,
    time: document.getAnimations()[0]?.currentTime ?? null,
    scrollY,
  }));
// Mark a DOM element so a later check can tell reuse from replacement.
const mark = (locator, value) => locator.evaluate((el, v) => { el.__mark = v; }, value);
const marked = (locator) => locator.evaluate((el) => el.__mark ?? null);
const viewportFrame = (p, side = '') => p.locator(`.viewport[data-side="${side}"] iframe`);

test('replay restarts a focused preview at its nested route: fresh CSS, script and scroll, same lock and camera-free repaints', { timeout: 60000 }, async (t) => {
  const { root, host, browser } = await fixture(t);
  const p = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(host.url + '/?left=loader&lr=r1&w=1280&h=800');
  let preview = viewportFrame(p);
  let frame = await frameOf(preview);
  await frame.locator('#status', { hasText: 'Ready' }).waitFor();
  await frame.locator('#next').click();
  await frame.waitForURL(/screens\/detail\.html\?step=2#panel$/);
  await frame.locator('#status', { hasText: 'Ready' }).waitFor();
  await frame.evaluate(() => scrollTo(0, 300));
  await p.waitForFunction(() => /"scrollY":300/.test(document.querySelector('.viewport iframe').dataset.location || ''));
  await p.waitForTimeout(400);
  const before = await runtime(frame);
  assert.ok(before.time > 900, 'the CSS animation has been running');

  const replay = p.getByRole('button', { name: 'Replay motion', exact: true });
  assert.equal(await replay.getAttribute('title'), 'Replay motion');
  await replay.focus();
  await p.keyboard.press('Enter');
  preview = viewportFrame(p);
  frame = await frameOf(preview);
  await frame.locator('#status').waitFor();
  const after = await runtime(frame);
  assert.equal(after.route, '/preview/loader/r1/screens/detail.html?step=2#panel', 'the same in-bundle route, query and hash');
  assert.notEqual(after.boot, before.boot, 'scripts ran again in a fresh document');
  assert.equal(after.status, 'Loading', 'the script-driven loader starts over');
  assert.ok(after.time < before.time - 500, `the CSS animation restarted (${before.time} → ${after.time})`);
  assert.equal(await preview.getAttribute('data-preview'), '/preview/loader/r1/index.html', 'canonical identity is kept');
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Replay motion', 'focus stays on the control');
  assert.equal(new URL(p.url()).searchParams.get('lr'), 'r1');
  await p.locator('.heading-label p', { hasText: 'Locked to r1' }).waitFor();

  // Two replays in one browser turn: the second runs before the first fresh preview has reported
  // its location, and must still keep the nested route, query and hash.
  await p.waitForFunction(() => /detail\.html/.test(document.querySelector('.viewport iframe').dataset.location || ''));
  await p.evaluate(() => {
    const button = document.querySelector('button[data-action="replay"][data-side="single"]');
    button.click();
    button.click();
  });
  assert.equal(await p.locator('.viewport iframe').count(), 1);
  assert.equal(await viewportFrame(p).getAttribute('src'), '/preview/loader/r1/screens/detail.html?step=2#panel');
  frame = await frameOf(viewportFrame(p));
  await frame.locator('#status').waitFor();
  assert.equal((await runtime(frame)).route, '/preview/loader/r1/screens/detail.html?step=2#panel');
  // Once that preview reports, the pending route is gone; only measured locations remain.
  await p.waitForFunction(() => {
    const el = document.querySelector('.viewport iframe');
    return !el.dataset.pendingRoute && /detail\.html/.test(el.dataset.location || '');
  });

  // Rapid replays across turns also leave exactly one fresh preview at the same route.
  for (let i = 0; i < 4; i++) await replay.click();
  assert.equal(await p.locator('.viewport iframe').count(), 1);
  frame = await frameOf(viewportFrame(p));
  await frame.locator('#status', { hasText: 'Ready' }).waitFor();
  assert.equal((await runtime(frame)).route, '/preview/loader/r1/screens/detail.html?step=2#panel');

  // An innocent repaint (agent activity arrives) reuses the replayed preview; the header names the agent.
  preview = viewportFrame(p);
  await mark(preview, 'kept');
  const writer = await boardOp(root, 'begin', { frame: 'loader', agent: 'Motion agent', label: 'Tuning loader', ttl: 60 });
  const tag = p.locator('.comparison-status .edit-tag');
  await tag.waitFor();
  assert.equal((await tag.locator('.edit-tag-text').innerText()).trim(), 'Motion agent · Tuning loader');
  assert.equal(await tag.getAttribute('title'), 'Motion agent is editing: Tuning loader');
  assert.equal(await marked(viewportFrame(p)), 'kept');
  assert.match(await viewportFrame(p).getAttribute('src'), /screens\/detail\.html\?step=2#panel$/);
  await boardOp(root, 'finish', { frame: 'loader', token: writer.token });
  await tag.waitFor({ state: 'detached' });

  // Comment placement owns the preview: replay is unavailable until it ends. Both toggles repaint the
  // workspace, and the replayed preview is reused rather than reloaded.
  await p.locator('[data-action="mark"]').click();
  assert.equal(await p.getByRole('button', { name: 'Replay motion', exact: true }).isDisabled(), true);
  await p.keyboard.press('Escape');
  assert.equal(await p.getByRole('button', { name: 'Replay motion', exact: true }).isDisabled(), false);
  assert.equal(await marked(viewportFrame(p)), 'kept');
  assert.match(await viewportFrame(p).getAttribute('src'), /screens\/detail\.html\?step=2#panel$/);
  assert.deepEqual(errors, []);
});

test('replay rejects reports outside the locked bundle and falls back to the canonical entry', { timeout: 40000 }, async (t) => {
  const { host, browser } = await fixture(t);
  const p = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  p.setDefaultTimeout(8000);
  await p.goto(host.url + '/?left=loader&lr=r1&w=1280&h=800');
  let frame = await frameOf(viewportFrame(p));
  await frame.locator('#next').click();
  await frame.waitForURL(/detail\.html/);
  await p.waitForFunction(() => /detail\.html/.test(document.querySelector('.viewport iframe').dataset.location || ''));
  // Check both messages in one turn so a real scroll report cannot overwrite the assertion.
  for (const spoof of ['/preview/loader/r2/index.html', '/preview/loader/r1/../r2/index.html', '/preview/loader/r1/%2e%2e/r2/index.html', '/api/doc', 'javascript:alert(1)']) {
    const result = await p.evaluate((path) => {
      const iframe = document.querySelector('.viewport iframe');
      const report = (path) => window.dispatchEvent(new MessageEvent('message', {
        origin: 'null', source: iframe.contentWindow,
        data: { type: 'workbench-location', path, scrollX: 0, scrollY: 0 },
      }));
      report('/preview/loader/r1/screens/detail.html');
      const accepted = JSON.parse(iframe.dataset.location).path;
      report(path);
      return { accepted, invalid: iframe.dataset.location };
    }, spoof);
    assert.equal(result.accepted, '/preview/loader/r1/screens/detail.html');
    assert.equal(result.invalid, undefined, spoof);
  }
  // A fresh replay's pending route is also cleared by a report outside /preview/ from that iframe.
  await frame.evaluate(() => parent.postMessage({ type: 'workbench-location', path: '/preview/loader/r1/screens/detail.html?step=2', scrollX: 0, scrollY: 7 }, '*'));
  await p.waitForFunction(() => /detail\.html/.test(document.querySelector('.viewport iframe').dataset.location || ''));
  const pending = await p.evaluate(() => {
    document.querySelector('button[data-action="replay"][data-side="single"]').click();
    const el = document.querySelector('.viewport iframe');
    const before = el.dataset.pendingRoute || null;
    window.dispatchEvent(new MessageEvent('message', { origin: 'null', source: el.contentWindow, data: { type: 'workbench-location', path: '/api/doc', scrollX: 0, scrollY: 0 } }));
    return { before, after: el.dataset.pendingRoute || null, location: el.dataset.location || null };
  });
  assert.equal(pending.before, '/preview/loader/r1/screens/detail.html?step=2', 'the replay carried the measured route');
  assert.deepEqual([pending.after, pending.location], [null, null]);
  frame = await frameOf(viewportFrame(p));
  await frame.waitForURL(/screens\/detail\.html\?step=2$/); // the replay reopened the carried route
  await frame.locator('#escape').waitFor();
  // The real bridge then reports the genuine in-bundle route again, which replay may use.
  await frame.evaluate(() => scrollTo(0, 40));
  await p.waitForFunction(() => /detail\.html/.test(document.querySelector('.viewport iframe').dataset.location || ''));
  // Replay once, so the fresh preview starts with a pending route, and let its bridge report.
  await p.getByRole('button', { name: 'Replay motion', exact: true }).click();
  frame = await frameOf(viewportFrame(p));
  await frame.locator('#escape').waitFor();
  await p.waitForFunction(() => {
    const el = document.querySelector('.viewport iframe');
    return !el.dataset.pendingRoute && /detail\.html/.test(el.dataset.location || '');
  });
  // Leaving the locked revision for real clears the route; replay falls back to the locked entry page.
  await frame.locator('#escape').click();
  await frame.waitForURL(/\/preview\/loader\/r2\/index\.html$/);
  await p.waitForFunction(() => !document.querySelector('.viewport iframe').dataset.location);
  await p.waitForTimeout(300);
  assert.equal(await viewportFrame(p).getAttribute('data-location'), null, 'reports from another revision are never stored');
  await p.getByRole('button', { name: 'Replay motion', exact: true }).click();
  frame = await frameOf(viewportFrame(p));
  await frame.locator('#rev').waitFor();
  const after = await runtime(frame);
  assert.equal(after.route, '/preview/loader/r1/index.html', 'safe fallback: the locked revision entry page');
  assert.equal(await frame.locator('#rev').innerText(), 'r1');
});

test('compare replays A or B independently or both at once, keeps distinct locked routes, and survives pinning', { timeout: 60000 }, async (t) => {
  const { root, browser, host } = await fixture(t);
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(host.url + '/?left=loader&lr=r1&right=loader&rr=r2&w=1280&h=800');
  const left = () => viewportFrame(p, 'left'),
    right = () => viewportFrame(p, 'right');
  await (await frameOf(right())).locator('#status').waitFor();
  const leftFrame = await frameOf(left());
  await leftFrame.locator('#next').click();
  await leftFrame.waitForURL(/detail\.html/);
  await p.waitForFunction(() => /detail\.html/.test(document.querySelector('.viewport[data-side="left"] iframe').dataset.location || ''));
  // A report claiming the other side's revision is rejected for this side only.
  await (await frameOf(right())).evaluate(() => parent.postMessage({ type: 'workbench-location', path: '/preview/loader/r1/index.html', scrollX: 0, scrollY: 0 }, '*'));
  await p.waitForFunction(() => !document.querySelector('.viewport[data-side="right"] iframe').dataset.location);
  assert.match(await left().getAttribute('data-location'), /detail\.html/);

  await mark(right(), 'right');
  const rightBoot = (await runtime(await frameOf(right()))).boot;
  await p.getByRole('button', { name: 'Replay motion: Before r1' }).click();
  assert.equal(await marked(right()), 'right', 'B is untouched when A replays');
  assert.equal((await runtime(await frameOf(right()))).boot, rightBoot);
  let a = await frameOf(left());
  await a.locator('#rev').waitFor();
  assert.equal((await runtime(a)).route, '/preview/loader/r1/screens/detail.html?step=2#panel');

  await mark(left(), 'left');
  await p.getByRole('button', { name: 'Replay motion: After r2' }).click();
  assert.equal(await marked(left()), 'left', 'A is untouched when B replays');
  await (await frameOf(right())).locator('#rev').waitFor();

  await p.waitForFunction(() => /detail\.html/.test(document.querySelector('.viewport[data-side="left"] iframe').dataset.location || ''));
  await (await frameOf(right())).evaluate(() => scrollTo(0, 250));
  assert.equal((await runtime(await frameOf(right()))).scrollY, 250);
  await p.getByRole('button', { name: 'Replay both' }).click();
  assert.equal(await marked(left()), null);
  assert.equal(await marked(right()), null);
  a = await frameOf(left());
  const b = await frameOf(right());
  await a.locator('#rev').waitFor();
  await b.locator('#rev').waitFor();
  assert.equal((await runtime(a)).route, '/preview/loader/r1/screens/detail.html?step=2#panel');
  assert.equal((await runtime(b)).route, '/preview/loader/r2/index.html');
  assert.equal((await runtime(b)).scrollY, 0, 'a route without a hash starts at the top again');
  assert.equal(await a.locator('#rev').innerText(), 'r1');
  assert.equal(await b.locator('#rev').innerText(), 'r2');

  // Pinning repaints the header but keeps both replayed previews.
  await mark(left(), 'pinned-left');
  await mark(right(), 'pinned-right');
  await p.locator('[data-action="pin"]').click();
  await p.locator('#rail [data-action="open-pin"]').waitFor();
  assert.equal(await marked(left()), 'pinned-left');
  assert.equal(await marked(right()), 'pinned-right');

  await boardOp(root, 'begin', { frame: 'loader', agent: 'Motion agent', label: 'Tuning loader', ttl: 60 });
  const editor = p.locator('.comparison-status .edit-tag-text', { hasText: 'Motion agent · Tuning loader' });
  await editor.waitFor();
  await p.getByRole('button', { name: 'Size & zoom' }).click();
  await p.getByRole('combobox', { name: 'Viewport preset' }).selectOption('768x1024');
  await p.locator('.comparison-status .status-text', { hasText: 'Temporary comparison' }).waitFor();
  assert.equal(await editor.isVisible(), true);
  assert.deepEqual(errors, []);
});

test('Loop repeats whole preview sessions, keeps both comparison revisions, and stops for review', { timeout: 45000 }, async (t) => {
  const { host, browser } = await fixture(t);
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(8000);
  await p.clock.install();
  await p.goto(host.url + '/?left=loader&lr=r1&right=loader&rr=r2&h=800&w=1280');
  const left = viewportFrame(p, 'left');
  const right = viewportFrame(p, 'right');
  const settings = p.getByRole('button', { name: 'Size & zoom' });
  const interval = p.getByRole('combobox', { name: 'Loop interval' });
  assert.equal(await interval.isVisible(), false);
  await settings.click();
  await interval.selectOption('2');
  const loop = p.getByRole('button', { name: 'Loop motion' });
  await loop.click();
  assert.equal(await loop.getAttribute('aria-pressed'), 'true');
  const before = await Promise.all([left, right].map(async iframe => {
    const child = await frameOf(iframe);
    await child.locator('#status', { hasText: 'Ready' }).waitFor();
    return runtime(child);
  }));
  await p.clock.fastForward(2000);
  for (const [iframe, previous] of [[left, before[0]], [right, before[1]]]) {
    const child = await frameOf(iframe);
    await child.locator('#status').waitFor();
    const after = await runtime(child);
    assert.notEqual(after.boot, previous.boot, 'a fresh preview restarted the script');
    assert.equal(after.route, previous.route);
    assert.equal(after.status, 'Loading');
  }

  // A real preview click must stop the loop before a reviewer interacts with the content.
  await (await frameOf(right)).locator('#status').click();
  await p.waitForFunction(() => document.querySelector('[data-action="loop-motion"]')?.getAttribute('aria-pressed') === 'false');
  await mark(right, 'reviewer');
  await p.clock.fastForward(4000);
  assert.equal(await marked(right), 'reviewer');

  await loop.click();
  await p.getByRole('button', { name: 'Add comment', exact: true }).click();
  assert.equal(await loop.getAttribute('aria-pressed'), 'false');
  assert.equal(await loop.isDisabled(), true);
  await p.keyboard.press('Escape');
  assert.equal(await loop.isDisabled(), false);
});

test('canvas: the selected screen replays in place with camera and selection kept; the label names who is editing', { timeout: 60000 }, async (t) => {
  const { root, host, browser } = await fixture(t);
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(8000);
  await p.goto(host.url);
  const art = p.locator('.board-frame[data-frame="loader"]');
  await art.locator('.board-surface iframe').waitFor();
  assert.equal(await art.locator('.board-replay').isVisible(), false, 'only a selected screen offers replay');
  await art.locator('.board-surface').click();
  await p.locator('.board-frame.chosen[data-frame="loader"]').waitFor();
  await p.waitForTimeout(400);
  const box = await art.boundingBox();
  const surface = art.locator('.board-surface iframe');
  await mark(surface, 'old');
  const replay = art.getByRole('button', { name: 'Replay motion' });
  assert.equal(await replay.getAttribute('title'), 'Replay motion');
  await replay.focus();
  await p.keyboard.press('Enter');
  assert.equal(await marked(art.locator('.board-surface iframe')), null, 'a fresh preview');
  assert.equal(await art.locator('.board-surface iframe').getAttribute('src'), '/preview/loader/r2/index.html');
  const after = await art.boundingBox();
  assert.ok(Math.abs(after.x - box.x) < 1 && Math.abs(after.y - box.y) < 1 && Math.abs(after.width - box.width) < 1, 'camera unchanged');
  await p.locator('.board-frame.chosen[data-frame="loader"]').waitFor();
  await replay.click();
  await p.locator('.board-frame.chosen[data-frame="loader"]').waitFor();

  // Live editing: a pencil plus agent and task in the label row; the soft wash stays, no overlay text or dot.
  const tag = art.locator('.board-label .edit-tag');
  const one = await boardOp(root, 'begin', { frame: 'loader', agent: 'Motion agent', label: 'Tuning loader', ttl: 60 });
  await tag.locator('.edit-tag-text', { hasText: 'Motion agent · Tuning loader' }).waitFor();
  assert.equal(await tag.locator('.sr-only').textContent(), 'Motion agent is editing: Tuning loader');
  assert.equal(await art.locator('.agent-activity').count(), 1, 'soft wash');
  assert.equal(await art.locator('.agent-activity *').count(), 0, 'nothing drawn over the design');
  const two = await boardOp(root, 'begin', { frame: 'loader', agent: 'Motion agent', label: 'Easing pass', ttl: 60 });
  await tag.locator('.edit-tag-text', { hasText: 'Motion agent · 2 tasks' }).waitFor();
  const other = await boardOp(root, 'begin', { frame: 'loader', agent: 'Copy agent', label: 'Status text', ttl: 60 });
  // Agents arrive sorted by name from the server; the first leads and the rest are counted.
  await tag.locator('.edit-tag-text', { hasText: /^Copy agent \+1$/ }).waitFor();
  assert.match(await tag.getAttribute('title'), /^Copy agent is editing: Status text\. Motion agent is editing: (Tuning loader; Easing pass|Easing pass; Tuning loader)$/);
  const labelBox = await art.locator('.board-label').boundingBox();
  const tagBox = await tag.boundingBox();
  assert.ok(tagBox.x + tagBox.width <= labelBox.x + labelBox.width + 1, 'the tag stays within the label row');
  for (const w of [one, two, other]) await boardOp(root, 'finish', { frame: 'loader', token: w.token });
  await tag.waitFor({ state: 'hidden' });
  assert.equal(await tag.locator('.edit-tag-text').textContent(), '');
  await p.waitForFunction(() => !document.querySelector('[data-frame="loader"] .agent-activity'));
});

test('phone and reduced motion: one replay control for the visible side; the design follows the reviewer preference', { timeout: 40000 }, async (t) => {
  const { host, browser } = await fixture(t);
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const p = await context.newPage();
  p.setDefaultTimeout(8000);
  await p.goto(host.url + '/?left=loader&lr=r1&right=loader&rr=r2&w=375&h=812');
  const visible = p.getByRole('button', { name: 'Replay motion: After r2' });
  await visible.waitFor();
  assert.equal(await p.getByRole('button', { name: 'Replay both' }).isVisible(), false);
  const box = await visible.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.height >= 34, JSON.stringify(box));
  assert.equal(await p.locator('.toolbar').evaluate((el) => el.scrollWidth <= el.clientWidth), true);
  await p.waitForFunction(() => document.querySelector('#inspector [data-action="ins-mark"]')?.getBoundingClientRect().bottom <= innerHeight);
  assert.equal(await p.locator('button.primary:visible').count(), 1, 'Add comment stays the one emphasized action');
  const b = await frameOf(viewportFrame(p, 'right'));
  await b.locator('#rev').waitFor();
  assert.equal(await b.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
  assert.equal(await b.evaluate(() => document.getAnimations().length), 0, 'the design honours reduced motion natively');
  await mark(viewportFrame(p, 'left'), 'left');
  await visible.tap();
  assert.equal(await marked(viewportFrame(p, 'left')), 'left', 'only the visible side replays');
  await (await frameOf(viewportFrame(p, 'right'))).locator('#rev').waitFor();
  await mark(viewportFrame(p, 'right'), 'right');
  const loop = p.getByRole('button', { name: 'Loop motion' });
  await loop.tap();
  assert.equal(await loop.getAttribute('aria-pressed'), 'true');
  assert.equal(await marked(viewportFrame(p, 'left')), 'left');
  assert.equal(await marked(viewportFrame(p, 'right')), null, 'loop starts by replaying the visible preview');
  await p.locator('[data-action="flip"][data-id="left"]').tap();
  await p.getByRole('button', { name: 'Replay motion: Before r1' }).waitFor();
  assert.equal(await loop.getAttribute('aria-pressed'), 'false', 'flipping stops the loop');
  await context.close();
});

test('route-scoped comment pins stay hidden until the fresh preview reports that exact place; older pins keep showing', { timeout: 40000 }, async (t) => {
  const { op, host, browser } = await fixture(t);
  const viewport = { width: 1280, height: 800 };
  const scoped = await op('annotate', { frame: 'loader', revision: 'r1', text: 'Bar starts too thin', x: 0.1, y: 0.05, viewport,
    state: JSON.stringify({ path: '/preview/loader/r1/index.html', scrollX: 0, scrollY: 0 }) });
  const legacy = await op('annotate', { frame: 'loader', revision: 'r1', text: 'Older pin', x: 0.5, y: 0.5, viewport });
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(8000);
  await p.goto(host.url + '/?left=loader&lr=r1&w=1280&h=800');
  const pin = (id) => p.locator(`.viewport [data-action="show-comment"][data-id="${id}"]`);
  await pin(scoped.id).waitFor();
  await pin(legacy.id).waitFor();
  // Replay clears the measured location: in that same turn the scoped pin hides, the older one stays.
  const sameTurn = await p.evaluate(([a, b]) => {
    document.querySelector('button[data-action="replay"][data-side="single"]').click();
    const hidden = (id) => document.querySelector(`.viewport [data-action="show-comment"][data-id="${id}"]`).hidden;
    return { scoped: hidden(a), legacy: hidden(b) };
  }, [scoped.id, legacy.id]);
  assert.deepEqual(sameTurn, { scoped: true, legacy: false });
  await pin(scoped.id).waitFor(); // back once the fresh preview reports index.html at the top
  // Elsewhere in the bundle the scoped pin hides; it never shows for a different route.
  const frame = await frameOf(viewportFrame(p));
  await frame.locator('#next').click();
  await frame.waitForURL(/detail\.html/);
  await pin(scoped.id).waitFor({ state: 'hidden' });
  assert.equal(await pin(legacy.id).isVisible(), true);
  await pin(legacy.id).click();
  await p.locator(`#comments .thread[data-comment="${legacy.id}"].selected`).waitFor();
});
