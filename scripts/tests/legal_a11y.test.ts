// Regression guards for the legal footer, cookie consent and keyboard/a11y
// contracts. Runs against the built site served by `astro preview`, so it
// checks what is actually rendered, not the source.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { startPreview } from './preview_server';

let preview: Awaited<ReturnType<typeof startPreview>>;
let browser: Browser;
let origin = '';
const axeSource = readFileSync(fileURLToPath(new URL('../../node_modules/axe-core/axe.min.js', import.meta.url)), 'utf8');

// Hosts that only analytics or ad tags use. Nothing from this list may be
// requested before the visitor chooses, and the repo must not add one ungated.
const ANALYTICS_HOSTS = [/posthog\.com/, /googletagmanager\.com/, /google-analytics\.com/, /doubleclick\.net/, /connect\.facebook\.net/, /clarity\.ms/, /hotjar/];

const LEGAL = {
  es: { privacy: '/es/privacy/', terms: '/es/terms/', cookies: '/es/cookies/', skip: 'Saltar al contenido' },
  en: { privacy: '/privacy/', terms: '/terms/', cookies: '/cookies/', skip: 'Skip to content' },
};

// Issue #92: release posts whose code blocks scroll horizontally.
const BLOG_POSTS = [
  '/blog/v6-4-1-release/',
  '/blog/v6-5-0-release/',
  '/blog/v6-6-0-release/',
  '/blog/v6-7-0-release/',
  '/es/blog/v6-4-1-release-es/',
  '/es/blog/v6-5-0-release-es/',
  '/es/blog/v6-6-0-release-es/',
  '/es/blog/v6-7-0-release-es/',
];

// One Chromium for the whole file. Under Bun 1.3.14 a browser launched after
// another one was closed in the same process exits (code 0) at a later garbage
// collection: "Target page, context or browser has been closed" in mid test.
beforeAll(async () => {
  browser = await chromium.launch({ headless: true });
}, 30_000);

afterAll(async () => {
  await browser?.close();
}, 30_000);

