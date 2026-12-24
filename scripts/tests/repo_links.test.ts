import { describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PUBLISHED_VERSION } from '../../src/consts';
import { HOME_SCREENSHOT_VERSION } from '../../src/lib/home';
import { switchLocalePath } from '../../src/lib/locale';
import { buildReleaseSlug } from '../../src/lib/releases';

// The OmniMon app repository moved from chochy2001/omnimon to CAPDESIS/omnimon.
// Links to the old owner only work while GitHub keeps the transfer redirect, so
// the served pages must point at the new owner directly.
//
// The Homebrew tap is a different repository that did NOT move:
// `brew tap chochy2001/omnimon` resolves to github.com/chochy2001/homebrew-omnimon
// (CAPDESIS/homebrew-omnimon does not exist), so that command must stay as is.
//
// This reads the BUILT site (dist/), not the sources, so it also sees links that
// come from the shared layout. CI runs `bun run build` before `bun run test`.

// OMNIMON_DIST lets a negative control point the same test at another build.
const distDir = process.env.OMNIMON_DIST ?? join(import.meta.dir, '..', '..', 'dist');

function htmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...htmlFiles(path));
    else if (name.endsWith('.html')) out.push(path);
  }
  return out.sort();
}

// github.com/chochy2001/omnimon or raw.githubusercontent.com/chochy2001/omnimon,
// but not the landing repository itself (chochy2001/omnimon_landing).
const OLD_OWNER_LINK = /(?:github\.com|githubusercontent\.com)\/chochy2001\/omnimon(?![\w-])/g;
const NEW_OWNER_LINK = /(?:github\.com|githubusercontent\.com)\/CAPDESIS\/omnimon(?![\w-])/g;
const RELEASE_POST_DATES = [
  ['v6-8-2-release', '2026-11-30'],
  ['v6-8-1-release', '2026-11-05'],
  ['v6-8-0-release', '2026-10-26'],
  ['v6-7-0-release', '2026-04-17'],
  ['v6-6-0-release', '2026-03-17'],
  ['v6-5-0-release', '2026-03-12'],
  ['v6-4-1-release', '2026-03-11'],
] as const;

