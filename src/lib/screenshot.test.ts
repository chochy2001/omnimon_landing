import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import sharp from 'sharp';
import { HOME_SCREENSHOTS, HOME_SCREENSHOT_VERSION } from './home';
import { assetToken } from './asset-token';

const root = join(import.meta.dir, '../..');
// Responsive variants shipped next to every full-size capture (issue #77).
// A variant is only generated below the capture's own width (no upscaling).
const VARIANT_WIDTHS = [800, 1280, 1920];
const widthsFor = (fullWidth: number) => [...VARIANT_WIDTHS.filter((w) => w < fullWidth), fullWidth];
const assets = [
  'omnimon-screenshot.png',
  'omnimon-screenshot.webp',
  'omnimon-screenshot.avif',
  ...HOME_SCREENSHOTS.slice(1).map((shot) => shot.src.slice(1)),
  ...widthsFor(HOME_SCREENSHOTS[0].width).slice(0, -1).flatMap((w) => [`omnimon-screenshot-${w}.avif`, `omnimon-screenshot-${w}.webp`]),
  ...HOME_SCREENSHOTS.slice(1).flatMap((shot) =>
    widthsFor(shot.width).slice(0, -1).map((w) => `${shot.src.slice(1).replace(/\.webp$/, '')}-${w}.webp`),
  ),
].sort();

function screenshotFiles(directory: string) {
  return [
    ...readdirSync(directory).filter((name) => name.startsWith('omnimon-screenshot')),
    ...readdirSync(join(directory, 'screenshots')).map((name) => `screenshots/${name}`),
  ].sort();
}

async function renderedImages(locale: 'en' | 'es') {
  const images: Record<string, string>[] = [];
  const sources: string[] = [];
  const links: string[] = [];
  const sourceSizes: string[] = [];
  const html = readFileSync(join(root, 'dist', locale === 'es' ? 'es/index.html' : 'index.html'), 'utf8');
  await new HTMLRewriter()
    .on('img', { element(el) {
      if (!el.getAttribute('src')?.includes('screenshot')) return;
      images.push(Object.fromEntries(['src', 'alt', 'width', 'height', 'loading', 'srcset', 'sizes'].map((key) => [key, el.getAttribute(key) ?? ''])));
    } })
    .on('picture source', { element(el) { const src = el.getAttribute('srcset'); if (src?.includes('screenshot')) { sources.push(src); sourceSizes.push(el.getAttribute('sizes') ?? ''); } } })
    .on('a', { element(el) { const href = el.getAttribute('href'); if (href?.includes('screenshot')) links.push(href); } })
    .transform(new Response(html)).text();
  return { images, sources, sourceSizes, links };
}

describe('native screenshot delivery contract', () => {
  test('all referenced screenshots ship, with no orphaned captures in public or dist', () => {
    expect(HOME_SCREENSHOT_VERSION).toBe('6.8.1');
    for (const dir of ['public', 'dist']) expect(screenshotFiles(join(root, dir))).toEqual(assets);
  });

  for (const locale of ['en', 'es'] as const) {
    test(`${locale}: rendered images match decoded pixels and optimized assets`, async () => {
      const { images, sources, sourceSizes, links } = await renderedImages(locale);
      expect(images).toHaveLength(4);
      expect(links).toHaveLength(4);
      const candidates = (srcset: string) =>
        srcset.split(',').map((entry) => {
          const [url, descriptor] = entry.trim().split(/\s+/);
          return { url, width: Number(descriptor?.replace(/w$/, '')) };
        });
      const expectedWidths = widthsFor(HOME_SCREENSHOTS[0].width);
      // Hero captures keep fixed names, so each URL must carry the content hash of its file.
      for (const url of [...sources.flatMap((s) => candidates(s).map((c) => c.url)), ...images.map((img) => img.src), ...images.slice(1).flatMap((img) => candidates(img.srcset).map((c) => c.url)), ...links]) {
        const [path, query] = url.split('?');
        expect(query).toBe(`v=${assetToken(path.slice(1), root)}`);
      }
      // Every hero candidate must be a real file in dist whose decoded width
      // matches its descriptor, and the sources must declare sizes (issue #77).
      for (const source of sources) {
        const parsed = candidates(source);
        expect(parsed.map((c) => c.width)).toEqual(expectedWidths);
        for (const c of parsed) {
          expect((await sharp(join(root, 'dist', c.url.split('?')[0])).metadata()).width).toBe(c.width);
        }
      }
      expect(sourceSizes).toHaveLength(sources.length);
      expect(sourceSizes.every((s) => s.length > 0)).toBe(true);
      // The gallery images carry the same responsive contract on their own srcset.
      for (const [index, img] of images.slice(1).entries()) {
        const parsed = candidates(img.srcset);
        expect(parsed.map((c) => c.width)).toEqual(widthsFor(HOME_SCREENSHOTS[index + 1].width));
        expect(img.sizes.length).toBeGreaterThan(0);
        for (const c of parsed) {
          // Browsers pick from srcset, so every candidate needs the content
          // token too, not only src (issue #76).
          const [path, query] = c.url.split('?');
          expect(query, `${locale} gallery ${c.url}`).toBe(`v=${assetToken(path.slice(1), root)}`);
          expect((await sharp(join(root, 'dist', c.url.split('?')[0])).metadata()).width).toBe(c.width);
        }
      }
      for (const img of images) img.src = img.src.split('?')[0];
      const referenced = new Set<string>([
        ...images.map((img) => img.src.slice(1)),
        ...sources.flatMap((s) => candidates(s).map((c) => c.url.split('?')[0].slice(1))),
        ...images.slice(1).flatMap((img) => candidates(img.srcset).map((c) => c.url.split('?')[0].slice(1))),
      ]);
      expect([...referenced].sort()).toEqual(assets);
      for (const [index, shot] of HOME_SCREENSHOTS.entries()) {
        const img = images[index];
        const file = join(root, 'dist', shot.src);
        const meta = await sharp(file).metadata();
        expect(img.src).toBe(shot.src);
        expect(img.alt).toBe(shot[locale].alt);
        expect(Number(img.width)).toBe(meta.width);
        expect(Number(img.height)).toBe(meta.height);
        expect(meta.width).toBe(shot.width);
        expect(meta.height).toBe(shot.height);
        expect(img.loading).toBe(index === 0 ? 'eager' : 'lazy');
        if (index > 0) {
          expect(meta.format).toBe('webp');
          expect(statSync(file).size).toBeLessThan(400_000);
        }
      }
      const png = join(root, 'dist/omnimon-screenshot.png');
      expect((await sharp(png).metadata()).format).toBe('png');
      for (const ext of ['webp', 'avif']) {
        const file = join(root, `dist/omnimon-screenshot.${ext}`);
        const meta = await sharp(file).metadata();
        expect(ext === 'webp' ? ['webp'] : ['heif', 'avif']).toContain(meta.format);
        expect(meta.width).toBe(HOME_SCREENSHOTS[0].width);
        expect(meta.height).toBe(HOME_SCREENSHOTS[0].height);
        expect(statSync(file).size).toBeLessThan(statSync(png).size * 0.5);
      }
    });
  }
});


test('lint script is real astro check', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  expect(pkg.scripts.lint).toBe('astro check');
  expect(pkg.scripts['optimize:screenshot']).toContain('optimize-screenshot');
  expect(pkg.devDependencies['@astrojs/check']).toBeTruthy();
  expect(pkg.devDependencies.typescript).toBeTruthy();
});