describe('legal footer, cookie consent and a11y guards', () => {
beforeAll(async () => {
  preview = await startPreview();
  origin = preview.origin;
}, 30_000);

afterAll(async () => {
  await preview?.stop();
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
    for (const path of ['/es/', '/', ...BLOG_POSTS]) {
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

test('unknown route under /es/ renders the Spanish 404 in the real DOM (issue #89)', async () => {
  const { context, page } = await newPage();
  try {
    const response = await page.goto(`${origin}/es/ruta-inexistente`, { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(404);
    const info = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      heading: document.querySelector('#omnimon-not-found-h1')?.textContent?.trim(),
      esActive: document.querySelector('#omnimon-lang-es')?.classList.contains('is-active'),
      esHref: document.querySelector('#omnimon-lang-es')?.getAttribute('href'),
      enHref: document.querySelector('#omnimon-lang-en')?.getAttribute('href'),
      navHome: document.querySelector('#omnimon-nav-home')?.getAttribute('href'),
      footerHome: document.querySelector('#omnimon-footer-home')?.getAttribute('href'),
    }));
    expect(info.lang).toBe('es');
    expect(info.heading).toContain('No encontramos');
    expect(info.esActive).toBe(true);
    expect(info.esHref).toBe('/es/ruta-inexistente');
    expect(info.enHref).toBe('/');
    expect(info.navHome).toBe('/es/');
    expect(info.footerHome).toBe('/es/');
  } finally {
    await context.close();
  }
}, 30_000);

test('cookie consent full cycle: reject, cancel prefs, granular save and re-accept (issue #89)', async () => {
  const { context, page } = await newPage();
  try {
    await page.addInitScript(() => {
      const w = window as unknown as { __omnimonConsentEvents?: unknown[] };
      w.__omnimonConsentEvents = [];
      window.addEventListener('omnimon-cookie-consent', (event) => {
        w.__omnimonConsentEvents?.push((event as CustomEvent).detail?.accepted);
      });
    });
    const posthogRequests: string[] = [];
    page.on('request', (req) => {
      if (/posthog\.com/.test(req.url())) posthogRequests.push(req.url());
    });
    const storedAccepted = () =>
      page.evaluate(() => {
        const raw = localStorage.getItem('omnimon-cookie-consent');
        return raw ? (JSON.parse(raw) as { accepted?: unknown }).accepted : null;
      });
    const consentEvents = () =>
      page.evaluate(() => (window as unknown as { __omnimonConsentEvents?: unknown[] }).__omnimonConsentEvents ?? []);
    const bannerHidden = () =>
      page.waitForFunction(() => {
        const el = document.querySelector('[data-omnimon-cookie-banner]');
        return !!el && getComputedStyle(el).display === 'none';
      });

    await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });

    // Reject: essentials only. Decision persists, the real consent event is
    // emitted with accepted=false and nothing reaches PostHog without consent.
    await page.locator('[data-omnimon-banner-reject]').click();
    await page.waitForFunction(
      () => localStorage.getItem('omnimon-cookie-consent')?.includes('"accepted":false') === true,
    );
    await bannerHidden();
    expect(await storedAccepted()).toBe(false);
    expect(await consentEvents()).toEqual([false]);
    expect(posthogRequests).toEqual([]);

    // Cancel preferences without changes: the stored decision must not move.
    await page.locator('[data-omnimon-cookie-reopen]').first().click();
    expect(await page.locator('[data-omnimon-cookie-prefs]').isVisible()).toBe(true);
    await page.locator('[data-omnimon-prefs-cancel]').click();
    // Cancel returns to the banner's main view; the decision stays untouched.
    await page.waitForFunction(() => {
      const b = document.querySelector('[data-omnimon-cookie-banner]');
      const p = document.querySelector('[data-omnimon-cookie-prefs]');
      return (
        !!b &&
        getComputedStyle(b).display !== 'none' &&
        !!p &&
        getComputedStyle(p).display === 'none'
      );
    });
    expect(await storedAccepted()).toBe(false);
    expect(await consentEvents()).toEqual([false]);

    // Re-accept through granular preferences: the event fires again with
    // accepted=true (the opt-out must not stick silently).
    await page.locator('[data-omnimon-cookie-reopen]').first().click();
    await page.locator('[data-omnimon-prefs-analytics]').check();
    await page.locator('[data-omnimon-prefs-save]').click();
    await page.waitForFunction(
      () => localStorage.getItem('omnimon-cookie-consent')?.includes('"accepted":true') === true,
    );
    await bannerHidden();
    expect(await storedAccepted()).toBe(true);
    expect(await consentEvents()).toEqual([false, true]);

    // The decision survives a reload and the banner stays down.
    await page.reload({ waitUntil: 'domcontentloaded' });
    expect(await storedAccepted()).toBe(true);
    expect(await page.locator('[data-omnimon-cookie-banner]').isVisible()).toBe(false);
  } finally {
    await context.close();
  }
}, 30_000);

test('theme toggle flips the visible theme and persists across reload (issue #89)', async () => {
  // Deliberately no seeded theme: newPage() seeds 'light' on every load,
  // which would mask the toggle's own persistence across reload.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  try {
    await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
    const wasDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    const bgVar = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-base').trim());
    const bgBefore = await bgVar();

    await page.locator('#theme-toggle').click();
    await page.waitForFunction(
      (was) => document.documentElement.classList.contains('dark') !== was,
      wasDark,
    );
    const stored = await page.evaluate(() => localStorage.getItem('omnimon-theme'));
    expect(stored).toBe(wasDark ? 'light' : 'dark');
    const bgAfter = await bgVar();
    expect(bgBefore).not.toBe('');
    expect(bgAfter).not.toBe(bgBefore);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      (expectedDark) => document.documentElement.classList.contains('dark') === expectedDark,
      !wasDark,
    );
    const darkAfterReload = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(darkAfterReload).toBe(!wasDark);
    const bgReload = await bgVar();
    expect(bgReload).toBe(bgAfter);
  } finally {
    await context.close();
  }
}, 30_000);

