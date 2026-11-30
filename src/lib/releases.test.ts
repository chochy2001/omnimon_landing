import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import {
  DMG_SHA256_V6_8_2,
  OMNIMON_VERSION,
  PUBLISHED_DMG_SHA256,
  PUBLISHED_VERSION,
  RELEASE_DATE,
  RELEASE_DATE_ES,
} from '../consts';
import {
  buildReleaseSlug,
  latestReleasePost,
  latestReleasePostEs,
  publishedPosts,
} from './releases';

describe('release metadata', () => {
  test('pins published release v6.8.2 on 30 Nov 2026', () => {
    expect(OMNIMON_VERSION).toBe('6.8.2');
    expect(PUBLISHED_VERSION).toBe('6.8.2');
    expect(RELEASE_DATE).toBe('30 Nov 2026');
    expect(RELEASE_DATE_ES).toBe('30 Nov 2026');
    expect(DMG_SHA256_V6_8_2).toBe(
      'e9df28b6e3b8f5810111d72133119b1c9571bb579f757b589ce171958fa10936',
    );
    expect(PUBLISHED_DMG_SHA256).toBe(DMG_SHA256_V6_8_2);
  });

  test('builds locale-aware release slugs from the central version', () => {
    expect(buildReleaseSlug(OMNIMON_VERSION)).toBe(
      `v${OMNIMON_VERSION.replaceAll('.', '-')}-release`,
    );
    expect(buildReleaseSlug(OMNIMON_VERSION, 'es')).toBe(
      `v${OMNIMON_VERSION.replaceAll('.', '-')}-release-es`,
    );
  });

  test('keeps english blog metadata aligned with src/consts.ts', () => {
    expect(latestReleasePost.slug).toBe(buildReleaseSlug(OMNIMON_VERSION));
    expect(latestReleasePost.title).toContain(`v${OMNIMON_VERSION}`);
    expect(latestReleasePost.date).toBe(RELEASE_DATE);
  });

  test('keeps spanish blog metadata aligned with src/consts.ts', () => {
    expect(latestReleasePostEs.slug).toBe(buildReleaseSlug(OMNIMON_VERSION, 'es'));
    expect(latestReleasePostEs.title).toContain(`v${OMNIMON_VERSION}`);
    expect(latestReleasePostEs.date).toBe(RELEASE_DATE_ES);
  });

  test('blog indexes only list posts that have pages', () => {
    const pages = join(import.meta.dir, '../pages');
    for (const post of publishedPosts('en')) {
      expect(existsSync(join(pages, 'blog', `${post.slug}.astro`))).toBe(true);
    }
    for (const post of publishedPosts('es')) {
      expect(existsSync(join(pages, 'es/blog', `${post.slug}.astro`))).toBe(true);
    }
    expect(publishedPosts('en').map((post) => post.slug)).toEqual([
      'v6-8-2-release',
      'v6-8-1-release',
      'v6-8-0-release',
      'v6-7-0-release',
      'v6-6-0-release',
      'v6-5-0-release',
      'v6-4-1-release',
    ]);
    expect(publishedPosts('es').map((post) => post.slug)).toEqual([
      'v6-8-2-release-es',
      'v6-8-1-release-es',
      'v6-8-0-release-es',
      'v6-7-0-release-es',
      'v6-6-0-release-es',
      'v6-5-0-release-es',
      'v6-4-1-release-es',
    ]);
  });

  test('v6.8.2 posts document Tauri 2.13, the DMG checksum, and the five signed installers', () => {
    const en = readFileSync(
      join(import.meta.dir, '../pages/blog/v6-8-2-release.astro'),
      'utf8',
    );
    const es = readFileSync(
      join(import.meta.dir, '../pages/es/blog/v6-8-2-release-es.astro'),
      'utf8',
    );
    const binaries = [
      'OmniMon-6.8.2-macOS-Universal.dmg',
      'OmniMon-6.8.2-Windows.msi',
      'OmniMon-6.8.2-Linux.AppImage',
      'OmniMon-6.8.2-Linux.deb',
      'OmniMon-6.8.2-Linux.rpm',
    ];
    for (const body of [en, es]) {
      expect(body).toContain('30 Nov 2026');
      expect(body).toContain('v6.8.2');
      expect(body).toContain('2.13');
      expect(body).toContain('GHSA-wrw7-89jp-8q8g');
      expect(body).toContain('0.22.11');
      expect(body).toContain('ed25519-dalek');
      expect(body).toContain('.sig.json');
      expect(body).toContain('{DMG_SHA256_V6_8_2}');
      expect(body).toContain('https://github.com/CAPDESIS/omnimon/releases/tag/v6.8.2');
      for (const name of binaries) expect(body).toContain(name);
      expect(body).not.toContain('6.6.6');
      expect(body.toLowerCase()).not.toContain('pre-release');
    }
  });

  test('v6.8.1 posts document Spanish orthography fixes and published v6.8.1 installers', () => {
    const en = readFileSync(
      join(import.meta.dir, '../pages/blog/v6-8-1-release.astro'),
      'utf8',
    );
    const es = readFileSync(
      join(import.meta.dir, '../pages/es/blog/v6-8-1-release-es.astro'),
      'utf8',
    );
    for (const body of [en, es]) {
      expect(body).toContain('5 Nov 2026');
      expect(body).toContain('v6.8.1');
      expect(body).toContain('OmniMon-6.8.1-macOS-Universal.dmg');
      expect(body).toContain('OmniMon-6.8.1-Windows.msi');
      expect(body).toContain('https://github.com/CAPDESIS/omnimon/releases/tag/v6.8.1');
      expect(body).not.toContain('releases/latest');
      expect(body).not.toContain('6.6.6');
      expect(body.toLowerCase()).not.toContain('pre-release');
    }
    expect(en).toContain('>Historical release<');
    expect(es).toContain('>Versión histórica<');
  });

  test('v6.8.0 posts document pid+start_time kill identity and published v6.8.0 installers', () => {
    const en = readFileSync(
      join(import.meta.dir, '../pages/blog/v6-8-0-release.astro'),
      'utf8',
    );
    const es = readFileSync(
      join(import.meta.dir, '../pages/es/blog/v6-8-0-release-es.astro'),
      'utf8',
    );
    for (const body of [en, es]) {
      expect(body).toContain('26 Oct 2026');
      expect(body).toContain('pid');
      expect(body).toContain('start_time');
      expect(body).toContain('v6.8.0');
      expect(body).toContain('OmniMon-6.8.0-macOS-Universal.dmg');
      expect(body).toContain('OmniMon-6.8.0-Windows.msi');
      expect(body).not.toContain('6.6.6');
      expect(body.toLowerCase()).not.toContain('pre-release');
    }
  });
});
