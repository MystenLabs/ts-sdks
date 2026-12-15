// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64 } from '@mysten/bcs';
import { p384 as secp384r1 } from '@noble/curves/nist.js';

import {
	bytesEqual,
	parseSerializedKeypairSignature,
	PublicKey,
} from '../../cryptography/publickey.js';
import type { PublicKeyInitData } from '../../cryptography/publickey.js';
import { SIGNATURE_SCHEME_TO_FLAG } from '../../cryptography/signature-scheme.js';

/** SEC1 compressed point: a 0x02 or 0x03 prefix and the 48-byte x coordinate. */
export const SECP384R1_PUBLIC_KEY_SIZE = 49;
/** `r || s`, each 48 bytes big-endian. */
export const SECP384R1_SIGNATURE_SIZE = 96;

/**
 * A Secp384r1 (NIST P-384) public key
 */
export class Secp384r1PublicKey extends PublicKey {
	static SIZE = SECP384R1_PUBLIC_KEY_SIZE;
	private data: Uint8Array<ArrayBuffer>;

	/**
	 * Create a new Secp384r1PublicKey object
	 * @param value secp384r1 compressed public key as buffer or base-64 encoded string
	 */
	constructor(value: PublicKeyInitData) {
		super();

		if (typeof value === 'string') {
			this.data = fromBase64(value);
		} else if (value instanceof Uint8Array) {
			this.data = value as Uint8Array<ArrayBuffer>;
		} else {
			this.data = Uint8Array.from(value);
		}

		if (this.data.length !== SECP384R1_PUBLIC_KEY_SIZE) {
			throw new Error(
				`Invalid public key input. Expected ${SECP384R1_PUBLIC_KEY_SIZE} bytes, got ${this.data.length}`,
			);
		}

		// Like fastcrypto, reject an unreduced x or a point off the curve. After the length check,
		// this also rejects every prefix but 0x02 and 0x03.
		try {
			secp384r1.Point.fromBytes(this.data);
		} catch {
			throw new Error('Invalid public key input. Expected a compressed SEC1 point on P-384');
		}
	}

	/**
	 * Checks if two Secp384r1 public keys are equal
	 */
	override equals(publicKey: Secp384r1PublicKey): boolean {
		return super.equals(publicKey);
	}

	/**
	 * Return the byte array representation of the Secp384r1 public key
	 */
	toRawBytes(): Uint8Array<ArrayBuffer> {
		return this.data;
	}

	/**
	 * Return the signature scheme flag of the Secp384r1 public key
	 */
	flag(): number {
		return SIGNATURE_SCHEME_TO_FLAG['Secp384r1'];
	}

	/**
	 * Verifies that the signature is valid for the provided message. The message is hashed with
	 * SHA-384 before verification, and signatures with a high `s` are rejected.
	 */
	async verify(message: Uint8Array, signature: Uint8Array | string): Promise<boolean> {
		let bytes;
		if (typeof signature === 'string') {
			const parsed = parseSerializedKeypairSignature(signature);
			if (parsed.signatureScheme !== 'Secp384r1') {
				throw new Error('Invalid signature scheme');
			}

			if (!bytesEqual(this.toRawBytes(), parsed.publicKey)) {
				throw new Error('Signature does not match public key');
			}

			bytes = parsed.signature;
		} else {
			bytes = signature;
		}

		if (bytes.length !== SECP384R1_SIGNATURE_SIZE) {
			return false;
		}

		return secp384r1.verify(bytes, message, this.toRawBytes(), { lowS: true });
	}
}
