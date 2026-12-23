// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { toBase64 } from '@mysten/bcs';
import { describe, expect, test } from 'vitest';

import { Ed25519Keypair } from '../../../../src/keypairs/ed25519/index.js';
import { getZkLoginSignatureV2, ZkLoginSignerV2 } from '../../../../src/zklogin/index.js';
import signatures from './signatures.json' with { type: 'json' };

const [withoutEnclave, withEnclave] = signatures;

describe('ZkLoginSignerV2', () => {
	const ephemeralSigner = new Ed25519Keypair();
	const zkpBundleBcs = withEnclave.zkpBundleBcs;
	const enclaveSig = withEnclave.enclaveSig!;

	test('combines the ephemeral signature with the prover response', async () => {
		const signer = new ZkLoginSignerV2({
			ephemeralSigner,
			zkpBundleBcs,
			enclaveSig,
			address: withEnclave.address,
		});
		const message = new Uint8Array([1, 2, 3]);

		expect(signer.getKeyScheme()).toBe('ZkLoginV2');
		expect(signer.toSuiAddress()).toBe(withEnclave.address);

		for (const method of ['signTransaction', 'signPersonalMessage'] as const) {
			const { bytes, signature } = await signer[method](message);
			const { signature: userSignature } = await ephemeralSigner[method](message);
			expect(bytes).toBe(toBase64(message));
			expect(signature).toBe(getZkLoginSignatureV2({ zkpBundleBcs, userSignature, enclaveSig }));
		}
		expect(() => signer.sign(message)).toThrow('does not support signing directly');
	});

	test('has another address without the enclave signature', () => {
		const signer = new ZkLoginSignerV2({ ephemeralSigner, zkpBundleBcs });

		expect(signer.toSuiAddress()).toBe(withoutEnclave.address);
		expect(signer.toSuiAddress()).not.toBe(withEnclave.address);
		expect(
			() => new ZkLoginSignerV2({ ephemeralSigner, zkpBundleBcs, address: withEnclave.address }),
		).toThrow('does not match the provided address');
	});
});
