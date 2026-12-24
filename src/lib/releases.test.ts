import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { OMNIMON_VERSION, PUBLISHED_VERSION, RELEASE_DATE, RELEASE_DATE_ES } from '../consts';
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

  test('the v6.4.1 spanish preview title is translated, unlike the english one (issue #71)', () => {
    const en = publishedPosts('en').find((p) => p.slug === 'v6-4-1-release');
    const es = publishedPosts('es').find((p) => p.slug === 'v6-4-1-release-es');
    expect(en).toBeDefined();
    expect(es).toBeDefined();
    expect(es!.title).not.toBe(en!.title);
    expect(es!.title).not.toContain('Reality Fix');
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
      expect(body).not.toContain('6.6.6');
      expect(body.toLowerCase()).not.toContain('pre-release');
    }
  });

  test('current release posts link the published tag and carry no stale references', () => {
    // Reads the built posts (dist/), following the current-release constants
    // rather than a fixed slug, so the check moves with OMNIMON_VERSION.
    const en = readFileSync(
      join(import.meta.dir, '../../dist/blog', buildReleaseSlug(OMNIMON_VERSION), 'index.html'),
      'utf8',
    );
    const es = readFileSync(
      join(import.meta.dir, '../../dist/es/blog', buildReleaseSlug(OMNIMON_VERSION, 'es'), 'index.html'),
      'utf8',
    );
    for (const body of [en, es]) {
      expect(body).toContain(RELEASE_DATE);
      expect(body).toContain(`v${OMNIMON_VERSION}`);
      expect(body).toContain(`releases/tag/v${OMNIMON_VERSION}`);
      expect(body).toContain('releases/latest');
      expect(body).not.toContain('6.6.6');
      expect(body.toLowerCase()).not.toContain('pre-release');
    }
    expect(es).toContain(RELEASE_DATE_ES);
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
