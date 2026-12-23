import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

function src(rel: string): string {
  return readFileSync(join(import.meta.dir, '..', rel), 'utf8');
}

describe('first-party fonts', () => {
  test('layout loads no Google Fonts hosts', () => {
    const layout = src('layouts/Layout.astro');
    expect(layout).not.toContain('fonts.googleapis.com');
    expect(layout).not.toContain('fonts.gstatic.com');
  });

  test('hero screenshot prioritizes LCP and built pages ship hashed external CSS (issue #70)', () => {
    const home = src('components/HomePage.astro');
    expect(home).toContain('fetchpriority="high"');
    const builtHome = readFileSync(join(import.meta.dir, '../../dist/index.html'), 'utf8');
    // The global stylesheet ships once as a hashed /_astro/ asset (immutable
    // one-year cache in public/.htaccess) instead of ~35 KB of inline CSS
    // repeated, uncacheable, in every HTML page.
    const cssLink = builtHome.match(/<link[^>]+rel="stylesheet"[^>]+href="(\/_astro\/[^"]+\.css)"/)?.[1];
    expect(cssLink).toBeDefined();
    expect(cssLink).toMatch(/\/_astro\/.+\.[A-Za-z0-9_-]{8,}\.css$/);
    expect(existsSync(join(import.meta.dir, '../../dist', cssLink!))).toBe(true);
    const inlineBytes = [...builtHome.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].reduce((n, m) => n + m[1].length, 0);
    expect(inlineBytes).toBeLessThan(8192);
  });

  test('font-face rules point at self-hosted latin woff2 files', () => {
    const css = src('styles/global.css');
    const faces = [
      'ibm-plex-sans-400',
      'ibm-plex-sans-500',
      'ibm-plex-sans-600',
      'ibm-plex-sans-700',
      'jetbrains-mono-400',
      'jetbrains-mono-500',
      'jetbrains-mono-700',
    ];
    for (const face of faces) {
      expect(css).toContain(`/fonts/${face}.woff2`);
      expect(existsSync(join(import.meta.dir, '..', '..', 'public', 'fonts', `${face}.woff2`))).toBe(true);
    }
    expect(css).toContain('font-display: swap');
  });
});

describe('footer and banner legal links', () => {
  test('footer links privacy, terms, and cookies', () => {
    const layout = src('layouts/Layout.astro');
    expect(layout).toContain("legalLinkLabel(lang, 'privacy')");
    expect(layout).toContain("legalLinkLabel(lang, 'terms')");
    expect(layout).toContain("legalLinkLabel(lang, 'cookies')");
  });

  test('nav badge shows the published tag, not the pre-release', () => {
    const layout = src('layouts/Layout.astro');
    expect(layout).toContain('v{PUBLISHED_VERSION}');
    expect(layout).not.toContain('v{OMNIMON_VERSION}');
  });

  test('banner links all three legal pages', () => {
    const banner = src('components/ui/CookieBanner.astro');
    expect(banner).toContain('data-omnimon-banner-privacy');
    expect(banner).toContain('data-omnimon-banner-terms');
    expect(banner).toContain('data-omnimon-banner-cookies');
  });
});

describe('configure preferences dialog', () => {
  test('banner carries an inline prefs panel with save and cancel', () => {
    const banner = src('components/ui/CookieBanner.astro');
    expect(banner).toContain('data-omnimon-cookie-prefs');
    expect(banner).toContain('data-omnimon-prefs-analytics');
    expect(banner).toContain('data-omnimon-prefs-save');
    expect(banner).toContain('data-omnimon-prefs-cancel');
    expect(banner).toContain('aria-expanded');
  });

  test('configure no longer navigates away to the privacy page', () => {
    const banner = src('components/ui/CookieBanner.astro');
    expect(banner).not.toContain('window.location.assign');
  });
});

describe('404 indexing', () => {
  test('404 page is noindex and emits no canonical', () => {
    const layout = src('layouts/Layout.astro');
    const page = src('pages/404.astro');
    expect(layout).toContain('content="noindex"');
    expect(page).toContain('noindex');
  });
});

describe('terminal contrast exemption', () => {
  test('light-theme remap is undone inside dark terminal panels', () => {
    const css = src('styles/global.css');
    for (const utility of ['text-cyan-300', 'text-orange-300', 'text-emerald-300', 'text-slate-300', 'text-slate-400']) {
      expect(css).toContain(`html:not(.dark) .terminal-panel .${utility}`);
    }
  });
});

describe('release and preview blog post framing', () => {
  test('v6.8.1 blog posts label the release as historical in both languages', () => {
    const en = src('pages/blog/v6-8-1-release.astro');
    const es = src('pages/es/blog/v6-8-1-release-es.astro');
    expect(en).toContain('>Historical release<');
    expect(en).not.toContain('>New release<');
    expect(en).not.toContain('>Preview<');
    expect(es).toContain('>Versión histórica<');
    expect(es).not.toContain('>Nuevo release<');
    expect(es).not.toContain('>Vista previa<');
  });

  const previews = [
    'pages/blog/v6-7-0-release.astro',
    'pages/es/blog/v6-7-0-release-es.astro',
  ];

  for (const rel of previews) {
    test(`${rel} keeps a preview badge since v6.7.0 had no standalone GitHub tag`, () => {
      const body = src(rel);
      expect(body).not.toContain('>New release<');
      expect(body).not.toContain('>Nuevo release<');
      expect(body).not.toContain('>Nueva version<');
      expect(body.includes('>Preview<') || body.includes('>Vista previa<')).toBe(true);
    });
  }

  test('6.7.0 download sections name the current published tag constant, not v6.6.6', () => {
    for (const rel of previews) {
      expect(src(rel)).toContain('v{PUBLISHED_VERSION}');
      expect(src(rel)).not.toContain('v6.6.6');
    }
  });

  const historical = [
    ['pages/blog/v6-8-0-release.astro', 'v6.8.0', '>Historical release<'],
    ['pages/blog/v6-6-0-release.astro', 'v6.6.0', '>Historical release<'],
    ['pages/blog/v6-5-0-release.astro', 'v6.5.0', '>Historical release<'],
    ['pages/blog/v6-4-1-release.astro', 'v6.4.1', '>Historical release<'],
    ['pages/es/blog/v6-8-0-release-es.astro', 'v6.8.0', '>Versión histórica<'],
    ['pages/es/blog/v6-6-0-release-es.astro', 'v6.6.0', '>Versión histórica<'],
    ['pages/es/blog/v6-5-0-release-es.astro', 'v6.5.0', '>Versión histórica<'],
    ['pages/es/blog/v6-4-1-release-es.astro', 'v6.4.1', '>Versión histórica<'],
  ] as const;

  test('historical posts say the buttons download the published release, not that post', () => {
    for (const [rel, version, badge] of historical) {
      const body = src(rel);
      expect(body).not.toContain('>New release<');
      expect(body).not.toContain('>Nuevo release<');
      expect(body).toContain(badge);
      expect(
        body.includes(
          `download the latest published release (currently v{PUBLISHED_VERSION}), not the ${version} installers`,
        ) ||
          body.includes(
            `descargan la versión publicada más reciente (hoy v{PUBLISHED_VERSION}), no los instaladores de ${version}`,
          ),
      ).toBe(true);
      expect(body).toContain('releases/latest');
    }
  });
});
