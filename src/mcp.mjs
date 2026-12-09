// Thin 7-tool stdio MCP server for adw v1.0 (~4 KB total schema vs 23.6 KB / 39 tools in v0.3).
// Exposes: adw_ls, adw_new, adw_check, adw_diff, adw_tokens, adw_pack, adw_inspect.
import { readFile } from 'node:fs/promises';
import { z } from 'zod/v4';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createFrame, listWorkspace, resolveDocRoot, resolveTargets } from './store.mjs';
import { executeCheck, executeInspect } from './daemon.mjs';
import { diffImages } from './diff.mjs';
import { buildPack } from './pack.mjs';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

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

export async function startMcpServer({ defaultDoc = null } = {}) {
  const server = new McpServer(
    { name: 'adw', version: pkg.version },
    {
      instructions:
        'adw v1.0 visual engine. Frames live as plain HTML/CSS/JS in frames/<id>/ (edit with file tools). Run adw_check for parallel light/dark/viewport/contrast/token/diff QA, adw_inspect for progressive DOM inspection, and adw_pack for a zero-server human review gallery.',
    }
  );

  const docRootFor = async (doc) => (await resolveDocRoot(doc || defaultDoc || undefined)).root;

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
        'Run parallel browser QA on frames, local HTML files, or live localhost URLs (desktop+phone, light+dark, overflow, contrast, optional webkit/states/tokens/steps/odiff). Returns compact failures-only JSON by default.',
      inputSchema: z.object({
        targets: z.array(z.string()).optional(),
        doc: z.string().optional(),
        page: z.string().optional(),
        viewports: z.array(z.string()).optional(),
        themes: z.array(z.enum(['light', 'dark'])).optional(),
        darkMode: z.string().optional(),
        strictDark: z.boolean().optional(),
        rtl: z.boolean().optional(),
        webkit: z.boolean().optional(),
        engines: z.array(z.enum(['chromium', 'webkit'])).optional(),
        states: z.boolean().optional(),
        tokens: z.union([z.boolean(), z.string()]).optional(),
        diff: z.boolean().optional(),
        updateBaseline: z.boolean().optional(),
        selector: z.string().optional(),
        fullPage: z.boolean().optional(),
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
      try {
        const { targets, doc } = await resolveTargets(input.targets || [], {
          doc: input.doc || defaultDoc,
          page: input.page,
        });
        const res = await executeCheck(targets, {
          ...input,
          viewports: input.viewports || doc?.config?.viewports,
          themes: input.themes || doc?.config?.themes,
          screenshots: Boolean(input.screenshots || input.inlineImages),
          docRoot: doc?.root,
          sharedDir: doc?.sharedDir,
          darkMode: input.darkMode || doc?.config?.darkMode || 'auto',
          tokens: input.tokens === true ? doc?.config?.tokens || true : input.tokens,
        });
        const extra = [];
        if (input.inlineImages) {
          const shots = (res.screenshots || res.failures || [])
            .map((x) => x.path || x.screenshot)
            .filter(Boolean)
            .slice(0, 2);
          for (const p of shots) {
            const buf = await readFile(p).catch(() => null);
            if (buf && buf.length <= 1_500_000) {
              extra.push({ type: 'image', mimeType: 'image/png', data: buf.toString('base64') });
            }
          }
        }
        return ok(res, extra);
      } catch (e) {
        return err(e);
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
        tokens: z.string().optional(),
        themes: z.array(z.enum(['light', 'dark'])).optional(),
      }),
    },
    async (input) => {
      try {
        const { targets, doc } = await resolveTargets(input.targets || [], { doc: input.doc || defaultDoc });
        const res = await executeCheck(targets, {
          docRoot: doc?.root,
          sharedDir: doc?.sharedDir,
          darkMode: doc?.config?.darkMode || 'auto',
          viewports: ['desktop'],
          themes: input.themes || ['light', 'dark'],
          contrast: false,
          tokens: input.tokens || doc?.config?.tokens || true,
        });
        return ok(res);
      } catch (e) {
        return err(e);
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
        title: z.string().optional(),
        outputDir: z.string().optional(),
      }),
    },
    async (input) => {
      try {
        const { targets, doc } = await resolveTargets(input.targets || [], { doc: input.doc || defaultDoc });
        return ok(
          await buildPack(targets, {
            docRoot: doc?.root || process.cwd(),
            sharedDir: doc?.sharedDir,
            viewports: doc?.config?.viewports,
            themes: doc?.config?.themes,
            darkMode: doc?.config?.darkMode || 'auto',
            title: input.title || doc?.title,
            outputDir: input.outputDir,
          })
        );
      } catch (e) {
        return err(e);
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
