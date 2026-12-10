// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { p384 as secp384r1 } from '@noble/curves/nist.js';

import {
	decodeSuiPrivateKey,
	encodeSuiPrivateKey,
	Keypair,
	SECP384R1_PRIVATE_KEY_SIZE,
} from '../../cryptography/keypair.js';
import type { SignatureScheme } from '../../cryptography/signature-scheme.js';
import { Secp384r1PublicKey } from './publickey.js';

/**
 * Secp384r1 Keypair data
 */
export interface Secp384r1KeypairData {
	publicKey: Uint8Array;
	secretKey: Uint8Array;
}

/**
 * A Secp384r1 (NIST P-384) Keypair used for signing transactions.
 *
 * There is no mnemonic derivation for this scheme: neither SLIP-0010 nor BIP-32 defines one for
 * P-384. Create keys with {@link Secp384r1Keypair.generate} or
 * {@link Secp384r1Keypair.fromSecretKey}.
 */
export class Secp384r1Keypair extends Keypair {
	private keypair: Secp384r1KeypairData;

	/**
	 * Create a new keypair instance.
	 * Generate random keypair if no {@link Secp384r1Keypair} is provided.
	 *
	 * @param keypair Secp384r1 keypair
	 */
	constructor(keypair?: Secp384r1KeypairData) {
		super();
		if (keypair) {
			this.keypair = keypair;
		} else {
			const secretKey: Uint8Array = secp384r1.utils.randomSecretKey();
			const publicKey: Uint8Array = secp384r1.getPublicKey(secretKey, true);

			this.keypair = { publicKey, secretKey };
		}
	}

	/**
	 * Get the key scheme of the keypair Secp384r1
	 */
	getKeyScheme(): SignatureScheme {
		return 'Secp384r1';
	}

	/**
	 * Generate a new random keypair
	 */
	static generate(): Secp384r1Keypair {
		return new Secp384r1Keypair();
	}

	/**
	 * Create a keypair from a 48-byte secret key.
	 *
	 * @throws error if the secret key is not 48 bytes or is not a valid P-384 scalar.
	 *
	 * @param secretKey secret key byte array or Bech32 secret key string
	 */
	static fromSecretKey(secretKey: Uint8Array | string): Secp384r1Keypair {
		if (typeof secretKey === 'string') {
			const decoded = decodeSuiPrivateKey(secretKey);

			if (decoded.scheme !== 'Secp384r1') {
				throw new Error(`Expected a Secp384r1 keypair, got ${decoded.scheme}`);
			}

			return this.fromSecretKey(decoded.secretKey);
		}

		if (secretKey.length !== SECP384R1_PRIVATE_KEY_SIZE) {
			throw new Error(
				`Wrong secretKey size. Expected ${SECP384R1_PRIVATE_KEY_SIZE} bytes, got ${secretKey.length}.`,
			);
		}

		// Own the key: the caller may wipe or reuse its buffer. `getPublicKey` rejects a scalar
		// outside [1, n - 1].
		const ownSecretKey = Uint8Array.from(secretKey);
		const publicKey: Uint8Array = secp384r1.getPublicKey(ownSecretKey, true);
		return new Secp384r1Keypair({ publicKey, secretKey: ownSecretKey });
	}

	/**
	 * The public key for this keypair
	 */
	getPublicKey(): Secp384r1PublicKey {
		return new Secp384r1PublicKey(this.keypair.publicKey);
	}

	/**
	 * The Bech32 secret key string for this Secp384r1 keypair
	 */
	getSecretKey(): string {
		return encodeSuiPrivateKey(this.keypair.secretKey, this.getKeyScheme());
	}

	/**
	 * Return the signature for the provided data: ECDSA over its SHA-384 hash, with an RFC 6979
	 * deterministic nonce and a low `s`, as 96 bytes `r || s`.
	 */
	async sign(data: Uint8Array) {
		return secp384r1.sign(data, this.keypair.secretKey, {
			lowS: true,
		}) as Uint8Array<ArrayBuffer>;
	}
}
