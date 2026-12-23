import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { PUBLISHED_VERSION } from '../consts';

// Rendered-output contract (issue #96): these checks read the built site in
// dist/, not .astro template literals, so a broken interpolation or a
// renamed attribute fails here even if the source text still looks right.
const DIST = join(import.meta.dir, '../../dist');

function built(rel: string): string {
  return readFileSync(join(DIST, rel), 'utf8');
}

// The global stylesheet ships inline today and as a hashed /_astro/ asset
// once external CSS lands; either way its @font-face and remap rules must
// be present in the built CSS, so both carriers are read.
function builtCss(): string {
  const html = built('index.html');
  const external = html.match(/\/_astro\/[^"]+\.css/)?.[0];
  const externalCss = external ? readFileSync(join(DIST, external), 'utf8') : '';
  const inline = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n');
  return `${inline}\n${externalCss}`;
}

function bannerScript(): string {
  const chunk = readdirSync(join(DIST, '_astro')).find(
    (name) => name.startsWith('CookieBanner') && name.endsWith('.js'),
  );
  if (!chunk) throw new Error('built CookieBanner script not found in dist/_astro');
  return readFileSync(join(DIST, '_astro', chunk), 'utf8');
}

describe('first-party fonts', () => {
  test('layout loads no Google Fonts hosts', () => {
    for (const rel of ['index.html', 'es/index.html']) {
      const html = built(rel);
      expect(html).not.toContain('fonts.googleapis.com');
      expect(html).not.toContain('fonts.gstatic.com');
    }
  });

  test('hero screenshot prioritizes LCP and built pages inline stylesheets', () => {
    const builtHome = built('index.html');
    expect(builtHome).toContain('fetchpriority="high"');
    expect(builtHome).not.toMatch(/<link[^>]+rel=["']stylesheet["']/);
    expect(builtHome).toContain('<style>');
  });

  test('font-face rules point at self-hosted latin woff2 files', () => {
    const css = builtCss();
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
    expect(css).toContain('font-display:swap');
  });
});

describe('footer and banner legal links', () => {
  test('footer links privacy, terms, and cookies', () => {
    const en = built('index.html');
    expect(en).toContain('href="/privacy');
    expect(en).toContain('href="/terms');
    expect(en).toContain('href="/cookies');
    const es = built('es/index.html');
    expect(es).toContain('href="/es/privacy');
    expect(es).toContain('href="/es/terms');
    expect(es).toContain('href="/es/cookies');
  });

  test('nav badge shows the published tag, not the pre-release', () => {
    expect(built('index.html')).toContain(`>v${PUBLISHED_VERSION}<`);
    expect(built('es/index.html')).toContain(`>v${PUBLISHED_VERSION}<`);
  });

  test('banner links all three legal pages', () => {
    const html = built('index.html');
    expect(html).toContain('data-omnimon-banner-privacy');
    expect(html).toContain('data-omnimon-banner-terms');
    expect(html).toContain('data-omnimon-banner-cookies');
  });
});

describe('configure preferences dialog', () => {
  test('banner carries an inline prefs panel with save and cancel', () => {
    const html = built('index.html');
    expect(html).toContain('data-omnimon-cookie-prefs');
    expect(html).toContain('data-omnimon-prefs-analytics');
    expect(html).toContain('data-omnimon-prefs-save');
    expect(html).toContain('data-omnimon-prefs-cancel');
    expect(html).toContain('aria-expanded');
  });

  test('configure no longer navigates away to the privacy page', () => {
    expect(bannerScript()).not.toContain('window.location.assign');
  });
});

describe('404 indexing', () => {
  test('404 page is noindex and emits no canonical', () => {
    expect(built('404.html')).toContain('content="noindex"');
  });
});

describe('terminal contrast exemption', () => {
  test('light-theme remap is undone inside dark terminal panels', () => {
    const css = builtCss();
    for (const utility of ['text-cyan-300', 'text-orange-300', 'text-emerald-300', 'text-slate-300', 'text-slate-400']) {
      expect(css).toContain(`html:not(.dark) .terminal-panel .${utility}`);
    }
  });
});

describe('release and preview blog post framing', () => {
  test('v6.8.1 blog posts label the release as historical in both languages', () => {
    const en = built('blog/v6-8-1-release/index.html');
    const es = built('es/blog/v6-8-1-release-es/index.html');
    expect(en).toContain('>Historical release<');
    expect(en).not.toContain('>New release<');
    expect(en).not.toContain('>Preview<');
    expect(es).toContain('>Versión histórica<');
    expect(es).not.toContain('>Nuevo release<');
    expect(es).not.toContain('>Vista previa<');
  });

  const previews = [
    ['blog/v6-7-0-release/index.html', '>Preview<'],
    ['es/blog/v6-7-0-release-es/index.html', '>Vista previa<'],
  ] as const;

  for (const [rel, badge] of previews) {
    test(`${rel} keeps a preview badge since v6.7.0 had no standalone GitHub tag`, () => {
      const body = built(rel);
      expect(body).not.toContain('>New release<');
      expect(body).not.toContain('>Nuevo release<');
      expect(body).not.toContain('>Nueva version<');
      expect(body).toContain(badge);
    });
  }

  test('6.7.0 download sections name the current published tag constant, not v6.6.6', () => {
    for (const [rel] of previews) {
      const body = built(rel);
      expect(body).toContain(`v${PUBLISHED_VERSION}`);
      expect(body).not.toContain('v6.6.6');
    }
  });

  const historical = [
    ['blog/v6-8-0-release/index.html', 'v6.8.0', '>Historical release<'],
    ['blog/v6-6-0-release/index.html', 'v6.6.0', '>Historical release<'],
    ['blog/v6-5-0-release/index.html', 'v6.5.0', '>Historical release<'],
    ['blog/v6-4-1-release/index.html', 'v6.4.1', '>Historical release<'],
    ['es/blog/v6-8-0-release-es/index.html', 'v6.8.0', '>Versión histórica<'],
    ['es/blog/v6-6-0-release-es/index.html', 'v6.6.0', '>Versión histórica<'],
    ['es/blog/v6-5-0-release-es/index.html', 'v6.5.0', '>Versión histórica<'],
    ['es/blog/v6-4-1-release-es/index.html', 'v6.4.1', '>Versión histórica<'],
  ] as const;

  test('historical posts say the buttons download the published release, not that post', () => {
    for (const [rel, version, badge] of historical) {
      const body = built(rel);
      expect(body).not.toContain('>New release<');
      expect(body).not.toContain('>Nuevo release<');
      expect(body).toContain(badge);
      expect(
        body.includes(
          `download the latest published release (currently v${PUBLISHED_VERSION}), not the ${version} installers`,
        ) ||
          body.includes(
            `descargan la versión publicada más reciente (hoy v${PUBLISHED_VERSION}), no los instaladores de ${version}`,
          ),
      ).toBe(true);
      expect(body).toContain('releases/latest');
    }
  });
});
