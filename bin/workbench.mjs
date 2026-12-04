#!/usr/bin/env node
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { shortHistory } from '../src/history.mjs';
import { catalog, workspace } from '../src/commands.mjs';

const [op, ...argv] = process.argv.slice(2);
const usage = 'workbench OP --doc DIRECTORY [--json OBJECT | --field VALUE ...]';
function help() {
  console.log(
    usage +
      '\n\n' +
      Object.entries(catalog)
        .map(([k, v]) => k.padEnd(10) + v.description)
        .join('\n') +
      '\nmcp       Start a stdio MCP server for this document.\n\nUse workbench OP --help to list its arguments.'
  );
}
async function main() {
  if (!op || ['help', '--help', '-h'].includes(op)) {
    help();
    return;
  }
  if (op !== 'mcp' && !Object.hasOwn(catalog, op)) throw new Error('Unknown operation: ' + op);
  if (argv.includes('--help')) {
    console.log(
      op === 'mcp'
        ? 'workbench mcp --doc DIRECTORY'
        : JSON.stringify(catalog[op].schema.toJSONSchema(), null, 2)
    );
    return;
  }
  const shortFlag = op === 'log' ? '--oneline' : op === 'status' ? '--short' : null;
  const compact = shortFlag && argv.includes(shortFlag);
  if (compact) argv.splice(argv.indexOf(shortFlag), 1);
  let doc;
  let args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i],
      value = argv[i + 1];
    if (!flag.startsWith('--') || value === undefined) throw new Error(usage);
    if (flag === '--doc') doc = value;
    else if (flag === '--json') Object.assign(args, JSON.parse(value));
    else if (flag === '--recipe' && op === 'replay') {
      // A recipe file holds the same JSON object as --json; relative paths stay relative to the caller.
      try {
        Object.assign(args, JSON.parse(await readFile(path.resolve(value), 'utf8')));
      } catch (e) {
        throw new Error('Could not read recipe ' + value + ': ' + e.message);
      }
    }
    else {
      const key = flag.slice(2);
      const type = catalog[op]?.schema.toJSONSchema().properties[key]?.type;
      args[key] = ['boolean', 'integer', 'number', 'object', 'array'].includes(type)
        ? JSON.parse(value)
        : value;
    }
  }
  if (!doc) throw new Error('Supply --doc DIRECTORY');
  const ws = workspace(path.resolve(doc));
  if (op === 'mcp') {
    const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js');
    const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
    const server = new McpServer(
      { name: 'design-workbench', version: JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version },
      {
        instructions:
          'Read workbench_guide for design guidance and document context before making designs. Use workbench_list to find pages, scratchpads and exact revisions. Inspect captures and revise before handing a design to a reviewer.',
      }
    );
    for (const [name, { description, schema }] of Object.entries(catalog)) {
      server.registerTool('workbench_' + name, { description, inputSchema: schema }, async (input) => {
        try {
          if (schema.shape.agent && !input.agent) {
            const clientName = server.server.getClientVersion()?.name || 'mcp';
            input.agent = process.env.WORKBENCH_AGENT || clientName + '-' + process.pid;
          }
          const result = await ws.execute(name, input);
          const content = [{ type: 'text', text: JSON.stringify(result) }];
          if (name === 'replay') {
            // Bounded payload: at most inlineImages (default 2, max 4) final screenshots of 1.5 MB or less.
            const budget = input.inlineImages ?? 2;
            const inlined = [];
            for (const c of result.cases) {
              if (inlined.length >= budget || !c.screenshot) continue;
              const bytes = await readFile(c.screenshot).catch(() => null);
              if (!bytes || bytes.length > 1_500_000) continue;
              inlined.push(c.name);
              content.push({ type: 'image', mimeType: 'image/png', data: bytes.toString('base64') });
            }
            content[0].text = JSON.stringify({ ...result, inlinedImages: inlined });
          }
          if (name === 'capture')
            content.push({
              type: 'image',
              mimeType: 'image/png',
              data: (await readFile(result.output)).toString('base64'),
            });
          return { content };
        } catch (e) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: e.details
                  ? JSON.stringify({ code: e.code, message: e.message, ...e.details })
                  : e.message,
              },
            ],
          };
        }
      });
    }
    await server.connect(new StdioServerTransport());
    process.stdin.once('end', () => void ws.close());
    return;
  }
  const result = await ws.execute(op, args);
  console.log(compact ? shortHistory(op, result) : JSON.stringify(result, null, 2));
  if (op === 'serve') {
    const stop = async () => {
      await ws.close();
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } else await ws.close();
}
main().catch((e) => {
  console.error(
    e.details ? JSON.stringify({ code: e.code, message: e.message, ...e.details }) : e.message
  );
  process.exitCode = 1;
});
