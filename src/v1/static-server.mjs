// Lightweight hardened zero-watcher static HTTP server for adw v1.0.
// Security: validates Host header (127.0.0.1 / localhost only), drops Access-Control-Allow-Origin,
// denies dot-segments (.env, .git) and symlink escapes, and never falls back to arbitrary docRoot.
// Supports both single-target root mounting (unambiguous /assets/... URLs!) and dynamic multi-frame serve.
import http from 'node:http';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.avif': 'image/avif',
  '.wasm': 'application/wasm',
};

const ALLOWED_DOC_SUBDIRS = new Set(['shared', 'assets', 'public', 'static', 'fonts', 'images', 'img']);

async function safeFile(baseDir, relParts) {
  if (!baseDir || !relParts.length) return null;
  // Deny empty segments, dot-files (.env, .git), traversal, slashes, and null bytes
  if (relParts.some((s) => !s || s.startsWith('.') || /[/\\\x00]/.test(s))) return null;
  try {
    const base = await realpath(baseDir);
    const candidate = path.resolve(base, ...relParts);
    const resolved = await realpath(candidate);
    if (resolved !== base && !resolved.startsWith(base + path.sep)) return null;
    // Reject symlinks whose target escapes or differs from expected path inside baseDir
    if (resolved !== candidate) return null;
    const st = await lstat(resolved);
    if (!st.isFile()) return null;
    return resolved;
  } catch {
    return null;
  }
}

function isAllowedHost(hostHeader, boundPort) {
  if (!hostHeader) return true;
  const normalized = hostHeader.trim().toLowerCase();
  return (
    normalized === `127.0.0.1:${boundPort}` ||
    normalized === `localhost:${boundPort}` ||
    normalized === `[::1]:${boundPort}`
  );
}

/**
 * Start a hardened lightweight ephemeral static server on 127.0.0.1:<port>.
 * Modes:
 *   - Single-target root mode: pass `targetDir` + `entry` so `/` serves the frame directly
 *     (making ALL root-relative `/img.png` and CSS `url(/...)` 100% unambiguous!).
 *   - Dynamic multi-frame serve mode: pass `resolveMount(mountId)` or `mounts` Map for `adw serve`.
 */
export async function startStaticServer({
  targetDir = null,
  entry = 'index.html',
  mounts = null,
  resolveMount = null,
  sharedDir = null,
  docRoot = null,
  port = 0,
} = {}) {
  let boundPort = port;

  const server = http.createServer(async (req, res) => {
    try {
      if (!isAllowedHost(req.headers.host, boundPort)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Forbidden host');
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405).end();
        return;
      }

      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Bad request');
        return;
      }

      let file = null;

      // 1. Shared kit mounts: /shared/..., /_shared/<rev>/..., /preview/_shared/<rev>/...
      if (sharedDir) {
        if (pathname.startsWith('/shared/')) {
          file = await safeFile(sharedDir, pathname.slice('/shared/'.length).split('/').filter(Boolean));
        } else if (pathname.startsWith('/_shared/')) {
          const parts = pathname.slice('/_shared/'.length).split('/').filter(Boolean);
          file = await safeFile(sharedDir, parts.slice(1));
        } else if (pathname.startsWith('/preview/_shared/')) {
          const parts = pathname.slice('/preview/_shared/'.length).split('/').filter(Boolean);
          file = await safeFile(sharedDir, parts.slice(1));
        }
      }

      // 2. Single-target root mode (used by adw check: one server per local target!)
      if (!file && targetDir) {
        const parts = pathname.split('/').filter(Boolean);
        const rel = parts.length ? parts : [entry || 'index.html'];
        file = await safeFile(targetDir, rel);
      }

      // 3. Multi-frame mount mode (used by adw serve): /m/<id>/<rel...>
      if (!file && pathname.startsWith('/m/')) {
        const parts = pathname.slice('/m/'.length).split('/').filter(Boolean);
        const mountId = parts[0];
        const mount = (resolveMount ? await resolveMount(mountId) : null) || mounts?.get(mountId);
        if (mount) {
          const rel = parts.slice(1);
          file = await safeFile(mount.dir, rel.length ? rel : [mount.entry || 'index.html']);
        }
      }

      // 4. Restricted fallback for explicitly allowed public asset folders inside docRoot only
      if (!file && docRoot) {
        const parts = pathname.split('/').filter(Boolean);
        if (parts.length >= 2 && ALLOWED_DOC_SUBDIRS.has(parts[0])) {
          file = await safeFile(docRoot, parts);
        }
      }

      if (!file) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
        return;
      }

      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      });
      if (req.method === 'HEAD') return res.end();
      res.end(await readFile(file));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(e.message);
    }
  });

  await new Promise((ok, err) => {
    server.once('error', err);
    server.listen(port, '127.0.0.1', ok);
  });

  boundPort = server.address().port;
  const baseUrl = `http://127.0.0.1:${boundPort}`;

  return {
    url: baseUrl,
    port: boundPort,
    entryUrl(fileEntry = entry || 'index.html') {
      return `${baseUrl}/${encodeURIComponent(fileEntry)}`;
    },
    mountUrl(mountId, fileEntry = 'index.html') {
      return `${baseUrl}/m/${encodeURIComponent(mountId)}/${encodeURIComponent(fileEntry)}`;
    },
    close() {
      return new Promise((ok) => {
        server.close(() => ok());
        server.closeAllConnections?.();
      });
    },
  };
}
