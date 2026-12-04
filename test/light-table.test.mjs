import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';
import { runOp } from '../src/core.mjs';
import { serve } from '../src/server.mjs';

// The accepted Light Table workspace on real document data: page tree, selected-screen
// bar, contextual inspector, explicit Compare, anchored comments, pins and phone flip.
async function fixture(t) {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'light-table-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'doc'),
    src = path.join(tmp, 'src');
  await mkdir(src);
  await writeFile(
    path.join(src, 'index.html'),
    '<!doctype html><body style="margin:0;font:16px sans-serif"><!-- wb:component toolbar --><nav data-wb-id="toolbar" style="padding:24px"><button>Open</button> <button>Copy</button></nav><!-- /wb:component --><main style="height:500px">Library</main></body>'
  );
  const op = (name, args) => runOp(root, name, args);
  await op('init', { title: 'Workbench Library' });
  await op('page', { id: 'foundations', title: 'Foundations' });
  await op('page', { id: 'patterns', title: 'Patterns' });
  await op('frame', { id: 'type', title: 'Type & space', page: 'foundations' });
  await op('save', { frame: 'type', sourceDir: src, label: 'Type scale' });
  await op('frame', { id: 'toolbar', title: 'Selection toolbar', page: 'patterns' });
  await op('save', { frame: 'toolbar', sourceDir: src, label: 'Icon-only open' });
  await op('component', {
    frame: 'toolbar', baseRevision: 'r1', component: 'toolbar', label: 'Label the open action',
    html: '<nav data-wb-id="toolbar" style="padding:24px"><button>Open screen</button> <button>Copy</button> <button>Feedback</button></nav>',
  });
  await op('frame', { id: 'composer', title: 'Annotation composer', page: 'patterns' });
  await op('save', { frame: 'composer', sourceDir: src, label: 'Composer' });
  await op('frame', { id: 'idea', title: 'Label lengths', scratch: true });
  await op('save', { frame: 'idea', sourceDir: src, label: 'Scratch study' });
  const host = await serve(root);
  t.after(() => host.close());
  const browser = await chromium.launch({ executablePath: process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined });
  t.after(() => browser.close());
  return { root, op, host, browser };
}

