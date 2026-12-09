// Unambiguous client-side source line mapper and actionable 1-line fix hints.
// Matches ONLY the final compound of a CSS selector (`sel.split(/[\s>+~]+/).pop()`) so
// `#main > button.cta` never falsely reports the line of `#main`.
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

function escapeRx(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildHtmlIndex(text) {
  const lines = text.split('\n');
  return {
    findUnique(rx) {
      let hit = null;
      for (let i = 0; i < lines.length; i++) {
        if (rx.test(lines[i])) {
          if (hit !== null) return null; // ambiguous -> prefer no line over wrong line
          hit = i + 1;
        }
      }
      return hit;
    },
  };
}

function lastCompound(selector) {
  if (typeof selector !== 'string') return '';
  // Split combinators outside quotes (simple safe split on ` > `, ` + `, ` ~ `, whitespace)
  let depth = 0;
  let inQuote = null;
  let lastSplit = 0;
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (inQuote) {
      if (ch === '\\') { i++; continue; }
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { inQuote = ch; continue; }
    if (ch === '[' || ch === '(') { depth++; continue; }
    if (ch === ']' || ch === ')') { depth = Math.max(0, depth - 1); continue; }
    if (depth === 0 && /[\s>+~]/.test(ch)) lastSplit = i + 1;
  }
  return selector.slice(lastSplit).trim();
}

function matchIssueLine(index, issue) {
  const leaf = lastCompound(issue.selector);

  // 1. Exact #id match on the leaf element only
  const idMatch = leaf.match(/#([A-Za-z0-9_-]+)/);
  if (idMatch) {
    const ln = index.findUnique(new RegExp(`\\bid\\s*=\\s*["']${escapeRx(idMatch[1])}["']`));
    if (ln) return ln;
  }

  // 2. Exact attribute match on the leaf element only
  for (const attr of ['data-testid', 'data-test', 'data-wb-id', 'aria-label', 'name']) {
    const m = leaf.match(new RegExp(`\\[${attr}="([^"]+)"\\]`));
    if (m) {
      const rawVal = m[1].replace(/\\(.)/g, '$1');
      const ln = index.findUnique(new RegExp(`${attr}\\s*=\\s*["']${escapeRx(rawVal)}["']`));
      if (ln) return ln;
    }
  }

  // 3. Tag + class match on the leaf element only
  const clsMatch = leaf.match(/^([a-z][a-z0-9]*)((?:\.[A-Za-z0-9_-]+)+)$/);
  if (clsMatch) {
    const classes = clsMatch[2].slice(1).split('.');
    const ln = index.findUnique(
      new RegExp(`<${escapeRx(clsMatch[1])}\\b[^>]*class\\s*=\\s*["'][^"']*\\b${escapeRx(classes[0])}\\b`)
    );
    if (ln) return ln;
  }

  // 4. Unique visible text snippet match (length >= 4)
  if (typeof issue.text === 'string' && issue.text.trim().length >= 4) {
    const snippet = issue.text.trim().slice(0, 32);
    const ln = index.findUnique(new RegExp(`>${escapeRx(snippet)}`));
    if (ln) return ln;
  }

  return null;
}

export function fixHintFor(issue) {
  if (issue.hint) return issue.hint;
  switch (issue.type) {
    case 'low-contrast':
      return `Adjust ${issue.fg || 'text color'} on ${issue.bg || 'background'} (${issue.ratio}:1) to reach >= ${issue.minRatio || 4.5}:1 (check frame CSS or shared/tokens.css).`;
    case 'horizontal-overflow':
      return `Eliminate ${issue.overflowPx || ''}px horizontal overflow: check fixed widths, min-width:0 on flex/grid children, or long unbreakable text.`;
    case 'clipped-control':
      return `Control clipped on ${(issue.edges || []).join('/')} inside ${issue.container || 'container'} by ${issue.overflowPx || ''}px: allow wrapping or widen container.`;
    case 'viewport-clipped':
      return `Control extends ${issue.overflowPx || ''}px past viewport edge: constrain max-width:100% or stack on narrow screens.`;
    case 'self-overflow':
      return `Text overflows element on ${issue.axis || 'x'}-axis by ${issue.overflowPx || ''}px: increase size, remove overflow:hidden, or enable wrapping.`;
    case 'control-overlap':
      return `Controls ${issue.a} and ${issue.b} overlap: add gap/margin or wrap layout container.`;
    case 'broken-image':
      return `Image "${issue.src || ''}" failed to load (naturalWidth=0): verify path or asset exists.`;
    case 'zero-size-svg':
      return `Visible SVG rendered at 0x0: set explicit width/height or non-zero flex basis.`;
    case 'off-palette-color':
      return `Replace off-palette ${issue.property} (${issue.value}) with a semantic token from your tokens file.`;
    case 'unresolved-css-var':
      return `Define missing CSS custom property ${issue.token} on :root or shared/tokens.css.`;
    case 'unapproved-font':
      return `Replace unapproved font "${issue.font}" with an allowed typography token.`;
    case 'dark-mode-unchanged':
      return `Dark theme did not change root colors: add [data-theme="dark"] / .dark / prefers-color-scheme overrides.`;
    case 'invalid-mask':
      return `Fix invalid CSS selector "${issue.selector}" passed via --mask or adw.json mask.`;
    case 'visual-diff':
      return issue.reason === 'layout-diff'
        ? `Screenshot dimensions changed (${issue.baseSize?.width}x${issue.baseSize?.height} -> ${issue.currentSize?.width}x${issue.currentSize?.height}); verify layout or run --update-baseline.`
        : `Visual regression (${issue.diffPercentage}% diff); inspect ${issue.diffImage || 'diff image'} or run --update-baseline if intentional.`;
    default:
      return null;
  }
}

export async function annotateFindings(result, targets, baseDir = process.cwd()) {
  if (!result || !targets?.length) return result;
  const normBase = await realpath(baseDir).catch(() => path.resolve(baseDir));
  const targetById = new Map(targets.map((t) => [t.id, t]));
  const indexCache = new Map();

  const getIndex = async (target) => {
    if (!target || target.kind === 'url' || !target.dir) return null;
    const htmlPath = path.join(target.dir, target.entry || 'index.html');
    if (indexCache.has(htmlPath)) return indexCache.get(htmlPath);
    try {
      const text = await readFile(htmlPath, 'utf8');
      const realHtml = await realpath(htmlPath).catch(() => htmlPath);
      const rel = path.relative(normBase, realHtml).replace(/\\/g, '/');
      const entry = { rel, index: buildHtmlIndex(text) };
      indexCache.set(htmlPath, entry);
      return entry;
    } catch {
      indexCache.set(htmlPath, null);
      return null;
    }
  };

  const enrichIssueList = async (targetId, issues) => {
    if (!Array.isArray(issues) || !issues.length) return;
    const target = targetById.get(targetId);
    const htmlIdx = await getIndex(target);
    for (const issue of issues) {
      if (!issue.source && issue.domSource) {
        issue.source = issue.domSource;
      } else if (!issue.source && htmlIdx) {
        const line = matchIssueLine(htmlIdx.index, issue);
        if (line) issue.source = `${htmlIdx.rel}:${line}`;
      }
      delete issue.domSource;
      const hint = fixHintFor(issue);
      if (hint && !issue.hint) issue.hint = hint;
    }
  };

  if (Array.isArray(result.failures)) {
    for (const f of result.failures) {
      await enrichIssueList(f.target, f.issues);
    }
  }
  if (Array.isArray(result.results)) {
    for (const r of result.results) {
      await enrichIssueList(r.target, r.issues);
    }
  }
  return result;
}
