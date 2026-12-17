// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { MLDSA65_PUBLIC_KEY_SIZE } from '@mysten/sui/keypairs/mldsa65';
import { SECP384R1_PUBLIC_KEY_SIZE } from '@mysten/sui/keypairs/secp384r1';
import { beforeAll, describe, expect, it } from 'vitest';

import { AwsKmsSigner } from '../src/aws-kms-signer.js';

const { E2E_AWS_KMS_TEST_ENABLE } = process.env;

describe.runIf(E2E_AWS_KMS_TEST_ENABLE === 'true')('Aws KMS signer E2E testing', () => {
	let signer: AwsKmsSigner;
	beforeAll(async () => {
		const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, AWS_KMS_KEY_ID } = process.env;

		if (!AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY || !AWS_REGION || !AWS_KMS_KEY_ID) {
			throw new Error('Missing one or more required environment variables.');
		}

		signer = await AwsKmsSigner.fromKeyId(AWS_KMS_KEY_ID, {
			region: AWS_REGION,
			accessKeyId: AWS_ACCESS_KEY_ID,
			secretAccessKey: AWS_SECRET_ACCESS_KEY,
		});
	});

	it('should retrieve the correct sui address', async () => {
		// Get the public key
		const publicKey = signer.getPublicKey();
		expect(publicKey.toSuiAddress()).toEqual(
			'0x2bfc782b6bf66f305fdeb19a203386efee3e62bce3ceb9d3d53eafbe0b14a035',
		);
	});

	it('should sign a message and verify against pubkey', async () => {
		// Define a test message
		const testMessage = 'Hello, AWS KMS Signer!';
		const messageBytes = new TextEncoder().encode(testMessage);

		// Sign the test message
		const { signature } = await signer.signPersonalMessage(messageBytes);

		// verify signature against pubkey
		const publicKey = signer.getPublicKey();
		const isValid = await publicKey.verifyPersonalMessage(messageBytes, signature);
		expect(isValid).toBe(true);
	});
});

const { AWS_MLDSA_KMS_KEY_ID, AWS_P384_KMS_KEY_ID } = process.env;

describe.each([
	['MLDSA65', MLDSA65_PUBLIC_KEY_SIZE, AWS_MLDSA_KMS_KEY_ID],
	['Secp384r1', SECP384R1_PUBLIC_KEY_SIZE, AWS_P384_KMS_KEY_ID],
] as const)('Aws KMS signer E2E testing: %s key', (scheme, size, keyId) => {
	describe.runIf(E2E_AWS_KMS_TEST_ENABLE === 'true' && keyId)('when configured', () => {
		let signer: AwsKmsSigner;
		beforeAll(async () => {
			const { AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_SESSION_TOKEN, AWS_REGION } =
				process.env;
			if (!AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY || !AWS_REGION) {
				throw new Error('Missing one or more required environment variables.');
			}

			signer = await AwsKmsSigner.fromKeyId(keyId!, {
				region: AWS_REGION,
				credentials: async () => ({
					accessKeyId: AWS_ACCESS_KEY_ID,
					secretAccessKey: AWS_SECRET_ACCESS_KEY,
					sessionToken: AWS_SESSION_TOKEN,
				}),
			});
		});

		it('loads the public key', () => {
			expect(signer.getKeyScheme()).toBe(scheme);
			expect(signer.getPublicKey().toRawBytes().length).toBe(size);
		});

		// For P-384, about half of KMS's signatures have a high `s`, so sign more than once.
		it('signs personal messages and transactions that verify', async () => {
			const publicKey = signer.getPublicKey();
			for (let i = 0; i < 8; i++) {
				const message = new TextEncoder().encode(`Hello, AWS KMS Signer! ${i}`);
				const personal = await signer.signPersonalMessage(message);
				expect(await publicKey.verifyPersonalMessage(message, personal.signature)).toBe(true);

				const transactionBytes = new Uint8Array(64).fill(i);
				const tx = await signer.signTransaction(transactionBytes);
				expect(await publicKey.verifyTransaction(transactionBytes, tx.signature)).toBe(true);
			}
		});
	});
});
