// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { KeyManagementServiceClient } from '@google-cloud/kms';
import { MLDSA65Keypair } from '@mysten/sui/keypairs/mldsa65';
import { describe, expect, it, vi } from 'vitest';

import { GcpKmsSigner } from '../src/gcp-kms-client.js';

const versionName = 'projects/p/locations/l/keyRings/r/cryptoKeys/k/cryptoKeyVersions/1';

describe('GcpKmsSigner with an ML-DSA-65 key', () => {
	it('requests the default public key format, which Cloud KMS rejects for PQ keys', async () => {
		// Cloud KMS requires an explicit publicKeyFormat for a post-quantum key version.
		const error = new Error('publicKeyFormat is required for a PQC algorithm');
		const getPublicKey = vi
			.spyOn(KeyManagementServiceClient.prototype, 'getPublicKey')
			.mockRejectedValue(error);
		try {
			await expect(GcpKmsSigner.fromVersionName(versionName)).rejects.toBe(error);
			expect(getPublicKey.mock.calls).toEqual([[{ name: versionName }]]);
		} finally {
			getPublicKey.mockRestore();
		}
	});

	it('cannot decode a valid raw ML-DSA-65 signature returned by asymmetricSign', async () => {
		const key = MLDSA65Keypair.generate();
		const data = new TextEncoder().encode('test payload');
		const signature = await key.sign(data);
		expect(await key.getPublicKey().verify(data, signature)).toBe(true);
		const asymmetricSign = vi.fn().mockResolvedValue([{ signature }]);
		const signer = new GcpKmsSigner({
			versionName,
			publicKey: key.getPublicKey(),
			client: { asymmetricSign, getPublicKey: vi.fn(), cryptoKeyVersionPath: vi.fn() },
		});

		await expect(signer.sign(data)).rejects.toThrow();
		expect(asymmetricSign.mock.calls).toEqual([[{ name: versionName, data }]]);
	});
});
