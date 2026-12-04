import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

export const LIMITS = [
  'Static DOM geometry only: misses visual overlap (z-index/paint), SVG/canvas internals, pseudo-element overflow, closed shadow DOM, and cross-origin iframes.',
  'Intentional scroll areas (overflow: auto|scroll), text-overflow: ellipsis, line-clamp, collapsed containers, hidden/aria-hidden nodes, and fully off-canvas items are excluded.',
];

export function buildTargetUrl(rawUrl, state) {
  const parsed = new URL(rawUrl);
  if (state == null || state === '') return parsed.toString();
  if (typeof state === 'string') {
    const trimmed = state.startsWith('?') ? state.slice(1) : state;
    if (trimmed.includes('=')) {
      for (const [k, v] of new URLSearchParams(trimmed)) parsed.searchParams.set(k, v);
    } else parsed.searchParams.set('state', trimmed);
    return parsed.toString();
  }
  if (typeof state === 'object' && !Array.isArray(state)) {
    for (const [k, v] of Object.entries(state)) if (v != null) parsed.searchParams.set(k, String(v));
    return parsed.toString();
  }
  throw new TypeError('options.state must be a query string or plain object');
}

export function detectLayoutFindings({ selector, maxFindings }) {
  const vw = window.innerWidth;
  const docEl = document.documentElement;
  const findings = [];
  let truncated = false;
  const push = (item) => (findings.length < maxFindings ? findings.push(item) : (truncated = true));
  const roundRect = (r) => ({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) });
  const isScroll = (v) => v === 'auto' || v === 'scroll';
  const isClip = (v) => v === 'hidden' || v === 'clip';

  const stableSelector = (el) => {
    for (const attr of ['data-testid', 'data-test', 'data-cy']) {
      const val = el.getAttribute(attr);
      if (val) return `[${attr}="${CSS.escape(val)}"]`;
    }
    if (el.id && document.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1) return `#${CSS.escape(el.id)}`;
    const tag = el.tagName.toLowerCase();
    for (const attr of ['name', 'aria-label']) {
      const val = el.getAttribute(attr);
      if (val && val.length <= 60) {
        const cand = `${tag}[${attr}="${CSS.escape(val)}"]`;
        if (document.querySelectorAll(cand).length === 1) return cand;
      }
    }
    const parts = [];
    for (let cur = el; cur && cur.nodeType === 1 && cur !== document.body && parts.length < 4; cur = cur.parentElement) {
      const tid = cur.getAttribute('data-testid');
      if (tid) { parts.unshift(`[data-testid="${CSS.escape(tid)}"]`); break; }
      if (cur.id) { parts.unshift(`#${CSS.escape(cur.id)}`); break; }
      const t = cur.tagName.toLowerCase();
      const sibs = cur.parentElement ? [...cur.parentElement.children].filter((c) => c.tagName === cur.tagName) : [];
      parts.unshift(sibs.length > 1 ? `${t}:nth-of-type(${sibs.indexOf(cur) + 1})` : t);
    }
    return parts.join(' > ') || tag;
  };

  const docOverflow = Math.ceil(Math.max(docEl.scrollWidth, document.body?.scrollWidth ?? 0) - vw);
  if (docOverflow > 1) {
    push({ type: 'document-horizontal-overflow', selector: 'html', overflowPx: docOverflow, bounds: roundRect(docEl.getBoundingClientRect()) });
  }

  const scope = selector ? document.querySelector(selector) : document.body;
  if (!scope) return { findings, truncated };
  const query = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="link"], [role="switch"], h1, h2, h3';
  const nodes = [...(scope.matches(query) ? [scope] : []), ...scope.querySelectorAll(query)];

  for (const el of nodes) {
    if (truncated) break;
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (rect.width < 2 || rect.height < 2 || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
    if (cs.clipPath === 'inset(50%)' || cs.clip === 'rect(0px, 0px, 0px, 0px)' || el.closest('[aria-hidden="true"], [hidden], [inert]')) continue;

    if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
      const ellipsis = cs.textOverflow === 'ellipsis' && cs.whiteSpace.includes('nowrap');
      const clamped = Number(cs.webkitLineClamp) > 0;
      if (isClip(cs.overflowX) && !ellipsis && el.clientWidth > 0 && el.scrollWidth - el.clientWidth > 2) {
        push({ type: 'control-self-overflow', axis: 'x', selector: stableSelector(el), overflowPx: Math.ceil(el.scrollWidth - el.clientWidth), bounds: roundRect(rect) });
      }
      if (isClip(cs.overflowY) && !clamped && el.clientHeight > 0 && el.scrollHeight - el.clientHeight > 2) {
        push({ type: 'control-self-overflow', axis: 'y', selector: stableSelector(el), overflowPx: Math.ceil(el.scrollHeight - el.clientHeight), bounds: roundRect(rect) });
      }
    }

    let inScrollX = false, inScrollY = false;
    for (let anc = el.parentElement; anc && anc !== docEl; anc = anc.parentElement) {
      const as = getComputedStyle(anc);
      if (isScroll(as.overflowX)) inScrollX = true;
      if (isScroll(as.overflowY)) inScrollY = true;
      const clipX = !inScrollX && isClip(as.overflowX);
      const clipY = !inScrollY && isClip(as.overflowY);
      if (!clipX && !clipY) continue;
      const ar = anc.getBoundingClientRect();
      if (ar.width < 2 || ar.height < 2) break;
      if (rect.right <= ar.left || rect.left >= ar.right || rect.bottom <= ar.top || rect.top >= ar.bottom) break;
      const edges = [];
      let maxOver = 0;
      const check = (edge, px) => { if (px > 2) { edges.push(edge); maxOver = Math.max(maxOver, px); } };
      if (clipX) { check('left', ar.left - rect.left); check('right', rect.right - ar.right); }
      if (clipY) { check('top', ar.top - rect.top); check('bottom', rect.bottom - ar.bottom); }
      if (edges.length) {
        push({ type: 'clipped-control', selector: stableSelector(el), containerSelector: stableSelector(anc), clippedEdges: edges, overflowPx: Math.ceil(maxOver), bounds: roundRect(rect), containerBounds: roundRect(ar) });
        break;
      }
    }

    if (!inScrollX && rect.right > 0 && rect.left < vw) {
      const leftOut = -rect.left, rightOut = rect.right - vw;
      if (leftOut > 2 || rightOut > 2) {
        push({ type: 'viewport-clipped-control', selector: stableSelector(el), clippedEdges: [leftOut > 2 && 'left', rightOut > 2 && 'right'].filter(Boolean), overflowPx: Math.ceil(Math.max(leftOut, rightOut)), bounds: roundRect(rect) });
      }
    }
  }
  return { findings, truncated };
}

