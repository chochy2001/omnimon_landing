import { afterAll, beforeAll, expect, test } from 'bun:test';
import { spawn, type Subprocess } from 'bun';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { PUBLISHED_VERSION } from '../../src/consts';
import { HOME_SCREENSHOTS } from '../../src/lib/home';

let server: Subprocess;
let browser: Awaited<ReturnType<typeof chromium.launch>>;
const port = 4328;
const origin = `http://127.0.0.1:${port}`;

beforeAll(async () => {
  server = spawn({
    cmd: ['bun', 'run', 'preview', '--', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    cwd: process.cwd(),
    stdout: 'ignore',
    stderr: 'ignore',
  });

  let ready = false;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    try {
      const response = await fetch(origin);
      ready = response.ok;
      if (ready) break;
    } catch {
      await Bun.sleep(100);
    }
  }
  if (!ready) throw new Error('Astro preview did not become ready');
  browser = await chromium.launch({ headless: true });
}, 120_000);

afterAll(async () => {
  await browser?.close();
  server?.kill();
  await server?.exited;
  const stopPreview = spawn({
    cmd: ['bun', 'run', 'astro', 'preview', 'stop'],
    cwd: process.cwd(),
    stdout: 'ignore',
    stderr: 'ignore',
  });
  await stopPreview.exited;
}, 30_000);

const ROUTES = ['/', '/es/', '/privacy/', '/es/privacy/', '/blog/', '/404.html', '/blog/v6-7-0-release/', '/es/blog/v6-7-0-release-es/'] as const;
const WIDTHS = [320, 360, 390, 768, 1280, 1440, 2560] as const;

test('home fits narrow and desktop viewports without document overflow', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  try {
    const response = await page.goto(origin, { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);

    for (const width of [375, 768, 1280]) {
      await page.setViewportSize({ width, height: 812 });
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
      expect(scrollWidth).toBeLessThanOrEqual(width);
    }
  } finally {
    await page.close();
  }
});

test('platform download cards target the matching published release assets in both locales', async () => {
  const page = await browser.newPage();
  const releaseBase = `https://github.com/CAPDESIS/omnimon/releases/download/v${PUBLISHED_VERSION}/`;
  try {
    for (const route of ['/', '/es/']) {
      await page.goto(`${origin}${route}`, { waitUntil: 'domcontentloaded' });
      const urls = await page.locator('#download a[href*="releases/download"]').evaluateAll((links) =>
        links.map((link) => (link as HTMLAnchorElement).href),
      );
      expect(urls).toContain(`${releaseBase}OmniMon-${PUBLISHED_VERSION}-macOS-Universal.dmg`);
      expect(urls).toContain(`${releaseBase}OmniMon-${PUBLISHED_VERSION}-Windows.msi`);
      expect(urls).toContain(`${releaseBase}OmniMon-${PUBLISHED_VERSION}-Linux.AppImage`);
      expect(urls).toContain(`${releaseBase}OmniMon-${PUBLISHED_VERSION}-Linux.deb`);
      expect(urls).toContain(`${releaseBase}OmniMon-${PUBLISHED_VERSION}-Linux.rpm`);
      expect(urls).toContain(`${releaseBase}SHA256SUMS.txt`);
      expect(urls.some((url) => url.includes('raw.githubusercontent.com'))).toBe(false);
    }
  } finally {
    await page.close();
  }
});

test('key routes fit mobile through ultrawide viewports without horizontal overflow', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 812 } });
  try {
    for (const route of ROUTES) {
      const response = await page.goto(`${origin}${route}`, { waitUntil: 'domcontentloaded' });
      const expectedStatus = route === '/404.html' ? 404 : 200;
      const status = response?.status();
      expect(status === 200 || status === expectedStatus, `${route} returned ${status}`).toBe(true);

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 812 });
        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(scrollWidth, `${route} at ${width}px`).toBeLessThanOrEqual(clientWidth);
      }
    }
  } finally {
    await page.close();
  }
}, 60_000);


