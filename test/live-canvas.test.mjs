import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { boardOp } from '../src/board.mjs';
import { revisionDir, runOp } from '../src/core.mjs';
import { serve } from '../src/server.mjs';

async function fixture(t) {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'live-artboards-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'document'),
    src = path.join(tmp, 'source');
  const op = (name, args) => runOp(root, name, args);
  await mkdir(src);
  await writeFile(
    path.join(src, 'index.html'),
    '<!doctype html><html><body><h1>Account settings</h1></body></html>'
  );
  await op('init', { title: 'Account design' });
  for (const page of ['settings', 'archive']) await op('page', { id: page, title: page });
  await op('frame', { id: 'account', title: 'Account settings', page: 'settings' });
  await op('save', { frame: 'account', sourceDir: src, label: 'Initial' });
  const host = await serve(root);
  t.after(() => host.close());
  const browser = await chromium.launch({
    executablePath: process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  const add = (component, baseRevision, html) =>
    op('component', {
      frame: 'account',
      baseRevision,
      create: true,
      component,
      html,
      label: 'Add ' + component,
    });
  return { root, op, host, page, add };
}

test(
  'reviewer can recover a distant screen, copy it with the keyboard and move the copy to another page',
  { timeout: 45000 },
  async (t) => {
    const { root, op, host, page, add } = await fixture(t);
    await page.goto(host.url);
    await page.locator('[data-action="page"][data-id="settings"]').click();
    const field = page.locator('.board-field'),
      original = field.locator('[data-frame="account"]');
    await original.waitFor();
    await field.focus();
    await page.keyboard.down('ArrowRight');
    for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.up('ArrowRight');
    await original.waitFor({ state: 'detached' });
    await page.keyboard.press('Shift+Digit1');
    await original.waitFor();
    const find = page.getByRole('combobox', { name: 'Locate a screen' });
    await find.focus();
    await page.keyboard.press('a');
    const copy = page.locator('.board-edit [data-board-action="copy"]');
    await copy.focus();
    await page.keyboard.press('Enter');
    const paste = page.locator('.board-edit [data-board-action="paste"]');
    await paste.focus();
    await page.keyboard.press('Enter');
    const clone = field.locator('[data-frame^="copy-"]');
    await clone.waitFor();
    const copyId = await clone.getAttribute('data-frame');
    await add('title', 'r1', '<h2>Changed on source</h2>');
    assert.doesNotMatch(
      await readFile(path.join(await revisionDir(root, copyId, 'r1'), 'index.html'), 'utf8'),
      /Changed on source/
    );
    const cut = page.locator('.board-edit [data-board-action="cut"]');
    await cut.focus();
    await page.keyboard.press('Enter');
    const archive = page.locator('[data-action="page"][data-id="archive"]');
    await archive.focus();
    await page.keyboard.press('Enter');
    await paste.focus();
    await page.keyboard.press('Enter');
    await field.locator('[data-frame="' + copyId + '"]').waitFor();
    assert.equal((await boardOp(root, 'board')).find((x) => x.frame === copyId).page, 'archive');
    assert.equal((await op('list')).frames.length, 2);
  }
);

test(
  'open board and latest detail receive component revisions, while immutable views and draft comments retain their targets',
  { timeout: 50000 },
  async (t) => {
    const { root, op, host, page, add } = await fixture(t);
    await page.goto(host.url);
    await page.locator('[data-action="page"][data-id="settings"]').click();
    const screen = page.locator('.board-field [data-frame="account"]');
    await screen.waitFor();
    const writer = await boardOp(root, 'begin', {
      frame: 'account',
      agent: 'Layout agent',
      label: 'Editing toolbar',
      ttl: 60,
    });
    // Waiting for the overlay before publishing makes this an agent-in-progress scenario.
    await screen
      .getByText(/Layout agent|Editing toolbar/)
      .first()
      .waitFor();
    await add('toolbar', 'r1', '<button>Save account</button>');
    await screen.frameLocator('iframe').getByRole('button', { name: 'Save account' }).waitFor();
    await boardOp(root, 'finish', { frame: 'account', token: writer.token });
    await screen
      .getByText(/Layout agent|Editing toolbar/)
      .first()
      .waitFor({ state: 'detached' });
    await screen.dblclick();
    const preview = page.frameLocator('.viewport iframe');
    await preview.getByRole('button', { name: 'Save account' }).waitFor();
    await add('avatar', 'r2', '<p>Visible after progress</p>');
    await preview.getByText('Visible after progress').waitFor();
    await page.locator('[data-action="mark"]').click();
    await page.locator('[data-action="place-point"]').click({ position: { x: 24, y: 20 } });
    await page.locator('textarea').fill('Keep the title at this position.');
    await add('summary', 'r3', '<p>Newer version while reviewing</p>');
    // The UI intentionally defers polling while a comment dialog is open.
    await page.waitForTimeout(1400);
    assert.equal(await page.locator('textarea').inputValue(), 'Keep the title at this position.');
    await page.locator('form[data-form="comment"] button[type="submit"]').click();
    await page.locator('.thread').first().waitFor();
    assert.equal((await op('comments'))[0].revision, 'r3');
    await op('pin', {
      id: 'history',
      left: { frame: 'account', revision: 'r1' },
      right: { frame: 'account', revision: 'r2' },
      width: 375,
      height: 812,
    });
    await page.goto(host.url);
    await page.locator('[data-action="open-pin"][data-id="history"]').click();
    const left = page.locator('.viewport iframe').first(),
      right = page.locator('.viewport iframe').last();
    await right.waitFor();
    await add('extra', 'r4', '<p>Later work</p>');
    await page.waitForResponse((res) => res.url().includes('/api/live') && res.ok());
    assert.match(await left.getAttribute('src'), /\/r1\//);
    assert.match(await right.getAttribute('src'), /\/r2\//);
  }
);
