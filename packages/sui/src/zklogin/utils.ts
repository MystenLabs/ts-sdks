// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { toHex } from '@mysten/bcs';
import { hexToBytes, randomBytes } from '@noble/hashes/utils.js';

import type { ClientWithCoreApi } from '../client/core.js';
import type { SuiClientTypes } from '../client/types.js';
import type { PublicKey } from '../cryptography/publickey.js';

function findFirstNonZeroIndex(bytes: Uint8Array) {
	for (let i = 0; i < bytes.length; i++) {
		if (bytes[i] !== 0) {
			return i;
		}
	}

	return -1;
}

// Derive bytearray from num where the bytearray is padded to the left with 0s to the specified width.
export function toPaddedBigEndianBytes(num: bigint, width: number): Uint8Array {
	const hex = num.toString(16);
	return hexToBytes(hex.padStart(width * 2, '0').slice(-width * 2));
}

// Derive bytearray from num where the bytearray is not padded with 0.
export function toBigEndianBytes(num: bigint, width: number): Uint8Array {
	const bytes = toPaddedBigEndianBytes(num, width);

	const firstNonZeroIndex = findFirstNonZeroIndex(bytes);

	if (firstNonZeroIndex === -1) {
		return new Uint8Array([0]);
	}

	return bytes.slice(firstNonZeroIndex);
}

export function getExtendedEphemeralPublicKey(publicKey: PublicKey) {
	return publicKey.toSuiPublicKey();
}

export function normalizeZkLoginIssuer(iss: string) {
	if (iss === 'accounts.google.com') {
		return 'https://accounts.google.com';
	}
	return iss;
}

export function toBigIntBE(bytes: Uint8Array) {
	const hex = toHex(bytes);
	if (hex.length === 0) {
		return BigInt(0);
	}
	return BigInt(`0x${hex}`);
}

export function generateRandomness() {
	// Once Node 20 enters LTS, we can just use crypto.getRandomValues(new Uint8Array(16)), but until then we use `randomBytes` to improve compatibility:
	return String(toBigIntBE(randomBytes(16)));
}

// Reject claim inputs whose decoded form reveals a JSON escape ('"', '\', control char):
// the circuit hashes raw JWT bytes, so an escaped value would derive a different address.
export function assertNoJsonEscape(value: string, label: string) {
	for (let i = 0; i < value.length; i++) {
		const c = value.charCodeAt(i);
		if (c < 0x20 || c === 0x22 || c === 0x5c) {
			throw new Error(
				`zkLogin ${label} contains a JSON-escaped character (code ${c}); the circuit ` +
					`hashes raw JWT bytes, so claim values with escapes are not supported`,
			);
		}
	}
}

export async function verifyOnNode(
	client: ClientWithCoreApi | undefined,
	options: SuiClientTypes.VerifySignatureOptions,
) {
	if (!client) {
		throw new Error('A Sui Client (gRPC or GraphQL) is required to verify zkLogin signatures');
	}
	// A public key checks its own signatures, not an account's alias set.
	const { valid } = await client.core.verifySignature({ ...options, checkAddressAliases: false });
	return valid;
}
