// Forgiving CLI argument parser for adw v1.0:
// Supports positional args, --flag value, --flag=value, bare booleans,
// optional-file flags (--tokens [file.json|file.css]), kebab-case <-> camelCase,
// --no-flag negation, and "did you mean" hints.

export function toCamel(str) {
  return str.replace(/-([a-z0-9])/gi, (_, c) => c.toUpperCase());
}

export function toKebab(str) {
  return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[m][n];
}

export function suggestClosest(input, candidates) {
  let best = null;
  let bestDist = 4;
  for (const cand of candidates) {
    const d = levenshtein(input.toLowerCase(), cand.toLowerCase());
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

/**
 * Parse argv according to spec:
 * spec = {
 *   flagName: { type: 'string'|'boolean'|'number'|'list'|'json'|'optional-file', exts?: ['.json','.css'], alias?: ['short'], default?: any }
 * }
 */
export function parseArgs(argv, spec = {}) {
  const canonical = new Map();
  const allFlagNames = [];
  for (const [name, def] of Object.entries(spec)) {
    const camel = toCamel(name);
    const kebab = toKebab(camel);
    canonical.set(camel, { key: camel, def });
    canonical.set(kebab, { key: camel, def });
    allFlagNames.push('--' + kebab);
    for (const a of def.alias || []) {
      canonical.set(a, { key: camel, def });
      canonical.set(toCamel(a), { key: camel, def });
      canonical.set(toKebab(a), { key: camel, def });
    }
  }

  const flags = {};
  for (const [name, def] of Object.entries(spec)) {
    if (def.default !== undefined) flags[toCamel(name)] = def.default;
  }
  const positionals = [];

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (!tok.startsWith('-') || tok === '-') {
      positionals.push(tok);
      continue;
    }

    let rawKey;
    let inlineVal;
    let isShort = false;

    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        rawKey = tok.slice(2, eq);
        inlineVal = tok.slice(eq + 1);
      } else {
        rawKey = tok.slice(2);
      }
    } else {
      isShort = true;
      rawKey = tok.slice(1);
    }

    let negated = false;
    let entry = canonical.get(rawKey) || canonical.get(toCamel(rawKey));
    if (!entry && rawKey.startsWith('no-') && inlineVal === undefined) {
      const base = rawKey.slice(3);
      const baseEntry = canonical.get(base) || canonical.get(toCamel(base));
      if (baseEntry?.def.type === 'boolean' || baseEntry?.def.type === 'optional-file') {
        entry = baseEntry;
        negated = true;
      }
    }

    if (!entry) {
      const hint = suggestClosest('--' + rawKey, allFlagNames);
      const msg = hint
        ? `Unknown flag "${tok}". Did you mean "${hint}"?`
        : `Unknown flag "${tok}". Valid flags: ${allFlagNames.join(', ')}`;
      throw Object.assign(new Error(msg), { code: 'INVALID_FLAG' });
    }

    const { key, def } = entry;
    if (def.type === 'boolean') {
      if (negated) {
        flags[key] = false;
      } else if (inlineVal !== undefined) {
        flags[key] = inlineVal !== 'false' && inlineVal !== '0';
      } else if (argv[i + 1] === 'true' || argv[i + 1] === 'false') {
        flags[key] = argv[++i] === 'true';
      } else {
        flags[key] = true;
      }
      continue;
    }

    if (def.type === 'optional-file') {
      if (negated) {
        flags[key] = false;
      } else if (inlineVal !== undefined) {
        flags[key] = inlineVal === 'false' || inlineVal === '0' ? false : inlineVal === 'true' ? true : inlineVal;
      } else {
        const next = argv[i + 1];
        const exts = def.exts || ['.json', '.css'];
        const looksLikeFile =
          next &&
          !next.startsWith('-') &&
          (exts.some((ext) => next.toLowerCase().endsWith(ext)) || next.includes('/') || next.includes('\\'));
        if (looksLikeFile) {
          flags[key] = argv[++i];
        } else {
          flags[key] = true;
        }
      }
      continue;
    }

    let val = inlineVal;
    if (val === undefined) {
      if (i + 1 >= argv.length) {
        throw Object.assign(new Error(`Flag "${isShort ? '-' : '--'}${rawKey}" requires a value`), { code: 'INVALID_FLAG' });
      }
      val = argv[++i];
    }

    if (def.type === 'number') {
      const n = Number(val);
      if (!Number.isFinite(n)) {
        throw Object.assign(new Error(`Flag "--${toKebab(key)}" expects a number, got "${val}"`), { code: 'INVALID_FLAG' });
      }
      flags[key] = n;
    } else if (def.type === 'list') {
      const items = val.split(',').map((s) => s.trim()).filter(Boolean);
      flags[key] = Array.isArray(flags[key]) ? [...flags[key], ...items] : items;
    } else if (def.type === 'json') {
      try {
        flags[key] = JSON.parse(val);
      } catch (e) {
        throw Object.assign(new Error(`Flag "--${toKebab(key)}" expects valid JSON: ${e.message}`), { code: 'INVALID_FLAG' });
      }
    } else {
      flags[key] = val;
    }
  }

  return { flags, positionals };
}
