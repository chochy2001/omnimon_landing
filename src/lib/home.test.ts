import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { OMNIMON_VERSION, PUBLISHED_VERSION } from '../consts';
import { HOME_SCREENSHOT_VERSION, homeCopy } from './home';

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
    const page = readFileSync(join(import.meta.dir, '../components/HomePage.astro'), 'utf8');
    expect(homeCopy.en.downloadLead).toContain(`v${PUBLISHED_VERSION}`);
    expect(homeCopy.es.downloadLead).toContain(`v${PUBLISHED_VERSION}`);
    expect(page).toContain('OmniMon-${PUBLISHED_VERSION}-macOS-Universal.dmg');
    expect(page).toContain('shasum -a 256 {macosDmg}');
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
    const page = readFileSync(join(import.meta.dir, '../components/HomePage.astro'), 'utf8');
    expect(page).toContain('OmniMon {OMNIMON_VERSION}');
    expect(page).not.toContain('pre-release');
  });

  test('both locales and the terminal example use published CLI commands', () => {
    const page = readFileSync(join(import.meta.dir, '../components/HomePage.astro'), 'utf8');
    for (const copy of [homeCopy.en, homeCopy.es]) {
      const commands = copy.flowItems.map(({ title }) => title);
      expect(commands).toContain('omnimon tui');
      expect(commands).toContain('omnimon doctor');
      expect(commands).not.toContain('omnimon monitor');
      expect(commands).not.toContain('omnimon audit --security');
    }
    expect(page).toContain('cargo run -p cli -- tui');
    expect(page).toContain('cargo run -p cli -- doctor');
    expect(page).toContain('cargo run -p cli -- status --format json');
    expect(page).not.toContain('snapshotLine');
    expect(page).not.toContain('Starting security audit');
  });

  test('the FAQ describes stable features, not the current release (issue #84)', () => {
    for (const copy of [homeCopy.en, homeCopy.es]) {
      for (const faq of copy.faqs) {
        expect(`${faq.question} ${faq.answer}`).not.toMatch(/\d+\.\d+\.\d+/);
      }
    }
  });
});
