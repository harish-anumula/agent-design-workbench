// Alpha-composited WCAG AA contrast evaluator with CSS gradient-stop support,
// real UA Canvas dark-mode root probing, cumulative ancestor opacity propagation,
// and clean scroll/focus restoration after interactive :hover/:focus-visible sweeps.

export function evaluateRestContrast({ selector = null, maxFindings = 25, minNormal = 4.5, minLarge = 3.0 } = {}) {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const COLOR_RE = /(rgba?\([^()]*\)|hsla?\([^()]*\)|oklch\([^()]*\)|oklab\([^()]*\)|lab\([^()]*\)|lch\([^()]*\)|color\([^()]*\)|#[0-9a-f]{3,8}\b)/gi;

  const rgba = (str) => {
    if (!str || str === 'transparent' || str === 'none') return [0, 0, 0, 0];
    if (cache.has(str)) return cache.get(str);
    let out;
    const m = str.match(/^rgba?\(([^)]+)\)$/);
    if (m && !/[a-z%]/i.test(m[1])) {
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      out = [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    } else {
      cv.clearRect(0, 0, 1, 1);
      cv.fillStyle = '#000';
      cv.fillStyle = str;
      cv.fillRect(0, 0, 1, 1);
      const d = cv.getImageData(0, 0, 1, 1).data;
      out = [d[0], d[1], d[2], d[3] / 255];
    }
    cache.set(str, out);
    return out;
  };

  const over = (top, bottom) => {
    const a = top[3];
    return [
      top[0] * a + bottom[0] * (1 - a),
      top[1] * a + bottom[1] * (1 - a),
      top[2] * a + bottom[2] * (1 - a),
      1,
    ];
  };

  const relLum = ([r, g, b]) => {
    const f = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };

  const ratio = (a, b) => {
    const [x, y] = [relLum(a), relLum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };

  const hex = (c) =>
    '#' + c.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

  const stableSel = (el) => {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const tid = el.getAttribute('data-testid');
    if (tid) return `[data-testid="${CSS.escape(tid)}"]`;
    const t = el.tagName.toLowerCase();
    const cls = [...el.classList].slice(0, 2).map((c) => '.' + CSS.escape(c)).join('');
    return t + cls;
  };

  const isVisibleInTree = (el) => {
    if (typeof el.checkVisibility === 'function') {
      try {
        if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      } catch { /* fall back */ }
    }
    for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
      if (cur.tagName === 'DIALOG' && !cur.hasAttribute('open')) return false;
      const s = getComputedStyle(cur);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) < 0.05) return false;
    }
    return true;
  };

  // Probe the real UA Canvas background (respects color-scheme: light dark without assuming white!)
  const probeCanvasBg = () => {
    try {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;width:0;height:0;background:Canvas;pointer-events:none;visibility:hidden';
      (document.body || document.documentElement).appendChild(probe);
      const c = rgba(getComputedStyle(probe).backgroundColor);
      probe.remove();
      if (c[3] > 0.5) return [c[0], c[1], c[2], 1];
    } catch { /* fall back */ }
    return [255, 255, 255, 1];
  };

  const baseCanvas = probeCanvasBg();
  const rootBg = () => {
    const deBg = rgba(getComputedStyle(document.documentElement).backgroundColor);
    const bodyBg = document.body ? rgba(getComputedStyle(document.body).backgroundColor) : [0, 0, 0, 0];
    let bg = baseCanvas;
    if (deBg[3] > 0) bg = over(deBg, bg);
    if (bodyBg[3] > 0) bg = over(bodyBg, bg);
    return bg;
  };

  const extractGradientStops = (bgImg) => {
    const matches = bgImg.match(COLOR_RE) || [];
    const stops = [];
    for (const m of matches) {
      const c = rgba(m);
      if (c[3] > 0.05) stops.push(c);
    }
    return stops;
  };

  /**
   * Returns { bgs: RGBA[], unsure: boolean, cumOpacity: number } from root down to `el`.
   */
  const effectiveBackgrounds = (el) => {
    const chain = [];
    for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) chain.push(cur);
    chain.reverse();

    let candidates = [rootBg()];
    let unsure = false;
    let cumOpacity = 1;

    for (const node of chain) {
      const cs = getComputedStyle(node);
      const op = Number.isFinite(parseFloat(cs.opacity)) ? parseFloat(cs.opacity) : 1;
      cumOpacity *= op;
      if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') unsure = true;
      if (cs.backdropFilter && cs.backdropFilter !== 'none') unsure = true;
      if (cs.filter && cs.filter !== 'none') unsure = true;

      const c = rgba(cs.backgroundColor);
      if (c[3] > 0) {
        const layerC = [c[0], c[1], c[2], c[3] * cumOpacity];
        candidates = candidates.map((bg) => over(layerC, bg));
      }

      const img = cs.backgroundImage;
      if (img && img !== 'none') {
        if (/url\(|conic-gradient\(/i.test(img)) {
          unsure = true;
        } else if (/(?:repeating-)?(?:linear|radial)-gradient\(/i.test(img)) {
          const stops = extractGradientStops(img);
          if (!stops.length) {
            unsure = true;
          } else {
            const sample = stops.length <= 4 ? stops : [stops[0], stops[Math.floor(stops.length / 2)], stops.at(-1)];
            const next = [];
            for (const base of candidates.slice(0, 3)) {
              for (const st of sample) {
                next.push(over([st[0], st[1], st[2], st[3] * cumOpacity], base));
              }
            }
            candidates = next.slice(0, 6);
          }
        } else {
          unsure = true;
        }
      }
    }
    return { bgs: candidates, unsure, cumOpacity };
  };

  const scope = selector ? document.querySelector(selector) : document.body;
  if (!scope) return { findings: [], checked: 0, truncated: false };

  const query =
    'button, a[href], input:not([type="hidden"]), select, textarea, label, [role="button"], [role="tab"], [role="link"], h1, h2, h3, h4, h5, h6, p, li, th, td, dt, dd, span, div, small, strong, figcaption';
  const allNodes = [...scope.querySelectorAll(query)];
  const maxNodes = 600;
  const truncated = allNodes.length > maxNodes;
  const nodes = allNodes.slice(0, maxNodes);
  const findings = [];
  let checked = 0;

  for (const el of nodes) {
    if (findings.length >= maxFindings) break;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    if (el.closest('[aria-hidden="true"], [hidden], [inert], dialog:not([open])')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    if (!isVisibleInTree(el)) continue;

    const cs = getComputedStyle(el);
    const directText = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.nodeValue.trim())
      .join(' ')
      .trim();
    if (!directText && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) continue;

    const { bgs, unsure, cumOpacity } = effectiveBackgrounds(el);
    if (unsure || !bgs.length) continue;

    const fgRaw = rgba(cs.color);
    const fontSize = parseFloat(cs.fontSize) || 16;
    const fontWeight = parseInt(cs.fontWeight, 10) || 400;
    const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
    const threshold = isLarge ? minLarge : minNormal;

    let bestCr = 0;
    let worstCr = Infinity;
    let worstBg = bgs[0];
    let worstFg = fgRaw;
    for (const bg of bgs) {
      // Apply full cumulative ancestor opacity to foreground text too!
      const fg = over([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * cumOpacity], bg);
      const cr = ratio(fg, bg);
      if (cr > bestCr) bestCr = cr;
      if (cr < worstCr) {
        worstCr = cr;
        worstBg = bg;
        worstFg = fg;
      }
    }
    checked++;

    if (bgs.length > 1 && bestCr >= threshold - 0.05) continue;

    if (worstCr < threshold - 0.05) {
      findings.push({
        type: 'low-contrast',
        state: 'rest',
        selector: stableSel(el),
        text: directText.slice(0, 40),
        ratio: Number(worstCr.toFixed(2)),
        minRatio: threshold,
        fg: hex(worstFg),
        bg: hex(worstBg),
      });
    }
  }

  return { findings, checked, truncated: truncated || findings.length >= maxFindings };
}

/**
 * Interactive state contrast pass (:hover and :focus-visible) for primary controls.
 * Restores focus and scroll position cleanly so subsequent screenshots are unaffected.
 */
export async function runInteractiveStateContrast(page, { maxControls = 16, minNormal = 4.5, minLarge = 3.0 } = {}) {
  const savedScroll = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
  const targets = await page.evaluate((limit) => {
    const els = [...document.querySelectorAll('button, a[href], [role="button"], [role="tab"]')];
    const out = [];
    for (let i = 0; i < els.length && out.length < limit; i++) {
      const el = els[i];
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
      if (el.closest('dialog:not([open]), [aria-hidden="true"], [hidden]')) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (cs.display === 'none' || cs.visibility === 'hidden' || r.width < 8 || r.height < 8) continue;
      if (r.top < 0 || r.left < 0 || r.bottom > window.innerHeight * 2) continue;
      const text = (el.innerText || '').trim();
      if (!text) continue;
      el.setAttribute('data-adw-sc', String(out.length));
      out.push({ idx: out.length, text: text.slice(0, 40) });
    }
    return out;
  }, maxControls);

  const findings = [];
  try {
    for (const t of targets) {
      const loc = page.locator(`[data-adw-sc="${t.idx}"]`).first();
      for (const state of ['hover', 'focus']) {
        try {
          if (state === 'hover') {
            await loc.hover({ timeout: 1500 });
          } else {
            await page.keyboard.press('Tab').catch(() => {});
            await loc.focus({ timeout: 1500 });
          }
          await page.waitForTimeout(30);
          const res = await page.evaluate(
            ({ idx, stateName, minN, minL }) => {
              const el = document.querySelector(`[data-adw-sc="${idx}"]`);
              if (!el) return null;
              const COLOR_RE = /(rgba?\([^()]*\)|hsla?\([^()]*\)|oklch\([^()]*\)|oklab\([^()]*\)|#[0-9a-f]{3,8}\b)/gi;
              const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
              const rgba = (s) => {
                if (!s || s === 'transparent' || s === 'none') return [0, 0, 0, 0];
                cv.clearRect(0, 0, 1, 1);
                cv.fillStyle = '#000';
                cv.fillStyle = s;
                cv.fillRect(0, 0, 1, 1);
                const d = cv.getImageData(0, 0, 1, 1).data;
                return [d[0], d[1], d[2], d[3] / 255];
              };
              const over = (top, bottom) => {
                const a = top[3];
                return [top[0] * a + bottom[0] * (1 - a), top[1] * a + bottom[1] * (1 - a), top[2] * a + bottom[2] * (1 - a), 1];
              };
              const relLum = ([r, g, b]) => {
                const f = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
                return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
              };
              const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
              const stableSel = (node) => {
                if (node.id) return `#${CSS.escape(node.id)}`;
                const tid = node.getAttribute('data-testid');
                if (tid) return `[data-testid="${CSS.escape(tid)}"]`;
                const cls = [...node.classList].slice(0, 2).map((c) => '.' + CSS.escape(c)).join('');
                return node.tagName.toLowerCase() + cls;
              };
              const probe = document.createElement('div');
              probe.style.cssText = 'position:fixed;width:0;height:0;background:Canvas;pointer-events:none;visibility:hidden';
              (document.body || document.documentElement).appendChild(probe);
              const probed = rgba(getComputedStyle(probe).backgroundColor);
              probe.remove();
              let bg = probed[3] > 0.5 ? [probed[0], probed[1], probed[2], 1] : [255, 255, 255, 1];
              const chain = [];
              for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) chain.push(cur);
              chain.reverse();
              let cumOp = 1;
              for (const n of chain) {
                const s = getComputedStyle(n);
                const op = Number.isFinite(parseFloat(s.opacity)) ? parseFloat(s.opacity) : 1;
                cumOp *= op;
                const c = rgba(s.backgroundColor);
                if (c[3] > 0) bg = over([c[0], c[1], c[2], c[3] * cumOp], bg);
                if (s.backgroundImage && s.backgroundImage !== 'none') {
                  if (/url\(/i.test(s.backgroundImage)) return null;
                  const stops = (s.backgroundImage.match(COLOR_RE) || []).map(rgba).filter((x) => x[3] > 0.05);
                  if (stops.length) bg = over([stops[0][0], stops[0][1], stops[0][2], stops[0][3] * cumOp], bg);
                }
              }
              const cs = getComputedStyle(el);
              const fgRaw = rgba(cs.color);
              const fg = over([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * cumOp], bg);
              const [x, y] = [relLum(fg), relLum(bg)].sort((p, q) => q - p);
              const cr = (x + 0.05) / (y + 0.05);
              const fs = parseFloat(cs.fontSize) || 16;
              const fw = parseInt(cs.fontWeight, 10) || 400;
              const threshold = fs >= 24 || (fs >= 18.66 && fw >= 700) ? minL : minN;
              if (cr >= threshold - 0.05) return null;
              return {
                type: 'low-contrast',
                state: stateName,
                selector: stableSel(el),
                text: (el.innerText || '').trim().slice(0, 40),
                ratio: Number(cr.toFixed(2)),
                minRatio: threshold,
                fg: hex(fg),
                bg: hex(bg),
              };
            },
            { idx: t.idx, stateName: state, minN: minNormal, minL: minLarge }
          );
          if (res) findings.push(res);
        } catch {
          // Control may be offscreen or covered
        }
      }
    }
  } finally {
    // Cleanly restore focus, hover, scroll position, and remove temporary markers before screenshots!
    await page.mouse.move(0, 0).catch(() => {});
    await page
      .evaluate(({ x, y }) => {
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
        for (const el of document.querySelectorAll('[data-adw-sc]')) el.removeAttribute('data-adw-sc');
        window.scrollTo(x, y);
      }, savedScroll)
      .catch(() => {});
  }
  return findings;
}
