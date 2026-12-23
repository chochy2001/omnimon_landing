// Regression guard for issue #69: re-consenting after withdrawing consent
// must re-enable PostHog capture in the same session (opt_in_capturing),
// without a reload. The bug left the tracker opted out forever while the
// banner showed accepted=true.
//
// Runs against the built site served by `astro preview`, with the
// posthog-js bundle chunk replaced by an in-page recording stub, so no
// analytics request leaves the machine. The stub mirrors the capture
// contract of the real client: init registers a pageview when
// capture_pageview is on, opt_out/opt_in flip the capture gate.
//
// Requires dist/ built from the current sources with PUBLIC_POSTHOG_KEY
// set (the analytics component only mounts with a key; CI builds first,
// as for legal_a11y.test.ts). When the built HTML does not mount the
// component this file builds once with a throwaway key; the no-key
// privacy gate itself is covered by legal_a11y.test.ts.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { spawn, type Subprocess } from 'bun';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

const root = join(import.meta.dir, '../..');
const distDir = join(root, 'dist');
let port = 0;
let origin = '';

const STUB = `
const events = (window.__phEvents ??= []);
let optedOut = false;
window.__phOptedOut = () => optedOut;
const client = {
  init(_key, cfg) {
    events.push('init');
    if (cfg && cfg.capture_pageview) events.push('pageview');
  },
  opt_out_capturing() { optedOut = true; events.push('opt_out'); },
  opt_in_capturing() { optedOut = false; events.push('opt_in'); },
  capture(name) { if (!optedOut) events.push('capture:' + String(name)); },
  has_opted_out_capturing() { return optedOut; },
};
export default client;
`;

let server: Subprocess;
let browser: Browser;

// The analytics chunks are emitted even when no key is configured; only
// the HTML reference proves the component actually mounted (no key, no
// tracker — the privacy gate). Detect that, not the bundle contents.
function analyticsMounted(): boolean {
  const index = join(distDir, 'index.html');
  if (!existsSync(index)) return false;
  return readFileSync(index, 'utf8').includes('/_astro/PostHogInit');
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (address === null || typeof address === 'string') {
        probe.close();
        reject(new Error('could not allocate a free port'));
        return;
      }
      const free = address.port;
      probe.close(() => resolve(free));
    });
  });
}

async function newPage(): Promise<{ context: BrowserContext; page: Page }> {
  const context: BrowserContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(() => {
    try {
      localStorage.setItem('omnimon-theme', 'light');
    } catch {
      // storage blocked: the flow below still exercises the banner defaults
    }
  });
  // The component's own chunk also names opt_in_capturing (the fix under
  // test calls it), so the library chunk is identified by exclusion: the
  // only other chunk carrying the full client API surface.
  const ownChunk = new URL(
    readFileSync(join(distDir, 'index.html'), 'utf8').match(/\/_astro\/[^"]*PostHogInit[^"]*\.js/)?.[0] ?? '/_astro/PostHogInit.js',
    origin,
  ).pathname;
  await context.route('**/_astro/*.js', async (route) => {
    const url = new URL(route.request().url());
    const file = join(distDir, url.pathname);
    if (existsSync(file)) {
      const body = readFileSync(file, 'utf8');
      if (url.pathname !== ownChunk && body.includes('opt_in_capturing')) {
        await route.fulfill({ contentType: 'text/javascript', body: STUB });
        return;
      }
      await route.fulfill({ contentType: 'text/javascript', body });
      return;
    }
    await route.continue();
  });
  const page: Page = await context.newPage();
  return { context, page };
}

async function phEvents(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const events = Reflect.get(window, '__phEvents');
    return Array.isArray(events) ? (events as string[]) : [];
  });
}

async function waitForEvent(page: Page, name: string): Promise<void> {
  await page.waitForFunction(
    (eventName) => {
      const events = Reflect.get(window, '__phEvents');
      return Array.isArray(events) && events.includes(eventName);
    },
    name,
    { timeout: 5_000 },
  );
}

describe('cookie consent reactivation (issue #69)', () => {
  beforeAll(async () => {
    if (!analyticsMounted()) {
      const build = spawnSync('bun', ['run', 'build'], {
        cwd: root,
        env: { ...process.env, PUBLIC_POSTHOG_KEY: 'phc_test_reactivation' },
        stdio: 'ignore',
      });
      if (build.status !== 0) throw new Error('test build with PUBLIC_POSTHOG_KEY failed');
    }
    if (!analyticsMounted()) {
      throw new Error('analytics component not mounted after build: the reactivation flow cannot run');
    }
    port = await freePort();
    origin = `http://127.0.0.1:${port}`;
    // astro preview runs as a detached daemon: clear any leftover one first.
    await spawn({ cmd: ['bun', 'run', 'astro', 'preview', 'stop'], cwd: root, stdout: 'ignore', stderr: 'ignore' }).exited;
    server = spawn({
      cmd: ['bun', 'run', 'preview', '--', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      cwd: root,
      stdout: 'ignore',
      stderr: 'ignore',
    });
    // Ready means OUR html answered, not just any HTTP 200 on the port.
    let ready = false;
    for (let attempt = 0; attempt < 300 && !ready; attempt += 1) {
      try {
        const html = await (await fetch(origin)).text();
        ready = html.includes('data-omnimon-cookie-banner');
      } catch {
        await Bun.sleep(100);
      }
    }
    if (!ready) throw new Error('Astro preview did not become ready');
    browser = await chromium.launch({ headless: true });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    server?.kill();
    await server?.exited;
    await spawn({ cmd: ['bun', 'run', 'astro', 'preview', 'stop'], cwd: root, stdout: 'ignore', stderr: 'ignore' }).exited;
  }, 30_000);

  test('accept -> withdraw -> re-accept re-enables capture without reload', async () => {
    const { context, page } = await newPage();
    try {
      await page.goto(`${origin}/es/`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-omnimon-banner-accept]').click();
      await waitForEvent(page, 'init');
      expect(await phEvents(page)).toContain('pageview');

      // Withdraw: reopen preferences from the footer, uncheck analytics, save.
      await page.locator('footer [data-omnimon-cookie-reopen]').click();
      const analytics = page.locator('[data-omnimon-prefs-analytics]');
      expect(await analytics.isChecked()).toBe(true);
      await analytics.uncheck();
      await page.locator('[data-omnimon-prefs-save]').click();
      await waitForEvent(page, 'opt_out');

      // Re-accept in the same session: capture must come back (opt_in),
      // with no reload in between (issue #69).
      await page.locator('footer [data-omnimon-cookie-reopen]').click();
      await analytics.check();
      await page.locator('[data-omnimon-prefs-save]').click();
      // An opt_in must land AFTER the opt_out; the first acceptance also
      // opts in (right after init), so a bare presence check is too weak.
      await page.waitForFunction(
        () => {
          const events = Reflect.get(window, '__phEvents');
          return (
            Array.isArray(events) &&
            events.indexOf('opt_out') >= 0 &&
            events.lastIndexOf('opt_in') > events.indexOf('opt_out')
          );
        },
        undefined,
        { timeout: 5_000 },
      );

      const events = await phEvents(page);
      expect(events.lastIndexOf('opt_in')).toBeGreaterThan(events.indexOf('opt_out'));
      expect(await page.evaluate(() => Reflect.get(window, '__phOptedOut')())).toBe(false);

      // The next navigation captures again (fresh init + pageview).
      await page.goto(`${origin}/es/privacy/`, { waitUntil: 'domcontentloaded' });
      await waitForEvent(page, 'pageview');
    } finally {
      await context.close();
    }
  }, 60_000);
});
