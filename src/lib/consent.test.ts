import { describe, expect, test } from 'bun:test';
import {
  buildConsentPayload,
  buildPostHogCspFragments,
  detectLocale,
  hasAnalyticsConsent,
  parseConsent,
  resolveBannerStrings,
  serializeConsent,
  COOKIE_CONSENT_DURATION_MS,
} from './consent';
import { legalHref } from './legal';

describe('detectLocale', () => {
  test('defaults to es', () => {
    expect(detectLocale(undefined)).toBe('es');
    expect(detectLocale(null)).toBe('es');
    expect(detectLocale('')).toBe('es');
    expect(detectLocale('es-MX')).toBe('es');
  });

  test('detects english prefixes', () => {
    expect(detectLocale('en')).toBe('en');
    expect(detectLocale('en-US')).toBe('en');
  });
});

describe('parseConsent / hasAnalyticsConsent', () => {
  const now = 1_700_000_000_000;

  test('returns null for missing or corrupt storage', () => {
    expect(parseConsent(null, now)).toBeNull();
    expect(parseConsent('{not-json', now)).toBeNull();
    expect(hasAnalyticsConsent(null, now)).toBe(false);
  });

  test('accepts valid accepted consent', () => {
    const raw = serializeConsent(buildConsentPayload(true, now));
    expect(parseConsent(raw, now)?.accepted).toBe(true);
    expect(hasAnalyticsConsent(raw, now)).toBe(true);
  });

  test('rejects when accepted is false', () => {
    const raw = serializeConsent(buildConsentPayload(false, now));
    expect(hasAnalyticsConsent(raw, now)).toBe(false);
  });

  test('expires after duration', () => {
    const raw = serializeConsent(buildConsentPayload(true, now));
    const expiredAt = now + COOKIE_CONSENT_DURATION_MS + 1;
    expect(parseConsent(raw, expiredAt)).toBeNull();
    expect(hasAnalyticsConsent(raw, expiredAt)).toBe(false);
  });

  test('rejects non-finite timestamps', () => {
    expect(parseConsent(JSON.stringify({ accepted: true, timestamp: 'nope' }), now)).toBeNull();
  });

  test('tolerates one day of clock skew but rejects farther-future timestamps (issue #75)', () => {
    const oneDayMs = 24 * 60 * 60 * 1000;
    const atSkewLimit = serializeConsent(buildConsentPayload(true, now + oneDayMs));
    expect(parseConsent(atSkewLimit, now)?.accepted).toBe(true);
    const beyondSkew = serializeConsent(buildConsentPayload(true, now + oneDayMs + 1));
    expect(parseConsent(beyondSkew, now)).toBeNull();
    expect(hasAnalyticsConsent(beyondSkew, now)).toBe(false);
    const tenYearsAhead = serializeConsent(buildConsentPayload(true, now + 10 * 365 * oneDayMs));
    expect(parseConsent(tenYearsAhead, now)).toBeNull();
    expect(hasAnalyticsConsent(tenYearsAhead, now)).toBe(false);
  });

  test('rejects records whose version is not the current one (issue #75)', () => {
    for (const version of [0, 2, 999]) {
      const raw = serializeConsent(buildConsentPayload(true, now, version));
      expect(parseConsent(raw, now)).toBeNull();
      expect(hasAnalyticsConsent(raw, now)).toBe(false);
    }
    expect(parseConsent(JSON.stringify({ accepted: true, timestamp: now }), now)).toBeNull();
    expect(parseConsent(JSON.stringify({ accepted: true, timestamp: now, version: 'x' }), now)).toBeNull();
  });
});

describe('banner strings and CSP fragments', () => {
  test('resolveBannerStrings falls back to es', () => {
    expect(resolveBannerStrings('es').accept).toContain('Aceptar');
    expect(resolveBannerStrings('en').accept).toContain('Accept');
  });

  test('banner strings include privacy and terms hrefs that match legal routes', () => {
    const es = resolveBannerStrings('es');
    const en = resolveBannerStrings('en');
    expect(es.privacyHref).toBe(legalHref('es', 'privacy'));
    expect(es.termsHref).toBe(legalHref('es', 'terms'));
    expect(en.privacyHref).toBe(legalHref('en', 'privacy'));
    expect(en.termsHref).toBe(legalHref('en', 'terms'));
    expect(es.privacy).toContain('privacidad');
    expect(en.privacy).toContain('Privacy');
  });

  test('banner strings include the cookies href and a complete prefs dialog copy', () => {
    const es = resolveBannerStrings('es');
    const en = resolveBannerStrings('en');
    expect(es.cookiesHref).toBe(legalHref('es', 'cookies'));
    expect(en.cookiesHref).toBe(legalHref('en', 'cookies'));
    for (const s of [es, en]) {
      expect(s.prefsTitle.length).toBeGreaterThan(0);
      expect(s.prefsNecessary.length).toBeGreaterThan(0);
      expect(s.prefsAnalytics).toContain('PostHog');
      expect(s.prefsSave.length).toBeGreaterThan(0);
      expect(s.prefsCancel.length).toBeGreaterThan(0);
    }
    expect(es.prefsSave).not.toBe(en.prefsSave);
  });

  test('buildPostHogCspFragments is empty without host', () => {
    expect(buildPostHogCspFragments(null)).toEqual({ scriptSrcExtra: '', connectSrcExtra: '' });
  });

  test('buildPostHogCspFragments maps assets host', () => {
    const fragments = buildPostHogCspFragments('https://us.i.posthog.com');
    expect(fragments.connectSrcExtra).toContain('https://us.i.posthog.com');
    expect(fragments.scriptSrcExtra).toContain('https://us-assets.i.posthog.com');
  });
});
