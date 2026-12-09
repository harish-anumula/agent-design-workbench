#!/usr/bin/env node
// adw v1.0 — Agent-First Visual Design & QA Engine CLI.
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

const COMMANDS = ['init', 'ls', 'new', 'rm', 'check', 'diff', 'tokens', 'pack', 'inspect', 'daemon', 'serve', 'mcp', 'help'];

function printHelp() {
  console.log(`adw v1.0 — Agent-First Visual Engine (working-tree frames + parallel browser QA + odiff + tokens + offline packs)

Usage:
  adw init [dir] [--title NAME] [--dark-mode auto|media|attr:data-theme=dark|class:dark]
  adw ls [--doc DIR] [--page PAGE] [--json]
  adw new <id> [--doc DIR] [--title NAME] [--page PAGE] [--force] [--overwrite-html]
  adw rm <id> [--doc DIR]
  adw check [targets...] [--doc DIR] [--viewports desktop,phone] [--themes light,dark]
            [--dark-mode auto|media|attr:data-theme=dark|class:dark] [--strict-dark] [--rtl]
            [--webkit] [--engines chromium,webkit] [--states] [--tokens [FILE]]
            [--diff] [--update-baseline] [--threshold 0.1] [--max-diff-pct 0.1]
            [--selector CSS] [--full-page] [--scroll-warm] [--wait-for CSS] [--settle MS]
            [--steps JSON|FILE] [--output-dir DIR] [--concurrency 4]
            [--verbose] [--no-contrast] [--no-daemon] [--allow-external] [--pretty]
  adw diff <base.png> <current.png> [--out DIFF.png] [--threshold 0.1] [--max-diff-pct 0.1]
  adw tokens [targets...] [--doc DIR] [--tokens FILE] [--themes light,dark]
  adw pack [targets...] [--doc DIR] [--title NAME] [--output-dir DIR] [--viewports desktop,phone] [--no-full-page] [--open]
  adw inspect <target> [--mode summary|tree|node|styles] [--selector CSS] [--viewport desktop] [--theme light]
  adw daemon [status|start|stop]
  adw serve [--doc DIR] [--port 0]
  adw mcp [--doc DIR]

Targets can be frame IDs, "all" (default), local .html files/folders, or live http://127.0.0.1:... URLs.`);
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

async function main() {
  const [cmdRaw, ...rest] = process.argv.slice(2);
  if (!cmdRaw || ['-h', '--help', 'help'].includes(cmdRaw)) {
    printHelp();
    return;
  }

  const aliasMap = { list: 'ls', create: 'new', delete: 'rm', remove: 'rm', audit: 'check', capture: 'check', gallery: 'pack' };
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
          frames: ws.frames.map((f) => ({ id: f.id, title: f.title, page: f.page, entry: f.entry, source: f.source })),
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

  if (cmd === 'check' || cmd === 'tokens') {
    const { flags, positionals } = parseArgs(rest, {
      doc: { type: 'string' },
      page: { type: 'string' },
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
      tokens: { type: 'optional-file', exts: ['.json', '.css'], default: cmd === 'tokens' },
      diff: { type: 'boolean', default: false },
      updateBaseline: { type: 'boolean', default: false },
      threshold: { type: 'number' },
      maxDiffPct: { type: 'number' },
      maxHeaderHeight: { type: 'number' },
      outputDir: { type: 'string', alias: ['out', 'o'] },
      screenshots: { type: 'boolean', default: false },
      steps: { type: 'string' },
      allowExternal: { type: 'boolean', default: false },
      allowMotion: { type: 'boolean', default: false },
      noDaemon: { type: 'boolean', default: false },
      verbose: { type: 'boolean', default: false },
      failuresOnly: { type: 'boolean', default: true },
      pretty: { type: 'boolean', default: false },
    });

    const { targets, doc } = await resolveTargets(positionals, { doc: flags.doc, page: flags.page });
    const steps = await loadSteps(flags.steps);
    const engines = flags.engines?.length ? flags.engines : flags.webkit ? ['webkit'] : ['chromium'];
    const tokenOpt =
      flags.tokens === true
        ? doc?.config?.tokens || true
        : typeof flags.tokens === 'string'
          ? path.resolve(process.cwd(), flags.tokens)
          : false;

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
      tokens: tokenOpt,
      diff: flags.diff,
      updateBaseline: flags.updateBaseline,
      diffThreshold: flags.threshold,
      maxDiffPct: flags.maxDiffPct,
      maxHeaderHeight: flags.maxHeaderHeight,
      outputDir: flags.outputDir,
      screenshots: flags.screenshots,
      steps,
      allowExternal: flags.allowExternal,
      allowMotion: flags.allowMotion,
      noDaemon: flags.noDaemon,
      verbose: flags.verbose,
      failuresOnly: flags.verbose ? false : flags.failuresOnly,
    });
    out(res, flags.pretty);
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'pack') {
    const { flags, positionals } = parseArgs(rest, {
      doc: { type: 'string' },
      page: { type: 'string' },
      title: { type: 'string' },
      outputDir: { type: 'string', alias: ['out', 'o'] },
      viewports: { type: 'list', alias: ['vp'] },
      themes: { type: 'list' },
      darkMode: { type: 'string' },
      fullPage: { type: 'boolean', default: true },
      open: { type: 'boolean', default: false },
      noDaemon: { type: 'boolean', default: false },
      pretty: { type: 'boolean', default: false },
    });
    const { targets, doc } = await resolveTargets(positionals, { doc: flags.doc, page: flags.page });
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
      noDaemon: flags.noDaemon,
    });
    out(res, flags.pretty);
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
    // Dynamic mount lookup so frames added after `adw serve` starts work immediately!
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
    const { flags } = parseArgs(rest, { doc: { type: 'string' } });
    await startMcpServer({ defaultDoc: flags.doc || null });
    return;
  }
}

main().catch((e) => {
  console.error(JSON.stringify({ code: e.code || 'ERROR', message: e.message || String(e) }));
  process.exitCode = 1;
});
