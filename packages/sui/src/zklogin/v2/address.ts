// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes } from '@noble/hashes/utils.js';

import { decodeJwt, lengthChecks } from '../jwt-utils.js';
import { assertNoJsonEscape } from '../utils.js';
import { toZkLoginPublicIdentifierV2 } from './publickey.js';
import { toFixedBigEndianBytes } from './utils.js';

// Limits of the zkLogin v2 circuit.
const MAX_KEY_CLAIM_NAME_LENGTH = 36;
const MAX_KEY_CLAIM_VALUE_LENGTH = 128;
const MAX_AUD_VALUE_LENGTH = 173;
const MAX_HEADER_LENGTH_B64 = 317;
const MAX_PADDED_UNSIGNED_JWT_LENGTH = 64 * 40;

/** Returns the claim bytes after their length as 2 big-endian bytes. */
function encodeClaim(value: string, maxLength: number, label: string): Uint8Array {
	assertNoJsonEscape(value, label);
	const bytes = new TextEncoder().encode(value);
	if (bytes.length === 0 || bytes.length > maxLength) {
		throw new Error(`zkLogin ${label} must have 1 to ${maxLength} bytes`);
	}
	return concatBytes(toFixedBigEndianBytes(bytes.length, 2, label), bytes);
}

/**
 * Computes the 32-byte address seed of a zkLogin v2 address.
 *
 * The seed is SHA-256 of the claim name, the claim value and `aud`, each after its 2-byte length,
 * and then the salt as 32 bytes. It is not the seed of the v1 address.
 *
 * @param salt The user salt, less than 2^128.
 */
export function genAddressSeedV2(
	salt: string | bigint,
	name: string,
	value: string,
	aud: string,
): Uint8Array {
	return sha256(
		concatBytes(
			encodeClaim(name, MAX_KEY_CLAIM_NAME_LENGTH, 'key claim name'),
			encodeClaim(value, MAX_KEY_CLAIM_VALUE_LENGTH, 'key claim value'),
			encodeClaim(aud, MAX_AUD_VALUE_LENGTH, 'aud'),
			new Uint8Array(16),
			toFixedBigEndianBytes(salt, 16, 'salt'),
		),
	);
}

export interface ComputeZkLoginAddressV2Options {
	claimName: string;
	claimValue: string;
	/** The user salt, less than 2^128. */
	userSalt: string | bigint;
	/** The exact issuer in the JWT. If you use `decodeJwt`, pass `rawIss`. */
	iss: string;
	aud: string;
	/** Whether transactions also need an enclave signature. This changes the address. */
	enclaveRequired: boolean;
}

/**
 * Computes the zkLogin v2 address of a user. It is not the v1 address of the user.
 *
 * Pass the claim values exactly as they are in the JWT. zkLogin does not support a value with a JSON
 * escape, and this function cannot detect all escapes. `decodeJwt` detects them.
 */
export function computeZkLoginAddressV2({
	claimName,
	claimValue,
	iss,
	aud,
	userSalt,
	enclaveRequired,
}: ComputeZkLoginAddressV2Options): string {
	return toZkLoginPublicIdentifierV2(genAddressSeedV2(userSalt, claimName, claimValue, aud), iss, {
		enclaveRequired,
	}).toSuiAddress();
}

/**
 * Computes the zkLogin v2 address for the `sub` claim of a JWT. The nonce of the JWT does not
 * matter, so a JWT from a v1 login also works.
 */
export function jwtToAddressV2(
	jwt: string,
	userSalt: string | bigint,
	enclaveRequired: boolean,
): string {
	lengthChecks(jwt, MAX_HEADER_LENGTH_B64, MAX_PADDED_UNSIGNED_JWT_LENGTH);

	const { sub, aud, rawIss } = decodeJwt(jwt);

	return computeZkLoginAddressV2({
		claimName: 'sub',
		claimValue: sub,
		aud,
		iss: rawIss,
		userSalt,
		enclaveRequired,
	});
}
