import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { workspace } from '../../src/commands.mjs';
import { serve } from '../../src/server.mjs';
const repo = fileURLToPath(new URL('../../', import.meta.url)),
  doc = path.join(repo, 'examples/workbench-designs'),
  out = path.join(repo, 'artifacts/self-design/final');
const wb = workspace(doc);
const host = await serve(doc);
await fs.mkdir(out, { recursive: true });
const data = await wb.execute('list');
const tokenBytes = await fs.readFile(repo + '/design/workbench/system.css');
const metrics = [];
const b = await chromium.launch();
try {
  const p = await b.newPage();
  p.setDefaultTimeout(2500);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  for (const f of data.frames) {
    let start = errors.length;
    const trial = f.id.startsWith('trial-');
    const inspect = await wb.execute('inspect', { frame: f.id }),
      bytes = await fs.readFile(path.join(inspect.dir, 'system.css'));
    const record = {
      frame: f.id,
      revision: f.latest,
      canonicalCss: bytes.equals(tokenBytes),
      widths: [],
      components: (await wb.execute('components', { frame: f.id })).components,
    };
    for (const w of [320, 390, 768, 1440]) {
      await p.setViewportSize({ width: w, height: w < 500 ? 844 : 900 });
      await p.goto(host.url + '/preview/' + f.id + '/' + f.latest + '/index.html');
      const m = await p.evaluate(() => ({
        content: document.documentElement.scrollWidth,
        viewport: innerWidth,
        height: document.documentElement.scrollHeight,
        mark: !!document.querySelector('.wb-mark'),
        sharedButtons: document.querySelectorAll('.wb-button').length,
        controls: document.querySelectorAll('button,input,textarea,select').length,
      }));
      record.widths.push({ w, ...m });
      if (process.argv.includes('--captures') && (w === 390 || w === 1440))
        await p.screenshot({ path: path.join(out, f.id + '-' + w + '.png') });
    }
    record.errors = errors.slice(start);
    metrics.push(record);
  }
  const goto = async (id, w = 390) => {
    await p.setViewportSize({ width: w, height: 844 });
    const f = data.frames.find((f) => f.id === id);
    await p.goto(host.url + '/preview/' + id + '/' + f.latest + '/index.html');
  };
  const must = (ok, msg) => {
    if (!ok) throw new Error(msg);
  };
  const interactions = [];
  for (const m of metrics) {
    must(!m.errors.length, m.frame + ' page errors: ' + m.errors.join(', '));
    must(
      m.widths.every((v) => v.content <= v.viewport),
      m.frame + ' horizontal overflow'
    );
    if (!m.frame.startsWith('trial-')) {
      must(m.canonicalCss && m.widths.every((v) => v.mark), m.frame + ' shared system drift');
      must(m.components.length > 0, m.frame + ' missing component regions');
    }
  }
  for (const w of [320, 390, 1440]) {
    await goto('system-controls', w);
    await p.getByRole('button', { name: 'Phone', exact: true }).click();
    must((await p.locator('#width').inputValue()) === '375', 'preset');
    await p.locator('#width').fill('5');
    must((await p.locator('#width').getAttribute('aria-invalid')) === 'true', 'error');
    await p.locator('#width').fill('610');
    await p.locator('#plus').click();
    must((await p.locator('#zoom').innerText()) === '125%', 'zoom');
    await p.locator('#note').fill('Keep the target aligned');
    await p.locator('#post').press('Enter');
    must((await p.locator('#result').innerText()).includes('revision'), 'note');
    interactions.push('Control changes, invalid width, zoom, note at ' + w);
    await goto('system-foundations', w);
    await p.locator('#words').fill('Long localized component label');
    await p.locator('#size').selectOption('32');
    await p.locator('[data-color]').first().click();
    must((await p.locator('#color-code').innerText()).includes('var(--ink)'), 'token');
    interactions.push('Specimen input, type role, token at ' + w);
    await goto('system-signals', w);
    await p.locator('[data-state=conflict]').click();
    await p.locator('#action').click();
    must(await p.locator('#dialog').isVisible(), 'open');
    await p.keyboard.press('Escape');
    await p.locator('[data-state=offline]').click();
    await p.locator('#action').click();
    must((await p.locator('#flag').innerText()) === 'Published', 'retry');
    interactions.push('Conflict dialog, Escape, retry at ' + w);
  }
  const trials = [];
  for (const id of ['trial-a', 'trial-b']) {
    await goto(id, 360);
    const f = p.locator('#note-input');
    await f.fill('Triage the overlap');
    await f.press('Control+Enter');
    const noteInList = await p.evaluate(() =>
      [...document.querySelectorAll('li,article,p')].some(
        (e) => e.textContent.trim() === 'Triage the overlap'
      )
    );
    trials.push({ id, keyboardSubmission: noteInList, fieldAfter: await f.inputValue() });
  }
  await fs.writeFile(
    path.join(out, 'audit.json'),
    JSON.stringify({ metrics, interactions, trials }, null, 2)
  );
  console.log(
    JSON.stringify(
      {
        frames: metrics.length,
        widths: metrics.reduce((n, r) => n + r.widths.length, 0),
        namedRegions: metrics.reduce((n, r) => n + r.components.length, 0),
        overflow: metrics.flatMap((r) =>
          r.widths.filter((x) => x.w < x.content).map((x) => r.frame + ':' + x.w)
        ),
        errors: metrics.filter((m) => m.errors.length),
        cssMismatch: metrics.filter((m) => !m.canonicalCss).map((m) => m.frame),
        missingMark: metrics.filter((m) => !m.widths[0].mark).map((m) => m.frame),
        trials,
      },
      null,
      2
    )
  );
} finally {
  await b.close();
  await wb.close();
  await host.close();
}
