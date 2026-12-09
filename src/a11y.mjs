// CSP-safe offline axe-core accessibility pass for adw (--a11y).
// Evaluates local axe.min.js directly as a string expression via CDP (page.evaluate(src)),
// which runs outside page CSP without needing `bypassCSP` or `eval`.
// Runs WCAG 2.0/2.1/2.2 A+AA rules, skips redundant color-contrast when adw's contrast engine is on,
// and groups violations by rule (count + up to 3 selectors).
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let cachedAxeSource = null;

async function getAxeSource() {
  if (cachedAxeSource) return cachedAxeSource;
  const axePath = require.resolve('axe-core/axe.min.js');
  cachedAxeSource = await readFile(axePath, 'utf8');
  return cachedAxeSource;
}

const DEFAULT_IMPACTS = new Set(['critical', 'serious']);

export async function runA11yAudit(page, options = {}) {
  const {
    selector = null,
    skipContrast = true,
    includeAllImpacts = false,
    maxRules = 12,
  } = options;

  const axeSrc = await getAxeSource();
  const hasAxe = await page.evaluate(() => Boolean(window.axe));
  if (!hasAxe) {
    // Evaluate source string directly over CDP (no page `eval`, never blocked by strict CSP)
    await page.evaluate(axeSrc);
  }

  // Resolve Playwright-compatible scope selector safely via locator -> ElementHandle (handles text=/role= too)
  let scopeHandle = null;
  if (selector) {
    try {
      scopeHandle = await page.locator(selector).first().elementHandle({ timeout: 2000 });
    } catch {
      return { findings: [], truncated: false };
    }
    if (!scopeHandle) return { findings: [], truncated: false };
  }

  let raw;
  try {
    raw = await page.evaluate(
      async ({ el, disableContrast }) => {
        if (!window.axe) return { error: 'axe-core failed to initialize' };
        const context = el || document;
        const res = await window.axe.run(context, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
          rules: disableContrast ? { 'color-contrast': { enabled: false } } : {},
          resultTypes: ['violations'],
        });
        return {
          violations: (res.violations || []).map((v) => ({
            id: v.id,
            impact: v.impact || 'moderate',
            help: v.help,
            count: (v.nodes || []).length,
            selectors: (v.nodes || [])
              .slice(0, 3)
              .map((n) => (Array.isArray(n.target) ? n.target.join(' ') : String(n.target || '')))
              .filter(Boolean),
          })),
        };
      },
      { el: scopeHandle, disableContrast: skipContrast }
    );
  } finally {
    await scopeHandle?.dispose().catch(() => {});
  }

  if (raw.error) {
    return { findings: [{ type: 'a11y-error', message: raw.error }], truncated: false };
  }

  const filtered = (raw.violations || []).filter((v) => includeAllImpacts || DEFAULT_IMPACTS.has(v.impact));
  const truncated = filtered.length > maxRules;
  const findings = filtered.slice(0, maxRules).map((v) => ({
    type: 'a11y',
    rule: v.id,
    impact: v.impact,
    count: v.count,
    selector: v.selectors[0] || 'document',
    ...(v.selectors.length > 1 ? { selectors: v.selectors } : {}),
    message: v.help,
    hint: `Fix WCAG ${v.id} (${v.count} node${v.count === 1 ? '' : 's'}): ${v.help}`,
  }));

  return { findings, truncated };
}
