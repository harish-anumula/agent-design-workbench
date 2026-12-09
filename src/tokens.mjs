// W3C DTCG (v2025.10) + CSS custom-property token loader and runtime computed-style auditor.
// Supports DTCG 2025.10 color objects ({ colorSpace, components, hex }), alias references ({a.b}),
// oklch()/hsl()/rgb()/named CSS colors (normalized in-page via Canvas), and fails explicitly
// if a token file parses to zero usable colors instead of silently passing.
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';

async function fileExists(p) {
  try {
    return (await lstat(p)).isFile();
  } catch {
    return false;
  }
}

function dtcgColorToCss(val) {
  if (typeof val === 'string') return val.trim();
  if (val && typeof val === 'object') {
    if (typeof val.hex === 'string' && val.hex.trim()) return val.hex.trim();
    if (typeof val.colorSpace === 'string' && Array.isArray(val.components)) {
      const cs = val.colorSpace.toLowerCase();
      const comps = val.components.map((c) => (c === 'none' ? 'none' : Number(c)));
      const alpha = val.alpha !== undefined ? ` / ${val.alpha}` : '';
      if (cs === 'srgb') {
        // DTCG sRGB components are 0..1
        const r = Math.round((comps[0] || 0) * 255);
        const g = Math.round((comps[1] || 0) * 255);
        const b = Math.round((comps[2] || 0) * 255);
        return alpha ? `rgb(${r} ${g} ${b}${alpha})` : `rgb(${r}, ${g}, ${b})`;
      }
      if (cs === 'oklch' || cs === 'oklab' || cs === 'lab' || cs === 'lch') {
        return `${cs}(${comps.join(' ')}${alpha})`;
      }
      if (cs === 'hsl') {
        return `hsl(${comps[0]} ${comps[1]}% ${comps[2]}%${alpha})`;
      }
      return `color(${cs} ${comps.join(' ')}${alpha})`;
    }
  }
  return null;
}

function collectDtcgRaw(obj, prefix = [], inheritedType = null, flat = new Map()) {
  if (!obj || typeof obj !== 'object') return flat;
  const groupType = typeof obj.$type === 'string' ? obj.$type : inheritedType;
  if ('$value' in obj) {
    flat.set(prefix.join('.'), {
      value: obj.$value,
      type: typeof obj.$type === 'string' ? obj.$type : groupType,
    });
    return flat;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('$')) continue;
    if (v && typeof v === 'object') collectDtcgRaw(v, [...prefix, k], groupType, flat);
  }
  return flat;
}

function resolveDtcgAliases(flat) {
  const resolveVal = (entry, seen = new Set()) => {
    const v = entry?.value;
    if (typeof v === 'string') {
      const m = v.trim().match(/^\{([A-Za-z0-9._-]+)\}$/);
      if (m) {
        const refKey = m[1];
        if (seen.has(refKey) || !flat.has(refKey)) return entry;
        seen.add(refKey);
        const target = resolveVal(flat.get(refKey), seen);
        return { value: target.value, type: entry.type || target.type };
      }
    }
    return entry;
  };

  const colors = [];
  const fonts = [];
  for (const [key, rawEntry] of flat.entries()) {
    const entry = resolveVal(rawEntry);
    const val = entry.value;
    const type = entry.type;
    if (
      type === 'color' ||
      (val && typeof val === 'object' && ('colorSpace' in val || 'hex' in val)) ||
      (typeof val === 'string' && /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\()/i.test(val.trim()))
    ) {
      const css = dtcgColorToCss(val);
      if (css) colors.push({ token: key, css });
    } else if (type === 'fontFamily') {
      const list = Array.isArray(val) ? val : String(val).split(',');
      for (const f of list) {
        const clean = f.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
        if (clean) fonts.push({ token: key, family: clean });
      }
    }
  }
  return { colors, fonts };
}

