#!/usr/bin/env node
// adw v1.1 — Agent-First Visual Design & QA Engine CLI.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs, suggestClosest } from '../src/cli-args.mjs';
import {
  createFrame,
  deleteFrame,
  initWorkspace,
  listWorkspace,
  resolveDocRoot,
  resolveTargets,
} from '../src/store.mjs';
import { daemonStart, daemonStatus, daemonStop, executeCheck, executeInspect } from '../src/daemon.mjs';
import { diffImages } from '../src/diff.mjs';
import { buildPack } from '../src/pack.mjs';
import { startStaticServer } from '../src/static-server.mjs';
import { startMcpServer } from '../src/mcp.mjs';
import { resolveChangedTargets } from '../src/git-changed.mjs';
import { prepareAppTarget } from '../src/app-runner.mjs';
import { annotateFindings } from '../src/source-map.mjs';

const COMMANDS = ['init', 'ls', 'new', 'rm', 'check', 'shot', 'diff', 'tokens', 'pack', 'inspect', 'daemon', 'serve', 'mcp', 'help'];

function printHelp() {
  console.log(`adw v1.1 — Agent-First Visual Engine (working-tree frames + live apps + parallel QA + contact sheets + odiff + axe + tokens)

Usage:
  adw init [dir] [--title NAME] [--dark-mode auto|media|attr:data-theme=dark|class:dark]
  adw ls [--doc DIR] [--page PAGE] [--json]
  adw new <id> [--doc DIR] [--title NAME] [--page PAGE] [--force] [--overwrite-html]
  adw rm <id> [--doc DIR]
  adw check [targets...|app] [--doc DIR] [--changed] [--base REF] [--viewports desktop,phone] [--themes light,dark]
            [--dark-mode auto|media|attr:data-theme=dark|class:dark] [--strict-dark] [--rtl]
            [--webkit] [--engines chromium,webkit] [--states] [--a11y] [--a11y-all] [--tokens [FILE]]
            [--diff] [--update-baseline] [--mask CSS] [--freeze] [--freeze-time ISO] [--threshold 0.1] [--max-diff-pct 0.1]
            [--reuse] [--routes /a,/b] [--selector CSS] [--full-page] [--scroll-warm] [--wait-for CSS] [--settle MS]
            [--steps JSON|FILE] [--output-dir DIR] [--concurrency 4] [--verbose] [--no-contrast] [--no-daemon] [--allow-external]
  adw shot [targets...|app] [--doc DIR] [--changed] [--base REF] [--format png|jpeg] [--keep-raw] [--out FILE]
            [--viewports desktop,phone] [--themes light,dark] [--webkit] [--full-page] [--reuse] [--routes /a,/b]
  adw diff <base.png> <current.png> [--out DIFF.png] [--threshold 0.1] [--max-diff-pct 0.1]
  adw tokens [targets...] [--doc DIR] [--tokens FILE] [--themes light,dark]
  adw pack [targets...|app] [--doc DIR] [--changed] [--base REF] [--title NAME] [--output-dir DIR] [--viewports desktop,phone] [--no-full-page] [--open]
  adw inspect <target> [--mode summary|tree|node|styles] [--selector CSS] [--viewport desktop] [--theme light]
  adw daemon [status|start|stop]
  adw serve [--doc DIR] [--port 0]
  adw mcp [--doc DIR]

Targets can be frame IDs, "all" (default), "app" (from adw.json), local .html files/folders, or live http://127.0.0.1:... URLs.`);
}

function out(obj, pretty = false) {
  console.log(pretty ? JSON.stringify(obj, null, 2) : JSON.stringify(obj));
}

async function loadSteps(raw) {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : parsed.steps || [];
  }
  const text = await readFile(path.resolve(trimmed), 'utf8');
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : parsed.steps || [];
}

/**
 * Shared target & app/changed resolver for check, shot, tokens, and pack.
 * Returns { targets, doc, appHandle, skipped?, warnings: [] }.
 */
