import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { workspace } from '../../../src/commands.mjs';
import { revisionDir } from '../../../src/core.mjs';

const root = fileURLToPath(new URL('../../../examples/workbench-directions/', import.meta.url));
const work = workspace(root);
const browser = await chromium.launch({
  executablePath: process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined,
});
try {
  const { url } = await work.execute('serve');
  const doc = await work.execute('list');
  const catalogue = doc.frames.find((f) => f.id === 'parts-catalogue');
  const source = await revisionDir(root, catalogue.id, catalogue.latest);
  const json = async (filename) => JSON.parse(await readFile(path.join(source, filename), 'utf8'));
  const [parts, inventory, mapping] = await Promise.all(
    ['manifest.json', 'source-inventory.json', 'crosswalk.json'].map(json)
  );
  const ids = new Set(parts.map((p) => p.id));
  assert.equal(ids.size, parts.length);
  assert.deepEqual(Object.keys(mapping).sort(), inventory.map((p) => p.part).sort());
  for (const entries of Object.values(mapping))
    for (const id of [entries].flat()) assert.ok(ids.has(id), 'Unmapped specimen ' + id);
  const pages = doc.pages.filter((p) => p.id !== '00-guide');
  let screenRenders = 0,
    partStates = 0;
  const errors = [];
  let current = '';
  const p = await browser.newPage();
  p.on('pageerror', (e) => errors.push(current + ' ' + e.message));
  for (const group of pages) {
    const frames = doc.frames.filter((f) => f.page === group.id);
    assert.deepEqual(frames.map((f) => f.title).sort(), ['Console', 'Proof', 'Studio']);
    for (const frame of frames) {
      for (const width of [320, 390, 768, 1440]) {
        current = frame.id + ' @' + width;
        await p.setViewportSize({ width, height: 844 });
        await p.goto(url + '/preview/' + frame.id + '/' + frame.latest + '/index.html');
        assert.ok(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          current + ' horizontal overflow'
        );
        screenRenders++;
      }
    }
  }
  for (const width of [320, 880, 1440]) {
    await p.setViewportSize({ width, height: 880 });
    for (const item of parts) {
      current = item.id + ' @' + width;
      await p.goto(url + '/preview/parts-catalogue/' + catalogue.latest + '/parts/' + item.id + '.html');
      const problems = await p.evaluate(({ states }) => {
        const select = document.getElementById('state'),
          issues = [];
        for (const state of states) {
          select.value = state;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          if (document.documentElement.scrollWidth > innerWidth + 2)
            issues.push(state + ' page overflow');
          for (const direction of ['studio', 'proof', 'console']) {
            const host = document.querySelector('.slot[data-dir="' + direction + '"]');
            if (!host?.shadowRoot?.querySelector('.sandbox')?.childElementCount)
              issues.push(state + ' / ' + direction + ' empty');
            if (host && host.scrollWidth > host.clientWidth + 2)
              issues.push(state + ' / ' + direction + ' overflow');
          }
        }
        return issues;
      }, item);
      assert.deepEqual(problems, [], current);
      partStates += item.states.length * 3;
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      {
        screenFamilies: pages.length,
        screenDesigns: pages.length * 3,
        screenRenders,
        productionFamilies: inventory.length,
        parts: parts.length,
        selectableStates: parts.reduce((sum, p) => sum + p.states.length, 0),
        partStateDirectionViewportChecks: partStates,
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
  await work.close();
}