function parseCssTokens(cssText) {
  const colors = [];
  const fonts = [];
  const vars = new Set();
  const varValues = new Map();
  const rx = /(--[A-Za-z0-9_-]+)\s*:\s*([^;{}]+);/g;
  let m;
  while ((m = rx.exec(cssText))) {
    const name = m[1];
    const val = m[2].trim();
    vars.add(name);
    varValues.set(name, val);
    const looksColor =
      /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|oklch|oklab|lab|lch|color|color-mix)\()/i.test(val) ||
      (/color|bg|fg|ink|surface|border|accent|text|muted|paper|brand/i.test(name) && /^[a-z]+$/i.test(val));
    if (looksColor) {
      colors.push({ token: name, css: val });
    } else if (/font/i.test(name) && !/^\d/.test(val)) {
      for (const part of val.split(',')) {
        const clean = part.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
        if (clean && !clean.startsWith('var(')) fonts.push({ token: name, family: clean });
      }
    }
  }
  // Resolve simple var(--alias) inside CSS tokens
  for (const [name, val] of varValues.entries()) {
    const alias = val.match(/^var\(\s*(--[A-Za-z0-9_-]+)\s*\)$/);
    if (alias && varValues.has(alias[1])) {
      const resolved = varValues.get(alias[1]);
      if (/^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\()/i.test(resolved)) {
        colors.push({ token: name, css: resolved });
      }
    }
  }
  return { colors, fonts, vars: [...vars] };
}

/**
 * Load allowed palette + font tokens from a W3C DTCG JSON file or CSS custom-property file.
 */
export async function loadTokenSpec(tokenPath, docRoot = null) {
  let candidate = tokenPath;
  if (!candidate && docRoot) {
    for (const rel of ['tokens.json', 'shared/tokens.json', 'shared/tokens.css', 'tokens.css']) {
      const p = path.join(docRoot, rel);
      if (await fileExists(p)) {
        candidate = p;
        break;
      }
    }
  }
  if (!candidate) {
    throw Object.assign(
      new Error('No token file found (checked tokens.json, shared/tokens.json, shared/tokens.css). Pass --tokens <file>.'),
      { code: 'NOT_FOUND' }
    );
  }
  const abs = path.isAbsolute(candidate) ? candidate : path.resolve(docRoot || process.cwd(), candidate);
  if (!(await fileExists(abs))) {
    throw Object.assign(new Error(`Token file not found: ${abs}`), { code: 'NOT_FOUND' });
  }
  const text = await readFile(abs, 'utf8');
  if (abs.endsWith('.json')) {
    const parsed = JSON.parse(text);
    const flat = collectDtcgRaw(parsed);
    const { colors, fonts } = resolveDtcgAliases(flat);
    if (colors.length === 0 && fonts.length === 0) {
      throw Object.assign(new Error(`Token file parsed to 0 colors and 0 fonts: ${abs}`), { code: 'INVALID_TOKENS' });
    }
    return { source: abs, format: 'dtcg', colors, fonts, vars: [] };
  }
  const parsed = parseCssTokens(text);
  if (parsed.colors.length === 0 && parsed.fonts.length === 0 && parsed.vars.length === 0) {
    throw Object.assign(new Error(`CSS token file parsed to 0 custom properties: ${abs}`), { code: 'INVALID_TOKENS' });
  }
  return { source: abs, format: 'css', colors: parsed.colors, fonts: parsed.fonts, vars: parsed.vars };
}

/**
 * In-page runtime token compliance check.
 * Normalizes token CSS strings (hex, rgb, hsl, oklch, named colors, color()) using the browser's
 * own Canvas engine so modern CSS color spaces match computed styles cleanly.
 */
