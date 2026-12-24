// Unified parallel visual check, contact-sheet stitcher, and progressive inspect engine for adw v1.1.
// Design & security guarantees:
//  - Playwright native context.clock.install({ time }) + timezoneId:'UTC' + locale:'en-US' + Mulberry32 PRNG
//  - CSP-safe transition killer via document.adoptedStyleSheets (zero inline <style> CSP console errors)
//  - CSP-safe axe-core without bypassCSP (consistent light/dark CSP parity!)
//  - Screenshot + odiff captured BEFORE axe and --states hover/focus (zero state leak into baselines)
//  - Validated --mask locators applied whenever runDiff is true (including shot --diff & snapshots)
//  - All loopback origins allowed on live-app --diff (multi-port local APIs work cleanly)
//  - AbortSignal support for clean cancellation + auto-pruning of old .adw-out/check-* dirs
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { launchBrowser } from './browser.mjs';
import { startStaticServer } from './static-server.mjs';
import { evaluateDomChecks, evaluateInspect } from './dom-checks.mjs';
import { evaluateRestContrast, runInteractiveStateContrast } from './contrast.mjs';
import { loadTokenSpec, evaluateTokenAudit } from './tokens.mjs';
import { checkOrUpdateBaseline } from './diff.mjs';
import { runA11yAudit } from './a11y.mjs';
import { renderContactSheets } from './sheet.mjs';
import { DEFAULT_VIEWPORTS } from './store.mjs';

const HMR_WS_RE = /\/(?:@vite|vite|__vite_hmr|_astro|webpack-hmr|_next\/webpack-hmr|sockjs-node|hmr)\b/i;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function safeViewportName(name, fallback) {
  const clean = String(name || '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean && clean !== '.' && clean !== '..' ? clean.slice(0, 48) : fallback;
}

function assertAllowedUrl(rawUrl, allowExternal) {
  if (allowExternal) return;
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error(`Invalid URL target: ${rawUrl}`), { code: 'INVALID' });
  }
  if (!LOOPBACK_HOSTS.has(u.hostname.toLowerCase())) {
    throw Object.assign(
      new Error(`Refusing non-loopback URL target "${rawUrl}" without --allow-external.`),
      { code: 'EXTERNAL_URL_BLOCKED' }
    );
  }
}

function parseViewportSpec(v) {
  if (typeof v === 'object' && v.width && v.height) {
    const w = Number(v.width);
    const h = Number(v.height);
    return { name: safeViewportName(v.name, `${w}x${h}`), width: w, height: h };
  }
  const s = String(v).trim().toLowerCase();
  if (s === 'desktop') return { name: 'desktop', width: 1440, height: 900 };
  if (s === 'laptop') return { name: 'laptop', width: 1280, height: 800 };
  if (s === 'tablet') return { name: 'tablet', width: 768, height: 1024 };
  if (s === 'phone' || s === 'mobile') return { name: 'phone', width: 390, height: 844 };
  if (s === 'compact') return { name: 'compact', width: 320, height: 700 };
  const m = s.match(/^(?:([a-z0-9_-]+)=)?(\d+)x(\d+)$/);
  if (m) return { name: safeViewportName(m[1], `${m[2]}x${m[3]}`), width: Number(m[2]), height: Number(m[3]) };
  throw Object.assign(new Error(`Invalid viewport "${v}". Use desktop, phone, tablet, compact, or WxH.`), {
    code: 'INVALID',
  });
}

/** Seeded Mulberry32 Math.random (crypto.randomUUID / getRandomValues are intentionally untouched). */
function installSeededRandom(seed) {
  let a = seed >>> 0;
  Math.random = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** CSP-safe transition freeze via adoptedStyleSheets (no inline <style> tag -> zero style-src CSP errors). */
function installCspSafeTransitionFreeze() {
  const apply = () => {
    try {
      if (typeof CSSStyleSheet !== 'undefined' && Array.isArray(document.adoptedStyleSheets)) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync('*,*::before,*::after{transition:none!important;scroll-behavior:auto!important;}');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      }
    } catch { /* ignore in non-supporting environments */ }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply, { once: true });
  } else {
    apply();
  }
}

