// Warm persistent background browser daemon over a per-user 0700 Unix domain socket.
// Fixes all concurrency, worktree, and lifecycle edge cases:
//  - Socket isolated per checkout (hash of V1_DIR) inside a 0700 per-user dir
//  - O_EXCL spawn lockfile + /health probe + inode-checked unlink on shutdown
//  - Cached browser launch Promises (zero double-Chromium race on cold start)
//  - Graceful drain of in-flight requests before shutdown
//  - Code-hash auto-restart when src/*.mjs or package.json changes
//  - Fallback to in-process ONLY on socket connection errors (never silently reruns 500s/timeouts)
import http from 'node:http';
import { createHash } from 'node:crypto';
import { openSync, closeSync } from 'node:fs';
import { chmod, lstat, mkdir, open, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchBrowser } from './browser.mjs';
import { runCheck, runInspect } from './check.mjs';

const DEFAULT_IDLE_MS = Number(process.env.ADW_DAEMON_IDLE_MS) || 10 * 60 * 1000;
const V1_DIR = path.dirname(fileURLToPath(import.meta.url));
const CHECKOUT_ID = createHash('sha256').update(V1_DIR).digest('hex').slice(0, 8);
const CONNECT_ERR_CODES = new Set(['ECONNREFUSED', 'ENOENT', 'EACCES', 'EPERM', 'ENOTSOCK']);

async function computeCodeHash() {
  try {
    const names = (await readdir(V1_DIR)).filter((n) => n.endsWith('.mjs')).sort();
    const h = createHash('sha256').update(`1.0.0:${V1_DIR}:`);
    for (const name of names) {
      const st = await stat(path.join(V1_DIR, name));
      h.update(`${name}:${st.size}:${Math.trunc(st.mtimeMs)};`);
    }
    const pkgDir = path.dirname(V1_DIR);
    for (const depFile of ['package.json', 'package-lock.json']) {
      const st = await stat(path.join(pkgDir, depFile)).catch(() => null);
      if (st) h.update(`${depFile}:${st.size}:${Math.trunc(st.mtimeMs)};`);
    }
    return h.digest('hex').slice(0, 12);
  } catch {
    return '1.0.0';
  }
}

export function daemonPaths() {
  const uid = typeof process.getuid === 'function' ? process.getuid() : 'user';
  // Keep path short (<55 bytes, well below macOS 104-byte sun_path limit) & isolated per user + checkout
  const dir = process.env.ADW_DAEMON_DIR || (process.platform === 'win32' ? os.tmpdir() : `/tmp/adw-d-${uid}`);
  return {
    dir,
    socket: path.join(dir, `adw-${CHECKOUT_ID}.sock`),
    lock: path.join(dir, `adw-${CHECKOUT_ID}.lock`),
    meta: path.join(dir, `adw-${CHECKOUT_ID}.json`),
    log: path.join(dir, `adw-${CHECKOUT_ID}.log`),
  };
}

async function ensureDaemonDir(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') {
    await chmod(dir, 0o700).catch(() => {});
    const st = await lstat(dir);
    if (!st.isDirectory() || st.isSymbolicLink()) {
      throw Object.assign(new Error(`Unsafe daemon directory (not a real dir): ${dir}`), { code: 'EACCES' });
    }
    if (typeof process.getuid === 'function' && st.uid !== process.getuid()) {
      throw Object.assign(new Error(`Unsafe daemon directory owner on ${dir}`), { code: 'EACCES' });
    }
    if ((st.mode & 0o077) !== 0) {
      throw Object.assign(new Error(`Unsafe daemon directory permissions on ${dir}`), { code: 'EACCES' });
    }
  }
}

