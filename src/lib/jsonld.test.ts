import { describe, expect, test } from 'bun:test';
import { serializeJsonLd } from './jsonld';

describe('JSON-LD serialization', () => {
	test('escapes script-breaking characters and round-trips the original data', () => {
		const value = {
			description: '</script><script>alert(1)</script>',
			title: 'OmniMon & systems\u2028security',
		};
		const serialized = serializeJsonLd(value);

		expect(serialized).not.toContain('</script>');
		expect(serialized).not.toContain('<script>');
		expect(serialized).toContain('\\u003c/script\\u003e');
		expect(JSON.parse(serialized)).toEqual(value);
	});
});