async function applyDarkModeOnPage(page, theme, darkMode) {
  if (darkMode === 'none' || darkMode === 'media') return { modeApplied: darkMode };
  return page.evaluate(
    ({ isDark, mode }) => {
      const de = document.documentElement;
      const body = document.body;

      if (mode.startsWith('attr:')) {
        const spec = mode.slice(5);
        const [attr, darkVal = 'dark'] = spec.split('=');
        if (isDark) de.setAttribute(attr, darkVal);
        else de.setAttribute(attr, 'light');
        return { modeApplied: mode };
      }

      if (mode.startsWith('class:')) {
        const cls = mode.slice(6) || 'dark';
        de.classList.toggle(cls, isDark);
        body?.classList.toggle(cls, isDark);
        return { modeApplied: mode };
      }

      let usesDataTheme = de.hasAttribute('data-theme') || Boolean(body?.hasAttribute('data-theme'));
      let usesDarkClass = de.classList.contains('dark') || Boolean(body?.classList.contains('dark'));
      if (!usesDataTheme || !usesDarkClass) {
        for (const sheet of document.styleSheets) {
          let rules;
          try {
            rules = sheet.cssRules;
          } catch {
            continue;
          }
          if (!rules) continue;
          const scan = (list) => {
            for (const r of list) {
              if (r.cssRules) scan(r.cssRules);
              const sel = r.selectorText || '';
              if (/\[data-theme\s*=\s*["']?dark/i.test(sel)) usesDataTheme = true;
              if (/(?:^|[\s,:])(?:html|body|:root)?\.dark\b/.test(sel)) usesDarkClass = true;
            }
          };
          scan(rules);
        }
      }

      const applied = ['media'];
      if (usesDataTheme) {
        de.setAttribute('data-theme', isDark ? 'dark' : 'light');
        if (body?.hasAttribute('data-theme')) body.setAttribute('data-theme', isDark ? 'dark' : 'light');
        applied.push('data-theme');
      }
      if (usesDarkClass) {
        de.classList.toggle('dark', isDark);
        body?.classList.toggle('dark', isDark);
        applied.push('class:dark');
      }
      return { modeApplied: applied.join('+') };
    },
    { isDark: theme === 'dark', mode: darkMode || 'auto' }
  );
}

async function validateMasks(page, maskSelectors) {
  const validLocators = [];
  const invalidIssues = [];
  for (const sel of maskSelectors) {
    try {
      const loc = page.locator(sel);
      await loc.count();
      validLocators.push(loc);
    } catch (e) {
      invalidIssues.push({ type: 'invalid-mask', selector: sel, message: String(e.message || e).slice(0, 160) });
    }
  }
  return { validLocators, invalidIssues };
}

async function runReplaySteps(page, steps, shotBase, snapshots, animOpt, maskLocators) {
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const action = step.action || step.type;
    const loc = step.selector
      ? page.locator(step.selector).first()
      : step.role
        ? page.getByRole(step.role, step.name ? { name: step.name } : undefined).first()
        : null;
    const needLoc = ['click', 'hover', 'focus', 'fill', 'select', 'waitFor'].includes(action);
    if (needLoc && !loc) {
      return { failedStep: { index: i, action, error: `Step "${action}" requires a "selector" or "role"` } };
    }
    try {
      if (action === 'click') await loc.click({ timeout: 5000 });
      else if (action === 'hover') await loc.hover({ timeout: 5000 });
      else if (action === 'focus') await loc.focus({ timeout: 5000 });
      else if (action === 'fill') await loc.fill(String(step.value ?? ''), { timeout: 5000 });
      else if (action === 'select') await loc.selectOption(String(step.value ?? ''), { timeout: 5000 });
      else if (action === 'press') {
        if (loc) await loc.press(step.key, { timeout: 5000 });
        else await page.keyboard.press(step.key);
      } else if (action === 'waitFor') {
        await loc.waitFor({ state: step.state || 'visible', timeout: 8000 });
      } else if (action === 'wait') {
        await page.waitForTimeout(Math.min(5000, Number(step.ms ?? 200)));
      } else if (action === 'snapshot') {
        if (!shotBase) {
          return { failedStep: { index: i, action, error: 'Snapshot step requires an output directory' } };
        }
        const snapName = String(step.name || `step-${i + 1}`).replace(/[^A-Za-z0-9._-]/g, '-');
        const snapPath = `${shotBase}.${snapName}.png`;
        await page.screenshot({
          path: snapPath,
          fullPage: Boolean(step.fullPage),
          animations: animOpt,
          caret: 'hide',
          ...(maskLocators.length ? { mask: maskLocators, maskColor: '#94a3b8' } : {}),
        });
        snapshots.push({ name: snapName, path: snapPath });
      } else {
        return { failedStep: { index: i, action, error: `Unknown step action "${action}"` } };
      }
    } catch (e) {
      return {
        failedStep: {
          index: i,
          action,
          selector: step.selector || step.role,
          error: String(e.message || e).slice(0, 220),
        },
      };
    }
  }
  return { failedStep: null };
}

async function pruneOldCheckDirs(adwOutRoot, keep = 10) {
  try {
    const names = (await readdir(adwOutRoot)).filter((n) => n.startsWith('check-'));
    if (names.length <= keep) return;
    const withTime = await Promise.all(
      names.map(async (n) => {
        const full = path.join(adwOutRoot, n);
        const st = await stat(full).catch(() => null);
        return st ? { full, mtime: st.mtimeMs } : null;
      })
    );
    const sorted = withTime.filter(Boolean).sort((a, b) => b.mtime - a.mtime);
    for (const old of sorted.slice(keep)) {
      await rm(old.full, { recursive: true, force: true }).catch(() => {});
    }
  } catch { /* ignore */ }
}

async function runPool(items, concurrency, fn, signal) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length && !signal?.aborted) {
      const idx = next++;
      results[idx] = await fn(items[idx], idx);
    }
  }
  const count = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: count }, () => worker()));
  return results.filter(Boolean);
}