describe('served pages link the OmniMon repository at its current owner', () => {
  test('the site has been built', () => {
    expect(
      existsSync(join(distDir, 'index.html')),
      'dist/index.html is missing: run `bun run build` before this test',
    ).toBe(true);
  });

  const pages = existsSync(distDir) ? htmlFiles(distDir) : [];

  test('no served page links the repository at its old owner', () => {
    expect(pages.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const page of pages) {
      const html = readFileSync(page, 'utf8');
      for (const match of html.matchAll(OLD_OWNER_LINK)) {
        offenders.push(`${relative(distDir, page)}: ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test('served pages link published installers without routing through the legacy script', () => {
    for (const page of pages) {
      const html = readFileSync(page, 'utf8');
      expect(html, relative(distDir, page)).not.toContain('raw.githubusercontent.com/CAPDESIS/omnimon/main/scripts/install-web.sh');
    }
  });

  test('the home page and release posts do link the repository at CAPDESIS', () => {
    for (const locale of ['en', 'es'] as const) {
      const prefix = locale === 'en' ? '' : 'es/';
      const home = readFileSync(join(distDir, prefix, 'index.html'), 'utf8');
      expect(home).toContain('https://github.com/CAPDESIS/omnimon/releases/latest');
      expect(home).toContain('https://github.com/CAPDESIS/omnimon#readme');
      for (const asset of [
        `OmniMon-${PUBLISHED_VERSION}-macOS-Universal.dmg`,
        `OmniMon-${PUBLISHED_VERSION}-Windows.msi`,
        `OmniMon-${PUBLISHED_VERSION}-Linux.AppImage`,
        `OmniMon-${PUBLISHED_VERSION}-Linux.deb`,
        `OmniMon-${PUBLISHED_VERSION}-Linux.rpm`,
        'SHA256SUMS.txt',
      ]) {
        expect(home).toContain(`https://github.com/CAPDESIS/omnimon/releases/download/v${PUBLISHED_VERSION}/${asset}`);
      }
    }
    const linked = pages.filter((page) => readFileSync(page, 'utf8').match(NEW_OWNER_LINK));
    // Home (en, es), every blog release post, and every page that uses the
    // shared layout header. A floor, not an equality, so new pages do not break it.
    expect(linked.length).toBeGreaterThanOrEqual(10);
  });

  test('the Homebrew tap command keeps the tap owner that actually exists', () => {
    const withTap = pages.filter((page) => readFileSync(page, 'utf8').includes('brew tap '));
    expect(withTap.length).toBeGreaterThan(0);
    for (const page of withTap) {
      const html = readFileSync(page, 'utf8');
      expect(html, relative(distDir, page)).toContain('brew tap chochy2001/omnimon');
      expect(html, relative(distDir, page)).not.toContain('brew tap CAPDESIS/omnimon');
    }
  });

  test('both builds link the published release and preserve the captured app version', () => {
    const release = `https://github.com/CAPDESIS/omnimon/releases/tag/v${PUBLISHED_VERSION}`;
    const sitemap = readFileSync(join(distDir, 'sitemap.xml'), 'utf8');
    for (const locale of ['en', 'es'] as const) {
      const prefix = locale === 'en' ? '' : 'es/';
      const home = readFileSync(join(distDir, prefix, 'index.html'), 'utf8');
      const blogPath = `${prefix}blog/${buildReleaseSlug(PUBLISHED_VERSION, locale)}/`;
      const blogPost = readFileSync(join(distDir, blogPath, 'index.html'), 'utf8');
      expect(home).toContain(release);
      expect(home).toContain(`shasum -a 256 OmniMon-${PUBLISHED_VERSION}-macOS-Universal.dmg`);
      expect(home).toContain(`OmniMon ${HOME_SCREENSHOT_VERSION}.`);
      expect(blogPost).toContain(release);
      expect(sitemap).toContain(`<loc>https://omnimon.com.mx/${blogPath}</loc>`);
    }
  });

  test('both historical v6.8.1 articles link their own installers', () => {
    const release = 'https://github.com/CAPDESIS/omnimon/releases/tag/v6.8.1';
    for (const locale of ['en', 'es'] as const) {
      const prefix = locale === 'en' ? '' : 'es/';
      const post = readFileSync(join(distDir, prefix, 'blog', buildReleaseSlug('6.8.1', locale), 'index.html'), 'utf8');
      expect(post).toContain(`href="${release}"`);
    }
  });

  test('release articles expose locale-aware BlogPosting metadata with their published dates', () => {
    for (const locale of ['en', 'es'] as const) {
      const prefix = locale === 'en' ? '' : 'es/';
      for (const [englishSlug, publishedTime] of RELEASE_POST_DATES) {
        const slug = locale === 'en' ? englishSlug : `${englishSlug}-es`;
        const path = join(distDir, prefix, 'blog', slug, 'index.html');
        const html = readFileSync(path, 'utf8');
        const visibleDate = html.match(/<time\b[^>]*\bdatetime="([^"]+)"/)?.[1];
        const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
        const jsonLdText = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];

        expect(visibleDate, `${locale} ${slug} visible publication date`).toBe(publishedTime);
        expect(html, `${locale} ${slug} Open Graph type`).toContain('<meta property="og:type" content="article">');
        expect(html, `${locale} ${slug} Open Graph date`).toContain(`<meta property="article:published_time" content="${publishedTime}">`);
        expect(canonical, `${locale} ${slug} canonical URL`).toBeDefined();
        expect(jsonLdText, `${locale} ${slug} JSON-LD`).toBeDefined();

        const article = JSON.parse(jsonLdText!);
        expect(article['@type']).toBe('BlogPosting');
        expect(article.datePublished).toBe(publishedTime);
        expect(article.url).toBe(canonical);
        expect(article.mainEntityOfPage['@id']).toBe(canonical);
        expect(article.inLanguage).toBe(locale);
        expect(article.headline).toContain(`OmniMon v${englishSlug.slice(1, 6).replaceAll('-', '.')}`);
        expect(article).not.toHaveProperty('author');
      }
    }
  });

  test('the v6.4.1 spanish post title and h1 are in spanish, unlike the english one (issue #71)', () => {
    const enHtml = readFileSync(join(distDir, 'blog', 'v6-4-1-release', 'index.html'), 'utf8');
    const esHtml = readFileSync(join(distDir, 'es', 'blog', 'v6-4-1-release-es', 'index.html'), 'utf8');
    const titleOf = (html: string) => html.match(/<title>([^<]*)<\/title>/)?.[1]?.replace(/\s*\|\s*Blog\s*$/, '');
    const h1Of = (html: string) => html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1];
    expect(titleOf(esHtml)).toBeDefined();
    expect(titleOf(esHtml)).not.toBe(titleOf(enHtml));
    expect(titleOf(esHtml)).not.toContain('Reality Fix');
    expect(h1Of(esHtml)).not.toBe(h1Of(enHtml));
    expect(h1Of(esHtml)).not.toContain('Reality Fix');
  });
});

