// Regression guards for the consent lifecycle of the analytics client:
//
// - issue #69: re-consenting after withdrawing consent must re-enable
//   capture in the same session (opt_in_capturing), without a reload.
// - a withdrawal that lands while the posthog-js chunk is still loading
//   must win: nothing may be initialised, persisted as opted in, or sent
//   to any PostHog host, and a later re-grant must work.
// - no exception autocapture: the client is configured with
//   capture_exceptions false, so a remote project setting cannot turn it on.
//
// The analytics component only mounts in builds that carry
// PUBLIC_POSTHOG_KEY, so this file builds once with a throwaway key into
// its own temp directory (never over dist/, which would then ship the fake
// key on a manual upload) and serves that build with a small static
// server. Analytics requests never leave the machine: the library chunk is
// either replaced by a recording stub or the real client runs with every
// PostHog host intercepted.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

const root = join(import.meta.dir, '../..');
let outDir = '';
let origin = '';
let server: Server;
let browser: Browser;

const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
  '.woff2': 'font/woff2',
};

const STUB = `
const events = (window.__phEvents ??= []);
let optedOut = false;
window.__phOptedOut = () => optedOut;
const client = {
  init(_key, cfg) {
    window.__phConfig = cfg;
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

function ownChunkPath(): string {
  const html = readFileSync(join(outDir, 'index.html'), 'utf8');
  const match = html.match(/\/_astro\/[^"]*PostHogInit[^"]*\.js/)?.[0];
  if (!match) throw new Error('analytics component not mounted: the build did not carry the key');
  return match;
}

type Gate = { promise: Promise<void>; open: () => void };
function gate(): Gate {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

interface Opts {
  stub: boolean;
  hold?: Gate;
}

async function newPage(opts: Opts): Promise<{ context: BrowserContext; page: Page; posthogHits: string[] }> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(() => {
    try {
      localStorage.setItem('omnimon-theme', 'light');
    } catch {
      // storage blocked: the flow below still exercises the banner defaults
    }
  });
  const posthogHits: string[] = [];
  // Every PostHog host is intercepted and answered locally: nothing real is sent.
  await context.route(/^https?:\/\/[^/]*posthog\.com\//, async (route) => {
    posthogHits.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  const own = new URL(ownChunkPath(), origin).pathname;
  await context.route('**/_astro/*.js', async (route) => {
    const url = new URL(route.request().url());
    const file = join(outDir, url.pathname);
    if (!existsSync(file)) return route.continue();
    const body = readFileSync(file, 'utf8');
    // The component's own chunk also names opt_in_capturing, so the library
    // chunk is identified by exclusion.
    const isLibrary = url.pathname !== own && body.includes('opt_in_capturing');
    if (isLibrary) {
      if (opts.hold) await opts.hold.promise;
      return route.fulfill({ contentType: 'text/javascript', body: opts.stub ? STUB : body });
    }
    return route.fulfill({ contentType: 'text/javascript', body });
  });
  const page = await context.newPage();
  return { context, page, posthogHits };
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

async function storedAccepted(page: Page): Promise<unknown> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('omnimon-cookie-consent');
    return raw ? (JSON.parse(raw) as { accepted?: unknown }).accepted : null;
  });
}

async function withdraw(page: Page): Promise<void> {
  await page.locator('footer [data-omnimon-cookie-reopen]').click();
  const analytics = page.locator('[data-omnimon-prefs-analytics]');
  await analytics.uncheck();
  await page.locator('[data-omnimon-prefs-save]').click();
  await page.waitForFunction(
    () => localStorage.getItem('omnimon-cookie-consent')?.includes('"accepted":false') === true,
  );
}

async function regrant(page: Page): Promise<void> {
  await page.locator('footer [data-omnimon-cookie-reopen]').click();
  await page.locator('[data-omnimon-prefs-analytics]').check();
  await page.locator('[data-omnimon-prefs-save]').click();
  await page.waitForFunction(
    () => localStorage.getItem('omnimon-cookie-consent')?.includes('"accepted":true') === true,
  );
}

describe('consent lifecycle of the analytics client', () => {
  beforeAll(async () => {
    // Inside the checkout: the build renames files into outDir, which fails when
    // the system temp dir is on another filesystem.
    const scratch = join(root, 'node_modules/.cache');
    mkdirSync(scratch, { recursive: true });
    outDir = mkdtempSync(join(scratch, 'omnimon-landing-consent-'));
    const build = spawnSync('bunx', ['astro', 'build', '--outDir', outDir], {
      cwd: root,
      env: { ...process.env, PUBLIC_POSTHOG_KEY: 'phc_test_reactivation' },
      encoding: 'utf8',
    });
    expect(build.status, String(build.stderr).slice(-400)).toBe(0);
    ownChunkPath();
    server = createServer((req, res) => {
      const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
      let file = join(outDir, pathname);
      if (existsSync(file) && !extname(file)) file = join(file, 'index.html');
      if (!existsSync(file)) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    browser = await chromium.launch({ headless: true });
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    server?.close();
    if (outDir) rmSync(outDir, { recursive: true, force: true });
  }, 30_000);

  test('the test build never touches dist/', () => {
    expect(outDir.startsWith(join(root, 'dist'))).toBe(false);
    expect(existsSync(join(outDir, 'index.html'))).toBe(true);
  });

  test('accept -> withdraw -> re-accept re-enables capture without reload (issue #69)', async () => {
    const { context, page } = await newPage({ stub: true });
    try {
      await page.goto(`${origin}/es/`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-omnimon-banner-accept]').click();
      await waitForEvent(page, 'init');
      expect(await phEvents(page)).toContain('pageview');
      // Exception autocapture stays off even if a remote setting asks for it.
      expect(await page.evaluate(() => Reflect.get(Reflect.get(window, '__phConfig'), 'capture_exceptions'))).toBe(false);
      // A first acceptance is not a re-consent: no opt_in event is sent.
      expect(await phEvents(page)).not.toContain('opt_in');

      await withdraw(page);
      await waitForEvent(page, 'opt_out');

      await regrant(page);
      await page.waitForFunction(
        () => {
          const events = Reflect.get(window, '__phEvents');
          return Array.isArray(events) && events.lastIndexOf('opt_in') > events.indexOf('opt_out');
        },
        undefined,
        { timeout: 5_000 },
      );
      const events = await phEvents(page);
      expect(events.lastIndexOf('opt_in')).toBeGreaterThan(events.indexOf('opt_out'));
      // Exactly one pageview marks the renewed consent (issue #69).
      expect(events.slice(events.lastIndexOf('opt_in')).filter((e) => e === 'capture:$pageview')).toHaveLength(1);
      expect(await page.evaluate(() => Reflect.get(window, '__phOptedOut')())).toBe(false);

      await page.goto(`${origin}/es/privacy/`, { waitUntil: 'domcontentloaded' });
      await waitForEvent(page, 'pageview');
    } finally {
      await context.close();
    }
  }, 60_000);

  test('withdrawing while the library chunk loads initialises nothing (stub client)', async () => {
    const hold = gate();
    const { context, page } = await newPage({ stub: true, hold });
    try {
      await page.goto(`${origin}/es/`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-omnimon-banner-accept]').click();
      await withdraw(page);
      hold.open();
      await page.waitForTimeout(1_500);
      expect(await phEvents(page)).toEqual([]);
      expect(await storedAccepted(page)).toBe(false);

      // Granting again later works: init, one pageview, capture on.
      await regrant(page);
      await waitForEvent(page, 'init');
      expect(await phEvents(page)).toContain('pageview');
      expect(await page.evaluate(() => Reflect.get(window, '__phOptedOut')())).toBe(false);
    } finally {
      await context.close();
    }
  }, 60_000);

  test('withdrawing while the real chunk loads sends nothing to any PostHog host', async () => {
    const hold = gate();
    const { context, page, posthogHits } = await newPage({ stub: false, hold });
    try {
      await page.goto(`${origin}/es/`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-omnimon-banner-accept]').click();
      await withdraw(page);
      hold.open();
      await page.waitForTimeout(3_000);
      expect(posthogHits).toEqual([]);
      expect(await storedAccepted(page)).toBe(false);
      // PostHog's own persisted state must not record an opt-in either.
      const persisted = await page.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.startsWith('ph_') || k.includes('posthog')),
      );
      expect(persisted).toEqual([]);

      // Re-granting later works: the real client starts and talks to its host.
      await regrant(page);
      await page.waitForFunction(() => localStorage.getItem('omnimon-cookie-consent')?.includes('"accepted":true') === true);
      const deadline = Date.now() + 8_000;
      while (posthogHits.length === 0 && Date.now() < deadline) await page.waitForTimeout(200);
      expect(posthogHits.length).toBeGreaterThan(0);
    } finally {
      await context.close();
    }
  }, 60_000);
});
