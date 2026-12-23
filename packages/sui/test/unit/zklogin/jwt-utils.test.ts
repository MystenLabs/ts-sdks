// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { base64urlnopad } from '@scure/base';
import { describe, expect, test } from 'vitest';

import { decodeJwt, jwtToAddress, jwtToAddressV2 } from '../../../src/zklogin/index.js';
import { extractClaimValue } from '../../../src/zklogin/jwt-utils.js';

function toJwt(payload: string) {
	return ['{"alg":"RS256"}', payload, 'signature']
		.map((part) => base64urlnopad.encode(new TextEncoder().encode(part)))
		.join('.');
}

describe('jwt-utils', () => {
	test('extracts claim value successfully', () => {
		expect(
			extractClaimValue(
				{ indexMod4: 1, value: 'yJpc3MiOiJodHRwczovL2FjY291bnRzLmdvb2dsZS5jb20iLC' },
				'iss',
			),
		).toBe('https://accounts.google.com');
	});
});

describe('decodeJwt', () => {
	test.each([
		['plain claims', '{"iss":"https://a.example","aud":"https://app","sub":"1"}'],
		['whitespace', '{ "iss" : "https://a.example", "aud"\t:\n"https://app" , "sub" : "1" }'],
		// Sui decodes the escapes in `iss`.
		['an escape in iss', String.raw`{"iss":"https:\/\/a.example","aud":"https://app","sub":"1"}`],
	])('decodes a payload with %s', (_name, payload) => {
		expect(decodeJwt(toJwt(payload))).toEqual({
			iss: 'https://a.example',
			rawIss: 'https://a.example',
			aud: 'https://app',
			sub: '1',
		});
	});

	test('accepts non-ASCII claims', () => {
		expect(decodeJwt(toJwt('{"iss":"https://a.example","aud":"é✓","sub":"1"}')).aud).toBe('é✓');
	});

	test.each([
		['a slash escape in aud', String.raw`"aud":"https:\/\/app","sub":"1"`],
		[
			'an escaped aud and a plain azp',
			String.raw`"aud":"https:\/\/app","azp":"https://app","sub":"1"`,
		],
		['a unicode escape in sub', String.raw`"aud":"app","sub":"\u0061bc"`],
		['a quote escape in sub', String.raw`"aud":"app","sub":"a\"b"`],
		['a number in sub', '"aud":"app","sub":123'],
		['an escape in the claim name', String.raw`"aud":"app","\u0073ub":"1"`],
	])('throws for %s', (_name, claims) => {
		const jwt = toJwt(`{"iss":"https://a.example",${claims}}`);
		const message = 'must be a JSON string without escapes';

		expect(() => decodeJwt(jwt)).toThrow(message);
		expect(() => jwtToAddress(jwt, '1', false)).toThrow(message);
		expect(() => jwtToAddressV2(jwt, '1', false)).toThrow(message);
	});
});
