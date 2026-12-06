// Multi-frame Design System Audit: runs one ephemeral preview server + one Chromium
// browser across a page, a single frame, or all published frames to verify HTTP status,
// console/page errors, blocked external/API/WebSocket requests, failed assets, horizontal
// overflow, layout findings, same-origin preview links, optional maxHeaderHeight, and RTL/Dark parity.
import { mkdir, realpath } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { chromium } from 'playwright';
import { documentView } from './document-view.mjs';
import { revisionDir } from './core.mjs';
import { serve } from './server.mjs';
import { LIMITS, detectLayoutFindings } from './render.mjs';

const DEFAULT_VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'compact', width: 320, height: 700 },
];

const AUDIT_BOUNDS = Object.freeze({
  caseTimeoutMs: 25_000,
  linkProbeTimeoutMs: 5_000,
  maxLinksPerFrame: 40,
  maxListedEvents: 40,
});

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function cap(list, item) {
  if (list.length < AUDIT_BOUNDS.maxListedEvents) list.push(item);
}

async function freshAuditDir(outputDir) {
  await mkdir(outputDir, { recursive: true });
  const parent = await realpath(outputDir);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
  for (let attempt = 0; attempt < 5; attempt++) {
    const dir = path.join(parent, `audit-${stamp}-${randomBytes(3).toString('hex')}`);
    try {
      await mkdir(dir);
      return dir;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  throw new Error('Could not create a fresh audit output directory in ' + outputDir);
}

async function resolveTargets(root, { page, frame, revision }) {
  if (frame && page) fail('INVALID', 'Supply either page or frame, not both');
  if (revision && !frame) fail('INVALID', 'Supply frame when specifying a concrete revision');
  const doc = await documentView(root);
  if (frame) {
    const found = doc.frames.find((f) => f.id === frame);
    if (!found) fail('NOT_FOUND', `Frame ${frame} does not exist`);
    const dir = await revisionDir(root, frame, revision ?? 'latest');
    const rev = path.basename(path.dirname(dir));
    return { targets: [{ id: found.id, title: found.title, page: found.page, revision: rev }], skipped: [] };
  }
  let list;
  if (page) {
    if (!doc.pages.some((p) => p.id === page)) fail('NOT_FOUND', `Page ${page} does not exist`);
    list = doc.frames.filter((f) => f.page === page);
  } else {
    list = doc.frames.filter((f) => !f.scratch);
  }
  const targets = [];
  const skipped = [];
  for (const f of list) {
    if (!f.latest) skipped.push({ frame: f.id, reason: 'no-revisions' });
    else targets.push({ id: f.id, title: f.title, page: f.page, revision: f.latest });
  }
  return { targets, skipped };
}

function buildMatrix(viewports, themes, rtl) {
  const runs = [];
  for (const vp of viewports) {
    const vpName = vp.name || `${vp.width}x${vp.height}`;
    for (const theme of themes) {
      runs.push({ name: `${vpName}-${theme}-ltr`, width: vp.width, height: vp.height, theme, direction: 'ltr' });
    }
  }
  if (rtl) {
    const mobileVp = viewports.find((v) => v.width <= 480) ?? viewports[0];
    const vpName = mobileVp.name || `${mobileVp.width}x${mobileVp.height}`;
    runs.push({ name: `${vpName}-${themes[0]}-rtl`, width: mobileVp.width, height: mobileVp.height, theme: themes[0], direction: 'rtl' });
  }
  return runs;
}

function normalizeLocalPreviewLink(rawHref, origin) {
  try {
    const parsed = new URL(rawHref);
    if (parsed.origin !== origin || !parsed.pathname.startsWith('/preview/')) return null;
    // Strip hash fragment so cross-page links with anchors (e.g. page.html#section) are still verified.
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return null;
  }
}

async function probeLocalLinks(rawLinks, origin) {
  const unique = [];
  const seen = new Set();
  for (const raw of rawLinks) {
    const norm = normalizeLocalPreviewLink(raw, origin);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    unique.push(norm);
    if (unique.length >= AUDIT_BOUNDS.maxLinksPerFrame) break;
  }
  const broken = [];
  for (const href of unique) {
    try {
      const res = await fetch(href, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(AUDIT_BOUNDS.linkProbeTimeoutMs),
      });
      if (res.status !== 200) broken.push({ href, status: res.status });
    } catch (error) {
      broken.push({ href, status: 0, error: String(error?.message || error).slice(0, 200) });
    }
  }
  return { total: unique.length, broken };
}

export async function audit(root, options = {}) {
  const {
    page: pageId,
    frame: frameId,
    revision,
    viewports = DEFAULT_VIEWPORTS,
    themes = ['light', 'dark'],
    rtl = true,
    checkLinks = true,
    allowExternal = false,
    failOnLayoutFindings = false,
    maxHeaderHeight = null,
    outputDir = null,
    caseTimeoutMs = AUDIT_BOUNDS.caseTimeoutMs,
  } = options;

  const { targets, skipped } = await resolveTargets(root, { page: pageId, frame: frameId, revision });
  if (!targets.length) {
    return {
      ok: false,
      auditedFrames: 0,
      skippedFrames: skipped,
      totalChecks: 0,
      failedChecks: 0,
      runDir: null,
      frames: [],
      failures: [{ frame: null, check: 'targets', message: 'No frames with saved revisions matched the audit scope' }],
      limits: [...LIMITS],
    };
  }

  const runDir = outputDir ? await freshAuditDir(outputDir) : null;
  const matrix = buildMatrix(viewports, themes, rtl);
  const host = await serve(root, 0);
  const executablePath = process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined;
  let browser;
  const failures = [];
  const frameResults = [];
  let totalChecks = 0;
  let failedChecks = 0;

  try {
    browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
    for (const target of targets) {
      const entryUrl = `${host.url}/preview/${encodeURIComponent(target.id)}/${encodeURIComponent(target.revision)}/index.html`;
      const checks = [];
      const collectedLinks = new Set();

      for (let i = 0; i < matrix.length; i++) {
        const run = matrix[i];
        totalChecks++;
        const consoleErrors = [];
        const pageErrors = [];
        const externalRequests = [];
        const blockedRequests = [];
        const badResponses = [];
        const failedRequests = [];
        const checkFailures = [];
        let overflowPx = 0;
        let headerHeight = null;
        let findings = [];
        let screenshot = null;

        const context = await browser.newContext({
          viewport: { width: run.width, height: run.height },
          colorScheme: run.theme,
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
        });

        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          context.close().catch(() => {});
        }, caseTimeoutMs);

        try {
          if (run.direction === 'rtl') {
            await context.addInitScript(() => {
              const apply = () => { if (document.documentElement) document.documentElement.dir = 'rtl'; };
              apply();
              document.addEventListener('DOMContentLoaded', apply, { once: true });
            });
          }

          // Block all WebSockets so audit previews cannot exfiltrate or open sockets.
          await context.routeWebSocket(/.*/, (socket) => {
            cap(blockedRequests, `WebSocket ${socket.url().slice(0, 300)}`);
            socket.close({ code: 1008, reason: 'Audit blocks WebSocket egress' });
          });

          // Restrict preview HTTP to GET/HEAD inside /preview/ (plus data:/blob:), blocking /api/ and writes.
          await context.route('**/*', (route) => {
            const req = route.request();
            const url = req.url();
            const method = req.method();
            if (url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
            let parsed;
            try {
              parsed = new URL(url);
            } catch {
              cap(blockedRequests, url.slice(0, 300));
              return route.abort('blockedbyclient');
            }
            const sameOrigin = parsed.origin === host.url;
            if (sameOrigin) {
              if (parsed.pathname.startsWith('/preview/') && ['GET', 'HEAD'].includes(method)) {
                return route.continue();
              }
              cap(blockedRequests, `${method} ${parsed.pathname}`.slice(0, 300));
              return route.abort('blockedbyclient');
            }
            cap(externalRequests, url.slice(0, 300));
            if (!allowExternal) return route.abort('blockedbyclient');
            return route.continue();
          });

          const page = await context.newPage();
          page.setDefaultTimeout(Math.min(caseTimeoutMs, 15_000));
          page.on('console', (m) => { if (m.type() === 'error') cap(consoleErrors, m.text().slice(0, 300)); });
          page.on('pageerror', (e) => cap(pageErrors, String(e).slice(0, 300)));
          page.on('requestfailed', (req) => {
            const reason = req.failure()?.errorText || 'failed';
            if (reason.includes('ERR_BLOCKED_BY_CLIENT')) return;
            cap(failedRequests, { url: req.url().slice(0, 300), failure: reason });
          });
          page.on('response', (res) => {
            if (res.status() >= 400) cap(badResponses, { url: res.url().slice(0, 300), status: res.status() });
          });

          const resp = await page.goto(entryUrl, { waitUntil: 'load', timeout: caseTimeoutMs });
          const status = resp?.status() ?? 0;
          if (status !== 200) checkFailures.push(`HTTP ${status} loading ${entryUrl}`);

          await page.evaluate(async (dir) => {
            if (dir === 'rtl') document.documentElement.dir = 'rtl';
            await document.fonts?.ready?.catch(() => {});
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          }, run.direction);

          const metrics = await page.evaluate(() => {
            const docEl = document.documentElement;
            const ov = Math.max(0, Math.ceil(Math.max(docEl.scrollWidth, document.body?.scrollWidth ?? 0) - window.innerWidth));
            const header = document.querySelector('header');
            const hh = header ? Math.round(header.getBoundingClientRect().height) : null;
            const links = [...document.querySelectorAll('a[href]')].map((a) => a.href);
            return { overflowPx: ov, headerHeight: hh, links };
          });
          overflowPx = metrics.overflowPx;
          headerHeight = metrics.headerHeight;
          for (const raw of metrics.links) {
            if (collectedLinks.size < AUDIT_BOUNDS.maxLinksPerFrame * 2) collectedLinks.add(raw);
          }

          ({ findings } = await page.evaluate(detectLayoutFindings, { selector: null, maxFindings: 25 }));

          if (consoleErrors.length) checkFailures.push(`${consoleErrors.length} console error(s): ${consoleErrors[0]}`);
          if (pageErrors.length) checkFailures.push(`${pageErrors.length} page error(s): ${pageErrors[0]}`);
          if (badResponses.length) checkFailures.push(`${badResponses.length} failed asset response(s): ${badResponses[0].status} ${badResponses[0].url}`);
          if (failedRequests.length) checkFailures.push(`${failedRequests.length} failed request(s): ${failedRequests[0].failure} ${failedRequests[0].url}`);
          if (blockedRequests.length) checkFailures.push(`${blockedRequests.length} blocked request(s): ${blockedRequests[0]}`);
          if (!allowExternal && externalRequests.length) checkFailures.push(`${externalRequests.length} external request(s): ${externalRequests[0]}`);
          if (overflowPx > 1) checkFailures.push(`Horizontal overflow ${overflowPx}px`);
          if (failOnLayoutFindings && findings.length) {
            checkFailures.push(`${findings.length} layout finding(s): ${findings[0].type} (${findings[0].selector})`);
          }
          if (maxHeaderHeight != null && headerHeight != null && headerHeight > maxHeaderHeight) {
            checkFailures.push(`Header height ${headerHeight}px exceeds max ${maxHeaderHeight}px`);
          }

          if (runDir) {
            // Filename derived strictly from validated frame ID + case index (never free-form viewport names).
            screenshot = path.join(runDir, `${target.id}--case-${String(i + 1).padStart(2, '0')}.png`);
            await page.screenshot({ path: screenshot, fullPage: true });
          }
        } catch (error) {
          checkFailures.push(
            timedOut
              ? `Case timed out after ${caseTimeoutMs}ms`
              : `Case error: ${String(error?.message || error).split('\n')[0].slice(0, 240)}`
          );
        } finally {
          clearTimeout(timer);
          await context.close().catch(() => {});
        }

        const ok = checkFailures.length === 0;
        if (!ok) {
          failedChecks++;
          for (const message of checkFailures) {
            failures.push({ frame: target.id, revision: target.revision, check: run.name, message });
          }
        }
        checks.push({
          name: run.name,
          ok,
          width: run.width,
          height: run.height,
          theme: run.theme,
          direction: run.direction,
          overflowPx,
          headerHeight,
          layoutFindings: findings.length,
          findings,
          consoleErrors: consoleErrors.length,
          pageErrors: pageErrors.length,
          badResponses: badResponses.length,
          failedRequests: failedRequests.length,
          blockedRequests: blockedRequests.length,
          externalRequests: externalRequests.length,
          screenshot,
        });
      }

      // Deduplicated Node-side HEAD link probe (redirect: 'manual', strict preview origin).
      let checkedLinks = null;
      if (checkLinks) {
        checkedLinks = await probeLocalLinks(collectedLinks, host.url);
        for (const b of checkedLinks.broken) {
          failedChecks++;
          failures.push({
            frame: target.id,
            revision: target.revision,
            check: 'links',
            message: `Broken local link (${b.status}): ${b.href}`,
          });
        }
      }

      frameResults.push({
        frame: target.id,
        revision: target.revision,
        page: target.page,
        ok: checks.every((c) => c.ok) && !(checkedLinks?.broken.length),
        links: checkedLinks,
        checks,
      });
    }
  } finally {
    await browser?.close().catch(() => {});
    await host.close().catch(() => {});
  }

  return {
    ok: failures.length === 0,
    auditedFrames: frameResults.length,
    skippedFrames: skipped,
    totalChecks,
    failedChecks,
    runDir,
    frames: frameResults,
    failures,
    limits: [
      ...LIMITS,
      `Each audit case runs in a fresh context with a ${caseTimeoutMs / 1000}s deadline. Only GET/HEAD inside /preview/ is permitted; WebSockets, /api/ calls, and external origins are blocked and reported.`,
    ],
  };
}
