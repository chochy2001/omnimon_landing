import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { OMNIMON_VERSION, PUBLISHED_VERSION } from '../consts';
import { HOME_SCREENSHOT_VERSION, homeCopy } from './home';

// Rendered-output contract: these checks read the built HTML in dist/, not
// template literals in HomePage.astro, so an interpolation broken elsewhere
// (consts, copy modules) fails here instead of passing on the source text.
function builtHome(locale: 'en' | 'es'): string {
  return readFileSync(
    join(import.meta.dir, '../../dist', locale === 'es' ? 'es/index.html' : 'index.html'),
    'utf8',
  );
}

describe('home copy', () => {
  test('english and spanish homes are distinct documents', () => {
    expect(homeCopy.en.lang).toBe('en');
    expect(homeCopy.es.lang).toBe('es');
    expect(homeCopy.en.h1).not.toBe(homeCopy.es.h1);
    expect(homeCopy.en.ctaDownload).toBe('Download latest');
    expect(homeCopy.es.ctaDownload).toBe('Descargar última versión');
    expect(homeCopy.en.ctaDownload).not.toContain(OMNIMON_VERSION);
    expect(homeCopy.es.ctaDownload).not.toContain(OMNIMON_VERSION);
    expect(homeCopy.en.navDownload).toBe('Download');
    expect(homeCopy.es.navDownload).toBe('Descargar');
  });

  test('download copy and checksum example use the published version', () => {
    expect(homeCopy.en.downloadLead).toContain(`v${PUBLISHED_VERSION}`);
    expect(homeCopy.es.downloadLead).toContain(`v${PUBLISHED_VERSION}`);
    for (const locale of ['en', 'es'] as const) {
      const html = builtHome(locale);
      expect(html).toContain(`OmniMon-${PUBLISHED_VERSION}-macOS-Universal.dmg`);
      expect(html).toContain(`shasum -a 256 OmniMon-${PUBLISHED_VERSION}-macOS-Universal.dmg`);
    }
  });

  test('both locales advertise the current version and a real screenshot', () => {
    expect(homeCopy.en.title).toContain(OMNIMON_VERSION);
    expect(homeCopy.es.title).toContain(OMNIMON_VERSION);
    expect(homeCopy.en.screenshotAlt.toLowerCase()).toContain('omnimon');
    expect(homeCopy.es.screenshotAlt.toLowerCase()).toContain('omnimon');
    // The alt must name the version the bundled screenshot actually shows, not the current release.
    expect(homeCopy.en.screenshotAlt).toContain(HOME_SCREENSHOT_VERSION);
    expect(homeCopy.es.screenshotAlt).toContain(HOME_SCREENSHOT_VERSION);
    expect(homeCopy.en.highlights).toHaveLength(4);
    expect(homeCopy.es.highlights).toHaveLength(4);
    expect(homeCopy.en.highlights[0]?.title.toLowerCase()).toContain('memory guard');
  });

  test('published release is framed as shipped', () => {
    for (const copy of [homeCopy.en, homeCopy.es]) {
      expect(copy.releaseWord).toBe('Release');
      expect(copy.releaseKicker).toBe(`Release ${OMNIMON_VERSION}`);
      expect(copy.releaseDate).toBe('30 Nov 2026');
      expect(copy.lead.toLowerCase()).not.toContain('pre-release');
      expect(copy.description.toLowerCase()).not.toContain('pre-release');
      expect(copy.releaseH2.toLowerCase()).not.toContain('pre-release');
    }
    expect(homeCopy.en.badgeNew).toBe('New');
    expect(homeCopy.es.badgeNew).toBe('Nuevo');
    expect(homeCopy.en.snapshotKicker).toBe('Release snapshot');
    expect(homeCopy.es.snapshotKicker).toBe('Vista del release');
  });

  test('download and status sections name the published tag without pre-release suffixes', () => {
    for (const copy of [homeCopy.en, homeCopy.es]) {
      expect(copy.downloadH2).not.toContain(OMNIMON_VERSION);
      expect(copy.downloadLead).toContain(`v${PUBLISHED_VERSION}`);
    }
    for (const locale of ['en', 'es'] as const) {
      const html = builtHome(locale);
      expect(html).toContain(`OmniMon ${OMNIMON_VERSION}`);
      expect(html.toLowerCase()).not.toContain('pre-release');
    }
  });

  // Every download (DMG, cask, MSI, AppImage, .deb, .rpm) is a Tauri bundle of
  // the desktop app: its only executable is omnimon-desktop. No download puts an
  // `omnimon` command on PATH, so the home only shows commands that run from the
  // source tree.
  test('the terminal section only shows commands that work without an installed CLI', () => {
    for (const copy of [homeCopy.en, homeCopy.es]) {
      expect(copy.flowItems.map(({ title }) => title)).toEqual([
        'cargo run -p cli -- tui',
        'cargo run -p cli -- doctor',
        'cargo run -p cli -- status --format json',
      ]);
    }
    for (const locale of ['en', 'es'] as const) {
      const html = builtHome(locale);
      expect(html).not.toMatch(/\bomnimon (tui|doctor|status)\b/);
      expect(html).toContain('cargo run -p cli -- tui');
      expect(html).toContain('cargo run -p cli -- doctor');
      expect(html).toContain('cargo run -p cli -- status --format json');
      expect(html).not.toContain('snapshotLine');
      expect(html).not.toContain('Starting security audit');
    }
  });

  test('both locales say the downloads ship the desktop app and CLI and TUI are built from source', () => {
    const expected = {
      en: {
        note: 'The CLI and TUI are not part of the downloads',
        question: 'Which platforms does OmniMon support?',
        answer:
          'macOS, Windows, and Linux. The downloads ship the desktop app. The CLI and TUI are built from source.',
      },
      es: {
        note: 'La CLI y la TUI no vienen en las descargas',
        question: '¿En qué plataformas funciona OmniMon?',
        answer:
          'macOS, Windows y Linux. Las descargas traen la app de escritorio. La CLI y la TUI se compilan desde el código fuente.',
      },
    };
    for (const locale of ['en', 'es'] as const) {
      const { note, question, answer } = expected[locale];
      const html = builtHome(locale);
      expect(html).toContain(note);
      expect(html).toContain(answer);
      expect(homeCopy[locale].faqs.find((faq) => faq.question === question)?.answer).toBe(answer);
    }
  });

  test('the FAQ describes stable features, not the current release (issue #84)', () => {
    for (const copy of [homeCopy.en, homeCopy.es]) {
      for (const faq of copy.faqs) {
        expect(`${faq.question} ${faq.answer}`).not.toMatch(/\d+\.\d+\.\d+/);
      }
    }
  });
});
