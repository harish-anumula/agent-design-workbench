// Contact-sheet stitcher for `adw shot` (invoked inside runCheck using the already-warm browser).
// Dynamic grid: rows = themes, columns = viewports (widths proportional to viewport width),
// accurate row-height budgeting + truncation flag, rejects single-file --out when >1 group.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function encodeRel(rel) {
  return rel.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

export async function renderContactSheets(browser, jobResults, options = {}) {
  const outDir = options.outDir;
  if (!outDir) return { sheets: [], keptRaw: true };

  const format = options.format === 'jpeg' || options.format === 'jpg' ? 'jpeg' : 'png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';
  const quality = format === 'jpeg' ? Number(options.quality) || 82 : undefined;
  const maxWidth = Math.min(2400, Math.max(900, Number(options.sheetWidth) || 1680));
  const maxHeight = Math.min(12000, Math.max(800, Number(options.sheetMaxHeight) || 6400));

  const groups = new Map();
  for (const r of jobResults) {
    const gk = `${r.target}::${r.engine}`;
    if (!groups.has(gk)) groups.set(gk, { target: r.target, engine: r.engine, rows: [] });
    groups.get(gk).rows.push(r);
  }

  if (options.sheetOut && groups.size > 1) {
    throw Object.assign(
      new Error(`--out ${options.sheetOut} is a single image file, but ${groups.size} target/engine sheets were produced. Pass a directory with --output-dir instead.`),
      { code: 'INVALID' }
    );
  }

  const sheets = [];
  const context = await browser.newContext({
    viewport: { width: maxWidth, height: 1000 },
    deviceScaleFactor: 1,
  });

  try {
    const page = await context.newPage();

    for (const grp of groups.values()) {
      const vpOrder = [];
      const vpWidth = new Map();
      const themeOrder = [];
      for (const r of grp.rows) {
        if (!vpWidth.has(r.viewport)) {
          vpOrder.push(r.viewport);
          vpWidth.set(r.viewport, r.viewportWidth || (r.viewport === 'phone' ? 390 : 1440));
        }
        const rowKey = r.direction === 'rtl' ? `${r.theme}-rtl` : r.theme;
        if (!themeOrder.includes(rowKey)) themeOrder.push(rowKey);
      }

      const cellMap = new Map();
      for (const r of grp.rows) {
        const rowKey = r.direction === 'rtl' ? `${r.theme}-rtl` : r.theme;
        cellMap.set(`${rowKey}|${r.viewport}`, r);
      }

      const failedCount = grp.rows.filter((r) => !r.ok).length;
      const colTemplate = vpOrder.map((v) => `${Math.max(320, vpWidth.get(v) || 800)}fr`).join(' ');
      // Budget accurately for page header (~80px) + per-row chrome/header/error/gap (~80px per row)
      const rowImgCap = Math.max(220, Math.floor((maxHeight - 120 - themeOrder.length * 80) / Math.max(1, themeOrder.length)));

      const cellsHtml = [];
      for (const themeRow of themeOrder) {
        for (const vp of vpOrder) {
          const r = cellMap.get(`${themeRow}|${vp}`);
          if (!r) {
            cellsHtml.push('<div class="cell empty"></div>');
            continue;
          }
          const rel = r.screenshot ? encodeRel(path.relative(outDir, r.screenshot).replace(/\\/g, '/')) : null;
          const badgeClass = r.ok ? 'ok' : 'fail';
          const badgeText = r.ok ? 'PASS' : `${r.issues.length} FAIL`;
          const errLine = r.ok
            ? ''
            : `<div class="cell-err">${esc(r.issues.slice(0, 2).map((i) => `${i.type}${i.selector ? ' ' + i.selector : ''}`).join(' · '))}</div>`;
          cellsHtml.push(`
            <div class="cell ${badgeClass}">
              <div class="cell-head">
                <span class="lbl">${esc(vp.toUpperCase())} · ${esc(themeRow.toUpperCase())}</span>
                <span class="pill ${badgeClass}">${esc(badgeText)}</span>
              </div>
              <div class="cell-img">${rel ? `<img src="${rel}" alt="">` : '<div class="missing">No shot</div>'}</div>
              ${errLine}
            </div>`);
        }
      }

      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
        * { box-sizing:border-box; }
        body { margin:0; padding:16px; background:#0b1120; color:#f8fafc; font-family:ui-sans-serif,system-ui,-apple-system,sans-serif; width:${maxWidth}px; }
        .hdr { display:flex; align-items:center; justify-content:space-between; margin-bottom:12px; padding:10px 14px; background:#111827; border:1px solid #1e293b; border-radius:10px; }
        .hdr h1 { margin:0; font-size:16px; font-weight:700; letter-spacing:-0.01em; }
        .hdr .meta { font-size:12px; color:#94a3b8; font-family:ui-monospace,SFMono-Regular,monospace; }
        .grid { display:grid; grid-template-columns:${colTemplate}; gap:12px; align-items:start; }
        .cell { background:#111827; border:2px solid #1e293b; border-radius:10px; overflow:hidden; }
        .cell.fail { border-color:#ef4444; }
        .cell.empty { opacity:0; }
        .cell-head { display:flex; justify-content:space-between; align-items:center; padding:6px 10px; background:#0f172a; border-bottom:1px solid #1e293b; }
        .lbl { font-size:11px; font-weight:700; letter-spacing:0.04em; color:#cbd5e1; font-family:ui-monospace,SFMono-Regular,monospace; }
        .pill { font-size:10px; font-weight:700; padding:2px 7px; border-radius:99px; }
        .pill.ok { background:#14532d; color:#86efac; }
        .pill.fail { background:#7f1d1d; color:#fca5a5; }
        .cell-img { background:#020617; max-height:${rowImgCap}px; overflow:hidden; }
        .cell-img img { width:100%; height:auto; display:block; }
        .cell-err { padding:5px 10px; font-size:11px; color:#fca5a5; background:#450a0a; font-family:ui-monospace,SFMono-Regular,monospace; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .missing { padding:24px; color:#64748b; text-align:center; font-size:12px; }
      </style></head><body>
        <div class="hdr">
          <h1>${esc(grp.target)} <span class="meta">(${esc(grp.engine)})</span></h1>
          <span class="pill ${failedCount === 0 ? 'ok' : 'fail'}">${failedCount === 0 ? `ALL ${grp.rows.length} PASS` : `${failedCount}/${grp.rows.length} FAILED`}</span>
        </div>
        <div class="grid">${cellsHtml.join('')}</div>
      </body></html>`;

      const tmpHtml = path.join(outDir, `.sheet-${grp.target}-${grp.engine}.html`);
      const sheetPath = options.sheetOut
        ? path.resolve(options.sheetOut)
        : path.join(outDir, `${grp.target}--${grp.engine}.sheet.${ext}`);
      await mkdir(path.dirname(sheetPath), { recursive: true });

      await writeFile(tmpHtml, html, 'utf8');
      try {
        await page.goto(pathToFileURL(tmpHtml).href, { waitUntil: 'load', timeout: 15_000 });
        await page.evaluate(async () => {
          const imgs = [...document.querySelectorAll('img')];
          await Promise.all(
            imgs.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise((res) => {
                    img.onload = res;
                    img.onerror = res;
                  })
            )
          );
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        });
        const dims = await page.evaluate(() => ({
          w: Math.ceil(document.body.scrollWidth),
          h: Math.ceil(document.body.scrollHeight),
        }));
        const truncated = dims.h > maxHeight;
        const clipHeight = Math.min(maxHeight, Math.max(200, dims.h));
        await page.setViewportSize({ width: maxWidth, height: clipHeight });
        await page.screenshot({
          path: sheetPath,
          type: format,
          ...(quality ? { quality } : {}),
          clip: { x: 0, y: 0, width: maxWidth, height: clipHeight },
        });
        sheets.push({
          target: grp.target,
          engine: grp.engine,
          path: sheetPath,
          width: maxWidth,
          height: clipHeight,
          ok: failedCount === 0,
          checks: grp.rows.length,
          failed: failedCount,
          ...(truncated ? { truncated: true } : {}),
        });
      } finally {
        await rm(tmpHtml, { force: true }).catch(() => {});
      }
    }
  } finally {
    await context.close().catch(() => {});
  }

  const anyFailed = jobResults.some((r) => !r.ok);
  const keepRaw = Boolean(options.keepRaw || options.runDiff || anyFailed);
  if (!keepRaw) {
    for (const r of jobResults) {
      if (r.screenshot) {
        await rm(r.screenshot, { force: true }).catch(() => {});
        r.screenshot = null;
      }
    }
  }

  return { sheets, keptRaw: keepRaw };
}
