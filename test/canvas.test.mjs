import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from '../src/server.mjs';
import { runOp } from '../src/core.mjs';

test(
  'all three paired designs run inside the canvas and a comment survives a pinned comparison',
  { timeout: 90000 },
  async (t) => {
    const doc = await mkdtemp(path.join(os.tmpdir(), 'design-review-'));
    t.after(() => rm(doc, { recursive: true, force: true }));
    await cp(fileURLToPath(new URL('../examples/free-browser-tools/', import.meta.url)), doc, {
      recursive: true,
    });
    const host = await serve(doc);
    t.after(() => host.close());
    const browser = await chromium.launch({
      executablePath: process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const info = await runOp(doc, 'list');
    const rev = (id) => info.frames.find((f) => f.id === id).latest;
    for (const direction of ['target-first', 'file-first', 'compare-first']) {
      const frame = 'home-' + direction;
      await page.goto(host.url + '/?left=' + frame + '&lr=' + rev(frame) + '&w=375&h=812');
      const screen = page.frameLocator('.viewport iframe');
      await screen.locator('a[href="upload.html"]').first().click();
      const file = screen.locator('#file');
      // The input can be visible in the document tree before the page script binds its handlers.
      await file.evaluate((input) => {
        const doc = input.ownerDocument;
        if (doc.readyState !== 'complete') {
          return new Promise((ready) => doc.defaultView.addEventListener('load', ready, { once: true }));
        }
      });
      await file.setInputFiles(fileURLToPath(new URL('./fixtures/upload-sample.png', import.meta.url)));
      await screen.locator('#image-stats').waitFor({ state: 'visible' });
      const limit = screen.locator('#limit');
      await limit.fill('20');
      assert.equal(await limit.inputValue(), '20');
      assert.ok(await limit.evaluate((input) => input.checkValidity()), direction + ': valid file-size limit');
      await screen.locator('#format').selectOption('image/jpeg');
      // Keyboard activation also exercises the real button handler, without relying on
      // pointer coordinates across the scaled preview and its scroll container.
      await screen.locator('#run').press('Enter');
      const link = screen.locator('#download');
      try {
        await link.waitFor({ state: 'visible', timeout: 15_000 });
      } catch (error) {
        const status = await screen.locator('#status').innerText({ timeout: 1000 }).catch(() => '(unavailable)');
        throw new Error(direction + ' upload status: ' + status + '; browser errors: ' + JSON.stringify(errors), { cause: error });
      }
      const output = await link.evaluate(async (a) => {
        const blob = await (await fetch(a.href)).blob();
        return { bytes: blob.size, type: blob.type };
      });
      assert.equal(output.type, 'image/jpeg');
      assert.ok(output.bytes > 0 && output.bytes <= 20000);
      await screen.locator('a[href="home.html"]').first().click();
      for (const kind of ['pdf', 'video']) {
        await screen
          .locator('a[href="check.html?kind=' + kind + '"]')
          .first()
          .click();
        await screen
          .getByRole('heading', {
            name: 'Check ' + (kind === 'pdf' ? 'PDF' : 'video') + ' size.',
            exact: true,
          })
          .waitFor();
        const ext = kind === 'pdf' ? 'pdf' : 'mp4';
        await screen
          .locator('#checker-file')
          .setInputFiles({
            name: 'a.' + ext,
            mimeType: kind === 'pdf' ? 'application/pdf' : 'video/mp4',
            buffer: Buffer.alloc(3000),
          });
        await screen.locator('#checker-unit').selectOption('1000');
        await screen.locator('#checker-limit').fill('2');
        assert.match(await screen.locator('#status').innerText(), /over the limit/i);
      }
    }
    const query = new URLSearchParams({
      left: 'home-target-first',
      lr: rev('home-target-first'),
      right: 'home-file-first',
      rr: rev('home-file-first'),
      w: '375',
      h: '812',
    });
    await page.goto(host.url + '/?' + query);
    await page.locator('.stage.compare iframe').first().waitFor();
    await page.locator('[data-action="pin"]').click();
    await page.locator('[data-action="open-pin"]').first().waitFor();
    await page.locator('[data-action="mark"]').click();
    await page
      .locator('[data-action="place-point"]')
      .first()
      .click({ position: { x: 55, y: 85 } });
    await page.locator('textarea').fill('Compare the hierarchy at this spot.');
    await page.locator('form[data-form="comment"] button[type="submit"]').click();
    await page.locator('.thread').first().waitFor();
    const [note] = await runOp(doc, 'comments');
    assert.equal(note.revision, rev('home-target-first'));
    assert.equal(note.side, 'left');
    assert.equal(note.viewport.width, 375);
    const captured = JSON.parse(note.state);
    assert.ok(captured.path.includes('/preview/'));
    assert.ok(captured.selector);
    await runOp(doc, 'reply', {
      comment: note.id,
      text: 'Reviewed this location.',
      revision: note.revision,
    });
    await page.reload();
    await page.locator('[data-action="open-pin"]').first().click();
    await page.locator('[data-action="comments"]').click();
    assert.match(await page.locator('#comments').innerText(), /Reviewed this location/);
    await page.setViewportSize({ width: 320, height: 740 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
  }
);
