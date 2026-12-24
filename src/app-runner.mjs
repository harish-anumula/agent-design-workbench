// Managed live-app dev server lifecycle for `adw check app` / `adw shot app` / `adw pack app`.
// Hardened:
//  - Per-run pidfiles (.adw-out/app-<ownerPid>.pid) storing { pid, ownerPid, lstart }; only reaps
//    if ownerPid is dead (ESRCH) AND child process lstart matches (never kills unrelated PIDs!).
//  - Probes fixed-port readyUrl BEFORE spawning and throws PORT_BUSY if occupied without --reuse.
//  - Handles spawn errors cleanly (never crashes long-lived MCP), re-raises SIGINT/SIGTERM/SIGHUP
//    after cleaning up process groups (polling -pid so worker children are guaranteed dead).
//  - Deduplicates route target IDs cleanly with slugWithHash.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { openSync, closeSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

const activeCleanupFns = new Set();
const signalHandlers = new Map();

function ensureSignalHandlers() {
  if (signalHandlers.size > 0) return;
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    const handler = async () => {
      for (const cleanup of [...activeCleanupFns]) {
        await cleanup().catch(() => {});
      }
      for (const [s, fn] of signalHandlers.entries()) {
        process.removeListener(s, fn);
      }
      signalHandlers.clear();
      // Re-raise so the shell/MCP host sees the exact termination signal cleanly
      try {
        process.kill(process.pid, sig);
      } catch {
        process.exit(sig === 'SIGINT' ? 130 : 143);
      }
    };
    signalHandlers.set(sig, handler);
    process.on(sig, handler);
  }
}