describe('deployment docs stay consistent with the repository (issue #88)', () => {
  const root = join(import.meta.dir, '..', '..');
  const deploymentDoc = readFileSync(join(root, '.github', 'DEPLOYMENT.md'), 'utf8');
  const deployWorkflow = readFileSync(join(root, '.github', 'workflows', 'deploy-hostinger.yml'), 'utf8');
  const DENIES_SITEMAP = /ya no (lo )?emite/;

  test('public/sitemap.xml is versioned in the repo (Astro copies public/ into dist/)', () => {
    expect(existsSync(join(root, 'public', 'sitemap.xml'))).toBe(true);
    expect(deploymentDoc).not.toMatch(DENIES_SITEMAP);
    expect(deployWorkflow).not.toMatch(DENIES_SITEMAP);
  });

  test('any version quoted as current in DEPLOYMENT.md matches src/consts.ts', () => {
    const quoted = deploymentDoc.match(/actualmente `\d+\.\d+\.\d+`/g) ?? [];
    for (const mention of quoted) {
      expect(mention).toContain(`\`${PUBLISHED_VERSION}\``);
    }
  });
});

describe('issue #95 canonical trailing slashes', () => {
  test('no internal page href in dist lacks the trailing slash', () => {
    const offenders = new Set<string>();
    for (const file of htmlFiles(distDir)) {
      const html = readFileSync(file, 'utf8');
      for (const match of html.matchAll(/href="(\/[^"#?]*)"/g)) {
        const href = match[1];
        if (/\.[a-z0-9]+$/i.test(href)) continue; // asset files, not pages
        if (!href.endsWith('/')) offenders.add(href);
      }
    }
    expect([...offenders].sort()).toEqual([]);
  });
});

describe('issue #91 404 language switcher', () => {
  test('built 404 page links EN to / and ES to /es/ (never /404/)', () => {
    const html = readFileSync(join(distDir, '404.html'), 'utf8');
    const hrefOf = (id: string) =>
      html.match(new RegExp(`id="${id}"[^>]*href="([^"]*)"`))?.[1];
    expect(hrefOf('omnimon-lang-en')).toBe('/');
    expect(hrefOf('omnimon-lang-es')).toBe('/es/');
    expect(html).not.toContain('href="/404/"');
  });
});

describe('hreflang x-default points at the English URL of the same page (issue #86)', () => {
  const root = join(import.meta.dir, '..', '..');
  const sitemap = readFileSync(join(root, 'public', 'sitemap.xml'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

  test('every sitemap page declares x-default as its own English canonical URL', () => {
    expect(locs.length).toBeGreaterThan(0);
    for (const loc of locs) {
      const url = new URL(loc);
      const isEs = url.pathname === '/es/' || url.pathname.startsWith('/es/');
      const englishPath = isEs ? switchLocalePath(url.pathname, 'es') : url.pathname;
      const expected = new URL(englishPath, url.origin).toString();
      const html = readFileSync(join(distDir, url.pathname, 'index.html'), 'utf8');
      const xDefault = html.match(/<link[^>]+hreflang="x-default"[^>]+href="([^"]+)"/)?.[1];
      expect(xDefault, `${url.pathname} x-default`).toBe(expected);
    }
  });
});

describe('every internal href in the built site resolves to a file (issue #91)', () => {
  // A link resolves when it names a file, or a directory with an index.html,
  // exactly as the static host serves it. Query and fragment are ignored.
  function resolves(href: string, page: string): boolean {
    const pathname = href.split('#')[0].split('?')[0];
    if (pathname === '') return true;
    const pageUrl = '/' + relative(distDir, page).replace(/index\.html$/, '');
    const target = new URL(pathname, `http://x${pageUrl}`).pathname;
    const file = join(distDir, decodeURIComponent(target));
    if (existsSync(file) && statSync(file).isFile()) return true;
    return existsSync(join(file, 'index.html'));
  }

  const pages = existsSync(distDir) ? htmlFiles(distDir) : [];

  test('collects internal links from every built page', () => {
    expect(pages.length).toBeGreaterThanOrEqual(25);
  });

  test('no built page links to an internal path that does not exist in dist', () => {
    const broken: string[] = [];
    let checked = 0;
    for (const page of pages) {
      const html = readFileSync(page, 'utf8');
      for (const match of html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
        const href = match[1];
        if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) continue;
        checked += 1;
        if (!resolves(href, page)) broken.push(`${relative(distDir, page)} -> ${href}`);
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(broken).toEqual([]);
  });
});