export async function runCheck(targets, options = {}) {
  const startedAt = Date.now();
  if (!targets || !targets.length) {
    return { ok: false, error: 'No targets matched to check', checks: 0, failed: 0, failures: [] };
  }

  const cwd = options.cwd || process.cwd();
  const docRoot = options.docRoot || null;
  const sharedDir = options.sharedDir || null;
  const signal = options.signal || null;
  const engines = (
    options.engines && options.engines.length ? options.engines : [options.webkit ? 'webkit' : 'chromium']
  ).filter(Boolean);
  const viewports = (options.viewports && options.viewports.length ? options.viewports : DEFAULT_VIEWPORTS).map(
    parseViewportSpec
  );
  const themes = options.themes && options.themes.length ? options.themes : ['light', 'dark'];
  const darkMode = options.darkMode || 'auto';
  const concurrency = Math.max(1, Math.min(8, Number(options.concurrency) || 4));
  const fullPage = Boolean(options.fullPage);
  const scrollWarm = Boolean(options.scrollWarm);
  const waitFor = options.waitFor || null;
  const settleMs = Math.min(10_000, Math.max(0, Number(options.settleMs) || 0));
  const rtl = Boolean(options.rtl);
  const selector = options.selector || null;
  const checkContrast = options.contrast !== false;
  const checkStates = Boolean(options.states);
  const checkA11y = Boolean(options.a11y || options.a11yAll);
  const a11yAll = Boolean(options.a11yAll);
  const allowMotion = Boolean(options.allowMotion);
  const strictDark = Boolean(options.strictDark);
  const runDiff = Boolean(options.diff || options.updateBaseline);
  const updateBaseline = Boolean(options.updateBaseline);
  const wantSheet = Boolean(options.sheet);
  const freeze = Boolean(options.freeze || runDiff);

  let freezeEpochMs = 1767268800000; // 2026-01-01T12:00:00.000Z
  const rawFreezeTime = options.freezeTime || process.env.ADW_FREEZE_TIME;
  if (rawFreezeTime) {
    const parsed = Date.parse(rawFreezeTime);
    if (!Number.isFinite(parsed)) {
      throw Object.assign(
        new Error(`Invalid --freeze-time "${rawFreezeTime}": supply an ISO-8601 date string such as 2026-01-01T12:00:00Z`),
        { code: 'INVALID' }
      );
    }
    freezeEpochMs = parsed;
  }

  const rawMasks = Array.isArray(options.mask) ? options.mask : options.mask ? [options.mask] : [];
  const maskSelectors = [...new Set(['[data-adw-mask]', ...rawMasks.filter((s) => typeof s === 'string' && s.trim())])];
  const maxHeaderHeight = options.maxHeaderHeight ? Number(options.maxHeaderHeight) : null;
  const allowExternal = Boolean(options.allowExternal);
  const steps = Array.isArray(options.steps) ? options.steps : [];
  const timeoutMs = Number(options.timeoutMs) || 20_000;
  const failuresOnly = options.verbose ? false : options.failuresOnly !== false;
  const hasSnapshotStep = steps.some((s) => (s.action || s.type) === 'snapshot');
  const animOpt = allowMotion ? 'allow' : 'disabled';

  // Validate single-file --out upfront before burning browser time
  if (wantSheet && options.sheetOut && (targets.length > 1 || engines.length > 1)) {
    throw Object.assign(
      new Error(`--out ${options.sheetOut} is a single image file, but ${targets.length * engines.length} sheets were requested. Use --output-dir for multiple targets/engines.`),
      { code: 'INVALID' }
    );
  }

  let tokenSpec = null;
  if (options.tokens) {
    const tokenArg = typeof options.tokens === 'string' && options.tokens !== 'true' ? options.tokens : null;
    tokenSpec = await loadTokenSpec(tokenArg, docRoot || cwd);
  }

  const wantsShots = Boolean(options.outputDir || options.screenshots || runDiff || hasSnapshotStep || wantSheet);
  let outDir = null;
  if (wantsShots) {
    const adwOutRoot = path.join(docRoot || cwd, '.adw-out');
    const baseOut = options.outputDir
      ? path.resolve(cwd, options.outputDir)
      : path.join(adwOutRoot, `check-${Date.now().toString(36)}-${randomBytes(2).toString('hex')}`);
    await mkdir(baseOut, { recursive: true });
    if (!options.outputDir) void pruneOldCheckDirs(adwOutRoot, 10);
    outDir = baseOut;
  }

  const baselinesDir = options.baselinesDir
    ? path.resolve(cwd, options.baselinesDir)
    : path.join(docRoot || cwd, 'baselines');

  const targetServers = new Map();
  const ownedBrowsers = [];

  try {
    for (const t of targets) {
      if (t.kind !== 'url') {
        const srv = await startStaticServer({
          targetDir: t.dir,
          entry: t.entry || 'index.html',
          sharedDir,
          docRoot,
        });
        targetServers.set(t.id, srv);
      }
    }

    const getBrowser = async (engine) => {
      if (options.getBrowser) return options.getBrowser(engine);
      let existing = ownedBrowsers.find((b) => b.engine === engine);
      if (!existing) {
        const browser = await launchBrowser(engine);
        existing = { engine, browser };
        ownedBrowsers.push(existing);
      }
      return existing.browser;
    };

    const jobs = [];
    for (const target of targets) {
      const srv = targetServers.get(target.id);
      const url = target.kind === 'url' ? target.url : srv.entryUrl(target.entry || 'index.html');
      const isLiveUrl = target.kind === 'url';
      for (const engine of engines) {
        for (const vp of viewports) {
          themes.forEach((theme, themeIdx) => {
            jobs.push({
              target,
              url,
              isLiveUrl,
              engine,
              vp,
              theme,
              direction: 'ltr',
              runA11yHere: checkA11y && themeIdx === 0,
            });
          });
        }
        if (rtl) {
          const rtlVp = viewports.find((v) => v.width <= 480) || viewports[0];
          jobs.push({
            target,
            url,
            isLiveUrl,
            engine,
            vp: rtlVp,
            theme: themes[0] || 'light',
            direction: 'rtl',
            runA11yHere: false,
          });
        }
      }
    }

    const browserMap = new Map();
    for (const eng of new Set(engines)) {
      browserMap.set(eng, await getBrowser(eng));
    }

    const jobResults = await runPool(
      jobs,
      concurrency,
      async (job) => {
        const { target, url, isLiveUrl, engine, vp, theme, direction = 'ltr', runA11yHere = false } = job;
        const key = `${target.id}--${engine}-${vp.name}-${theme}${direction === 'rtl' ? '-rtl' : ''}`;
        let context = null;

        const consoleErrors = [];
        const pageErrors = [];
        const badResponses = [];
        const failedRequests = [];
        const blockedRequests = [];
        const snapshots = [];
        let screenshotPath = null;
        let diffResult = null;
        let modeApplied = null;

        const onAbort = () => {
          context?.close().catch(() => {});
        };
        signal?.addEventListener('abort', onAbort, { once: true });

        try {
          if (isLiveUrl) {
            assertAllowedUrl(url, allowExternal);
          }

          if (signal?.aborted) throw new Error('Check aborted');
          const browser = browserMap.get(engine);
          context = await browser.newContext({
            viewport: { width: vp.width, height: vp.height },
            colorScheme: theme === 'dark' ? 'dark' : 'light',
            reducedMotion: 'reduce',
            serviceWorkers: 'block',
            ...(freeze ? { timezoneId: 'UTC', locale: 'en-US' } : {}),
            deviceScaleFactor: options.dpr || (vp.width <= 480 ? 2 : 1),
          });

          if (!allowMotion) {
            await context.addInitScript(installCspSafeTransitionFreeze);
          }

          if (freeze) {
            // Playwright native advancing clock (patches Date & Intl cleanly without deadlocking timers)
            await context.clock.install({ time: freezeEpochMs });
            await context.addInitScript(installSeededRandom, 0x1a2b3c4d);
          }

          const targetOrigin = new URL(url).origin;
          const blockExternal = !allowExternal && (!isLiveUrl || runDiff);
          if (blockExternal) {
            if (!isLiveUrl) {
              await context.routeWebSocket(/.*/, (ws) => {
                if (!HMR_WS_RE.test(ws.url())) blockedRequests.push(`WS ${ws.url().slice(0, 140)}`);
                ws.close({ code: 1008, reason: 'Offline frame check blocks external WebSockets' });
              });
            }
            await context.route('**/*', (route) => {
              const reqUrl = route.request().url();
              if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) return route.continue();
              try {
                const p = new URL(reqUrl);
                if (p.origin === targetOrigin) return route.continue();
                // For live app --diff, allow all loopback origins (multi-port local APIs) while blocking 3rd-party internet
                if (isLiveUrl && LOOPBACK_HOSTS.has(p.hostname.toLowerCase())) return route.continue();
              } catch { /* fall through */ }
              blockedRequests.push(reqUrl.slice(0, 140));
              return route.abort('blockedbyclient');
            });
          }

          const page = await context.newPage();
          page.setDefaultTimeout(Math.min(timeoutMs, 15_000));
          page.on('console', (msg) => {
            if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 220));
          });
          page.on('pageerror', (err) => {
            pageErrors.push(String(err?.message || err).slice(0, 220));
          });
          page.on('response', (res) => {
            if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url().slice(0, 140)}`);
          });
          page.on('requestfailed', (req) => {
            const reason = req.failure()?.errorText || 'failed';
            if (reason.includes('ERR_BLOCKED_BY_CLIENT') || reason.includes('ERR_ABORTED')) return;
            if (isLiveUrl && HMR_WS_RE.test(req.url())) return;
            failedRequests.push(`${reason}: ${req.url().slice(0, 140)}`);
          });

          const resp = await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
          if (resp && resp.status() >= 400) badResponses.push(`HTTP ${resp.status()} on entry`);

          const darkRes = await applyDarkModeOnPage(page, theme, darkMode);
          modeApplied = darkRes?.modeApplied || darkMode;

          if (direction === 'rtl') {
            await page.evaluate(() => {
              document.documentElement.dir = 'rtl';
            });
          }

          if (waitFor) {
            await page.locator(waitFor).first().waitFor({ state: 'visible', timeout: Math.min(timeoutMs, 15_000) });
          }

          await page.evaluate(async () => {
            await document.fonts?.ready?.catch(() => {});
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          });

          if (settleMs > 0) await page.waitForTimeout(settleMs);

          if (scrollWarm) {
            await page.evaluate(async () => {
              const h = document.documentElement.scrollHeight;
              const step = Math.max(300, Math.floor(window.innerHeight * 0.8));
              for (let y = 0; y <= h; y += step) {
                window.scrollTo(0, y);
                await new Promise((r) => requestAnimationFrame(r));
              }
              window.scrollTo(0, 0);
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            });
          }

          const paletteSample = await page.evaluate(() => {
            const de = getComputedStyle(document.documentElement);
            const bd = document.body ? getComputedStyle(document.body) : de;
            return { bg: bd.backgroundColor + '|' + de.backgroundColor, fg: bd.color };
          });

          // Validate masks once before steps/screenshot when runDiff is on
          let maskLocators = [];
          let maskIssues = [];
          if (runDiff && maskSelectors.length) {
            const validated = await validateMasks(page, maskSelectors);
            maskLocators = validated.validLocators;
            maskIssues = validated.invalidIssues;
          }

          let failedStep = null;
          if (steps.length) {
            const shotBase = outDir ? path.join(outDir, key) : null;
            const stepRes = await runReplaySteps(page, steps, shotBase, snapshots, animOpt, maskLocators);
            failedStep = stepRes.failedStep;
          }

          // 1. Static DOM checks (fail loudly if an explicit --selector matches 0 elements)
          let selectorMissingIssue = null;
          if (selector) {
            const matchCount = await page.locator(selector).count().catch(() => 0);
            if (matchCount === 0) {
              selectorMissingIssue = {
                type: 'selector-not-found',
                selector,
                hint: `Selector "${selector}" matched 0 elements on the page.`,
              };
            }
          }
          const dom = await page.evaluate(evaluateDomChecks, { selector, maxHeaderHeight });

          // 2. Capture screenshot & run odiff BEFORE a11y/states so hover menus or axe scroll never taint shots!
          if (outDir && !selectorMissingIssue) {
            screenshotPath = path.join(outDir, `${key}.png`);
            const shotOpts = {
              path: screenshotPath,
              animations: animOpt,
              caret: 'hide',
              ...(maskLocators.length ? { mask: maskLocators, maskColor: '#94a3b8' } : {}),
            };
            if (selector) {
              const loc = page.locator(selector).first();
              await loc.waitFor({ state: 'visible', timeout: 5000 });
              await loc.screenshot(shotOpts);
            } else {
              await page.screenshot({ ...shotOpts, fullPage });
            }
          }

          if (runDiff && screenshotPath) {
            diffResult = await checkOrUpdateBaseline(baselinesDir, key, screenshotPath, {
              updateBaseline,
              diffDir: outDir,
              threshold: options.diffThreshold,
              maxDiffPct: options.maxDiffPct,
            });
          }

          // 3. CSP-safe axe-core a11y (runs BEFORE --states hover/focus)
          let a11yFindings = [];
          let a11yTruncated = false;
          if (runA11yHere) {
            const a11yRes = await runA11yAudit(page, {
              selector,
              skipContrast: checkContrast,
              includeAllImpacts: a11yAll,
            });
            a11yFindings = a11yRes.findings || [];
            a11yTruncated = Boolean(a11yRes.truncated);
          }

          // 4. Contrast (rest + optional interactive :hover/:focus-visible)
          let contrastFindings = [];
          let contrastTruncated = false;
          if (checkContrast) {
            const rest = await page.evaluate(evaluateRestContrast, { selector });
            contrastFindings = rest.findings || [];
            contrastTruncated = Boolean(rest.truncated);
            if (checkStates && vp.width >= 768) {
              const stateF = await runInteractiveStateContrast(page, {});
              contrastFindings.push(...stateF);
            }
          }

          // 5. W3C DTCG / CSS token audit
          let tokenFindings = [];
          let tokenTruncated = false;
          if (tokenSpec) {
            const tokRes = await page.evaluate(evaluateTokenAudit, {
              allowedColors: tokenSpec.colors,
              allowedFonts: tokenSpec.fonts,
            });
            tokenFindings = tokRes.findings || [];
            tokenTruncated = Boolean(tokRes.truncated);
          }

          const issues = [];
          for (const m of pageErrors) issues.push({ type: 'page-error', message: m });
          for (const m of consoleErrors) issues.push({ type: 'console-error', message: m });
          for (const m of badResponses) issues.push({ type: 'http-error', message: m });
          for (const m of failedRequests) issues.push({ type: 'request-failed', message: m });
          for (const m of maskIssues) issues.push(m);
          if (selectorMissingIssue) issues.push(selectorMissingIssue);
          if (failedStep) issues.push({ type: 'step-failed', ...failedStep });
          for (const f of dom.findings) issues.push(f);
          for (const f of a11yFindings) issues.push(f);
          for (const f of contrastFindings) issues.push(f);
          for (const f of tokenFindings) issues.push(f);
          if (diffResult && !diffResult.ok) {
            issues.push({
              type: 'visual-diff',
              action: diffResult.action,
              ...(diffResult.reason ? { reason: diffResult.reason } : {}),
              ...(diffResult.diffPercentage !== undefined ? { diffPercentage: diffResult.diffPercentage } : {}),
              ...(diffResult.diffImage ? { diffImage: diffResult.diffImage } : {}),
              ...(diffResult.baseSize ? { baseSize: diffResult.baseSize, currentSize: diffResult.currentSize } : {}),
              baseline: diffResult.baseline,
            });
          }

          const truncated = Boolean(dom.truncated || a11yTruncated || contrastTruncated || tokenTruncated);
          return {
            key,
            target: target.id,
            engine,
            viewport: vp.name,
            viewportWidth: vp.width,
            theme,
            direction,
            modeApplied,
            paletteSample,
            ok: issues.length === 0,
            overflowPx: dom.overflowPx,
            headerHeight: dom.headerHeight,
            issues,
            ...(truncated ? { truncated: true } : {}),
            ...(blockedRequests.length ? { blockedExternal: blockedRequests.length } : {}),
            ...(screenshotPath ? { screenshot: screenshotPath } : {}),
            ...(snapshots.length ? { snapshots } : {}),
            ...(diffResult ? { diff: diffResult } : {}),
          };
        } catch (e) {
          return {
            key,
            target: target.id,
            engine,
            viewport: vp.name,
            viewportWidth: vp.width,
            theme,
            direction,
            ok: false,
            issues: [{ type: 'runtime-error', message: String(e?.message || e).slice(0, 260) }],
          };
        } finally {
          signal?.removeEventListener('abort', onAbort);
          await context?.close().catch(() => {});
        }
      },
      signal
    );

    const warnings = [];
    const byPair = new Map();
    for (const r of jobResults) {
      if (r.direction !== 'ltr' || !r.paletteSample) continue;
      const pk = `${r.target}|${r.engine}|${r.viewport}`;
      if (!byPair.has(pk)) byPair.set(pk, {});
      byPair.get(pk)[r.theme] = r;
    }
    for (const [pk, pair] of byPair) {
      if (
        pair.light &&
        pair.dark &&
        pair.light.paletteSample.bg === pair.dark.paletteSample.bg &&
        pair.light.paletteSample.fg === pair.dark.paletteSample.fg
      ) {
        const w = {
          type: 'dark-mode-unchanged',
          target: pk.split('|')[0],
          viewport: pk.split('|')[2],
          message: 'Dark mode produced identical root bg/fg colors as light mode — check darkMode selector or CSS.',
        };
        if (strictDark) {
          pair.dark.ok = false;
          pair.dark.issues.push(w);
        } else {
          warnings.push(w);
        }
      }
    }

    let sheets = null;
    if (wantSheet && outDir && !signal?.aborted) {
      const sheetBrowser = browserMap.get('chromium') || (await getBrowser('chromium'));
      const sheetRes = await renderContactSheets(sheetBrowser, jobResults, {
        outDir,
        sheetOut: options.sheetOut,
        format: options.format,
        quality: options.quality,
        sheetWidth: options.sheetWidth,
        sheetMaxHeight: options.sheetMaxHeight,
        keepRaw: options.keepRaw,
        runDiff,
      });
      sheets = sheetRes.sheets;
    }

    const failedList = jobResults.filter((r) => !r.ok);
    const anyTruncated = jobResults.some((r) => r.truncated);
    const ms = Date.now() - startedAt;

    const summary = {
      ok: failedList.length === 0,
      targets: targets.length,
      checks: jobResults.length,
      passed: jobResults.length - failedList.length,
      failed: failedList.length,
      engines,
      ms,
      ...(sheets ? { sheets } : {}),
      ...(anyTruncated ? { truncated: true } : {}),
      ...(warnings.length ? { warnings } : {}),
      ...(outDir ? { outputDir: outDir } : {}),
      ...(tokenSpec ? { tokensSource: tokenSpec.source } : {}),
    };

    if (failuresOnly) {
      const keptShots = jobResults.map((r) => ({ key: r.key, path: r.screenshot })).filter((s) => s.path);
      return {
        ...summary,
        failures: failedList.map((r) => ({
          key: r.key,
          target: r.target,
          check: `${r.engine}/${r.viewport}/${r.theme}/${r.direction || 'ltr'}`,
          issues: r.issues.slice(0, 12),
          ...(r.issues.length > 12 ? { moreIssues: r.issues.length - 12 } : {}),
          ...(r.truncated ? { truncated: true } : {}),
          ...(r.screenshot ? { screenshot: r.screenshot } : {}),
        })),
        ...(outDir && failedList.length === 0 && keptShots.length ? { screenshots: keptShots } : {}),
      };
    }

    return { ...summary, results: jobResults };
  } finally {
    await Promise.all([...targetServers.values()].map((s) => s.close().catch(() => {})));
    for (const { browser } of ownedBrowsers) {
      await browser.close().catch(() => {});
    }
  }
}

export async function runInspect(target, options = {}) {
  const mode = options.mode || 'summary';
  const vp = parseViewportSpec(options.viewport || 'desktop');
  const theme = options.theme || 'light';
  const darkMode = options.darkMode || 'auto';
  const engine = options.webkit ? 'webkit' : 'chromium';
  const allowExternal = Boolean(options.allowExternal);

  if (target.kind === 'url') {
    assertAllowedUrl(target.url, allowExternal);
  }

  const staticSrv =
    target.kind !== 'url'
      ? await startStaticServer({
          targetDir: target.dir,
          entry: target.entry || 'index.html',
          sharedDir: options.sharedDir || null,
          docRoot: options.docRoot || null,
        })
      : null;

  let ownedBrowser = null;
  try {
    const browser = options.getBrowser ? await options.getBrowser(engine) : (ownedBrowser = await launchBrowser(engine));
    const url = target.kind === 'url' ? target.url : staticSrv.entryUrl(target.entry || 'index.html');
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      colorScheme: theme === 'dark' ? 'dark' : 'light',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    await context.addInitScript(installCspSafeTransitionFreeze);
    if (!allowExternal) {
      const targetOrigin = new URL(url).origin;
      await context.routeWebSocket(/.*/, (ws) => ws.close({ code: 1008, reason: 'External WebSockets blocked' }));
      await context.route('**/*', (route) => {
        const reqUrl = route.request().url();
        if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) return route.continue();
        try {
          const p = new URL(reqUrl);
          if (p.origin === targetOrigin) return route.continue();
          if (target.kind === 'url' && LOOPBACK_HOSTS.has(p.hostname.toLowerCase())) return route.continue();
        } catch { /* fall through */ }
        return route.abort('blockedbyclient');
      });
    }
    try {
      const page = await context.newPage();
      await page.goto(url, { waitUntil: 'load', timeout: 20_000 });
      await applyDarkModeOnPage(page, theme, darkMode);
      await page.evaluate(async () => {
        await document.fonts?.ready?.catch(() => {});
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      });
      const data = await page.evaluate(evaluateInspect, {
        mode,
        selector: options.selector || null,
        depth: Number(options.depth) || 3,
        maxNodes: Number(options.maxNodes) || 80,
      });
      return { ok: !data.error, target: target.id, mode, viewport: vp.name, theme, ...data };
    } finally {
      await context.close().catch(() => {});
    }
  } finally {
    await staticSrv?.close().catch(() => {});
    await ownedBrowser?.close().catch(() => {});
  }
}
