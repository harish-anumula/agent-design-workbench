// SIMD pixel-diffing wrapper powered by odiff-bin.
// Supports fast standalone comparison, PNG dimension reporting on layout-diff, and baseline gating.
import { copyFile, lstat, mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { compare } from 'odiff-bin';

async function fileExists(p) {
  try {
    return (await lstat(p)).isFile();
  } catch {
    return false;
  }
}

async function readPngSize(filePath) {
  try {
    const fh = await open(filePath, 'r');
    try {
      const buf = Buffer.alloc(24);
      const { bytesRead } = await fh.read(buf, 0, 24, 0);
      if (bytesRead >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
      }
      return null;
    } finally {
      await fh.close();
    }
  } catch {
    return null;
  }
}

/**
 * Compare two PNG/JPG/WebP images via odiff SIMD.
 * Returns { ok, match, reason?, diffCount?, diffPercentage?, diffImage?, baseSize?, currentSize? }
 */
export async function diffImages(basePath, currentPath, options = {}) {
  const baseAbs = path.resolve(basePath);
  const curAbs = path.resolve(currentPath);
  if (!(await fileExists(baseAbs))) {
    throw Object.assign(new Error(`Baseline image not found: ${baseAbs}`), { code: 'NOT_FOUND' });
  }
  if (!(await fileExists(curAbs))) {
    throw Object.assign(new Error(`Current image not found: ${curAbs}`), { code: 'NOT_FOUND' });
  }

  const threshold = options.threshold ?? 0.1;
  const maxDiffPct = options.maxDiffPct ?? 0.1;
  const diffOut = options.diffOut ? path.resolve(options.diffOut) : null;
  if (diffOut) await mkdir(path.dirname(diffOut), { recursive: true });

  const result = await compare(baseAbs, curAbs, diffOut || undefined, {
    threshold,
    antialiasing: options.antialiasing ?? true,
    failOnLayoutDiff: options.failOnLayoutDiff ?? true,
  });

  if (result.match) {
    return { ok: true, match: true, diffCount: 0, diffPercentage: 0, base: baseAbs, current: curAbs };
  }

  if (result.reason === 'layout-diff') {
    const [baseSize, currentSize] = await Promise.all([readPngSize(baseAbs), readPngSize(curAbs)]);
    return {
      ok: false,
      match: false,
      reason: 'layout-diff',
      base: baseAbs,
      current: curAbs,
      ...(baseSize ? { baseSize } : {}),
      ...(currentSize ? { currentSize } : {}),
      message:
        baseSize && currentSize
          ? `Image dimensions differ: baseline ${baseSize.width}x${baseSize.height} vs current ${currentSize.width}x${currentSize.height}`
          : 'Image dimensions differ',
    };
  }

  const pct = Number((result.diffPercentage ?? 0).toFixed(4));
  const ok = pct <= maxDiffPct;
  const diffExists = diffOut ? await fileExists(diffOut) : false;
  return {
    ok,
    match: false,
    reason: result.reason || 'pixel-diff',
    diffCount: result.diffCount ?? 0,
    diffPercentage: pct,
    maxDiffPct,
    base: baseAbs,
    current: curAbs,
    ...(diffExists && !ok ? { diffImage: diffOut } : {}),
  };
}

/**
 * Compare a check's captured screenshot against baselines/<key>.png,
 * or update the baseline when updateBaseline=true.
 */
export async function checkOrUpdateBaseline(baselinesDir, key, screenshotPath, options = {}) {
  await mkdir(baselinesDir, { recursive: true });
  const basePath = path.join(baselinesDir, `${key}.png`);
  if (options.updateBaseline) {
    await copyFile(screenshotPath, basePath);
    return { ok: true, action: 'updated', baseline: basePath };
  }
  if (!(await fileExists(basePath))) {
    return {
      ok: false,
      action: 'missing-baseline',
      baseline: basePath,
      hint: 'Run with --update-baseline to save initial reference.',
    };
  }
  const diffOut = options.diffDir ? path.join(options.diffDir, `${key}.diff.png`) : null;
  const res = await diffImages(basePath, screenshotPath, {
    threshold: options.threshold,
    maxDiffPct: options.maxDiffPct,
    diffOut,
  });
  return { ...res, action: 'compared', baseline: basePath };
}
