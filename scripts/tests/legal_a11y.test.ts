// Regression guards for the legal footer, cookie consent and keyboard/a11y
// contracts. Runs against the built site served by `astro preview`, so it
// checks what is actually rendered, not the source.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { spawn, type Subprocess } from 'bun';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

let server: Subprocess;
let browser: Browser;
const port = 4329;
const origin = `http://127.0.0.1:${port}`;
const axeSource = readFileSync(fileURLToPath(new URL('../../node_modules/axe-core/axe.min.js', import.meta.url)), 'utf8');

// Hosts that only analytics or ad tags use. Nothing from this list may be
// requested before the visitor chooses, and the repo must not add one ungated.
const ANALYTICS_HOSTS = [/posthog\.com/, /googletagmanager\.com/, /google-analytics\.com/, /doubleclick\.net/, /connect\.facebook\.net/, /clarity\.ms/, /hotjar/];

const LEGAL = {
  es: { privacy: '/es/privacy', terms: '/es/terms', cookies: '/es/cookies', skip: 'Saltar al contenido' },
  en: { privacy: '/privacy', terms: '/terms', cookies: '/cookies', skip: 'Skip to content' },
};

describe('legal footer, cookie consent and a11y guards', () => {
beforeAll(async () => {
  // astro preview runs as a detached daemon: clear any leftover one first.
  await spawn({ cmd: ['bun', 'run', 'astro', 'preview', 'stop'], cwd: process.cwd(), stdout: 'ignore', stderr: 'ignore' }).exited;
  server = spawn({
    cmd: ['bun', 'run', 'preview', '--', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    cwd: process.cwd(),
    stdout: 'ignore',
    stderr: 'ignore',
  });
  let ready = false;
  for (let attempt = 0; attempt < 300 && !ready; attempt += 1) {
    try {
      ready = (await fetch(origin)).ok;
    } catch {
      await Bun.sleep(100);
    }
  }
  if (!ready) throw new Error('Astro preview did not become ready');
  browser = await chromium.launch({ headless: true });
}, 30_000);

afterAll(async () => {
  await browser?.close();
  server?.kill();
  await server?.exited;
  await spawn({ cmd: ['bun', 'run', 'astro', 'preview', 'stop'], cwd: process.cwd(), stdout: 'ignore', stderr: 'ignore' }).exited;
}, 30_000);

async function newPage(opts: { width?: number; theme?: 'light' | 'dark'; consent?: boolean } = {}) {
  const context: BrowserContext = await browser.newContext({ viewport: { width: opts.width ?? 1280, height: 800 } });
  await context.addInitScript(
    ({ theme, consent }) => {
      try {
        localStorage.setItem('omnimon-theme', theme);
        if (consent) {
          localStorage.setItem('omnimon-cookie-consent', JSON.stringify({ accepted: true, timestamp: Date.now(), version: 1 }));
        }
      } catch {
        // storage blocked: the test still exercises the page without a stored choice
      }
    },
    { theme: opts.theme ?? 'light', consent: opts.consent ?? false },
  );
  const page: Page = await context.newPage();
  return { context, page };
}

test('footer links to privacy, terms and cookies on every route, in both languages', async () => {
  for (const path of ['/es/', '/', LEGAL.es.privacy, LEGAL.en.privacy]) {
    const { context, page } = await newPage();
    try {
      await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
      const lang = path.startsWith('/es') ? 'es' : 'en';
      for (const key of ['privacy', 'terms', 'cookies'] as const) {
        const count = await page.locator(`footer a[href="${LEGAL[lang][key]}"]`).count();
        expect(count, `${path} footer must link ${LEGAL[lang][key]}`).toBeGreaterThan(0);
      }
    } finally {
      await context.close();
    }
  }
});

test('skip link is the first tab stop and its target exists', async () => {
  for (const lang of ['es', 'en'] as const) {
    const { context, page } = await newPage();
    try {
      await page.goto(`${origin}${lang === 'es' ? '/es/' : '/'}`, { waitUntil: 'domcontentloaded' });
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLAnchorElement | null;
        return { text: el?.textContent?.trim() ?? '', href: el?.getAttribute('href') ?? '' };
      });
      expect(focused.text).toBe(LEGAL[lang].skip);
      expect(focused.href).toBe('#main-content');
      expect(await page.locator('#main-content').count()).toBe(1);
    } finally {
      await context.close();
    }
  }
});

test('code blocks that can scroll at 360px are keyboard reachable', async () => {
  const { context, page } = await newPage({ width: 360 });
  try {
    for (const path of ['/es/', '/']) {
      await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
      const tabindexes = await page.$$eval('pre', (els) => els.map((el) => el.getAttribute('tabindex')));
      expect(tabindexes.length).toBeGreaterThan(0);
      for (const value of tabindexes) expect(value).toBe('0');
    }
  } finally {
    await context.close();
  }
});

test('visitor can reopen cookie preferences from the footer after choosing', async () => {
  const { context, page } = await newPage({ consent: true });
  try {
    await page.goto(`${origin}/es/`, { waitUntil: 'domcontentloaded' });
    expect(await page.locator('[data-omnimon-cookie-banner]').isVisible()).toBe(false);
    await page.locator('footer [data-omnimon-cookie-reopen]').click();
    expect(await page.locator('[data-omnimon-cookie-banner]').isVisible()).toBe(true);
    expect(await page.locator('[data-omnimon-cookie-prefs]').isVisible()).toBe(true);
    expect(await page.locator('[data-omnimon-prefs-analytics]').isVisible()).toBe(true);
  } finally {
    await context.close();
  }
});

test('no analytics host is contacted before the visitor chooses', async () => {
  const { context, page } = await newPage();
  try {
    const requested: string[] = [];
    page.on('request', (req) => requested.push(req.url()));
    await page.goto(`${origin}/es/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    const offending = requested.filter((url) => ANALYTICS_HOSTS.some((re) => re.test(url)));
    expect(offending).toEqual([]);
  } finally {
    await context.close();
  }
});

test('key routes have no serious or critical axe violations in light and dark at 360px', async () => {
  for (const theme of ['light', 'dark'] as const) {
    const { context, page } = await newPage({ width: 360, theme });
    try {
      for (const path of ['/es/', '/', LEGAL.es.privacy]) {
        await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
        await page.addScriptTag({ content: axeSource });
        const serious = await page.evaluate(async () => {
          const axe = (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: Array<{ id: string; impact: string | null; nodes: unknown[] }> }> } }).axe;
          const result = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag22aa'] });
          return result.violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map((v) => `${v.id}:${v.impact}:${v.nodes.length}`);
        });
        expect(serious, `${theme} ${path}`).toEqual([]);
      }
    } finally {
      await context.close();
    }
  }
}, 120_000);
});

// Issue #81: uncaught JS errors must reach PostHog, behind the same consent
// gate as every other analytics capture. PostHogInit only mounts when the
// build carries PUBLIC_POSTHOG_KEY, so this describe builds once with a fake
// key into a temp dir and serves it with its own static server. The asserted
// runtime evidence is the exception-autocapture module the library downloads
// when (and only when) capture_exceptions is active after consent.
describe('JS exception capture (issue #81)', () => {
  let phServer: Server;
  let phOrigin = '';
  let phTmpDir = '';
  let phBrowser: Browser;

  const MIME: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.txt': 'text/plain',
    '.xml': 'application/xml',
    '.json': 'application/json',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
  };

  beforeAll(async () => {
    phTmpDir = mkdtempSync(join(tmpdir(), 'omnimon-landing-ph-'));
    const built = spawnSync('bunx', ['astro', 'build', '--outDir', phTmpDir], {
      cwd: process.cwd(),
      env: { ...process.env, PUBLIC_POSTHOG_KEY: 'phc_test_error_capture' },
      encoding: 'utf8',
    });
    expect(built.status, String(built.stderr).slice(-400)).toBe(0);
    phServer = createServer((req, res) => {
      const urlPath = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
      let file = join(phTmpDir, urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, ''));
      if (existsSync(file) && !extname(file)) {
        const asDir = join(file, 'index.html');
        if (existsSync(asDir)) file = asDir;
      }
      if (!existsSync(file)) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    });
    await new Promise<void>((resolve) => phServer.listen(0, '127.0.0.1', resolve));
    phOrigin = `http://127.0.0.1:${(phServer.address() as AddressInfo).port}`;
    phBrowser = await chromium.launch({ headless: true });
  }, 180_000);

  afterAll(async () => {
    await phBrowser?.close();
    phServer?.close();
    if (phTmpDir) rmSync(phTmpDir, { recursive: true, force: true });
  }, 30_000);

  test('exception autocapture loads after consent; without consent nothing reaches PostHog', async () => {
    // With consent: the library must download its exception-autocapture
    // module (only happens with capture_exceptions active) and then receive
    // a forced uncaught error through the registered global handlers.
    const granted = await phBrowser.newContext();
    const grantedPage = await granted.newPage();
    const grantedRequests: string[] = [];
    grantedPage.on('request', (req) => grantedRequests.push(req.url()));
    await grantedPage.addInitScript(() => {
      localStorage.setItem(
        'omnimon-cookie-consent',
        JSON.stringify({ accepted: true, timestamp: Date.now(), version: 1 }),
      );
    });
    await grantedPage.goto(`${phOrigin}/`, { waitUntil: 'load' });
    let autocaptureLoaded = false;
    for (let i = 0; i < 40 && !autocaptureLoaded; i += 1) {
      autocaptureLoaded = grantedRequests.some((u) => u.includes('exception-autocapture'));
      if (!autocaptureLoaded) await grantedPage.waitForTimeout(500);
    }
    expect(autocaptureLoaded).toBe(true);
    await grantedPage.evaluate(() => {
      setTimeout(() => {
        throw new Error('omnimon-error-capture-probe');
      }, 10);
    });
    await grantedPage.waitForTimeout(1000);
    await granted.close();

    // Without consent: the gate must keep PostHog completely silent even
    // though this build carries a key and PostHogInit is mounted.
    const denied = await phBrowser.newContext();
    const deniedPage = await denied.newPage();
    const deniedRequests: string[] = [];
    deniedPage.on('request', (req) => {
      if (/posthog\.com/.test(req.url())) deniedRequests.push(req.url());
    });
    await deniedPage.goto(`${phOrigin}/`, { waitUntil: 'load' });
    await deniedPage.waitForTimeout(3000);
    expect(deniedRequests).toEqual([]);
    await denied.close();
  }, 120_000);
});
