/**
 * Central constants for the OmniMon landing site.
 * Update version here and all pages will pick it up.
 */

export const OMNIMON_VERSION = '6.8.2';
export const RELEASE_DATE = '30 Nov 2026';
export const RELEASE_DATE_ES = '30 Nov 2026';
// Latest tag actually published on GitHub (published 2026-11-30 on
// CAPDESIS/omnimon: v6.8.2 is Latest). Download buttons serve this.
// Bump together with OMNIMON_VERSION when a release is cut.
export const PUBLISHED_VERSION = '6.8.2';
// SHA-256 of OmniMon-6.8.2-macOS-Universal.dmg in the published SHA256SUMS.txt.
export const DMG_SHA256_V6_8_2 =
  'e9df28b6e3b8f5810111d72133119b1c9571bb579f757b589ce171958fa10936';
export const PUBLISHED_DMG_SHA256 = DMG_SHA256_V6_8_2;