async function resolveRunTargets(positionals, flags) {
  const warnings = [];
  const wantsApp = positionals.length === 1 && positionals[0] === 'app';

  if (wantsApp) {
    const { root } = await resolveDocRoot(flags.doc);
    const doc = await listWorkspace(root);
    if (flags.changed) {
      const ch = await resolveChangedTargets(doc, { base: flags.base, isApp: true });
      if (ch.warning) warnings.push({ type: 'git-changed', message: ch.warning });
      if (ch.mode === 'none') {
        return { targets: [], doc, appHandle: null, skipped: 'no-changes', warnings };
      }
    }
    const appHandle = await prepareAppTarget(doc, {
      reuse: flags.reuse,
      routes: flags.routes,
      allowExternal: flags.allowExternal,
    });
    return { targets: appHandle.targets, doc, appHandle, warnings };
  }

  if (flags.changed) {
    if (positionals.length > 0) {
      throw Object.assign(
        new Error('Do not combine explicit frame targets with --changed (use `adw check --changed` or `adw check app --changed`).'),
        { code: 'INVALID' }
      );
    }
    const { root } = await resolveDocRoot(flags.doc);
    const doc = await listWorkspace(root, { page: flags.page });
    const ch = await resolveChangedTargets(doc, { base: flags.base, isApp: false });
    if (ch.warning) warnings.push({ type: 'git-changed', message: ch.warning });
    if (ch.mode === 'none') {
      return { targets: [], doc, appHandle: null, skipped: 'no-changes', warnings };
    }
    const ids = ch.mode === 'frames' ? ch.frameIds : [];
    const { targets } = await resolveTargets(ids, { doc: root, page: flags.page });
    return { targets, doc, appHandle: null, warnings };
  }

  const { targets, doc } = await resolveTargets(positionals, { doc: flags.doc, page: flags.page });
  return { targets, doc, appHandle: null, warnings };
}