test('Light Table: tree, selection bar, inspector, compare, anchored comment, pin and return to the same canvas', { timeout: 60000 }, async (t) => {
  const { op, host, browser } = await fixture(t);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(host.url);
  await page.locator('.board-frame[data-frame="type"]').waitFor();
  assert.equal(await page.locator('.board-title h1').textContent(), 'Foundations');

  // The tree expands by page and names screens with their latest revision.
  await page.locator('[data-action="toggle-page"][data-id="page:patterns"]').click();
  const row = page.locator('#rail [data-action="tree-frame"][data-id="toolbar"]');
  assert.match(await row.innerText(), /Selection toolbar\s*r2/);
  await row.click();
  const art = page.locator('.board-frame.chosen[data-frame="toolbar"]');
  await art.waitFor();
  await page.locator('#rail .tree-row.screen.is-selected[data-id="toolbar"]').waitFor();
  assert.equal(await page.locator('#inspector .ins-title').textContent(), 'Selection toolbar');
  assert.match(await page.locator('#inspector').innerText(), /What changed in r2\s+Label the open action/);

  // The selected-screen bar floats above the selection and keeps Open, Copy, Feedback and an explicit Compare.
  const bar = page.locator('.board-edit');
  assert.deepEqual(
    await bar.locator('[data-board-action]').evaluateAll((b) => b.map((x) => x.dataset.boardAction)),
    ['open', 'copy', 'feedback', 'compare', 'cut']
  );
  await page.waitForTimeout(400); // camera animation settles
  const [barBox, artBox] = [await bar.boundingBox(), await art.boundingBox()];
  assert.ok(barBox.y + barBox.height <= artBox.y, 'bar sits above the selected screen');

  // Stable component reference straight from the inspector.
  await page.locator('#inspector [data-action="copy-ref"]').first().click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'toolbar/index.html#toolbar');

  // Explicit compare from the bar: locked r1 → r2, labelled Before/After.
  await bar.locator('[data-board-action="compare"]').click();
  await page.locator('.stage.compare iframe').nth(1).waitFor();
  const url = new URL(page.url());
  assert.deepEqual(['lr', 'rr'].map((k) => url.searchParams.get(k)), ['r1', 'r2']);
  assert.deepEqual(await page.locator('.side-label').allTextContents(), ['Before', 'After']);
  assert.match(await page.locator('#inspector .ins-kicker').innerText(), /Locked to r1 → r2/);

  // Anchored comment on the After side; it lands in the inspector thread and the store.
  await page.locator('[data-action="mark"]').click();
  const overlay = page.getByRole('button', { name: 'Place comment in the right preview' });
  const placementBackground = await overlay.evaluate((element) => getComputedStyle(element).backgroundColor);
  await overlay.hover({ position: { x: 40, y: 8 } });
  assert.equal(
    await overlay.evaluate((element) => getComputedStyle(element).backgroundColor),
    placementBackground,
    'moving the pointer onto the preview keeps the annotation overlay translucent'
  );
  await overlay.click({ position: { x: 40, y: 8 } });
  await page.locator('textarea').fill('The label reads well.');
  await page.locator('form[data-form="comment"] button[type="submit"]').click();
  await page.locator('#inspector #comments .thread').filter({ hasText: 'The label reads well.' }).waitFor();
  const [note] = await op('comments');
  assert.equal(note.revision, 'r2');
  assert.equal(note.side, 'right');
  assert.equal(JSON.parse(note.state).componentId, 'toolbar');

  // Pin the pair; the sidebar keeps it.
  await page.locator('[data-action="pin"]').click();
  await page.locator('#rail [data-action="open-pin"]').waitFor();
  assert.equal((await op('pins')).length, 1);

  // Back returns to the same canvas: camera and selection unchanged.
  await page.locator('[data-action="back"]').click();
  await art.waitFor();
  const after = await art.boundingBox();
  assert.ok(Math.abs(after.x - artBox.x) < 1 && Math.abs(after.width - artBox.width) < 1, 'camera survives the round trip');
  assert.match(await page.locator('.board-frame[data-frame="toolbar"] .tag-notes').textContent(), /1/);

  // Feedback opens the exact latest revision ready to place a point; Escape cancels, then returns.
  await bar.locator('[data-board-action="feedback"]').click();
  await page.locator('.point-layer').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('lr'), 'r2');
  await page.keyboard.press('Escape');
  await page.locator('.point-layer').waitFor({ state: 'detached' });
  await page.locator('[data-action="mark"]').focus();
  await page.keyboard.press('Escape');
  await art.waitFor();

  // History in the inspector opens an exact, locked revision.
  await page.locator('#inspector .hrow[data-rev="r1"]').click();
  await page.locator('.heading-label p').filter({ hasText: 'Locked to r1' }).waitFor();
  await page.locator('[data-action="back"]').click();
  await art.waitFor();

  // Whole-screen copy and paste through the bar.
  await bar.locator('[data-board-action="copy"]').click();
  await bar.locator('[data-board-action="paste"]').click();
  await page.locator('.board-frame[data-frame^="copy-"]').waitFor();

  // Go to screen with the keyboard.
  await page.keyboard.press('ControlOrMeta+k');
  await page.locator('#palette-input').fill('composer');
  await page.keyboard.press('Enter');
  await page.locator('.board-frame.chosen[data-frame="composer"]').waitFor();

  // A milestone from an agent arrives without moving the camera.
  const composerBox = await page.locator('.board-frame[data-frame="composer"]').boundingBox();
  await op('component', { frame: 'composer', baseRevision: 'r1', component: 'note', create: true, html: '<p>Note</p>', label: 'Add note' });
  await page.locator('#rail [data-action="tree-frame"][data-id="composer"] .rev').filter({ hasText: 'r2' }).waitFor();
  await page.locator('#inspector .ins-meta').filter({ hasText: /^r2/ }).waitFor();
  const composerAfter = await page.locator('.board-frame[data-frame="composer"]').boundingBox();
  assert.ok(Math.abs(composerAfter.x - composerBox.x) < 1 && Math.abs(composerAfter.y - composerBox.y) < 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test('Light Table on a phone: focused link opens After first, flips to Before, and returns to its canvas', { timeout: 40000 }, async (t) => {
  const { host, browser } = await fixture(t);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(host.url + '/?left=toolbar&lr=r1&right=toolbar&rr=r2&w=375&h=812');
  const panels = page.locator('.stage.compare .preview-panel');
  await panels.nth(1).locator('iframe').waitFor();
  assert.equal(await panels.nth(0).isVisible(), false);
  assert.equal(await panels.nth(1).isVisible(), true);
  const sheetTitle = page.locator('#inspector .ins-title');
  await page.waitForFunction(() => document.querySelector('#inspector .ins-title')?.getBoundingClientRect().bottom < innerHeight);
  const titleBox = await sheetTitle.boundingBox();
  assert.ok(titleBox && titleBox.y < 844 && titleBox.y > 500, 'the detail sheet peeks with the change title: ' + JSON.stringify(titleBox));
  await page.locator('[data-action="flip"][data-id="left"]').tap();
  await panels.nth(0).locator('iframe').waitFor();
  assert.equal(await panels.nth(1).isVisible(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator('[data-action="back"]').tap();
  const chosen = page.locator('.board-frame.chosen[data-frame="toolbar"]');
  await chosen.waitFor();
  assert.equal(await page.locator('.board-title h1').textContent(), 'Patterns');
  for (const button of await page.locator('.board-edit button').all()) {
    const box = await button.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, 'phone actions fit the width');
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('keyboard-only review: palette with a dialog name and focus return, open, compare, place and post a comment, return', { timeout: 40000 }, async (t) => {
  const { op, host, browser } = await fixture(t);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(host.url);
  await page.locator('.board-frame[data-frame="type"]').waitFor();
  // The desktop inspector has no sheet grip in layout or tab order.
  assert.equal(await page.locator('#inspector .sheet-grab').isVisible(), false);
  // Palette: named dialog, Escape returns focus to where it was opened.
  const opener = page.locator('#rail .locate-field');
  await opener.focus();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog', { name: 'Go to screen' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Go to screen' }).waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('locate-field')), true);
  // Choose a screen, then Enter on the focused canvas opens it.
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('selection');
  await page.keyboard.press('Enter');
  await page.locator('.board-frame.chosen[data-frame="toolbar"]').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('board-field')), true);
  await page.keyboard.press('Enter');
  await page.locator('.viewport iframe').waitFor();
  // Explicit compare, then place a comment with the arrow keys and post it, all from the keyboard.
  await page.getByRole('button', { name: 'Compare with r1' }).focus();
  await page.keyboard.press('Enter');
  await page.locator('.stage.compare iframe').nth(1).waitFor();
  await page.locator('[data-action="mark"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('.point-layer[data-side="right"]').focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Enter');
  await page.locator('textarea').waitFor();
  await page.keyboard.type('Reviewed with the keyboard.');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.locator('#comments .thread').filter({ hasText: 'Reviewed with the keyboard.' }).waitFor();
  const [note] = await op('comments');
  assert.deepEqual([note.revision, note.side], ['r2', 'right']);
  await page.locator('[data-action="mark"]').focus();
  await page.keyboard.press('Escape');
  await page.locator('.board-frame.chosen[data-frame="toolbar"]').waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test('comment count opens feedback, and a pin exposes safe edit and delete actions on its exact revision', { timeout: 45000 }, async (t) => {
  const { op, host, browser } = await fixture(t);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const anchor = {
    frame: 'toolbar', revision: 'r1', side: 'left', x: 0.3, y: 0.2, viewport: { width: 1280, height: 800 },
  };
  const note = await op('annotate', { ...anchor, text: 'Tighten the label' });
  await op('reply', { comment: note.id, text: 'Acknowledged' });
  // The revision is now on the opposite side from where the comment was placed.
  await page.goto(host.url + '/?left=toolbar&lr=r2&right=toolbar&rr=r1&w=1280&h=800');
  const pin = page.locator('.viewport[data-side="right"]').getByRole('button', { name: 'Show comment 1' });
  await pin.waitFor();
  await page.getByRole('button', { name: 'Toggle details' }).click();
  assert.equal(await page.locator('#inspector').isVisible(), false);
  const count = page.getByRole('button', { name: 'Comments (1)', exact: true });
  const thread = page.locator(`[data-comment="${note.id}"]`);
  await count.click();
  await thread.filter({ hasText: 'Tighten the label' }).waitFor();
  assert.equal(await count.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#inspector .ins-title').innerText(), 'Comments');
  assert.equal(await thread.getAttribute('class'), 'thread selected');
  await page.getByRole('button', { name: 'Toggle details' }).click();
  assert.equal(await count.getAttribute('aria-pressed'), 'false');
  await count.click();
  await thread.waitFor({ state: 'visible' });
  assert.equal(await count.getAttribute('aria-pressed'), 'true');

  await page.getByRole('button', { name: 'Details', exact: true }).click();
  await page.locator('#comments').waitFor({ state: 'detached' });
  await pin.click();
  await thread.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit comment' });
  assert.equal(await editor.locator('textarea').inputValue(), 'Tighten the label');
  await editor.locator('textarea').fill('Give the label space.');
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await thread.filter({ hasText: 'Give the label space.' }).waitFor();
  assert.match(await thread.innerText(), /Edited/);
  assert.match(await thread.innerText(), /Acknowledged/);
  const [updated] = await op('comments');
  assert.equal(updated.id, note.id);
  for (const [key, value] of Object.entries(anchor)) assert.deepEqual(updated[key], value);

  await thread.getByRole('button', { name: 'Delete', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Delete this comment?' });
  assert.equal(await confirm.getByRole('button', { name: 'Cancel' }).evaluate(el => el === document.activeElement), true);
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await pin.waitFor();
  assert.equal((await op('comments')).length, 1);
  await thread.getByRole('button', { name: 'Delete', exact: true }).click();
  await confirm.getByRole('button', { name: 'Delete comment', exact: true }).click();
  await pin.waitFor({ state: 'detached' });
  await page.getByText('No comments yet.', { exact: false }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Comments', exact: true }).getAttribute('aria-pressed'), 'true');
  await page.reload();
  await page.getByRole('button', { name: 'Comments', exact: true }).click();
  assert.equal(await page.locator('#comments .thread').count(), 0);
  assert.deepEqual(await op('comments'), []);
});

for (const width of [320, 390]) {
  test(`phone ${width}: review controls stay visible without sideways scrolling and keep one emphasized Add comment`, { timeout: 40000 }, async (t) => {
    const { host, browser } = await fixture(t);
    const context = await browser.newContext({ viewport: { width, height: 760 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(host.url + '/?left=toolbar&lr=r1&right=toolbar&rr=r2&w=375&h=812');
    await page.locator('.stage.compare .preview-panel').nth(1).locator('iframe').waitFor();
    // The sheet slides up over 0.3 s; its peek must end with Add comment fully on screen.
    await page.waitForFunction(() => document.querySelector('#inspector [data-action="ins-mark"]')?.getBoundingClientRect().bottom <= innerHeight);
    const inView = async (locator, label) => {
      const box = await locator.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 760, label + ' ' + JSON.stringify(box));
    };
    for (const name of ['r1 Before', 'r2 After']) await inView(page.getByRole('button', { name }), name);
    await inView(page.getByRole('button', { name: 'Pick component', exact: true }), 'Pick');
    await inView(page.locator('[data-action="comments"]'), 'Comments');
    await inView(page.locator('#inspector [data-action="ins-mark"]'), 'Add comment');
    assert.equal(await page.locator('button.primary:visible').count(), 1, 'one emphasized action');
    assert.equal(await page.locator('.toolbar').evaluate((el) => el.scrollWidth <= el.clientWidth), true);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const settings = page.getByRole('button', { name: 'Size & zoom' });
    const preset = page.getByRole('combobox', { name: 'Viewport preset' });
    assert.equal(await preset.isVisible(), false, 'device controls are tucked away until requested');
    await settings.tap();
    await inView(preset, 'Viewport preset');
    await preset.selectOption('custom');
    const widthInput = page.getByRole('spinbutton', { name: 'Viewport width in pixels' });
    assert.ok(await widthInput.evaluate((input) => input === document.activeElement));
    await widthInput.fill('333');
    await widthInput.press('Tab');
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.stage.compare .viewport-content')].filter((preview) => preview.style.width === '333px').length === 2);
    await page.getByRole('combobox', { name: 'Zoom', exact: true }).selectOption('0.75');
    assert.equal(await page.locator('.preview-panel:visible .viewport-content').evaluate((preview) => preview.style.transform), 'scale(0.75)');
    await page.getByRole('button', { name: 'Size & zoom' }).tap();
    assert.equal(await widthInput.isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('[data-action="comments"]').tap();
    await page.locator('#comments').waitFor();
    await page.locator('[data-action="back"]').tap();
    const open = page.locator('.board-edit [data-board-action="open"]');
    await open.waitFor();
    assert.equal((await open.innerText()).trim(), 'Open');
    assert.equal(await open.getAttribute('aria-label'), 'Open screen');
    await inView(open, 'Open');
    await context.close();
  });
}
