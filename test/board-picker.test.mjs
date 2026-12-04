import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from '../src/server.mjs';
import { runOp } from '../src/core.mjs';
import { boardOp } from '../src/board.mjs';

test(
  'reviewer pans, moves an artboard, opens it and picks a stable component ID',
  { timeout: 30000 },
  async (t) => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'wb-picker-'));
    t.after(() => rm(tmp, { recursive: true, force: true }));
    const root = path.join(tmp, 'doc'),
      src = path.join(tmp, 'src');
    await mkdir(src);
    await writeFile(
      path.join(src, 'index.html'),
      '<html><body style="margin:0"><section data-wb-id="checkout-summary" style="height:240px">Summary</section><!-- wb:component delivery-label --><div id="delivery" style="height:60px">Delivery <!-- ordinary comment --> details</div><!-- /wb:component --><p>Unmarked</p></body></html>'
    );
    await mkdir(path.join(src, 'screens'));
    await writeFile(
      path.join(src, 'screens', 'order.html'),
      '<!doctype html><title>Order detail</title><div style="height:1600px"></div><button data-wb-id="order-total">Order total</button>'
    );
    await runOp(root, 'init', { title: 'Checkout' });
    await runOp(root, 'page', { id: 'checkout', title: 'Checkout flow' });
    await runOp(root, 'frame', { id: 'screen', title: 'Summary', page: 'checkout' });
    await runOp(root, 'save', { frame: 'screen', sourceDir: src, label: 'Initial' });
    const server = await serve(root);
    t.after(() => server.close());
    const browser = await chromium.launch({
      executablePath: process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined,
    });
    t.after(() => browser.close());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 850 },
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(server.url);
    const art = page.locator('.board-frame[data-frame="screen"]');
    await art.waitFor();
    const rect = await art.boundingBox();
    const x = rect.x + 60,
      y = rect.y + 60;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 48, y + 32, { steps: 5 });
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/place') && r.status() === 200),
      page.mouse.up(),
    ]);
    const [placement] = await boardOp(root, 'board', {});
    assert.ok(placement.x > 0 && placement.y > 0);
    await art.dblclick();
    const pick = page.getByRole('button', { name: 'Pick component', exact: true });
    await pick.click();
    const layer = page.locator('.point-layer');
    const outline = layer.locator('.pick-outline');
    await layer.hover({ position: { x: 20, y: 20 } });
    await outline.filter({ hasText: /^checkout-summary$/ }).waitFor();
    const preview = page.frameLocator('.viewport iframe');
    const bounds = await preview.locator('#delivery').boundingBox();
    await page.mouse.move(bounds.x + 20, bounds.y + 15);
    await outline.filter({ hasText: /^delivery-label$/ }).waitFor();
    const outlinedBounds = await outline.boundingBox();
    assert.ok(Math.abs(outlinedBounds.y - bounds.y) < 2);
    assert.ok(Math.abs(outlinedBounds.height - bounds.height) < 2);
    const unmarked = await preview.getByText('Unmarked').boundingBox();
    await page.mouse.move(unmarked.x + 10, unmarked.y + 5);
    await outline.waitFor({ state: 'hidden' });
    await layer.click({ position: { x: 20, y: 20 } });
    const id = page.locator('#dialog input[readonly]');
    await id.waitFor();
    assert.equal(await id.inputValue(), 'checkout-summary');
    await page.getByRole('button', { name: 'Copy ID', exact: true }).click();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      'screen/index.html#checkout-summary'
    );
    await pick.click();
    const target = page.locator('.point-layer'),
      box = await target.boundingBox();
    await target.click({ position: { x: 20, y: Math.round(box.height * 0.8) } });
    await page.getByText('This element has no stable component ID.').waitFor();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.waitForFunction(() => document.activeElement?.dataset.action === 'pick-component');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('ArrowUp');
    await outline.filter({ hasText: /^checkout-summary$/ }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await pick.evaluate(element => element === document.activeElement), true);
    await page.getByRole('button', { name: 'Back to frames' }).click();
    const after = await art.boundingBox();
    assert.ok(Math.abs(after.x - rect.x - 48) < 2, 'camera and placement survive inspection');
    await page.goto(
      server.url +
        '/?left=screen&lr=r1&right=screen&rr=r1&component=order-total&file=screens%2Forder.html'
    );
    const panels = page.locator('.viewport iframe');
    await panels.last().waitFor();
    for (const panel of await panels.all()) {
      assert.match(await panel.getAttribute('src'), /screens\/order.html$/);
      const content = await (await panel.elementHandle()).contentFrame();
      await content.waitForFunction(() => scrollY > 0);
      await content.evaluate(() => scrollTo(0, 0));
      await page.locator('[data-action="refresh"]').click();
      assert.equal(await content.evaluate(() => scrollY), 0);
    }
    // A first mobile visit opens one useful-sized screen; Fit remains the whole-page overview.
    await runOp(root, 'frame', { id: 'second', title: 'Second screen', page: 'checkout' });
    await runOp(root, 'save', { frame: 'second', sourceDir: src, label: 'Second screen' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(server.url);
    const first = page.locator('.board-frame.chosen');
    await first.waitFor();
    const singleWidth = (await first.boundingBox()).width;
    assert.ok(singleWidth >= 350);
    await page.locator('[data-board-action="fit"]').click();
    await page.waitForFunction(
      () => document.querySelector('.board-frame.chosen')?.getBoundingClientRect().width < 250
    );
    const fitted = (await first.boundingBox()).width;
    await page.locator('[data-board-action="open"]').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('[name="width"]').inputValue(), '375');
    await page.getByRole('button', { name: 'Size & zoom' }).click();
    await page.locator('[data-change="preset"]').selectOption('768x1024');
    await page.locator('[data-action="back"]').click();
    assert.ok(Math.abs((await first.boundingBox()).width - fitted) < 1);
    await page.locator('[data-board-action="open"]').click();
    assert.equal(await page.locator('[name="width"]').inputValue(), '768');
    await page.goto(server.url + '/?left=screen&lr=r1&w=1100&h=820');
    assert.equal(await page.locator('[name="width"]').inputValue(), '1100');
    for (const width of [320, 768]) {
      await page.setViewportSize({ width, height: 740 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  }
);

test('incremental board slots stay unique on reload and fit-all limits rich previews', async (t) => {
  const browser = await chromium.launch({
    executablePath: process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.setContent('<main id="board" style="width:1200px;height:800px"></main>');
  await page.addStyleTag({ path: new URL('../public/board.css', import.meta.url).pathname });
  await page.addScriptTag({ path: new URL('../public/board.js', import.meta.url).pathname });
  const result = await page.evaluate(() => {
    const root = document.querySelector('main');
    const hooks = { preview: () => 'about:blank', showActivity: () => {}, editing: () => false };
    let board = new WorkspaceBoard(root, hooks);
    const records = Array.from({ length: 400 }, (_, i) => ({
      id: 'screen-' + (400 - i),
      createdAt: new Date(1700000000000 + i * 1000).toISOString(),
      title: 'Screen ' + i,
      latest: 'r1',
    }));
    const mount = (n) =>
      board.mount('page', 'Library', records.slice(0, n).reverse(), [], [{ frame: records[0].id }]);
    const positions = () =>
      records.map((r) => {
        const p = board.position(r.id);
        return p.x + ',' + p.y;
      });
    for (const n of [1, 2, 5, 10, 80, 400]) mount(n);
    const warm = positions();
    board.unmount();
    root.replaceChildren();
    board = new WorkspaceBoard(root, hooks);
    mount(400);
    const stable = JSON.stringify(positions()) === JSON.stringify(warm);
    board.fit();
    board.draw();
    const farCount = root.querySelectorAll('iframe').length;
    const activeMounted = Boolean(root.querySelector('[data-frame="' + records[0].id + '"] iframe'));
    board.locate(records.at(-1).id);
    board.draw();
    const located = Boolean(root.querySelector('.chosen iframe'));
    // Enough medium-sized frames fit simultaneously to exercise the hard cap.
    Object.assign(board.camera, { z: 0.125, x: 0, y: 35 });
    board.draw();
    return {
      unique: new Set(warm).size,
      stable,
      farCount,
      activeMounted,
      located,
      visible: root.querySelectorAll('.board-frame').length,
      mediumCount: root.querySelectorAll('iframe').length,
    };
  });
  assert.equal(result.unique, 400);
  assert.equal(result.stable, true);
  assert.equal(result.farCount, 1);
  assert.ok(result.activeMounted && result.located);
  assert.ok(result.visible > 12);
  assert.equal(result.mediumCount, 12);
});
