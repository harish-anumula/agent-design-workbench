// In-page DOM layout, overlap, media, SVG, and progressive inspection evaluators.
// Executed via page.evaluate(...) with zero external browser dependencies.

/**
 * Detect layout defects: document horizontal overflow, clipped/offscreen controls,
 * broken images, zero-area visible SVGs, overlapping sibling interactive controls,
 * and optional header height violations.
 */
export function evaluateDomChecks({ selector = null, maxFindings = 40, maxHeaderHeight = null } = {}) {
  const vw = window.innerWidth;
  const docEl = document.documentElement;
  const findings = [];
  let truncated = false;
  const domSourceFor = (el) => {
    const f = el.getAttribute('data-astro-source-file') || el.getAttribute('data-source-file');
    if (f) {
      const loc = el.getAttribute('data-astro-source-loc') || el.getAttribute('data-source-loc');
      return loc ? `${f}:${loc.split(':')[0]}` : f;
    }
    return el.getAttribute('data-source-loc') || null;
  };
  const push = (item, el) => {
    if (el) {
      const ds = domSourceFor(el);
      if (ds) item.domSource = ds;
    }
    if (findings.length < maxFindings) findings.push(item);
    else truncated = true;
  };
  const roundRect = (r) => ({
    x: Math.round(r.x),
    y: Math.round(r.y),
    w: Math.round(r.width),
    h: Math.round(r.height),
  });
  const isScroll = (v) => v === 'auto' || v === 'scroll';
  const isClip = (v) => v === 'hidden' || v === 'clip';

  const stableSelector = (el) => {
    for (const attr of ['data-testid', 'data-test', 'data-wb-id']) {
      const val = el.getAttribute(attr);
      if (val) return `[${attr}="${CSS.escape(val)}"]`;
    }
    if (el.id && document.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1) {
      return `#${CSS.escape(el.id)}`;
    }
    const tag = el.tagName.toLowerCase();
    for (const attr of ['name', 'aria-label']) {
      const val = el.getAttribute(attr);
      if (val && val.length <= 50) {
        const cand = `${tag}[${attr}="${CSS.escape(val)}"]`;
        if (document.querySelectorAll(cand).length === 1) return cand;
      }
    }
    const parts = [];
    for (let cur = el; cur && cur.nodeType === 1 && cur !== document.body && parts.length < 4; cur = cur.parentElement) {
      if (cur.id) {
        parts.unshift(`#${CSS.escape(cur.id)}`);
        break;
      }
      const t = cur.tagName.toLowerCase();
      const sibs = cur.parentElement
        ? [...cur.parentElement.children].filter((c) => c.tagName === cur.tagName)
        : [];
      parts.unshift(sibs.length > 1 ? `${t}:nth-of-type(${sibs.indexOf(cur) + 1})` : t);
    }
    return parts.join(' > ') || tag;
  };

  const isVisible = (el, cs, rect) => {
    if (rect.width < 1 || rect.height < 1) return false;
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    if (cs.clipPath === 'inset(50%)' || cs.clip === 'rect(0px, 0px, 0px, 0px)') return false;
    if (el.closest('[aria-hidden="true"], [hidden], [inert]')) return false;
    return true;
  };

  // 1. Document horizontal overflow
  const overflowPx = Math.max(0, Math.ceil(Math.max(docEl.scrollWidth, document.body?.scrollWidth ?? 0) - vw));
  if (overflowPx > 1) {
    push({ type: 'horizontal-overflow', selector: 'html', overflowPx });
  }

  // 2. Header height check
  let headerHeight = null;
  const headerEl = document.querySelector('header, [role="banner"]');
  if (headerEl) {
    const hr = headerEl.getBoundingClientRect();
    if (hr.height > 0) headerHeight = Math.round(hr.height);
    if (maxHeaderHeight && headerHeight > maxHeaderHeight) {
      push({ type: 'header-too-tall', selector: stableSelector(headerEl), headerHeight, maxHeaderHeight }, headerEl);
    }
  }

  const scope = selector ? document.querySelector(selector) : document.body;
  if (!scope) return { overflowPx, headerHeight, findings, truncated };

  // 3. Broken images
  for (const img of scope.querySelectorAll('img')) {
    if (truncated) break;
    const cs = getComputedStyle(img);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) {
      push({ type: 'broken-image', selector: stableSelector(img), src: img.getAttribute('src').slice(0, 160) }, img);
    }
  }

  // 4. Zero-size non-hidden SVGs (excluding closed dialogs, hidden ancestors, sr-only / defs containers)
  const hasVisibleAncestors = (el) => {
    if (typeof el.checkVisibility === 'function') {
      try {
        if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      } catch { /* fall back */ }
    }
    for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) {
      if (cur.tagName === 'DIALOG' && !cur.hasAttribute('open')) return false;
      const s = getComputedStyle(cur);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
    }
    return true;
  };
  for (const svg of scope.querySelectorAll('svg')) {
    if (truncated) break;
    if (svg.closest('defs, [aria-hidden="true"], [hidden], dialog:not([open])')) continue;
    if (!hasVisibleAncestors(svg)) continue;
    const hasShapes = svg.querySelector('path, circle, rect, line, polyline, polygon, ellipse, text, use');
    if (!hasShapes) continue;
    const r = svg.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) {
      push({ type: 'zero-size-svg', selector: stableSelector(svg), bounds: roundRect(r) }, svg);
    }
  }

  // 5. Controls, headings & key text overflow / clipping
  const controlQuery =
    'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="link"], [role="switch"], h1, h2, h3, h4, [data-adw-check]';
  const nodes = [...(scope.matches(controlQuery) ? [scope] : []), ...scope.querySelectorAll(controlQuery)];
  const interactiveRects = [];

  for (const el of nodes) {
    if (truncated) break;
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (!isVisible(el, cs, rect)) continue;

    if (el.matches('button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="switch"]')) {
      interactiveRects.push({ el, rect, sel: stableSelector(el) });
    }

    if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
      const ellipsis = cs.textOverflow === 'ellipsis' && cs.whiteSpace.includes('nowrap');
      const clamped = Number(cs.webkitLineClamp) > 0;
      if (isClip(cs.overflowX) && !ellipsis && el.clientWidth > 0 && el.scrollWidth - el.clientWidth > 2) {
        push({
          type: 'self-overflow',
          axis: 'x',
          selector: stableSelector(el),
          overflowPx: Math.ceil(el.scrollWidth - el.clientWidth),
          bounds: roundRect(rect),
        }, el);
      }
      if (isClip(cs.overflowY) && !clamped && el.clientHeight > 0 && el.scrollHeight - el.clientHeight > 2) {
        push({
          type: 'self-overflow',
          axis: 'y',
          selector: stableSelector(el),
          overflowPx: Math.ceil(el.scrollHeight - el.clientHeight),
          bounds: roundRect(rect),
        }, el);
      }
    }

    let inScrollX = false;
    let inScrollY = false;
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
      const check = (edge, px) => {
        if (px > 2) {
          edges.push(edge);
          maxOver = Math.max(maxOver, px);
        }
      };
      if (clipX) {
        check('left', ar.left - rect.left);
        check('right', rect.right - ar.right);
      }
      if (clipY) {
        check('top', ar.top - rect.top);
        check('bottom', rect.bottom - ar.bottom);
      }
      if (edges.length) {
        push({
          type: 'clipped-control',
          selector: stableSelector(el),
          container: stableSelector(anc),
          edges,
          overflowPx: Math.ceil(maxOver),
          bounds: roundRect(rect),
        }, el);
        break;
      }
    }

    if (!inScrollX && rect.right > 0 && rect.left < vw) {
      const leftOut = -rect.left;
      const rightOut = rect.right - vw;
      if (leftOut > 2 || rightOut > 2) {
        push({
          type: 'viewport-clipped',
          selector: stableSelector(el),
          edges: [leftOut > 2 && 'left', rightOut > 2 && 'right'].filter(Boolean),
          overflowPx: Math.ceil(Math.max(leftOut, rightOut)),
          bounds: roundRect(rect),
        }, el);
      }
    }
  }

  // 6. Sibling interactive control overlap detection (skipping ancestor/descendant pairs and
  // intentional positioned overlays like stretched card links + corner action buttons)
  const capInteractive = interactiveRects.slice(0, 120);
  for (let i = 0; i < capInteractive.length && !truncated; i++) {
    const a = capInteractive[i];
    const aPos = getComputedStyle(a.el).position;
    for (let j = i + 1; j < capInteractive.length && !truncated; j++) {
      const b = capInteractive[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (a.el.parentElement !== b.el.parentElement) continue;
      const bPos = getComputedStyle(b.el).position;
      // Skip intentional absolute/fixed overlays (e.g., pin/close icon positioned on top of a card link)
      if (aPos === 'absolute' || aPos === 'fixed' || bPos === 'absolute' || bPos === 'fixed') continue;
      const ox = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const oy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (ox > 4 && oy > 4) {
        const areaA = a.rect.width * a.rect.height;
        const areaB = b.rect.width * b.rect.height;
        const minArea = Math.min(areaA, areaB);
        if (minArea > 0 && (ox * oy) / minArea > 0.15) {
          push({
            type: 'control-overlap',
            a: a.sel,
            b: b.sel,
            overlapPx: { w: Math.round(ox), h: Math.round(oy) },
          }, a.el);
        }
      }
    }
  }

  return { overflowPx, headerHeight, findings, truncated };
}

