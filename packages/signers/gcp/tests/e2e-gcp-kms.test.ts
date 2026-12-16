// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { MLDSA65_PUBLIC_KEY_SIZE } from '@mysten/sui/keypairs/mldsa65';
import { beforeAll, describe, expect, it } from 'vitest';

import { GcpKmsSigner } from '../src/gcp-kms-client.js';

const { E2E_GCP_KMS_TEST_ENABLE } = process.env;

describe.runIf(E2E_GCP_KMS_TEST_ENABLE === 'true')('GCP KMS signer E2E testing', () => {
	let signer: GcpKmsSigner;
	beforeAll(async () => {
		const {
			GOOGLE_PROJECT_ID,
			GOOGLE_LOCATION,
			GOOGLE_KEYRING,
			GOOGLE_KEY_NAME,
			GOOGLE_KEY_NAME_VERSION,
		} = process.env;

		if (
			!GOOGLE_PROJECT_ID ||
			!GOOGLE_LOCATION ||
			!GOOGLE_KEYRING ||
			!GOOGLE_KEY_NAME ||
			!GOOGLE_KEY_NAME_VERSION
		) {
			throw new Error('Missing one or more required environment variables.');
		}

		signer = await GcpKmsSigner.fromOptions({
			projectId: GOOGLE_PROJECT_ID,
			location: GOOGLE_LOCATION,
			keyRing: GOOGLE_KEYRING,
			cryptoKey: GOOGLE_KEY_NAME,
			cryptoKeyVersion: GOOGLE_KEY_NAME_VERSION,
		});
	});

	it('should retrieve the correct sui address', async () => {
		const publicKey = signer.getPublicKey();

		expect(publicKey.toSuiAddress()).toEqual(
			'0x2ac50bf55beac50aa004c6ac1f46a058e21c86980303d87b8e3b3d3fa7b8d9eb',
		);
	});

	it('should sign a message and verify against pubkey', async () => {
		// Define a test message
		const testMessage = 'Hello, GCP KMS Signer!';
		const messageBytes = new TextEncoder().encode(testMessage);

		// Sign the test message
		const { signature } = await signer.signPersonalMessage(messageBytes);

		// verify signature against pubkey
		const publicKey = signer.getPublicKey();
		const isValid = await publicKey.verifyPersonalMessage(messageBytes, signature);
		expect(isValid).toBe(true);
	});
});

const { GOOGLE_MLDSA_KEY_NAME, GOOGLE_MLDSA_KEY_NAME_VERSION = '1' } = process.env;

describe.runIf(E2E_GCP_KMS_TEST_ENABLE === 'true' && GOOGLE_MLDSA_KEY_NAME)(
	'GCP KMS signer E2E testing with an ML-DSA-65 key',
	() => {
		let signer: GcpKmsSigner;
		beforeAll(async () => {
			const { GOOGLE_PROJECT_ID, GOOGLE_LOCATION, GOOGLE_KEYRING } = process.env;
			if (!GOOGLE_PROJECT_ID || !GOOGLE_LOCATION || !GOOGLE_KEYRING) {
				throw new Error('Missing one or more required environment variables.');
			}

			signer = await GcpKmsSigner.fromOptions({
				projectId: GOOGLE_PROJECT_ID,
				location: GOOGLE_LOCATION,
				keyRing: GOOGLE_KEYRING,
				cryptoKey: GOOGLE_MLDSA_KEY_NAME!,
				cryptoKeyVersion: GOOGLE_MLDSA_KEY_NAME_VERSION,
			});
		});

		it('loads an ML-DSA-65 public key', () => {
			expect(signer.getKeyScheme()).toBe('MLDSA65');
			expect(signer.getPublicKey().toRawBytes().length).toBe(MLDSA65_PUBLIC_KEY_SIZE);
		});

		it('signs personal messages and transactions that verify', async () => {
			const message = new TextEncoder().encode('Hello, GCP KMS Signer!');
			const personal = await signer.signPersonalMessage(message);
			expect(await signer.getPublicKey().verifyPersonalMessage(message, personal.signature)).toBe(
				true,
			);

			const transactionBytes = new Uint8Array(64).fill(7);
			const tx = await signer.signTransaction(transactionBytes);
			expect(await signer.getPublicKey().verifyTransaction(transactionBytes, tx.signature)).toBe(
				true,
			);
		});
	},
);