export async function capture(url, options = {}) {
  const { width = 1280, height = 720, selector = null, output, direction = null, state = null } = options;
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) throw new RangeError('width and height must be positive integers');
  if (typeof output !== 'string' || !path.isAbsolute(output)) throw new TypeError('output must be an absolute PNG path');
  if (selector !== null && (typeof selector !== 'string' || !selector.trim())) throw new TypeError('selector must be a non-empty string');
  if (direction !== null && direction !== 'ltr' && direction !== 'rtl') throw new RangeError('direction must be "ltr" or "rtl"');

  const targetUrl = buildTargetUrl(url, state);
  await mkdir(path.dirname(output), { recursive: true });
  const executablePath = process.env.WORKBENCH_CHROMIUM_EXECUTABLE || undefined;

  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    if (direction) {
      await context.addInitScript((dir) => {
        const apply = () => { if (document.documentElement) document.documentElement.dir = dir; };
        apply();
        document.addEventListener('DOMContentLoaded', apply, { once: true });
      }, direction);
    }
    const page = await context.newPage();
    await page.goto(targetUrl, { waitUntil: 'load', timeout: 30_000 });
    await page.evaluate(async (dir) => {
      if (dir) document.documentElement.dir = dir;
      await document.fonts?.ready?.catch(() => {});
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, direction);

    const target = selector ? page.locator(selector).first() : null;
    if (target) await target.waitFor({ state: 'visible', timeout: 10_000 });
    const { findings, truncated } = await page.evaluate(detectLayoutFindings, { selector, maxFindings: 50 });
    await (target ? target.screenshot({ path: output }) : page.screenshot({ path: output }));

    return {
      url: targetUrl, output, width, height, selector, direction, state, findings, truncated,
      limits: truncated ? [...LIMITS, 'Findings list was capped at 50 items.'] : [...LIMITS],
    };
  } finally {
    await browser?.close().catch(() => {});
  }
}