/**
 * Progressive Paper-style DOM inspection ladder:
 *   mode = 'summary' | 'tree' | 'node' | 'styles'
 */
export function evaluateInspect({ mode = 'summary', selector = null, depth = 3, maxNodes = 80 } = {}) {
  const roundRect = (r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
  const rootEl = selector ? document.querySelector(selector) : document.body;
  if (!rootEl) return { error: `Selector not found: ${selector}` };

  if (mode === 'summary') {
    const de = document.documentElement;
    const cs = getComputedStyle(document.body || de);
    const fonts = [];
    try {
      for (const f of document.fonts || []) {
        if (f.status === 'loaded' && !fonts.includes(f.family)) fonts.push(f.family);
      }
    } catch { /* ignore */ }
    return {
      title: document.title,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      scroll: { w: de.scrollWidth, h: de.scrollHeight },
      theme: {
        dataTheme: de.getAttribute('data-theme'),
        hasDarkClass: de.classList.contains('dark') || document.body?.classList.contains('dark') || false,
        colorScheme: cs.colorScheme,
        bg: cs.backgroundColor,
        fg: cs.color,
      },
      fonts: fonts.slice(0, 12),
      counts: {
        elements: document.querySelectorAll('*').length,
        buttons: document.querySelectorAll('button, [role="button"]').length,
        links: document.querySelectorAll('a[href]').length,
        inputs: document.querySelectorAll('input, select, textarea').length,
        images: document.querySelectorAll('img').length,
        svgs: document.querySelectorAll('svg').length,
      },
    };
  }

  if (mode === 'tree') {
    let count = 0;
    const walk = (el, d) => {
      if (count >= maxNodes || d > depth) return null;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return null;
      count++;
      const r = el.getBoundingClientRect();
      const label = el.id
        ? `${el.tagName.toLowerCase()}#${el.id}`
        : el.classList.length
          ? `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join('.')}`
          : el.tagName.toLowerCase();
      const node = { el: label, box: roundRect(r) };
      const text = [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.nodeValue.trim())
        .join(' ')
        .trim();
      if (text) node.text = text.slice(0, 60);
      if (d < depth) {
        const kids = [];
        for (const c of el.children) {
          const k = walk(c, d + 1);
          if (k) kids.push(k);
        }
        if (kids.length) node.children = kids;
      }
      return node;
    };
    return { tree: walk(rootEl, 0), nodeCount: count, truncated: count >= maxNodes };
  }

  const cs = getComputedStyle(rootEl);
  const r = rootEl.getBoundingClientRect();
  if (mode === 'node') {
    const attrs = {};
    for (const a of rootEl.attributes) attrs[a.name] = a.value.slice(0, 120);
    return {
      tag: rootEl.tagName.toLowerCase(),
      attrs,
      box: roundRect(r),
      text: (rootEl.innerText || '').trim().slice(0, 200),
      childCount: rootEl.children.length,
    };
  }

  // mode === 'styles'
  const props = [
    'display', 'position', 'flexDirection', 'justifyContent', 'alignItems', 'gap',
    'width', 'height', 'padding', 'margin', 'border', 'borderRadius',
    'color', 'backgroundColor', 'backgroundImage', 'opacity', 'boxShadow',
    'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing',
    'overflowX', 'overflowY', 'zIndex',
  ];
  const styles = {};
  for (const p of props) styles[p] = cs[p];
  return { tag: rootEl.tagName.toLowerCase(), box: roundRect(r), styles };
}
