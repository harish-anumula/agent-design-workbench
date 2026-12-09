// Git-aware changed target resolver for `adw check --changed` / `adw shot --changed` / `adw pack --changed`.
// Hardened:
//  - Rejects `--base` starting with `-` and resolves commits via `git rev-parse --verify --end-of-options <ref>^{commit}`
//    before calling `git diff ... --` (prevents git option injection like `--output=...`).
//  - Never swallows git errors into silent "no-changes"; returns `{ mode: 'all', warning }` on git failures.
//  - Scopes frame-mode `git status` with a pathspec and uses a strict global-deps list so unrelated
//    repo files (README.md, src/, package-lock.json) don't falsely force checking every frame.
import { execFile } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const IGNORED_TOP_DIRS = new Set(['baselines', '.adw-out', 'pack', 'node_modules', '.git']);
const FRAME_GLOBAL_TOP = new Set(['shared', 'assets', 'public', 'static', 'fonts', 'images', 'img', 'adw.json']);

async function git(args, cwd) {
  const { stdout } = await execFileAsync('git', args, { cwd, maxBuffer: 16 * 1024 * 1024, timeout: 15_000 });
  return stdout;
}

function parsePorcelainZ(buf) {
  const files = [];
  const entries = buf.split('\0');
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || entry.length < 4) continue;
    const status = entry.slice(0, 2);
    const p1 = entry.slice(3);
    if (p1) files.push(p1);
    if (status[0] === 'R' || status[0] === 'C' || status[1] === 'R' || status[1] === 'C') {
      const p2 = entries[++i];
      if (p2) files.push(p2);
    }
  }
  return files;
}

async function resolveSafeBaseCommit(base, gitRoot) {
  if (typeof base !== 'string' || !base.trim()) {
    throw Object.assign(new Error('Empty --base ref'), { code: 'INVALID' });
  }
  if (base.startsWith('-')) {
    throw Object.assign(new Error(`Invalid --base ref "${base}": cannot start with "-"`), { code: 'INVALID' });
  }
  try {
    const sha = (await git(['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`], gitRoot)).trim();
    if (!/^[0-9a-f]{40}$/i.test(sha)) {
      throw new Error(`Resolved ref is not a commit SHA: ${sha}`);
    }
    return sha;
  } catch (e) {
    throw Object.assign(new Error(`Invalid --base commit "${base}": ${e.message}`), { code: 'INVALID' });
  }
}

export async function resolveChangedTargets(docInfo, options = {}) {
  const docRoot = await realpath(docInfo.root);
  let gitRoot;
  try {
    const top = (await git(['rev-parse', '--show-toplevel'], docRoot)).trim();
    gitRoot = await realpath(top);
  } catch {
    return {
      mode: 'all',
      warning: 'Not inside a git repository — checking all targets.',
      changedFiles: [],
    };
  }

  // Validate --base upfront even before status so invalid/hostile refs always fail loudly
  let baseSha = null;
  if (options.base) {
    baseSha = await resolveSafeBaseCommit(options.base, gitRoot);
  }

  const relDocFromGit = path.relative(gitRoot, docRoot);
  const pathspec = !options.isApp && relDocFromGit && !relDocFromGit.startsWith('..') ? [relDocFromGit] : [];
  const changedSet = new Set();

  // 1. Working tree + staged + untracked files (fail-open to 'all' with warning if git status fails!)
  try {
    const statusArgs = ['status', '--porcelain=v1', '-z', '-uall', ...(pathspec.length ? ['--', ...pathspec] : [])];
    const statusOut = await git(statusArgs, gitRoot);
    for (const f of parsePorcelainZ(statusOut)) changedSet.add(f);
  } catch (e) {
    return {
      mode: 'all',
      warning: `git status failed (${e.message}) — falling back to checking all targets.`,
      changedFiles: [],
    };
  }

  // 2. Branch diff against merge-base when --base <ref> is supplied
  if (baseSha) {
    try {
      const diffArgs = ['diff', '--name-only', '-z', '--merge-base', baseSha, '--', ...pathspec];
      const diffOut = await git(diffArgs, gitRoot);
      for (const f of diffOut.split('\0').filter(Boolean)) changedSet.add(f);
    } catch {
      try {
        const diffArgs = ['diff', '--name-only', '-z', baseSha, '--', ...pathspec];
        const diffOut = await git(diffArgs, gitRoot);
        for (const f of diffOut.split('\0').filter(Boolean)) changedSet.add(f);
      } catch (e) {
        return {
          mode: 'all',
          warning: `git diff against ${options.base} failed (${e.message}) — falling back to checking all targets.`,
          changedFiles: [...changedSet],
        };
      }
    }
  }

  const existingFrameIds = new Set((docInfo.frames || []).map((f) => f.id));
  const tokensRel =
    typeof docInfo.config?.tokens === 'string'
      ? path.normalize(docInfo.config.tokens).replace(/^\.\//, '')
      : null;

  const changedFiles = [...changedSet];
  const matchedFrames = new Set();
  let checkAll = false;

  for (const repoRel of changedFiles) {
    const abs = path.resolve(gitRoot, repoRel);
    const relToDoc = path.relative(docRoot, abs);

    if (options.isApp) {
      // In app mode, ignore purely frame/output edits under docRoot; any other file change triggers app routes
      if (!relToDoc.startsWith('..') && !path.isAbsolute(relToDoc)) {
        const top = relToDoc.split(path.sep).filter(Boolean)[0];
        if (top === 'frames' || IGNORED_TOP_DIRS.has(top)) continue;
      }
      checkAll = true;
      continue;
    }

    // Frame mode: ignore files outside docRoot
    if (relToDoc.startsWith('..') || path.isAbsolute(relToDoc)) continue;
    const parts = relToDoc.split(path.sep).filter(Boolean);
    if (!parts.length || IGNORED_TOP_DIRS.has(parts[0])) continue;

    if (parts[0] === 'frames' && parts.length >= 2) {
      const frameId = parts[1];
      if (existingFrameIds.has(frameId)) matchedFrames.add(frameId);
      continue;
    }

    // Only workspace-affecting files (shared/, adw.json, configured tokens file, assets/) widen to all frames
    const normRel = parts.join('/');
    if (FRAME_GLOBAL_TOP.has(parts[0]) || (tokensRel && normRel === tokensRel)) {
      checkAll = true;
    }
  }

  if (checkAll) return { mode: 'all', changedFiles };
  if (matchedFrames.size > 0) return { mode: 'frames', frameIds: [...matchedFrames].sort(), changedFiles };
  return { mode: 'none', changedFiles };
}
