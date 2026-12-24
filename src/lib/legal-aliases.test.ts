import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Typed /privacidad and /terminos returned 404 while the Spanish pages live
// at /es/privacy/ and /es/terms/ (LEGALS 2026-10-11). Hostinger serves the
// apex, so public/.htaccess must 301 each alias to its single canonical
// page. English /privacy and /terms already resolve to Astro pages.
describe('canonical legal URL aliases', () => {
  const htaccess = readFileSync(join(import.meta.dir, '../../public/.htaccess'), 'utf8');

  test.each([
    ['privacidad', '/es/privacy/'],
    ['terminos', '/es/terms/'],
  ])('/%s 301s to %s', (alias, target) => {
    expect(htaccess).toMatch(
      new RegExp(`RewriteRule\\s+\\^${alias}/\\?\\$\\s+${target.replace(/\//g, '\\/')}\\s+\\[R=301,L\\]`)
    );
  });

  test('keeps the legacy /en home alias and the product 404', () => {
    expect(htaccess).toContain('RewriteRule ^en/?$ / [R=301,L]');
    expect(htaccess).toContain('ErrorDocument 404 /404.html');
  });

  test('spanish 404s come from a per-directory ErrorDocument (issue #72)', () => {
    const spanish = readFileSync(join(import.meta.dir, '../../dist/es/.htaccess'), 'utf8');
    expect(spanish).toContain('ErrorDocument 404 /es/404/index.html');
    // The live LiteSpeed origin ignores rewrites in the ErrorDocument subrequest.
    expect(htaccess).not.toContain('REDIRECT_STATUS');
  });

  test('redirects www to the apex and preserves the request path and query', () => {
    expect(htaccess).toContain('RewriteCond %{HTTP_HOST} ^www\\.omnimon\\.com\\.mx$ [NC]');
    expect(htaccess).toContain('RewriteRule ^ https://omnimon.com.mx%{REQUEST_URI} [R=301,L]');
    expect(htaccess).not.toContain('[QSD]');
  });

  test('sets MIME types, compression, no-store HTML/version.json, and self-hosted CSP', () => {
    expect(htaccess).toContain('AddType image/avif .avif');
    expect(htaccess).toContain('AddType font/woff2 .woff2');
    expect(htaccess).toContain('<IfModule mod_deflate.c>');
    expect(htaccess).toContain('<IfModule mod_expires.c>');
    expect(htaccess).toContain('<FilesMatch "^version\\.json$">');
    expect(htaccess).toContain('Cache-Control "no-store, no-cache, must-revalidate, max-age=0, no-transform"');
    expect(htaccess).not.toContain('fonts.googleapis.com');
    expect(htaccess).not.toContain('fonts.gstatic.com');
  });
});
