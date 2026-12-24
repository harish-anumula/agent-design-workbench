// Thin 8-tool stdio MCP server for adw v1.1 (~5 KB total schema).
// Exposes: adw_ls, adw_new, adw_check, adw_shot, adw_diff, adw_tokens, adw_pack, adw_inspect.
// Full parity with CLI flags, warnings, doc.root path resolution, and imageOmitted reporting.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod/v4';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createFrame, listWorkspace, resolveDocRoot, resolveTargets } from './store.mjs';
import { executeCheck, executeInspect } from './daemon.mjs';
import { diffImages } from './diff.mjs';
import { buildPack } from './pack.mjs';
import { resolveChangedTargets } from './git-changed.mjs';
import { prepareAppTarget } from './app-runner.mjs';
import { annotateFindings } from './source-map.mjs';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const MAX_INLINE_BYTES = 1_500_000;

function ok(data, extraContent = []) {
  return { content: [{ type: 'text', text: JSON.stringify(data) }, ...extraContent] };
}

function err(e) {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify({ code: e.code || 'ERROR', message: e.message || String(e) }),
      },
    ],
  };
}

export async function startMcpServer({ defaultDoc = null, allowAppStart = false } = {}) {
  const server = new McpServer(
    { name: 'adw', version: pkg.version },
    {
      instructions:
        'adw v1.1 visual engine. Frames live as plain HTML/CSS/JS in frames/<id>/. Use adw_check for parallel QA, adw_shot for 1-image labelled contact sheets, adw_inspect for progressive DOM reads, and adw_pack for zero-server human review galleries.',
    }
  );

  const docRootFor = async (doc) => (await resolveDocRoot(doc || defaultDoc || undefined)).root;

  async function resolveMcpTargets(input) {
    const raw = input.targets || [];
    const docArg = input.doc || defaultDoc;
    const warnings = [];
    if (raw.length === 1 && raw[0] === 'app') {
      const root = await docRootFor(docArg);
      const doc = await listWorkspace(root);
      if (doc?.config?.app?.start && !input.reuse && !allowAppStart) {
        throw Object.assign(
          new Error(
            'Refusing to execute adw.json app.start shell command from MCP without --allow-app-start. Start "adw mcp --allow-app-start" for trusted repos, or pass reuse:true against an already-running local server.'
          ),
          { code: 'APP_START_DISABLED' }
        );
      }
      if (input.changed) {
        const ch = await resolveChangedTargets(doc, { base: input.base, isApp: true });
        if (ch.warning) warnings.push({ type: 'git-changed', message: ch.warning });
        if (ch.mode === 'none') return { targets: [], doc, appHandle: null, skipped: 'no-changes', warnings };
      }
      const appHandle = await prepareAppTarget(doc, {
        reuse: input.reuse,
        routes: input.routes,
        allowExternal: input.allowExternal,
      });
      return { targets: appHandle.targets, doc, appHandle, warnings };
    }
    if (input.changed) {
      if (raw.length > 0) {
        throw Object.assign(new Error('Do not combine explicit targets with changed:true (except targets:["app"]).'), {
          code: 'INVALID',
        });
      }
      const root = await docRootFor(docArg);
      const doc = await listWorkspace(root, { page: input.page });
      const ch = await resolveChangedTargets(doc, { base: input.base, isApp: false });
      if (ch.warning) warnings.push({ type: 'git-changed', message: ch.warning });
      if (ch.mode === 'none') return { targets: [], doc, appHandle: null, skipped: 'no-changes', warnings };
      const ids = ch.mode === 'frames' ? ch.frameIds : [];
      const { targets } = await resolveTargets(ids, { doc: root, page: input.page });
      return { targets, doc, appHandle: null, warnings };
    }
    const { targets, doc } = await resolveTargets(raw, { doc: docArg, page: input.page });
    return { targets, doc, appHandle: null, warnings };
  }

  server.registerTool(
    'adw_ls',
    {
      description: 'List working-tree frames and any frame errors compactly.',
      inputSchema: z.object({
        doc: z.string().optional(),
        page: z.string().optional(),
      }),
    },
    async (input) => {
      try {
        const root = await docRootFor(input.doc);
        const ws = await listWorkspace(root, { page: input.page });
        return ok({
          root: ws.root,
          title: ws.title,
          darkMode: ws.config.darkMode,
          frames: ws.frames.map((f) => ({ id: f.id, title: f.title, page: f.page, entry: f.entry })),
          ...(ws.config.app ? { app: { url: ws.config.app.url, routes: ws.config.app.routes || ['/'] } } : {}),
          errors: ws.errors,
        });
      } catch (e) {
        return err(e);
      }
    }
  );

  server.registerTool(
    'adw_new',
    {
      description: 'Create a new working-tree frame under frames/<id>/.',
      inputSchema: z.object({
        id: z.string().min(1),
        doc: z.string().optional(),
        title: z.string().optional(),
        page: z.string().optional(),
      }),
    },
    async (input) => {
      try {
        const root = await docRootFor(input.doc);
        return ok(await createFrame(root, input.id, input));
      } catch (e) {
        return err(e);
      }
    }
  );

  server.registerTool(
    'adw_check',
    {
      description:
        'Run parallel browser QA on frames, local HTML files, loopback URLs (non-loopback needs allowExternal:true), or "app" (note: running app.start from adw.json requires starting the MCP server with --allow-app-start unless reuse:true).',
      inputSchema: z.object({
        targets: z.array(z.string()).optional(),
        doc: z.string().optional(),
        page: z.string().optional(),
        changed: z.boolean().optional(),
        base: z.string().optional(),
        reuse: z.boolean().optional(),
        routes: z.array(z.string()).optional(),
        viewports: z.array(z.string()).optional(),
        themes: z.array(z.enum(['light', 'dark'])).optional(),
        darkMode: z.string().optional(),
        strictDark: z.boolean().optional(),
        rtl: z.boolean().optional(),
        webkit: z.boolean().optional(),
        engines: z.array(z.enum(['chromium', 'webkit'])).optional(),
        concurrency: z.number().int().min(1).max(8).optional(),
        states: z.boolean().optional(),
        a11y: z.boolean().optional(),
        a11yAll: z.boolean().optional(),
        tokens: z.union([z.boolean(), z.string()]).optional(),
        diff: z.boolean().optional(),
        updateBaseline: z.boolean().optional(),
        threshold: z.number().optional(),
        maxDiffPct: z.number().optional(),
        mask: z.array(z.string()).optional(),
        freeze: z.boolean().optional(),
        freezeTime: z.string().optional(),
        selector: z.string().optional(),
        fullPage: z.boolean().optional(),
        scrollWarm: z.boolean().optional(),
        allowMotion: z.boolean().optional(),
        waitFor: z.string().optional(),
        settleMs: z.number().int().min(0).max(10_000).optional(),
        screenshots: z.boolean().optional(),
        outputDir: z.string().optional(),
        steps: z.array(z.record(z.string(), z.any())).optional(),
        allowExternal: z.boolean().optional(),
        noDaemon: z.boolean().optional(),
        verbose: z.boolean().optional(),
        inlineImages: z.boolean().optional(),
      }),
    },
    async (input) => {
      let appHandle = null;
      try {
        const resolved = await resolveMcpTargets(input);
        appHandle = resolved.appHandle;
        if (resolved.skipped) {
          return ok({
            ok: true,
            targets: 0,
            checks: 0,
            skipped: resolved.skipped,
            ...(resolved.warnings.length ? { warnings: resolved.warnings } : {}),
          });
        }
        const { targets, doc, warnings } = resolved;
        const baseDir = doc?.root || process.cwd();
        const outDir = input.outputDir ? path.resolve(baseDir, input.outputDir) : undefined;
        const res = await executeCheck(targets, {
          ...input,
          cwd: baseDir,
          outputDir: outDir,
          diffThreshold: input.threshold,
          viewports: input.viewports || doc?.config?.viewports,
          themes: input.themes || doc?.config?.themes,
          a11y: input.a11y ?? Boolean(doc?.config?.a11y),
          mask: [...(doc?.config?.mask || []), ...(appHandle?.mask || []), ...(input.mask || [])],
          screenshots: Boolean(input.screenshots || input.inlineImages),
          docRoot: doc?.root,
          sharedDir: doc?.sharedDir,
          darkMode: input.darkMode || doc?.config?.darkMode || 'auto',
          tokens: input.tokens === true ? doc?.config?.tokens || true : input.tokens,
        });
        await annotateFindings(res, targets, baseDir);
        if (warnings.length) res.warnings = [...warnings, ...(res.warnings || [])];
        const extra = [];
        if (input.inlineImages) {
          const shots = (res.screenshots || res.failures || [])
            .map((x) => x.path || x.screenshot)
            .filter(Boolean)
            .slice(0, 2);
          for (const p of shots) {
            const buf = await readFile(p).catch(() => null);
            if (!buf) continue;
            if (buf.length > MAX_INLINE_BYTES) {
              res.imageOmitted = 'too-large';
              continue;
            }
            extra.push({ type: 'image', mimeType: 'image/png', data: buf.toString('base64') });
          }
        }
        return ok(res, extra);
      } catch (e) {
        return err(e);
      } finally {
        await appHandle?.stop().catch(() => {});
      }
    }
  );

  server.registerTool(
    'adw_shot',
    {
      description:
        'Render one labelled contact-sheet image per target (desktop+phone × light+dark) for fast 1-image visual inspection.',
      inputSchema: z.object({
        targets: z.array(z.string()).optional(),
        doc: z.string().optional(),
        page: z.string().optional(),
        changed: z.boolean().optional(),
        base: z.string().optional(),
        reuse: z.boolean().optional(),
        routes: z.array(z.string()).optional(),
        allowExternal: z.boolean().optional(),
        webkit: z.boolean().optional(),
        engines: z.array(z.enum(['chromium', 'webkit'])).optional(),
        fullPage: z.boolean().optional(),
        keepRaw: z.boolean().optional(),
        viewports: z.array(z.string()).optional(),
        themes: z.array(z.enum(['light', 'dark'])).optional(),
        format: z.enum(['png', 'jpeg']).optional(),
        outputDir: z.string().optional(),
        inlineSheet: z.boolean().optional(),
      }),
    },
    async (input) => {
      let appHandle = null;
      try {
        const resolved = await resolveMcpTargets(input);
        appHandle = resolved.appHandle;
        if (resolved.skipped) {
          return ok({
            ok: true,
            targets: 0,
            sheets: [],
            skipped: resolved.skipped,
            ...(resolved.warnings.length ? { warnings: resolved.warnings } : {}),
          });
        }
        const { targets, doc, warnings } = resolved;
        const baseDir = doc?.root || process.cwd();
        const outDir = input.outputDir ? path.resolve(baseDir, input.outputDir) : undefined;
        const fmt = input.format || (input.inlineSheet ? 'jpeg' : 'png');
        const res = await executeCheck(targets, {
          cwd: baseDir,
          outputDir: outDir,
          docRoot: doc?.root,
          sharedDir: doc?.sharedDir,
          viewports: input.viewports || doc?.config?.viewports,
          themes: input.themes || doc?.config?.themes,
          darkMode: doc?.config?.darkMode || 'auto',
          engines: input.engines?.length ? input.engines : input.webkit ? ['webkit'] : ['chromium'],
          fullPage: input.fullPage,
          keepRaw: input.keepRaw,
          allowExternal: input.allowExternal,
          sheet: true,
          screenshots: true,
          format: fmt,
        });
        await annotateFindings(res, targets, baseDir);
        if (warnings.length) res.warnings = [...warnings, ...(res.warnings || [])];
        const extra = [];
        if (input.inlineSheet && Array.isArray(res.sheets)) {
          for (const s of res.sheets.slice(0, 2)) {
            const buf = await readFile(s.path).catch(() => null);
            if (!buf) continue;
            if (buf.length > MAX_INLINE_BYTES) {
              res.imageOmitted = 'too-large';
              continue;
            }
            extra.push({
              type: 'image',
              mimeType: fmt === 'jpeg' ? 'image/jpeg' : 'image/png',
              data: buf.toString('base64'),
            });
          }
        }
        return ok(res, extra);
      } catch (e) {
        return err(e);
      } finally {
        await appHandle?.stop().catch(() => {});
      }
    }
  );

  server.registerTool(
    'adw_diff',
    {
      description: 'Compare two images using SIMD odiff and return pixel diff percentage.',
      inputSchema: z.object({
        base: z.string().min(1),
        current: z.string().min(1),
        diffOut: z.string().optional(),
        threshold: z.number().optional(),
        maxDiffPct: z.number().optional(),
      }),
    },
    async (input) => {
      try {
        return ok(await diffImages(input.base, input.current, input));
      } catch (e) {
        return err(e);
      }
    }
  );

  server.registerTool(
    'adw_tokens',
    {
      description: 'Audit computed colors, fonts, and CSS variables against a W3C DTCG JSON or CSS tokens file.',
      inputSchema: z.object({
        targets: z.array(z.string()).optional(),
        doc: z.string().optional(),
        changed: z.boolean().optional(),
        base: z.string().optional(),
        tokens: z.string().optional(),
        themes: z.array(z.enum(['light', 'dark'])).optional(),
      }),
    },
    async (input) => {
      let appHandle = null;
      try {
        const resolved = await resolveMcpTargets(input);
        appHandle = resolved.appHandle;
        if (resolved.skipped) {
          return ok({
            ok: true,
            targets: 0,
            checks: 0,
            skipped: resolved.skipped,
            ...(resolved.warnings.length ? { warnings: resolved.warnings } : {}),
          });
        }
        const { targets, doc, warnings } = resolved;
        const baseDir = doc?.root || process.cwd();
        const res = await executeCheck(targets, {
          cwd: baseDir,
          docRoot: doc?.root,
          sharedDir: doc?.sharedDir,
          darkMode: doc?.config?.darkMode || 'auto',
          viewports: ['desktop'],
          themes: input.themes || doc?.config?.themes || ['light', 'dark'],
          contrast: false,
          tokens: input.tokens || doc?.config?.tokens || true,
        });
        await annotateFindings(res, targets, baseDir);
        if (warnings.length) res.warnings = [...warnings, ...(res.warnings || [])];
        return ok(res);
      } catch (e) {
        return err(e);
      } finally {
        await appHandle?.stop().catch(() => {});
      }
    }
  );

  server.registerTool(
    'adw_pack',
    {
      description: 'Build a zero-server offline HTML screenshot gallery with light/dark & desktop/phone toggles and Copy picks.',
      inputSchema: z.object({
        targets: z.array(z.string()).optional(),
        doc: z.string().optional(),
        changed: z.boolean().optional(),
        base: z.string().optional(),
        reuse: z.boolean().optional(),
        routes: z.array(z.string()).optional(),
        title: z.string().optional(),
        outputDir: z.string().optional(),
      }),
    },
    async (input) => {
      let appHandle = null;
      try {
        const resolved = await resolveMcpTargets(input);
        appHandle = resolved.appHandle;
        if (resolved.skipped) {
          return ok({
            ok: true,
            options: 0,
            skipped: resolved.skipped,
            ...(resolved.warnings.length ? { warnings: resolved.warnings } : {}),
          });
        }
        const { targets, doc, warnings } = resolved;
        const baseDir = doc?.root || process.cwd();
        const outDir = input.outputDir ? path.resolve(baseDir, input.outputDir) : undefined;
        const res = await buildPack(targets, {
          docRoot: baseDir,
          sharedDir: doc?.sharedDir,
          viewports: doc?.config?.viewports,
          themes: doc?.config?.themes,
          darkMode: doc?.config?.darkMode || 'auto',
          title: input.title || doc?.title,
          outputDir: outDir,
        });
        if (warnings.length) res.warnings = warnings;
        return ok(res);
      } catch (e) {
        return err(e);
      } finally {
        await appHandle?.stop().catch(() => {});
      }
    }
  );

  server.registerTool(
    'adw_inspect',
    {
      description: 'Progressive DOM/style inspection (mode: summary | tree | node | styles).',
      inputSchema: z.object({
        target: z.string().min(1),
        doc: z.string().optional(),
        mode: z.enum(['summary', 'tree', 'node', 'styles']).optional(),
        selector: z.string().optional(),
        viewport: z.string().optional(),
        theme: z.enum(['light', 'dark']).optional(),
        depth: z.number().int().min(1).max(8).optional(),
      }),
    },
    async (input) => {
      try {
        const { targets, doc } = await resolveTargets([input.target], { doc: input.doc || defaultDoc });
        return ok(
          await executeInspect(targets[0], {
            ...input,
            docRoot: doc?.root,
            sharedDir: doc?.sharedDir,
            darkMode: doc?.config?.darkMode || 'auto',
          })
        );
      } catch (e) {
        return err(e);
      }
    }
  );

  await server.connect(new StdioServerTransport());
}