function unixRequest(socketPath, method, reqPath, bodyObj, timeoutMs = 60_000) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj !== undefined ? JSON.stringify(bodyObj) : null;
    const req = http.request(
      {
        socketPath,
        method,
        path: reqPath,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : {},
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            const parsed = JSON.parse(text);
            if (res.statusCode >= 400) {
              reject(
                Object.assign(new Error(parsed.error || text), {
                  code: parsed.code || 'DAEMON_ERROR',
                  statusCode: res.statusCode,
                })
              );
            } else {
              resolve(parsed);
            }
          } catch {
            reject(Object.assign(new Error(`Invalid daemon response (${res.statusCode}): ${text.slice(0, 200)}`), { code: 'DAEMON_BAD_RESPONSE' }));
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(Object.assign(new Error('Daemon request timed out'), { code: 'DAEMON_TIMEOUT' })));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

export async function daemonStatus() {
  const { socket } = daemonPaths();
  try {
    const info = await unixRequest(socket, 'GET', '/health', undefined, 1500);
    return { running: true, ...info, socket };
  } catch {
    return { running: false, socket };
  }
}

export async function daemonStop() {
  const { socket, meta, lock } = daemonPaths();
  try {
    await unixRequest(socket, 'POST', '/shutdown', {}, 4000);
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const st = await daemonStatus();
      if (!st.running) break;
      await new Promise((r) => setTimeout(r, 40));
    }
    return { stopped: true, socket };
  } catch {
    await rm(socket, { force: true }).catch(() => {});
    await rm(meta, { force: true }).catch(() => {});
    await rm(lock, { force: true }).catch(() => {});
    return { stopped: false, cleaned: true, socket };
  }
}

