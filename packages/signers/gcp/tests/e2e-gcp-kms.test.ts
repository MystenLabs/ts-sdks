// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { MLDSA65_PUBLIC_KEY_SIZE } from '@mysten/sui/keypairs/mldsa65';
import { SECP384R1_PUBLIC_KEY_SIZE } from '@mysten/sui/keypairs/secp384r1';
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

const {
	GOOGLE_MLDSA_KEY_NAME,
	GOOGLE_MLDSA_KEY_NAME_VERSION = '1',
	GOOGLE_P384_KEY_NAME,
	GOOGLE_P384_KEY_NAME_VERSION = '1',
} = process.env;

describe.each([
	['MLDSA65', MLDSA65_PUBLIC_KEY_SIZE, GOOGLE_MLDSA_KEY_NAME, GOOGLE_MLDSA_KEY_NAME_VERSION],
	['Secp384r1', SECP384R1_PUBLIC_KEY_SIZE, GOOGLE_P384_KEY_NAME, GOOGLE_P384_KEY_NAME_VERSION],
] as const)('GCP KMS signer E2E testing with a %s key', (scheme, size, keyName, keyVersion) => {
	describe.runIf(E2E_GCP_KMS_TEST_ENABLE === 'true' && keyName)('when configured', () => {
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
				cryptoKey: keyName!,
				cryptoKeyVersion: keyVersion,
			});
		});

		it('loads the public key', () => {
			expect(signer.getKeyScheme()).toBe(scheme);
			expect(signer.getPublicKey().toRawBytes().length).toBe(size);
		});

		// ECDSA signatures from KMS have a high `s` about half the time, so sign more than once.
		it('signs personal messages and transactions that verify', async () => {
			const publicKey = signer.getPublicKey();
			for (let i = 0; i < 8; i++) {
				const message = new TextEncoder().encode(`Hello, GCP KMS Signer! ${i}`);
				const personal = await signer.signPersonalMessage(message);
				expect(await publicKey.verifyPersonalMessage(message, personal.signature)).toBe(true);

				const transactionBytes = new Uint8Array(64).fill(i);
				const tx = await signer.signTransaction(transactionBytes);
				expect(await publicKey.verifyTransaction(transactionBytes, tx.signature)).toBe(true);
			}
		});
	});
});