async function main() {
  const [cmdRaw, ...rest] = process.argv.slice(2);
  if (!cmdRaw || ['-h', '--help', 'help'].includes(cmdRaw)) {
    printHelp();
    return;
  }

  const aliasMap = { list: 'ls', create: 'new', delete: 'rm', remove: 'rm', audit: 'check', capture: 'shot', gallery: 'pack' };
  const cmd = aliasMap[cmdRaw] || cmdRaw;

  if (!COMMANDS.includes(cmd)) {
    const hint = suggestClosest(cmdRaw, COMMANDS);
    throw Object.assign(
      new Error(`Unknown command "${cmdRaw}".${hint ? ` Did you mean "${hint}"?` : ` Valid commands: ${COMMANDS.join(', ')}`}`),
      { code: 'INVALID_COMMAND' }
    );
  }

  if (rest.includes('--help') || rest.includes('-h')) {
    printHelp();
    return;
  }

  if (cmd === 'init') {
    const { flags, positionals } = parseArgs(rest, {
      title: { type: 'string' },
      darkMode: { type: 'string' },
      force: { type: 'boolean', default: false },
      pretty: { type: 'boolean', default: false },
    });
    const dir = positionals[0] || process.cwd();
    out(await initWorkspace(dir, flags), flags.pretty);
    return;
  }

  if (cmd === 'ls') {
    const { flags } = parseArgs(rest, {
      doc: { type: 'string' },
      page: { type: 'string' },
      json: { type: 'boolean', default: false },
      pretty: { type: 'boolean', default: false },
    });
    const { root } = await resolveDocRoot(flags.doc);
    const ws = await listWorkspace(root, { page: flags.page });
    if (flags.json || flags.pretty) {
      out(
        {
          root: ws.root,
          title: ws.title,
          darkMode: ws.config.darkMode,
          pages: ws.pages,
          frames: ws.frames.map((f) => ({ id: f.id, title: f.title, page: f.page, entry: f.entry })),
          ...(ws.config.app ? { app: { url: ws.config.app.url, routes: ws.config.app.routes || ['/'] } } : {}),
          errors: ws.errors,
        },
        flags.pretty
      );
      return;
    }
    console.log(`${ws.title} (${ws.root}) — ${ws.frames.length} frames, darkMode=${ws.config.darkMode}`);
    for (const f of ws.frames) {
      console.log(`  ${f.id.padEnd(28)} [${f.page}]  ${f.title}`);
    }
    if (ws.config.app) {
      console.log(`  app                          [live]  ${ws.config.app.url} (${(ws.config.app.routes || ['/']).join(', ')})`);
    }
    if (ws.errors.length) {
      console.log(`Errors (${ws.errors.length}):`);
      for (const e of ws.errors) console.log(`  ! ${e.frame || e.scope}: ${e.error}`);
    }
    return;
  }

  if (cmd === 'new') {
    const { flags, positionals } = parseArgs(rest, {
      doc: { type: 'string' },
      title: { type: 'string' },
      page: { type: 'string' },
      width: { type: 'number' },
      height: { type: 'number' },
      notes: { type: 'string' },
      force: { type: 'boolean', default: false },
      overwriteHtml: { type: 'boolean', default: false },
      pretty: { type: 'boolean', default: false },
    });
    const id = positionals[0];
    if (!id) throw Object.assign(new Error('Usage: adw new <id> [--title ...] [--page ...]'), { code: 'INVALID' });
    const { root } = await resolveDocRoot(flags.doc);
    out(await createFrame(root, id, flags), flags.pretty);
    return;
  }

  if (cmd === 'rm') {
    const { flags, positionals } = parseArgs(rest, {
      doc: { type: 'string' },
      pretty: { type: 'boolean', default: false },
    });
    const id = positionals[0];
    if (!id) throw Object.assign(new Error('Usage: adw rm <id> [--doc DIR]'), { code: 'INVALID' });
    const { root } = await resolveDocRoot(flags.doc);
    out(await deleteFrame(root, id), flags.pretty);
    return;
  }

  if (cmd === 'daemon') {
    const sub = rest[0] || 'status';
    const pretty = rest.includes('--pretty');
    if (sub === 'status') out(await daemonStatus(), pretty);
    else if (sub === 'start') out(await daemonStart(), pretty);
    else if (sub === 'stop') out(await daemonStop(), pretty);
    else throw Object.assign(new Error('Usage: adw daemon [status|start|stop]'), { code: 'INVALID' });
    return;
  }

  if (cmd === 'diff') {
    const { flags, positionals } = parseArgs(rest, {
      out: { type: 'string', alias: ['diffOut', 'o'] },
      threshold: { type: 'number', default: 0.1 },
      maxDiffPct: { type: 'number', default: 0.1 },
      pretty: { type: 'boolean', default: false },
    });
    if (positionals.length < 2) {
      throw Object.assign(new Error('Usage: adw diff <base.png> <current.png> [--out diff.png]'), { code: 'INVALID' });
    }
    const res = await diffImages(positionals[0], positionals[1], {
      diffOut: flags.out,
      threshold: flags.threshold,
      maxDiffPct: flags.maxDiffPct,
    });
    out(res, flags.pretty);
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'check' || cmd === 'shot' || cmd === 'tokens') {
    const isShot = cmd === 'shot';
    const { flags, positionals } = parseArgs(rest, {
      doc: { type: 'string' },
      page: { type: 'string' },
      changed: { type: 'boolean', default: false },
      base: { type: 'string' },
      reuse: { type: 'boolean', default: false },
      routes: { type: 'list' },
      viewports: { type: 'list', alias: ['vp'] },
      themes: { type: 'list' },
      darkMode: { type: 'string' },
      strictDark: { type: 'boolean', default: false },
      webkit: { type: 'boolean', default: false },
      engines: { type: 'list' },
      concurrency: { type: 'number', default: 4 },
      selector: { type: 'string' },
      fullPage: { type: 'boolean', default: false },
      scrollWarm: { type: 'boolean', default: false },
      waitFor: { type: 'string' },
      settle: { type: 'number', alias: ['settleMs'], default: 0 },
      rtl: { type: 'boolean', default: false },
      contrast: { type: 'boolean', default: cmd !== 'tokens' },
      states: { type: 'boolean', default: false },
      a11y: { type: 'boolean', default: false },
      a11yAll: { type: 'boolean', default: false },
      tokens: { type: 'optional-file', exts: ['.json', '.css'], default: cmd === 'tokens' },
      diff: { type: 'boolean', default: false },
      updateBaseline: { type: 'boolean', default: false },
      mask: { type: 'list' },
      freeze: { type: 'boolean', default: false },
      freezeTime: { type: 'string' },
      threshold: { type: 'number' },
      maxDiffPct: { type: 'number' },
      maxHeaderHeight: { type: 'number' },
      outputDir: { type: 'string' },
      out: { type: 'string', alias: ['o'] },
      format: { type: 'string', default: 'png' },
      quality: { type: 'number' },
      keepRaw: { type: 'boolean', default: false },
      sheet: { type: 'boolean', default: isShot },
      screenshots: { type: 'boolean', default: isShot },
      steps: { type: 'string' },
      allowExternal: { type: 'boolean', default: false },
      allowMotion: { type: 'boolean', default: false },
      noDaemon: { type: 'boolean', default: false },
      verbose: { type: 'boolean', default: false },
      failuresOnly: { type: 'boolean', default: true },
      pretty: { type: 'boolean', default: false },
    });

    const { targets, doc, appHandle, skipped, warnings } = await resolveRunTargets(positionals, flags);
    if (skipped) {
      out({ ok: true, targets: 0, checks: 0, passed: 0, failed: 0, skipped, ...(warnings.length ? { warnings } : {}) }, flags.pretty);
      return;
    }

    try {
      const steps = await loadSteps(flags.steps);
      const engines = flags.engines?.length ? flags.engines : flags.webkit ? ['webkit'] : ['chromium'];
      const tokenOpt =
        flags.tokens === true
          ? doc?.config?.tokens || true
          : typeof flags.tokens === 'string'
            ? path.resolve(process.cwd(), flags.tokens)
            : false;

      // Support `--out path/to/sheet.png` for single-target `adw shot` while keeping raw shots in .adw-out/!
      const outArg = flags.out || flags.outputDir || null;
      const isImageFile = outArg && /\.(png|jpe?g)$/i.test(outArg);
      const outputDir = isImageFile ? flags.outputDir || null : outArg;
      const sheetOut = isImageFile ? path.resolve(outArg) : null;
      const inferredFormat =
        flags.format === 'png' && sheetOut && /\.jpe?g$/i.test(sheetOut) ? 'jpeg' : flags.format;
      const masks = [...(doc?.config?.mask || []), ...(appHandle?.mask || []), ...(flags.mask || [])];

      const res = await executeCheck(targets, {
        docRoot: doc?.root,
        sharedDir: doc?.sharedDir,
        viewports: flags.viewports || (cmd === 'tokens' ? ['desktop'] : doc?.config?.viewports),
        themes: flags.themes || doc?.config?.themes,
        darkMode: flags.darkMode || doc?.config?.darkMode || 'auto',
        strictDark: flags.strictDark,
        engines,
        concurrency: flags.concurrency,
        selector: flags.selector,
        fullPage: flags.fullPage,
        scrollWarm: flags.scrollWarm,
        waitFor: flags.waitFor,
        settleMs: flags.settle,
        rtl: flags.rtl,
        contrast: flags.contrast,
        states: flags.states,
        a11y: flags.a11y || Boolean(doc?.config?.a11y),
        a11yAll: flags.a11yAll,
        tokens: tokenOpt,
        diff: flags.diff,
        updateBaseline: flags.updateBaseline,
        mask: masks,
        freeze: flags.freeze,
        freezeTime: flags.freezeTime,
        diffThreshold: flags.threshold,
        maxDiffPct: flags.maxDiffPct,
        maxHeaderHeight: flags.maxHeaderHeight,
        outputDir,
        sheetOut,
        sheet: flags.sheet,
        format: inferredFormat,
        quality: flags.quality,
        keepRaw: flags.keepRaw,
        screenshots: flags.screenshots,
        steps,
        allowExternal: flags.allowExternal,
        allowMotion: flags.allowMotion,
        noDaemon: flags.noDaemon,
        verbose: flags.verbose,
        failuresOnly: flags.verbose ? false : flags.failuresOnly,
      });

      await annotateFindings(res, targets, process.cwd());
      if (warnings.length) res.warnings = [...warnings, ...(res.warnings || [])];
      if (appHandle) res.app = { url: appHandle.baseUrl, startedServer: appHandle.startedServer };
      out(res, flags.pretty);
      if (!res.ok) process.exitCode = 1;
    } finally {
      await appHandle?.stop().catch(() => {});
    }
    return;
  }

  if (cmd === 'pack') {
    const { flags, positionals } = parseArgs(rest, {
      doc: { type: 'string' },
      page: { type: 'string' },
      changed: { type: 'boolean', default: false },
      base: { type: 'string' },
      reuse: { type: 'boolean', default: false },
      routes: { type: 'list' },
      title: { type: 'string' },
      outputDir: { type: 'string', alias: ['out', 'o'] },
      viewports: { type: 'list', alias: ['vp'] },
      themes: { type: 'list' },
      darkMode: { type: 'string' },
      fullPage: { type: 'boolean', default: true },
      open: { type: 'boolean', default: false },
      allowExternal: { type: 'boolean', default: false },
      noDaemon: { type: 'boolean', default: false },
      pretty: { type: 'boolean', default: false },
    });
    const { targets, doc, appHandle, skipped, warnings } = await resolveRunTargets(positionals, flags);
    if (skipped) {
      out({ ok: true, options: 0, skipped, ...(warnings.length ? { warnings } : {}) }, flags.pretty);
      return;
    }
    try {
      const res = await buildPack(targets, {
        docRoot: doc?.root || process.cwd(),
        sharedDir: doc?.sharedDir,
        title: flags.title || doc?.title,
        outputDir: flags.outputDir,
        viewports: flags.viewports || doc?.config?.viewports,
        themes: flags.themes || doc?.config?.themes,
        darkMode: flags.darkMode || doc?.config?.darkMode || 'auto',
        fullPage: flags.fullPage,
        open: flags.open,
        allowExternal: flags.allowExternal,
        noDaemon: flags.noDaemon,
      });
      if (warnings.length) res.warnings = warnings;
      out(res, flags.pretty);
    } finally {
      await appHandle?.stop().catch(() => {});
    }
    return;
  }

  if (cmd === 'inspect') {
    const { flags, positionals } = parseArgs(rest, {
      doc: { type: 'string' },
      mode: { type: 'string', default: 'summary' },
      selector: { type: 'string' },
      viewport: { type: 'string', default: 'desktop' },
      theme: { type: 'string', default: 'light' },
      darkMode: { type: 'string' },
      depth: { type: 'number', default: 3 },
      webkit: { type: 'boolean', default: false },
      allowExternal: { type: 'boolean', default: false },
      noDaemon: { type: 'boolean', default: false },
      pretty: { type: 'boolean', default: false },
    });
    if (!positionals[0]) {
      throw Object.assign(new Error('Usage: adw inspect <target> [--mode summary|tree|node|styles] [--selector CSS]'), {
        code: 'INVALID',
      });
    }
    const { targets, doc } = await resolveTargets([positionals[0]], { doc: flags.doc });
    const res = await executeInspect(targets[0], {
      ...flags,
      docRoot: doc?.root,
      sharedDir: doc?.sharedDir,
      darkMode: flags.darkMode || doc?.config?.darkMode || 'auto',
    });
    out(res, flags.pretty);
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'serve') {
    const { flags } = parseArgs(rest, {
      doc: { type: 'string' },
      port: { type: 'number', default: 0 },
    });
    const { root } = await resolveDocRoot(flags.doc);
    const ws = await listWorkspace(root);
    const srv = await startStaticServer({
      resolveMount: async (mountId) => {
        const cur = await listWorkspace(root);
        const f = cur.frames.find((x) => x.id === mountId);
        return f ? { dir: f.dir, entry: f.entry } : null;
      },
      sharedDir: ws.sharedDir,
      docRoot: root,
      port: flags.port,
    });
    out({
      url: srv.url,
      frames: ws.frames.map((f) => ({ id: f.id, url: srv.mountUrl(f.id, f.entry) })),
    });
    const stop = async () => {
      await srv.close();
      process.exit(0);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    return;
  }

  if (cmd === 'mcp') {
    const { flags } = parseArgs(rest, {
      doc: { type: 'string' },
      allowAppStart: { type: 'boolean', default: false },
    });
    await startMcpServer({ defaultDoc: flags.doc || null, allowAppStart: flags.allowAppStart });
    return;
  }
}

main().catch((e) => {
  console.error(JSON.stringify({ code: e.code || 'ERROR', message: e.message || String(e) }));
  process.exitCode = 1;
});
