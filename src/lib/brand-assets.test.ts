import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

const publicDir = join(import.meta.dir, '../../public');

describe('brand assets', () => {
  test('favicon.svg is the OmniMon mark, not the Astro starter logo', () => {
    const svg = readFileSync(join(publicDir, 'favicon.svg'), 'utf8');
    expect(svg).not.toContain('M50.4 78.5');
    expect(svg.toLowerCase()).toContain('#00f0ff');
    expect(svg).toMatch(/circle/i);
    expect(svg).toMatch(/polyline/i);
  });

  test('favicon.ico is a Windows ICO from the OmniMon app, not a PNG', () => {
    const ico = readFileSync(join(publicDir, 'favicon.ico'));
    expect(ico.length).toBeGreaterThan(1000);
    expect(Array.from(ico.subarray(0, 4))).toEqual([0, 0, 1, 0]);
  });

  test('apple-touch-icon.png is an opaque 180x180 PNG without alpha', () => {
    const png = readFileSync(join(publicDir, 'apple-touch-icon.png'));
    expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.readUInt32BE(16)).toBe(180);
    expect(png.readUInt32BE(20)).toBe(180);
    // IHDR color type 2 = truecolor RGB (no alpha channel; 4 and 6 carry alpha).
    expect(png[25]).toBe(2);
  });

  test('built pages cache-bust all four favicons with one shared query token', () => {
    // The token value comes from the build (SHA in CI, "dev" locally); the
    // rendered-output contract is that every favicon href carries the same
    // non-empty ?v= token in the built HTML, not a template literal.
    const html = readFileSync(join(import.meta.dir, '../../dist/index.html'), 'utf8');
    const hrefs = [...html.matchAll(/\/(favicon\.svg|favicon-32\.png|favicon\.ico|apple-touch-icon\.png)\?v=([^"\s]+)/g)];
    // favicon.svg also appears as the in-page logo, so compare the name SET.
    expect([...new Set(hrefs.map((match) => match[1]))].sort()).toEqual([
      'apple-touch-icon.png',
      'favicon-32.png',
      'favicon.ico',
      'favicon.svg',
    ]);
    const tokens = new Set(hrefs.map((match) => match[2]));
    expect(tokens.size).toBe(1);
    expect([...tokens][0]).not.toBe('');
  });
});