test('native screenshot gallery loads in both themes and locales at 360 and 1280', async () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const width of [360, 1280]) {
      for (const route of ['/', '/es/']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: scheme });
        try {
          await page.addInitScript((theme) => localStorage.setItem('omnimon-theme', theme), scheme);
          await page.goto(`${origin}${route}`);
          const reject = page.locator('[data-omnimon-banner-reject]');
          await reject.waitFor({ state: 'visible' });
          await reject.click();
          await page.locator('[data-omnimon-cookie-banner]').waitFor({ state: 'hidden' });
          await page.evaluate(async () => {
            for (let y = 0; y < document.documentElement.scrollHeight; y += 600) {
              window.scrollTo({ top: y, behavior: 'instant' });
              await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            }
          });
          const shots = page.locator('img[src*="screenshot"]');
          expect(await shots.count()).toBe(4);
          for (const [index, shot] of (await shots.all()).entries()) {
            await shot.scrollIntoViewIfNeeded();
            await shot.evaluate((img: HTMLImageElement) => img.decode());
            // Issue #77: the browser must pick one of the declared responsive
            // variants (never the fixed full-size capture at 360px), and the
            // picked file's real pixel width must match its descriptor.
            const chosen = await shot.evaluate((img: HTMLImageElement) => ({
              current: img.currentSrc,
              sets: [
                img.srcset,
                ...[...(img.closest('picture')?.querySelectorAll('source') ?? [])].map(
                  (s) => s.getAttribute('srcset') ?? '',
                ),
              ].filter(Boolean),
            }));
            const pathnameOf = (u: string) => new URL(u, origin).pathname;
            const declared = chosen.sets
              .flatMap((s) => s.split(',').map((e) => e.trim()))
              .map((e) => {
                const [u, d] = e.split(/\s+/);
                return { url: u, width: Number(d?.replace(/w$/, '')) };
              })
              .filter((c) => pathnameOf(c.url) === pathnameOf(chosen.current));
            expect(declared.length).toBeGreaterThan(0);
            const meta = await sharp(join(process.cwd(), 'dist', pathnameOf(chosen.current).slice(1))).metadata();
            expect(meta.width).toBe(declared[0].width);
            if (width === 360) expect(declared[0].width).toBeLessThan(HOME_SCREENSHOTS[index].width);
          }
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
          expect(await page.locator('html').evaluate((el) => el.classList.contains('dark'))).toBe(scheme === 'dark');
          if (process.env.OMNIMON_CAPTURE_EVIDENCE) {
            await page.evaluate(async () => {
              window.scrollTo({ top: 0, behavior: 'instant' });
              await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            });
            await page.waitForFunction(() => window.scrollY === 0);
            await page.screenshot({ path: `${process.env.OMNIMON_CAPTURE_EVIDENCE}/landing-${route === '/' ? 'en' : 'es'}-${width}-${scheme}.png`, fullPage: true });
          }
        } finally {
          await page.close();
        }
      }
    }
  }
}, 60_000);

test('hero keeps each action on one line and opens the full overview in both languages', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    for (const route of ['/', '/es/']) {
      await page.goto(origin + route);
      const reject = page.locator('[data-omnimon-banner-reject]');
      if (await reject.isVisible()) await reject.click();
      const hero = page.locator('main section').first();
      const download = hero.locator('a[href="#download"]');
      const docs = hero.locator('a[href$="#readme"]');
      for (const width of [320, 390, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => document.fonts.ready);
        for (const action of [download, docs]) {
          const lines = await action.evaluate((link) => {
            const range = document.createRange();
            range.selectNodeContents(link);
            return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size;
          });
          expect(lines, route + ' at ' + width).toBe(1);
          expect((await action.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
      }
      await hero.locator('a:has(picture)').click({ timeout: 3000 });
      await page.waitForURL(url => url.pathname === '/omnimon-screenshot.webp');
      await page.locator('img').evaluate((img: HTMLImageElement) => img.decode());
      expect(await page.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(1000);
      await page.goBack();
      await download.click();
      expect(new URL(page.url()).hash).toBe('#download');
      expect(await page.locator('#download h2').isVisible()).toBe(true);
    }
  } finally {
    await page.close();
  }
}, 30_000);