test('key routes have no serious or critical axe violations in light and dark at 360px', async () => {
  for (const theme of ['light', 'dark'] as const) {
    const { context, page } = await newPage({ width: 360, theme });
    try {
      for (const path of ['/es/', '/', LEGAL.es.privacy, ...BLOG_POSTS]) {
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
}, 240_000);

test('floating panels are fully opaque in both themes (issue #94)', async () => {
  for (const theme of ['light', 'dark'] as const) {
    const { context, page } = await newPage({ width: 360, theme });
    try {
      await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
      const bannerBg = await page
        .locator('.cookie-banner')
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(bannerBg, theme).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
      await page.locator('details.nav-menu summary').click();
      const panelBg = await page
        .locator('.nav-panel')
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(panelBg, theme).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
    } finally {
      await context.close();
    }
  }
});

test('mobile menu closes on outside click (issue #94)', async () => {
  const { context, page } = await newPage({ width: 360 });
  try {
    await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('details.nav-menu summary').click();
    await page.waitForFunction(() =>
      document.querySelector('details.nav-menu')?.hasAttribute('open') === true,
    );
    // The open panel covers the h1, so click a point genuinely outside it.
    await page.mouse.click(20, 600);
    await page.waitForFunction(() =>
      document.querySelector('details.nav-menu')?.hasAttribute('open') === false,
    );
  } finally {
    await context.close();
  }
}, 30_000);

test('mobile menu label follows its state and Escape closes it (issue #87)', async () => {
  for (const [path, open, close] of [
    ['/', 'Open menu', 'Close menu'],
    ['/es/', 'Abrir menú', 'Cerrar menú'],
  ] as const) {
    const { context, page } = await newPage({ width: 360 });
    try {
      await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
      const summary = page.locator('details.nav-menu summary');
      expect(await summary.getAttribute('aria-label'), path).toBe(open);
      await summary.click();
      await page.waitForFunction(
        (label) => document.querySelector('details.nav-menu summary')?.getAttribute('aria-label') === label,
        close,
      );
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.querySelector('details.nav-menu')?.hasAttribute('open') === false);
      await page.waitForFunction(
        (label) => document.querySelector('details.nav-menu summary')?.getAttribute('aria-label') === label,
        open,
      );
      expect(await page.evaluate(() => document.activeElement?.matches('details.nav-menu summary'))).toBe(true);
    } finally {
      await context.close();
    }
  }
}, 30_000);

test('header touch targets are at least 44px at mobile widths (issue #90)', async () => {
  for (const width of [320, 375]) {
    const { context, page } = await newPage({ width });
    try {
      await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
      const targets: Array<[string, string]> = [
        ['theme toggle', '#theme-toggle'],
        ['mobile menu trigger', 'summary.nav-icon-btn'],
        ['lang en', '#omnimon-lang-en'],
        ['lang es', '#omnimon-lang-es'],
      ];
      for (const [name, sel] of targets) {
        const box = await page.locator(sel).boundingBox();
        expect(box, `${name}@${width}`).not.toBeNull();
        expect(box!.width, `${name} width @${width}`).toBeGreaterThanOrEqual(44);
        expect(box!.height, `${name} height @${width}`).toBeGreaterThanOrEqual(44);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `horizontal overflow @${width}`).toBeLessThanOrEqual(0);
    } finally {
      await context.close();
    }
  }
});

test('header brand is never cut at 320px and the open menu links are 44px high (issue #90)', async () => {
  for (const path of ['/', '/es/']) {
    const { context, page } = await newPage({ width: 320 });
    try {
      await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
      const brand = await page.locator('#omnimon-nav-home span.truncate').evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }));
      expect(brand.scrollWidth, `${path} wordmark clipped`).toBeLessThanOrEqual(brand.clientWidth);
      await page.locator('details.nav-menu summary').click();
      const links = page.locator('.nav-panel a');
      expect(await links.count()).toBe(4);
      for (const [index, box] of (await links.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))).entries()) {
        expect(box, `${path} menu link ${index} height`).toBeGreaterThanOrEqual(44);
      }
    } finally {
      await context.close();
    }
  }
}, 30_000);