export function evaluateTokenAudit({ allowedColors = [], allowedFonts = [], tolerance = 4, maxFindings = 30 } = {}) {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const toRgb = (str) => {
    if (!str || str === 'transparent' || str === 'none') return null;
    // Detect invalid colors by probing with two sentinels (#010203 vs #fefdfc)
    cv.clearRect(0, 0, 1, 1);
    cv.fillStyle = '#010203';
    cv.fillStyle = str;
    cv.fillRect(0, 0, 1, 1);
    const d1 = cv.getImageData(0, 0, 1, 1).data;
    cv.clearRect(0, 0, 1, 1);
    cv.fillStyle = '#fefdfc';
    cv.fillStyle = str;
    cv.fillRect(0, 0, 1, 1);
    const d2 = cv.getImageData(0, 0, 1, 1).data;
    if (d1[0] !== d2[0] || d1[1] !== d2[1] || d1[2] !== d2[2]) return null; // unparseable color string
    if (d1[3] === 0) return null;
    return [d1[0], d1[1], d1[2], d1[3]];
  };
  const toHex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

  const palette = [];
  for (const c of allowedColors) {
    const rgb = c.rgb || toRgb(c.css);
    if (rgb) palette.push({ token: c.token, rgb });
  }

  const findings = [];
  if (allowedColors.length > 0 && palette.length === 0) {
    findings.push({
      type: 'empty-token-palette',
      message: `None of the ${allowedColors.length} token colors could be parsed by the browser.`,
    });
  }

  // Track CSS custom properties (skip var(--x, fallback) with explicit fallbacks + check inline styles too)
  const definedVars = new Set();
  const referencedVarsNoFallback = new Set();

  for (const sheet of document.styleSheets) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    if (!rules) continue;
    const walkRules = (list) => {
      for (const r of list) {
        if (r.cssRules) walkRules(r.cssRules);
        if (!r.style) continue;
        const txt = r.cssText || '';
        for (const m of txt.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)\s*(,)?/g)) {
          if (!m[2]) referencedVarsNoFallback.add(m[1]);
        }
        for (let i = 0; i < r.style.length; i++) {
          const prop = r.style[i];
          if (prop.startsWith('--')) definedVars.add(prop);
        }
      }
    };
    walkRules(rules);
  }
  // Also collect inline custom property definitions (style="--foo: ...")
  for (const el of document.querySelectorAll('[style*="--"]')) {
    const s = el.getAttribute('style') || '';
    for (const m of s.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)) definedVars.add(m[1]);
  }

  const rootStyle = getComputedStyle(document.documentElement);
  const unresolvedVars = [];
  for (const v of referencedVarsNoFallback) {
    if (!definedVars.has(v)) {
      const val = rootStyle.getPropertyValue(v).trim();
      if (!val) unresolvedVars.push(v);
    }
  }
  for (const v of unresolvedVars.slice(0, 10)) {
    findings.push({ type: 'unresolved-css-var', token: v });
  }

  const isAllowedColor = (rgb) => {
    if (!palette.length) return true;
    if (rgb[3] < 30) return true;
    for (const c of palette) {
      if (
        Math.abs(c.rgb[0] - rgb[0]) <= tolerance &&
        Math.abs(c.rgb[1] - rgb[1]) <= tolerance &&
        Math.abs(c.rgb[2] - rgb[2]) <= tolerance
      ) {
        return true;
      }
    }
    return false;
  };

  const allowedFontSet = new Set(allowedFonts.map((f) => f.family.toLowerCase()));
  const genericFonts = new Set([
    'system-ui', '-apple-system', 'sans-serif', 'serif', 'monospace',
    'ui-sans-serif', 'ui-serif', 'ui-monospace', 'inherit',
  ]);

  const seenColor = new Set();
  const seenFont = new Set();
  const stableSel = (el) => {
    if (el.id) return `#${el.id}`;
    const cls = [...el.classList].slice(0, 2).join('.');
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '');
  };

  const allEls = [...document.querySelectorAll('body, body *')];
  const maxEls = 500;
  const truncated = allEls.length > maxEls;
  const els = allEls.slice(0, maxEls);

  for (const el of els) {
    if (findings.length >= maxFindings) break;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;

    if (palette.length) {
      for (const prop of ['color', 'backgroundColor']) {
        const rgb = toRgb(cs[prop]);
        if (!rgb || rgb[3] < 245) continue;
        if (!isAllowedColor(rgb)) {
          const hex = toHex(rgb);
          const key = `${prop}:${hex}`;
          if (!seenColor.has(key)) {
            seenColor.add(key);
            findings.push({ type: 'off-palette-color', property: prop, value: hex, selector: stableSel(el) });
          }
        }
      }
    }

    if (allowedFontSet.size > 0) {
      const primary = (cs.fontFamily || '').split(',')[0]?.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
      if (primary && !genericFonts.has(primary) && !allowedFontSet.has(primary) && !seenFont.has(primary)) {
        seenFont.add(primary);
        findings.push({ type: 'unapproved-font', font: primary, selector: stableSel(el) });
      }
    }
  }

  return {
    findings,
    checkedElements: els.length,
    paletteSize: palette.length,
    unresolvedVarCount: unresolvedVars.length,
    truncated: truncated || findings.length >= maxFindings,
  };
}
