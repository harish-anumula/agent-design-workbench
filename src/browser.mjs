// Smart Playwright browser launcher with system Chrome/Edge fallback.
import { chromium, webkit } from 'playwright';

const LAUNCH_CACHE = new Map();

export async function launchBrowser(engine = 'chromium') {
  if (engine === 'webkit') {
    const execPath = process.env.ADW_WEBKIT_EXECUTABLE || undefined;
    return webkit.launch({ headless: true, ...(execPath ? { executablePath: execPath } : {}) });
  }
  if (engine !== 'chromium') {
    throw Object.assign(new Error(`Unsupported browser engine "${engine}". Use "chromium" or "webkit".`), {
      code: 'INVALID',
    });
  }

  const explicit = process.env.ADW_CHROMIUM_EXECUTABLE || process.env.WORKBENCH_CHROMIUM_EXECUTABLE;
  if (explicit) {
    return chromium.launch({ headless: true, executablePath: explicit });
  }

  const cachedStrategy = LAUNCH_CACHE.get('chromium');
  if (cachedStrategy) {
    return chromium.launch({ headless: true, ...cachedStrategy });
  }

  const attempts = [{}, { channel: 'chrome' }, { channel: 'msedge' }];
  let lastErr;
  for (const opts of attempts) {
    try {
      const browser = await chromium.launch({ headless: true, ...opts });
      LAUNCH_CACHE.set('chromium', opts);
      return browser;
    } catch (e) {
      lastErr = e;
    }
  }
  throw Object.assign(
    new Error(
      `Failed to launch Chromium (tried Playwright Chromium, Chrome, Edge): ${lastErr?.message || lastErr}`
    ),
    { code: 'BROWSER_LAUNCH_FAILED' }
  );
}
