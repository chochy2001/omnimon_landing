import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { OMNIMON_VERSION, PUBLISHED_MACOS_DMG, PUBLISHED_RELEASE_URL, PUBLISHED_VERSION } from '../consts';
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

  test('download and checksum example refer to the same published release', () => {
    const page = readFileSync(join(import.meta.dir, '../components/HomePage.astro'), 'utf8');
    expect(PUBLISHED_VERSION).toBe('6.8.2');
    expect(PUBLISHED_RELEASE_URL).toBe('https://github.com/CAPDESIS/omnimon/releases/tag/v6.8.2');
    expect(PUBLISHED_MACOS_DMG).toBe('OmniMon-6.8.2-macOS-Universal.dmg');
    expect(page).toContain('shasum -a 256 {PUBLISHED_MACOS_DMG}');
    expect(page).toContain('PUBLISHED_RELEASE_URL');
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

  test('published release is framed as shipped, never as an unreleased preview', () => {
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
    expect(page).toContain('OmniMon {HOME_SCREENSHOT_VERSION}</h2>');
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
});