function registerCleanup(fn) {
  activeCleanupFns.add(fn);
  ensureSignalHandlers();
  return () => {
    activeCleanupFns.delete(fn);
    if (activeCleanupFns.size === 0) {
      for (const [s, h] of signalHandlers.entries()) process.removeListener(s, h);
      signalHandlers.clear();
    }
  };
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function assertLoopbackUrl(rawUrl, allowExternal = false) {
  const parsed = new URL(rawUrl);
  if (!allowExternal && !LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw Object.assign(new Error(`Refusing non-loopback app.url "${rawUrl}" without --allow-external.`), {
      code: 'INVALID',
    });
  }
  return parsed;
}

async function probeUrl(url, timeoutMs = 1500) {
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    res.body?.cancel?.().catch(() => {});
    return res.status < 500;
  } catch {
    return false;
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

function isGroupAlive(pid) {
  if (!pid || !Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(-pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

async function getProcessStartTime(pid) {
  if (process.platform === 'win32') return null;
  try {
    const { stdout } = await execFileAsync('ps', ['-o', 'lstart=', '-p', String(pid)], { timeout: 1500 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function killProcessGroup(pid, expectedLstart = null) {
  if (!pid || !Number.isInteger(pid) || pid <= 1) return;
  if (expectedLstart) {
    const actual = await getProcessStartTime(pid);
    if (!actual || actual !== expectedLstart) return; // PID reused by unrelated process — never kill!
  }
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    if (!isGroupAlive(pid)) return;
  }
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (!isGroupAlive(pid)) return;
    await new Promise((r) => setTimeout(r, 80));
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch { /* already gone */ }
}

/**
 * Reap ONLY orphaned app-*.pid files whose ownerPid is dead AND whose child lstart still matches.
 * Never touches active sibling runs' pidfiles or unrelated recycled PIDs!
 */
async function reapOrphanPids(outDir) {
  let names;
  try {
    names = await readdir(outDir);
  } catch {
    return;
  }
  for (const name of names) {
    if (!/^app-\d+\.pid$/.test(name)) continue;
    const file = path.join(outDir, name);
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8'));
      if (parsed?.ownerPid && isPidAlive(parsed.ownerPid)) continue; // live sibling run!
      if (parsed?.pid && parsed?.lstart) {
        await killProcessGroup(parsed.pid, parsed.lstart);
      }
      await rm(file, { force: true }).catch(() => {});
    } catch {
      await rm(file, { force: true }).catch(() => {});
    }
  }
}

async function readLogTail(logFile, maxBytes = 2500) {
  try {
    const txt = await readFile(logFile, 'utf8');
    return txt.length > maxBytes ? txt.slice(-maxBytes) : txt;
  } catch {
    return '';
  }
}

function buildRouteTargets(baseUrl, routes) {
  const seen = new Map();
  const rawList = routes.map((r) => {
    const clean = r.startsWith('/') ? r : '/' + r;
    const u = new URL(baseUrl + clean);
    const baseSlug =
      clean === '/'
        ? 'root'
        : u.pathname.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'root';
    const baseId = `app-${baseSlug}`;
    return { clean, fullUrl: u.toString(), baseId, hasQuery: Boolean(u.search) };
  });

  // Count collisions on baseId (and always hash if query string present or collision)
  for (const item of rawList) seen.set(item.baseId, (seen.get(item.baseId) || 0) + 1);
  return rawList.map((item) => {
    const needsHash = item.hasQuery || (seen.get(item.baseId) || 0) > 1;
    const hash = createHash('sha256').update(item.clean).digest('hex').slice(0, 6);
    const id = needsHash ? `${item.baseId}-${hash}` : item.baseId;
    return {
      kind: 'url',
      id,
      title: `app ${item.clean}`,
      url: item.fullUrl,
      isAppRoute: true,
    };
  });
}

export async function prepareAppTarget(docInfo, options = {}) {
  const appCfg = docInfo?.config?.app;
  if (!appCfg || typeof appCfg !== 'object' || typeof appCfg.url !== 'string' || !appCfg.url.trim()) {
    throw Object.assign(
      new Error(`No "app" section with "url" found in ${path.join(docInfo?.root || '.', 'adw.json')}.`),
      { code: 'NOT_FOUND' }
    );
  }

  const docRoot = docInfo.root;
  const appCwd = appCfg.cwd ? path.resolve(docRoot, appCfg.cwd) : docRoot;
  const rawRoutes = options.routes && options.routes.length ? options.routes : appCfg.routes || ['/'];
  if (!Array.isArray(rawRoutes) || rawRoutes.some((r) => typeof r !== 'string' || !r.trim())) {
    throw Object.assign(new Error('app.routes must be an array of non-empty route path strings.'), { code: 'INVALID' });
  }
  const routes = rawRoutes.map((r) => (r.startsWith('/') ? r : '/' + r));
  const readyPath = typeof appCfg.readyPath === 'string' && appCfg.readyPath ? appCfg.readyPath : routes[0] || '/';
  if (!readyPath.startsWith('/') || readyPath.startsWith('//') || readyPath.includes('@')) {
    throw Object.assign(new Error(`Invalid app.readyPath "${readyPath}": must be a relative path starting with a single "/".`), {
      code: 'INVALID',
    });
  }
  const readyTimeoutMs = Number(appCfg.readyTimeoutMs) || 30_000;
  const reuse = Boolean(options.reuse) || !appCfg.start;
  const outDir = path.join(docRoot, '.adw-out');
  const pidFile = path.join(outDir, `app-${process.pid}.pid`);
  const logFile = path.join(outDir, `app-${process.pid}.log`);

  let baseUrl;
  let startedServer = false;
  let childPid = null;
  let childLstart = null;
  let unregisterCleanup = () => {};

  if (reuse) {
    if (appCfg.url.includes('{port}')) {
      throw Object.assign(
        new Error('app.url contains "{port}" placeholder; pass a concrete port when using --reuse without app.start.'),
        { code: 'INVALID' }
      );
    }
    baseUrl = appCfg.url.replace(/\/+$/, '');
    assertLoopbackUrl(baseUrl, options.allowExternal);
    const readyUrl = baseUrl + readyPath;
    if (!(await probeUrl(readyUrl, 3000))) {
      throw Object.assign(
        new Error(`App server is not responding at ${readyUrl} (--reuse enabled or no app.start configured).`),
        { code: 'APP_NOT_READY' }
      );
    }
  } else {
    // Verify app.cwd exists BEFORE spawning so spawn never emits an async uncaught ENOENT
    const cwdSt = await lstat(appCwd).catch(() => null);
    if (!cwdSt?.isDirectory()) {
      throw Object.assign(new Error(`app.cwd directory does not exist: ${appCwd}`), { code: 'NOT_FOUND' });
    }

    await mkdir(outDir, { recursive: true });
    await reapOrphanPids(outDir);

    const usesPortTemplate = appCfg.url.includes('{port}') || appCfg.start.includes('{port}');
    const port = usesPortTemplate ? await getFreePort() : Number(new URL(appCfg.url).port) || 80;
    baseUrl = appCfg.url.replace(/\{port\}/g, String(port)).replace(/\/+$/, '');
    assertLoopbackUrl(baseUrl, options.allowExternal);
    const startCmd = appCfg.start.replace(/\{port\}/g, String(port));
    const readyUrl = baseUrl + readyPath;

    // For fixed-port apps without --reuse, fail loudly if another process already occupies the port!
    if (!usesPortTemplate && (await probeUrl(readyUrl, 1000))) {
      throw Object.assign(
        new Error(
          `Port ${port} is already serving ${readyUrl}. Use "{port}" in app.start/app.url for isolated ports, or pass --reuse to check the running server.`
        ),
        { code: 'PORT_BUSY' }
      );
    }

    const logFd = openSync(logFile, 'w', 0o600);
    let child;
    try {
      child = spawn('sh', ['-c', startCmd], {
        cwd: appCwd,
        detached: true,
        stdio: ['ignore', logFd, logFd],
        env: { ...process.env, PORT: String(port) },
      });
    } finally {
      closeSync(logFd);
    }

    let exitedEarly = null;
    child.once('error', (err) => {
      exitedEarly = { code: err.code || 'SPAWN_ERROR', signal: null, message: err.message };
    });
    child.once('exit', (code, signal) => {
      exitedEarly = { code, signal };
    });

    if (child.pid) {
      childPid = child.pid;
      startedServer = true;
      childLstart = await getProcessStartTime(childPid);
      await writeFile(
        pidFile,
        JSON.stringify({
          pid: childPid,
          ownerPid: process.pid,
          lstart: childLstart,
          cmd: startCmd,
          baseUrl,
          startedAt: new Date().toISOString(),
        }) + '\n'
      );
    }

    const stopServer = async () => {
      if (!childPid) return;
      const pid = childPid;
      const lstart = childLstart;
      childPid = null;
      unregisterCleanup();
      await killProcessGroup(pid, lstart);
      await rm(pidFile, { force: true }).catch(() => {});
    };
    unregisterCleanup = registerCleanup(stopServer);

    const deadline = Date.now() + readyTimeoutMs;
    let ready = false;
    while (Date.now() < deadline) {
      if (exitedEarly) {
        const tail = await readLogTail(logFile);
        await stopServer();
        throw Object.assign(
          new Error(
            `App server exited early (code=${exitedEarly.code}, signal=${exitedEarly.signal}${exitedEarly.message ? ', ' + exitedEarly.message : ''}):\n${tail}`
          ),
          { code: 'APP_START_FAILED' }
        );
      }
      if (await probeUrl(readyUrl, 1200)) {
        // Confirm our spawned child stayed alive 200ms after ready (not an EADDRINUSE race!)
        await new Promise((r) => setTimeout(r, 200));
        if (!exitedEarly) {
          ready = true;
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    if (!ready) {
      const tail = await readLogTail(logFile);
      await stopServer();
      throw Object.assign(
        new Error(`App server did not become ready at ${readyUrl} within ${readyTimeoutMs}ms:\n${tail}`),
        { code: 'APP_START_TIMEOUT' }
      );
    }
  }

  for (const r of routes) {
    await probeUrl(baseUrl + r, 15_000);
  }

  const targets = buildRouteTargets(baseUrl, routes);

  const stop = async () => {
    if (startedServer && childPid) {
      const pid = childPid;
      const lstart = childLstart;
      childPid = null;
      unregisterCleanup();
      await killProcessGroup(pid, lstart);
      await rm(pidFile, { force: true }).catch(() => {});
    }
  };

  return {
    targets,
    baseUrl,
    startedServer,
    mask: Array.isArray(appCfg.mask) ? appCfg.mask : [],
    stop,
  };
}
