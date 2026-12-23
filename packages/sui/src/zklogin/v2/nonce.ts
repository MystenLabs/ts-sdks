// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { blake2b } from '@noble/hashes/blake2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes } from '@noble/hashes/utils.js';
import { base64urlnopad } from '@scure/base';

import type { PublicKey } from '../../cryptography/publickey.js';
import { toFixedBigEndianBytes } from './utils.js';

/**
 * Computes the nonce of a zkLogin v2 login. The JWT must contain this nonce.
 *
 * The nonce is the last 20 bytes of SHA-256(key hash || maxEpoch || randomness), as base64url. The
 * key hash is BLAKE2b-256(flag || public key), which equals `publicKey.toSuiAddress()`.
 *
 * @param publicKey The ephemeral public key.
 * @param maxEpoch The last epoch in which the ephemeral key can sign.
 * @param randomness A value less than 2^128, for example from `generateRandomness`.
 */
export function generateNonceV2(
	publicKey: PublicKey,
	maxEpoch: number | bigint,
	randomness: bigint | string,
): string {
	const digest = sha256(
		concatBytes(
			blake2b(publicKey.toSuiBytes(), { dkLen: 32 }),
			toFixedBigEndianBytes(maxEpoch, 8, 'max epoch'),
			toFixedBigEndianBytes(randomness, 16, 'randomness'),
		),
	);
	return base64urlnopad.encode(digest.slice(12));
}
