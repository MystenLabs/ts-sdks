// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromHex, toHex } from '@mysten/bcs';
import { describe, expect, test } from 'vitest';

import { Ed25519Keypair } from '../../../../src/keypairs/ed25519/index.js';
import { publicKeyFromSuiBytes } from '../../../../src/verify/index.js';
import {
	computeZkLoginAddressV2,
	decodeJwt,
	genAddressSeedV2,
	generateNonceV2,
	generateRandomness,
	jwtToAddressV2,
	toZkLoginPublicIdentifierV2,
	ZkLoginPublicIdentifierV2,
} from '../../../../src/zklogin/index.js';
// A copy of fastcrypto-zkp/src/bn254/zklogin_v2_vectors.json in MystenLabs/fastcrypto at d39bd5060.
// The prover and Sui check their zkLogin v2 code against the same vectors.
import vectors from './vectors.json' with { type: 'json' };

const google = {
	claimName: 'sub',
	claimValue: '106294049240999307923',
	aud: '25769832374-famecqrhe2gkebt5fvqms2263046lj96.apps.googleusercontent.com',
	iss: 'https://accounts.google.com',
	userSalt: '283089722053851751073973683904920435104',
	enclaveRequired: false,
};

describe('generateNonceV2', () => {
	test.each([...vectors.nonce, ...vectors.login])('$name', ({ inputs, expected }) => {
		const publicKey = publicKeyFromSuiBytes(fromHex(inputs.ephemeralPublicKey));

		expect(publicKey.toSuiAddress()).toBe(expected.ephPubkeyHash);
		expect(generateNonceV2(publicKey, BigInt(inputs.maxEpoch), inputs.randomness)).toBe(
			expected.nonce,
		);
	});

	test('accepts a number and the output of generateRandomness', () => {
		const publicKey = new Ed25519Keypair().getPublicKey();
		expect(generateNonceV2(publicKey, 10, generateRandomness())).toHaveLength(27);
	});

	test('throws for values that do not fit their size', () => {
		const publicKey = new Ed25519Keypair().getPublicKey();
		expect(() => generateNonceV2(publicKey, 2n ** 64n, 0n)).toThrow('max epoch');
		expect(() => generateNonceV2(publicKey, -1, 0n)).toThrow('max epoch');
		expect(() => generateNonceV2(publicKey, 10, 2n ** 128n)).toThrow('randomness');
		expect(() => generateNonceV2(publicKey, 10, '')).toThrow('randomness');
	});
});

describe('v2 address', () => {
	test.each(vectors.address)('$name', ({ inputs, expected }) => {
		const { salt, keyClaimName, keyClaimValue, aud, iss, secondSignatureKind } = inputs;
		const seed = genAddressSeedV2(salt, keyClaimName, keyClaimValue, aud);
		const enclaveRequired = secondSignatureKind === 1;

		expect(`0x${toHex(seed)}`).toBe(expected.addressSeedSha256);
		expect(
			computeZkLoginAddressV2({
				claimName: keyClaimName,
				claimValue: keyClaimValue,
				aud,
				iss,
				userSalt: salt,
				enclaveRequired,
			}),
		).toBe(expected.address);

		const publicKey = toZkLoginPublicIdentifierV2(seed, iss, { enclaveRequired });
		expect(publicKey.enclaveRequired).toBe(enclaveRequired);
		expect(publicKey.toSuiAddress()).toBe(expected.address);
		expect(publicKeyFromSuiBytes(publicKey.toSuiPublicKey()).equals(publicKey)).toBe(true);
	});

	test.each(vectors.login)('$name', ({ inputs, expected }) => {
		const { sub, aud } = decodeJwt(inputs.jwt);

		expect(`0x${toHex(genAddressSeedV2(inputs.salt, 'sub', sub, aud))}`).toBe(
			expected.addressSeedSha256,
		);
		expect(jwtToAddressV2(inputs.jwt, inputs.salt, false)).toBe(expected.address);
		expect(jwtToAddressV2(inputs.jwt, inputs.salt, true)).not.toBe(expected.address);
	});

	test('throws for the Google issuer without https', () => {
		expect(() => computeZkLoginAddressV2({ ...google, iss: 'accounts.google.com' })).toThrow(
			'https://accounts.google.com',
		);
	});

	test.each([
		['a salt of 2^128', { userSalt: 2n ** 128n }, 'salt'],
		['a negative salt', { userSalt: -1n }, 'salt'],
		['an empty salt', { userSalt: '' }, 'salt'],
		['an empty claim value', { claimValue: '' }, 'key claim value'],
		['a long claim name', { claimName: 'n'.repeat(37) }, 'key claim name'],
		['a long claim value', { claimValue: 'v'.repeat(129) }, 'key claim value'],
		['a claim value with too many UTF-8 bytes', { claimValue: 'é'.repeat(65) }, 'key claim value'],
		['a long aud', { aud: 'a'.repeat(174) }, 'aud'],
		['an escape in the claim value', { claimValue: 'a"b' }, 'JSON-escaped character'],
		['an escape in aud', { aud: 'a\\b' }, 'JSON-escaped character'],
		['an empty issuer', { iss: '' }, 'issuer'],
		['a long issuer', { iss: 'i'.repeat(175) }, 'issuer'],
		// One byte holds the issuer length, so 257 must not become 1.
		['an issuer of 257 bytes', { iss: 'i'.repeat(257) }, 'issuer'],
		['a missing enclaveRequired', { enclaveRequired: undefined as never }, 'enclaveRequired'],
	])('throws for %s', (_name, change, message) => {
		expect(() => computeZkLoginAddressV2({ ...google, ...change })).toThrow(message);
	});

	test('throws for a JWT that is longer than the v2 circuit accepts', () => {
		const { jwt, salt } = vectors.login.at(-1)!.inputs;
		const [header, payload, signature] = jwt.split('.');

		expect(() => jwtToAddressV2(`${header}aaaa.${payload}.${signature}`, salt, false)).toThrow(
			'Header is too long',
		);
		expect(() => jwtToAddressV2(`${header}.${payload}aaaa.${signature}`, salt, false)).toThrow(
			'JWT is too long',
		);
	});
});

describe('ZkLoginPublicIdentifierV2', () => {
	const bytes = toZkLoginPublicIdentifierV2(new Uint8Array(32), google.iss, {
		enclaveRequired: true,
	}).toRawBytes();

	test('throws for bytes with a wrong length or an unknown second signature kind', () => {
		const unknownKind = bytes.slice();
		unknownKind[1 + bytes[0]] = 2;

		expect(() => new ZkLoginPublicIdentifierV2(unknownKind)).toThrow('second signature kind 2');
		expect(() => new ZkLoginPublicIdentifierV2(bytes.slice(0, -1))).toThrow('length');
		expect(() => new ZkLoginPublicIdentifierV2([...bytes, 0])).toThrow('length');
		expect(() => new ZkLoginPublicIdentifierV2([])).toThrow('issuer');
	});
});
