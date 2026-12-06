const JSON_LD_ESCAPES: Record<string, string> = {
	'<': '\\u003c',
	'>': '\\u003e',
	'&': '\\u0026',
	'\u2028': '\\u2028',
	'\u2029': '\\u2029',
};

/** Serialize structured data for an inline script without allowing a string to close the script tag. */
export function serializeJsonLd(value: Record<string, unknown>): string {
	return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => JSON_LD_ESCAPES[character]);
}