function isPidAlive(pid) {
  if (!pid || !Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

async function acquireLock(lockPath, waitMs = 5000) {
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    try {
      const fh = await open(lockPath, 'wx', 0o600);
      await fh.writeFile(String(process.pid));
      await fh.close();
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      // Treat lock as stale ONLY if its holder PID is dead (never prematurely unlink a live lock!)
      const raw = await readFile(lockPath, 'utf8').catch(() => '');
      const holderPid = Number(raw.trim());
      if (holderPid > 1 && !isPidAlive(holderPid)) {
        await rm(lockPath, { force: true }).catch(() => {});
        continue;
      }
      if (!holderPid) {
        const st = await lstat(lockPath).catch(() => null);
        if (st && Date.now() - st.mtimeMs > 15_000) {
          await rm(lockPath, { force: true }).catch(() => {});
          continue;
        }
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  return false;
}

export async function daemonStart({ waitMs = 5000 } = {}) {
  const paths = daemonPaths();
  await ensureDaemonDir(paths.dir);
  const expectedVersion = await computeCodeHash();

  const cur = await daemonStatus();
  if (cur.running && cur.version === expectedVersion) {
    return { started: false, alreadyRunning: true, ...cur };
  }

  const locked = await acquireLock(paths.lock, waitMs);
  if (!locked) {
    // Another process holds the spawn lock — poll for its healthy daemon instead of spawning a second one.
    const pollDeadline = Date.now() + waitMs;
    while (Date.now() < pollDeadline) {
      const st = await daemonStatus();
      if (st.running && st.version === expectedVersion) return { started: false, alreadyRunning: true, ...st };
      await new Promise((r) => setTimeout(r, 80));
    }
    throw Object.assign(new Error(`Timed out waiting for adw daemon lock (${paths.lock})`), { code: 'ECONNREFUSED' });
  }
  try {
    // Re-check after acquiring lock: another concurrent caller may have already started it!
    const afterLock = await daemonStatus();
    if (afterLock.running && afterLock.version === expectedVersion) {
      return { started: false, alreadyRunning: true, ...afterLock };
    }
    if (afterLock.running && afterLock.version !== expectedVersion) {
      await daemonStop();
    }

    const selfFile = fileURLToPath(import.meta.url);
    let logFd = 'ignore';
    try {
      logFd = openSync(paths.log, 'a', 0o600);
    } catch { /* fall back to ignore */ }

    const child = spawn(process.execPath, [selfFile, '--serve'], {
      detached: true,
      stdio: ['ignore', logFd, logFd],
      env: { ...process.env },
    });
    if (typeof logFd === 'number') closeSync(logFd);
    child.unref();

    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 60));
      const st = await daemonStatus();
      if (st.running) return { started: true, ...st };
    }
    throw Object.assign(new Error(`adw daemon failed to start within timeout (see ${paths.log})`), { code: 'ECONNREFUSED' });
  } finally {
    if (locked) await rm(paths.lock, { force: true }).catch(() => {});
  }
}

/** Resolve all relative paths on the client BEFORE shipping options over IPC to the daemon. */
function normalizeClientOptions(options = {}) {
  const cwd = options.cwd || process.cwd();
  const norm = { ...options, cwd };
  if (norm.docRoot) norm.docRoot = path.resolve(cwd, norm.docRoot);
  if (norm.sharedDir) norm.sharedDir = path.resolve(cwd, norm.sharedDir);
  if (norm.outputDir) norm.outputDir = path.resolve(cwd, norm.outputDir);
  if (norm.sheetOut) norm.sheetOut = path.resolve(cwd, norm.sheetOut);
  if (norm.baselinesDir) norm.baselinesDir = path.resolve(cwd, norm.baselinesDir);
  if (typeof norm.tokens === 'string' && norm.tokens !== 'true') {
    norm.tokens = path.resolve(norm.docRoot || cwd, norm.tokens);
  }
  return norm;
}

function isConnectError(err) {
  return Boolean(err && !err.statusCode && CONNECT_ERR_CODES.has(err.code));
}

export async function executeCheck(targets, options = {}) {
  const normOpts = normalizeClientOptions(options);
  const disableDaemon = Boolean(normOpts.noDaemon || process.env.ADW_NO_DAEMON === '1');
  if (disableDaemon) {
    const res = await runCheck(targets, normOpts);
    return { ...res, daemon: false };
  }
  try {
    const { dir, socket } = daemonPaths();
    await ensureDaemonDir(dir);
    const expectedVersion = await computeCodeHash();
    const st = await daemonStatus();
    if (!st.running || st.version !== expectedVersion) {
      await daemonStart({ waitMs: 5000 });
    }
    // Scale timeout cleanly with estimated jobs × (a11y adds ~0.8s/page)
    const nTargets = Math.max(1, targets?.length || 1);
    const nVps = Math.max(1, normOpts.viewports?.length || 2);
    const nThemes = Math.max(1, normOpts.themes?.length || 2);
    const nEng = Math.max(1, normOpts.engines?.length || 1);
    const estJobs = nTargets * nVps * nThemes * nEng;
    const perJobMs = normOpts.a11y || normOpts.a11yAll ? 20_000 : 10_000;
    const reqTimeout = Math.max(120_000, estJobs * perJobMs);
    const res = await unixRequest(socket, 'POST', '/check', { targets, options: normOpts }, reqTimeout);
    return { ...res, daemon: true };
  } catch (err) {
    // Only fall back to in-process on socket connection/permission errors; re-throw real daemon errors!
    if (!isConnectError(err)) throw err;
    const res = await runCheck(targets, normOpts);
    return { ...res, daemon: false };
  }
}

export async function executeInspect(target, options = {}) {
  const normOpts = normalizeClientOptions(options);
  const disableDaemon = Boolean(normOpts.noDaemon || process.env.ADW_NO_DAEMON === '1');
  if (disableDaemon) {
    return runInspect(target, normOpts);
  }
  try {
    const { dir, socket } = daemonPaths();
    await ensureDaemonDir(dir);
    const expectedVersion = await computeCodeHash();
    const st = await daemonStatus();
    if (!st.running || st.version !== expectedVersion) {
      await daemonStart({ waitMs: 5000 });
    }
    return await unixRequest(socket, 'POST', '/inspect', { target, options: normOpts }, 45_000);
  } catch (err) {
    if (!isConnectError(err)) throw err;
    return runInspect(target, normOpts);
  }
}

/** Daemon server entrypoint (only invoked when daemon.mjs is run directly with `--serve`). */
async function serveDaemon() {
  const { dir, socket, meta } = daemonPaths();
  await ensureDaemonDir(dir);
  const daemonVersion = await computeCodeHash();

  // If a healthy daemon with the same code hash is already answering, exit cleanly without stealing its socket!
  try {
    const existing = await unixRequest(socket, 'GET', '/health', undefined, 800);
    if (existing?.ok && existing.version === daemonVersion) {
      process.exit(0);
    }
  } catch { /* no live daemon; safe to replace stale socket */ }

  await rm(socket, { force: true }).catch(() => {});

  // Cache launch PROMISES per engine so concurrent requests + pre-warm NEVER launch two Chromiums!
  const browserPromises = new Map();
  let requests = 0;
  let inflight = 0;
  let lastActivity = Date.now();
  const startedAt = new Date().toISOString();
  let socketInode = null;

  const getBrowser = (engine) => {
    const existing = browserPromises.get(engine);
    if (existing) {
      return existing.then((b) => {
        if (b && b.isConnected()) return b;
        browserPromises.delete(engine);
        return getBrowser(engine);
      });
    }
    const p = launchBrowser(engine)
      .then((b) => {
        b.on('disconnected', () => {
          if (browserPromises.get(engine) === p) browserPromises.delete(engine);
        });
        return b;
      })
      .catch((err) => {
        if (browserPromises.get(engine) === p) browserPromises.delete(engine);
        throw err;
      });
    browserPromises.set(engine, p);
    return p;
  };

  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    clearInterval(idleTimer);
    // Drain in-flight requests up to 10s before closing browsers
    const drainDeadline = Date.now() + 10_000;
    while (inflight > 0 && Date.now() < drainDeadline) {
      await new Promise((r) => setTimeout(r, 50));
    }
    const settled = await Promise.allSettled([...browserPromises.values()]);
    for (const s of settled) {
      if (s.status === 'fulfilled') await s.value.close().catch(() => {});
    }
    browserPromises.clear();
    server.close();
    // Only unlink socket if its inode still belongs to THIS daemon
    try {
      const curSt = await lstat(socket);
      if (socketInode === null || curSt.ino === socketInode) {
        await rm(socket, { force: true }).catch(() => {});
      }
    } catch { /* already gone */ }
    await rm(meta, { force: true }).catch(() => {});
    process.exit(0);
  }

  const idleTimer = setInterval(() => {
    if (inflight === 0 && Date.now() - lastActivity > DEFAULT_IDLE_MS) void shutdown();
  }, 30_000);
  idleTimer.unref();

  const readBody = (req) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      req.on('data', (c) => {
        total += c.length;
        if (total > 2_000_000) return reject(new Error('Request too large'));
        chunks.push(c);
      });
      req.on('end', () => {
        try {
          resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
        } catch (e) {
          reject(e);
        }
      });
      req.on('error', reject);
    });

  const server = http.createServer(async (req, res) => {
    lastActivity = Date.now();
    const send = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    try {
      if (req.method === 'GET' && req.url === '/health') {
        return send(200, {
          ok: true,
          pid: process.pid,
          version: daemonVersion,
          checkoutId: CHECKOUT_ID,
          startedAt,
          requests,
          inflight,
          engines: [...browserPromises.keys()],
          idleMs: Date.now() - lastActivity,
        });
      }
      if (req.method === 'POST' && req.url === '/shutdown') {
        send(200, { ok: true, shuttingDown: true });
        setImmediate(() => void shutdown());
        return;
      }
      if (req.method === 'POST' && req.url === '/check') {
        requests++;
        inflight++;
        const ac = new AbortController();
        res.once('close', () => {
          if (!res.writableEnded) ac.abort();
        });
        try {
          const { targets, options } = await readBody(req);
          const result = await runCheck(targets, { ...options, getBrowser, signal: ac.signal });
          if (ac.signal.aborted) return;
          return send(200, result);
        } finally {
          inflight--;
          lastActivity = Date.now();
        }
      }
      if (req.method === 'POST' && req.url === '/inspect') {
        requests++;
        inflight++;
        try {
          const { target, options } = await readBody(req);
          const result = await runInspect(target, { ...options, getBrowser });
          return send(200, result);
        } finally {
          inflight--;
          lastActivity = Date.now();
        }
      }
      return send(404, { error: 'Not found' });
    } catch (e) {
      return send(500, { error: e.message || String(e), code: e.code || 'INTERNAL' });
    }
  });

  server.listen(socket, async () => {
    await chmod(socket, 0o600).catch(() => {});
    const st = await lstat(socket).catch(() => null);
    socketInode = st?.ino ?? null;
    await writeFile(meta, JSON.stringify({ pid: process.pid, version: daemonVersion, checkoutId: CHECKOUT_ID, socket, startedAt }) + '\n', { mode: 0o600 }).catch(() => {});
    // Pre-warm Chromium safely via the shared Promise cache
    getBrowser('chromium').catch((err) => console.error('[adw-daemon] pre-warm failed:', err.message));
  });

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain && process.argv.includes('--serve')) {
  serveDaemon().catch((e) => {
    console.error('[adw-daemon] fatal:', e);
    process.exit(1);
  });
}
