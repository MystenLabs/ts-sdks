// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64, toBase64, toHex } from '@mysten/bcs';
import { describe, expect, test, vi } from 'vitest';

import type { ClientWithCoreApi } from '../../../../src/client/core.js';
import { parseSerializedSignature } from '../../../../src/cryptography/index.js';
import { MultiSigPublicKey } from '../../../../src/multisig/index.js';
import {
	publicKeyFromRawBytes,
	verifyPersonalMessageSignature,
	verifyTransactionSignature,
} from '../../../../src/verify/index.js';
import {
	getZkLoginSignatureV2,
	parseZkLoginSignatureV2,
	toZkLoginPublicIdentifierV2,
} from '../../../../src/zklogin/index.js';
import { parseZkpBundle } from '../../../../src/zklogin/v2/signature.js';
// Signatures that the Rust SDK (sui-sdk-types, MystenLabs/sui-rust-sdk at 54f1aa2c) assembles from
// the zkp bundles in vectors.json. The ephemeral and enclave signatures are placeholders.
import signatures from './signatures.json' with { type: 'json' };
import vectors from './vectors.json' with { type: 'json' };

const [withoutEnclave, withEnclave] = signatures;

describe('v2 signature', () => {
	test.each(signatures)('matches the Rust SDK: $name', (fixture) => {
		const { zkpBundleBcs, userSignature, signature } = fixture;
		const enclaveSig = fixture.enclaveSig ?? undefined;

		expect(getZkLoginSignatureV2({ zkpBundleBcs, userSignature, enclaveSig })).toBe(signature);

		const parsed = parseZkLoginSignatureV2(signature);
		expect(toBase64(parsed.zkpBundleBcs)).toBe(zkpBundleBcs);
		expect(toBase64(parsed.userSignature)).toBe(userSignature);
		expect(parsed.enclaveSig && toBase64(parsed.enclaveSig)).toBe(enclaveSig);
		expect(parsed.zkpBundle.maxEpoch).toBe(fixture.maxEpoch);

		const serialized = parseSerializedSignature(signature);
		if (serialized.signatureScheme !== 'ZkLoginV2') {
			throw new Error(`Unexpected scheme ${serialized.signatureScheme}`);
		}
		const publicKey = publicKeyFromRawBytes(serialized.signatureScheme, serialized.publicKey);
		expect(publicKey.toSuiAddress()).toBe(fixture.address);
	});

	test.each(vectors.zkpBundle)('decodes the zkp bundle: $name', ({ inputs, expected }) => {
		const bundle = parseZkpBundle(expected.zkpBundleBcs);

		expect({
			...bundle,
			compressedProof: `0x${toHex(bundle.compressedProof)}`,
			addressSeedSha256: `0x${toHex(bundle.addressSeedSha256)}`,
		}).toEqual(inputs);
	});

	test('throws for bytes that Sui refuses', () => {
		const bytes = fromBase64(withoutEnclave.signature);
		const change = (index: number, value: number) => {
			const changed = bytes.slice();
			changed[index] = value;
			return changed;
		};

		expect(() => parseZkLoginSignatureV2(change(0, 0x05))).toThrow('scheme');
		expect(() => parseZkLoginSignatureV2(change(1, 1))).toThrow();
		expect(() => parseZkLoginSignatureV2(change(bytes.length - 1, 2))).toThrow();
		expect(() => parseZkLoginSignatureV2(bytes.slice(0, -1))).toThrow();
		expect(() => parseZkLoginSignatureV2(Uint8Array.of(...bytes, 0))).toThrow();
		expect(() => parseZkLoginSignatureV2(change(bytes.length - 1, 1))).toThrow('enclaveSig');
	});

	test('throws for a zkp bundle with an unknown version or extra bytes', () => {
		const bundle = fromBase64(withoutEnclave.zkpBundleBcs);

		expect(() => parseZkpBundle(Uint8Array.of(1, ...bundle.slice(1)))).toThrow();
		expect(() => parseZkpBundle(Uint8Array.of(...bundle, 0))).toThrow('zkp bundle');
	});
});

describe('v2 signature verification', () => {
	const { signature, address } = withEnclave;
	const message = new Uint8Array([1, 2, 3]);

	function mockClient() {
		const verifySignature = vi.fn().mockResolvedValue({ valid: true });
		return {
			verifySignature,
			client: { core: { verifySignature } } as unknown as ClientWithCoreApi,
		};
	}

	test('asks the node', async () => {
		const { client, verifySignature } = mockClient();

		const publicKey = await verifyTransactionSignature(message, signature, { client, address });
		expect(publicKey.toSuiAddress()).toBe(address);
		expect(verifySignature).toHaveBeenLastCalledWith(
			expect.objectContaining({ transaction: message, signature, address }),
		);

		expect(await publicKey.verifyPersonalMessage(message, fromBase64(signature))).toBe(true);
		expect(verifySignature).toHaveBeenLastCalledWith({
			personalMessage: message,
			signature,
			address,
			checkAddressAliases: false,
		});
	});

	test('throws offline', async () => {
		await expect(
			verifyPersonalMessageSignature(message, signature, { offline: true }),
		).rejects.toThrow('cannot be verified offline');
	});
});

test('a multisig does not accept a v2 member', () => {
	const publicKey = toZkLoginPublicIdentifierV2(new Uint8Array(32), withoutEnclave.iss, {
		enclaveRequired: false,
	});

	expect(() =>
		MultiSigPublicKey.fromPublicKeys({ threshold: 1, publicKeys: [{ publicKey, weight: 1 }] }),
	).toThrow('MultiSig does not support zkLogin v2 members');
});
