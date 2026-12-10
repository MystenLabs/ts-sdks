// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromHex, toBase64, toHex } from '@mysten/bcs';
import { p384 } from '@noble/curves/nist.js';
import { describe, expect, it } from 'vitest';

import { Secp384r1PublicKey } from '../../../src/keypairs/secp384r1/publickey.js';
import { publicKeyFromRawBytes, publicKeyFromSuiBytes } from '../../../src/verify/index.js';

// Vectors from the Sui Rust secp384r1 authenticator tests.
const SECRET_KEY =
	'0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f202122232425262728292a2b2c2d2e2f30';
const PUBLIC_KEY =
	'03c76f2283dda95cd49b0ed9e733d2904474e37216f124e13d2c9ab4cf01021c49ad9cabb3d0b97499aef2f0ab313fa028';
const ADDRESS = '0x1f96401f0b4d7129fba9e18567c228b098650f219383b2b07ca8c28b5cf6b21f';

describe('Secp384r1PublicKey', () => {
	it('rejects anything but a compressed point on the curve', () => {
		const compressed = fromHex(PUBLIC_KEY);
		const uncompressed = p384.getPublicKey(fromHex(SECRET_KEY), false);
		expect(uncompressed.length).toBe(97);

		const invalid = [
			uncompressed,
			Uint8Array.from([0x04, ...compressed.slice(1)]),
			Uint8Array.from([0x05, ...compressed.slice(1)]),
			compressed.slice(0, 48),
			Uint8Array.from([...compressed, 0]),
			new Uint8Array(33).fill(2),
			// From the Rust encoding tests: x = p is unreduced. x = 5 has no point on the curve.
			fromHex(
				'02fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffeffffffff0000000000000000ffffffff',
			),
			fromHex(`02${'00'.repeat(47)}05`),
		];
		for (const bytes of invalid) {
			expect(() => new Secp384r1PublicKey(bytes)).toThrow('Invalid public key input');
			expect(() => new Secp384r1PublicKey(toBase64(bytes))).toThrow('Invalid public key input');
		}

		// x = 0 is on the curve, and Rust accepts it.
		expect(() => new Secp384r1PublicKey(fromHex(`02${'00'.repeat(48)}`))).not.toThrow();
	});

	it('round trips through base64 and raw bytes', () => {
		const key = new Secp384r1PublicKey(toBase64(fromHex(PUBLIC_KEY)));
		expect(toHex(key.toRawBytes())).toEqual(PUBLIC_KEY);
		expect(new Secp384r1PublicKey(key.toRawBytes()).equals(key)).toBe(true);
	});

	it('derives the Sui address with flag 0x09', () => {
		const key = new Secp384r1PublicKey(fromHex(PUBLIC_KEY));
		expect(key.flag()).toBe(0x09);
		expect(key.toSuiBytes()).toEqual(fromHex(`09${PUBLIC_KEY}`));
		expect(key.toSuiPublicKey()).toEqual(toBase64(fromHex(`09${PUBLIC_KEY}`)));
		expect(key.toSuiAddress()).toEqual(ADDRESS);
	});

	it('is parsed by publicKeyFromRawBytes and publicKeyFromSuiBytes', () => {
		const fromRaw = publicKeyFromRawBytes('Secp384r1', fromHex(PUBLIC_KEY), { address: ADDRESS });
		expect(fromRaw).toBeInstanceOf(Secp384r1PublicKey);

		const fromSui = publicKeyFromSuiBytes(fromHex(`09${PUBLIC_KEY}`));
		expect(fromSui).toBeInstanceOf(Secp384r1PublicKey);
		expect(fromSui.toSuiAddress()).toEqual(ADDRESS);
	});

	it('returns false for a signature of the wrong length', async () => {
		const key = new Secp384r1PublicKey(fromHex(PUBLIC_KEY));
		const message = new Uint8Array([1, 2, 3]);
		expect(await key.verify(message, new Uint8Array(95))).toBe(false);
		expect(await key.verify(message, new Uint8Array(97))).toBe(false);
	});
});