test('keyboard focus shows a visible outline on chrome controls (issue #90)', async () => {
  const { context, page } = await newPage({ width: 1280 });
  try {
    await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
    for (const sel of [
      '#omnimon-nav-blog',
      'footer a[href*="privacy"]',
      '[data-omnimon-cookie-reopen]',
    ]) {
      // Real keyboard tabbing: programmatic focus() does not trigger
      // :focus-visible in Chromium, so tab until the control is active.
      let reached = false;
      for (let i = 0; i < 80 && !reached; i++) {
        reached = await page.evaluate(
          (s) => document.activeElement === document.querySelector(s),
          sel,
        );
        if (!reached) await page.keyboard.press('Tab');
      }
      expect(reached, sel).toBe(true);
      const outline = await page.locator(sel).first().evaluate((el) => {
        const s = getComputedStyle(el);
        return {
          visible: el.matches(':focus-visible'),
          style: s.outlineStyle,
          width: parseFloat(s.outlineWidth),
        };
      });
      expect(outline.visible, sel).toBe(true);
      expect(outline.style, sel).not.toBe('none');
      expect(outline.width, sel).toBeGreaterThanOrEqual(2);
    }
  } finally {
    await context.close();
  }
}, 30_000);
});

// Issue #80: a stored consent must not override the browser's own privacy
// signals. With Do Not Track or Global Privacy Control active, PostHog must
// not initialize at all. Like the exception-capture guard, PostHogInit only
// mounts in builds carrying PUBLIC_POSTHOG_KEY, so this describe builds once
// with a fake key into a temp dir, serves it locally and simulates the
// navigator signals with an init script.
describe('Do Not Track / Global Privacy Control (issue #80)', () => {
  let dntServer: Server;
  let dntOrigin = '';
  let dntTmpDir = '';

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
    // Inside the checkout: the build renames files into outDir, which fails when
    // the system temp dir is on another filesystem.
    const scratch = join(process.cwd(), 'node_modules/.cache');
    mkdirSync(scratch, { recursive: true });
    dntTmpDir = mkdtempSync(join(scratch, 'omnimon-landing-dnt-'));
    const built = spawnSync('bunx', ['astro', 'build', '--outDir', dntTmpDir], {
      cwd: process.cwd(),
      env: { ...process.env, PUBLIC_POSTHOG_KEY: 'phc_test_error_capture' },
      encoding: 'utf8',
    });
    expect(built.status, String(built.stderr).slice(-400)).toBe(0);
    dntServer = createServer((req, res) => {
      const urlPath = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
      let file = join(dntTmpDir, urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, ''));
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
    await new Promise<void>((resolve) => dntServer.listen(0, '127.0.0.1', resolve));
    dntOrigin = `http://127.0.0.1:${(dntServer.address() as AddressInfo).port}`;
  }, 180_000);

  afterAll(async () => {
    dntServer?.close();
    if (dntTmpDir) rmSync(dntTmpDir, { recursive: true, force: true });
  }, 30_000);

  async function posthogRequests(signal?: 'dnt' | 'gpc'): Promise<string[]> {
    const context = await browser.newContext();
    const page = await context.newPage();
    const requests: string[] = [];
    page.on('request', (req) => {
      if (/posthog\.com/.test(req.url())) requests.push(req.url());
    });
    await page.addInitScript(
      (sig) => {
        localStorage.setItem(
          'omnimon-cookie-consent',
          JSON.stringify({ accepted: true, timestamp: Date.now(), version: 1 }),
        );
        if (sig === 'dnt') {
          Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' });
        } else if (sig === 'gpc') {
          Object.defineProperty(navigator, 'globalPrivacyControl', { get: () => true });
        }
      },
      signal ?? null,
    );
    await page.goto(`${dntOrigin}/`, { waitUntil: 'load' });
    await page.waitForTimeout(signal ? 3000 : 8000);
    await context.close();
    return requests;
  }

  test('the Chromium in use stays connected across garbage collections', async () => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      for (let i = 0; i < 40; i += 1) {
        Bun.gc(true);
        expect(await page.evaluate(() => 1)).toBe(1);
        await Bun.sleep(50);
      }
    } finally {
      await context.close();
    }
  }, 30_000);

  test('stored consent still initializes PostHog when no privacy signal is set (control)', async () => {
    const requests = await posthogRequests();
    expect(requests.length).toBeGreaterThan(0);
  }, 60_000);

  test('Do Not Track prevents initialization even with stored consent', async () => {
    expect(await posthogRequests('dnt')).toEqual([]);
  }, 60_000);

  test('Global Privacy Control prevents initialization even with stored consent', async () => {
    expect(await posthogRequests('gpc')).toEqual([]);
  }, 60_000);
});
