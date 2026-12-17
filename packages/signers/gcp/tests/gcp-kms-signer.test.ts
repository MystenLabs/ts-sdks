// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { createPublicKey } from 'node:crypto';

import { KeyManagementServiceClient } from '@google-cloud/kms';
import { messageWithIntent, parseSerializedSignature } from '@mysten/sui/cryptography';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { MLDSA65_SIGNATURE_SIZE, MLDSA65PublicKey } from '@mysten/sui/keypairs/mldsa65';
import { Secp256k1PublicKey } from '@mysten/sui/keypairs/secp256k1';
import { Secp256r1PublicKey } from '@mysten/sui/keypairs/secp256r1';
import { Secp384r1PublicKey } from '@mysten/sui/keypairs/secp384r1';
import { MultiSigPublicKey, MultiSigSigner } from '@mysten/sui/multisig';
import { Transaction } from '@mysten/sui/transactions';
import { fromBase64, normalizeSuiAddress } from '@mysten/sui/utils';
import { verifyPersonalMessageSignature, verifyTransactionSignature } from '@mysten/sui/verify';
import { blake2b } from '@noble/hashes/blake2.js';
import { p256, p384 } from '@noble/curves/nist.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GcpKmsSigner } from '../src/gcp-kms-client.js';
import { derFromPem, mlDsa65PublicKeyFromDER, secp384r1PublicKeyFromDER } from '../src/utils.js';
import { createFakeKms, nodeHasMlDsa } from './fake-kms.js';
import type { FakeAlgorithm } from './fake-kms.js';
import cloudKmsMlDsa65 from './fixtures/cloud-kms-mldsa65-public-key.json' with { type: 'json' };

const versionName = 'projects/p/locations/l/keyRings/r/cryptoKeys/k/cryptoKeyVersions/1';
const message = new TextEncoder().encode('Hello, GCP KMS Signer!');

const coordinate = (base64url: string) =>
	BigInt(`0x${Buffer.from(base64url, 'base64url').toString('hex')}`);

/** Routes the real client's RPCs to the fake, so `fromVersionName`/`fromOptions` are covered. */
function useFakeKms(algorithm: FakeAlgorithm) {
	const kms = createFakeKms(algorithm);
	vi.spyOn(KeyManagementServiceClient.prototype, 'getPublicKey').mockImplementation(
		kms.getPublicKey as never,
	);
	vi.spyOn(KeyManagementServiceClient.prototype, 'asymmetricSign').mockImplementation(
		kms.asymmetricSign as never,
	);
	return kms;
}

async function buildTransaction(sender: string) {
	const tx = new Transaction();
	tx.setSender(sender);
	tx.setGasPrice(1000);
	tx.setGasBudget(10_000_000);
	tx.setGasPayment([
		{ objectId: normalizeSuiAddress('0x5'), version: '1', digest: '1'.repeat(32) },
	]);
	tx.transferObjects([tx.gas], sender);
	return tx.build();
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe.skipIf(!nodeHasMlDsa)('GcpKmsSigner with an ML-DSA-65 key', () => {
	it('loads the public key from the PEM with a single request', async () => {
		const kms = useFakeKms('PQ_SIGN_ML_DSA_65');
		const signer = await GcpKmsSigner.fromVersionName(versionName);

		expect(kms.getPublicKey.mock.calls).toEqual([[{ name: versionName }]]);
		expect(signer.getKeyScheme()).toBe('MLDSA65');
		const publicKey = signer.getPublicKey();
		expect(publicKey).toBeInstanceOf(MLDSA65PublicKey);
		expect(publicKey.toRawBytes()).toEqual(new Uint8Array(kms.rawPublicKey()!));
		expect(publicKey.toSuiAddress()).toBe(
			new MLDSA65PublicKey(new Uint8Array(kms.rawPublicKey()!)).toSuiAddress(),
		);
	});

	it('builds the version name in fromOptions', async () => {
		const kms = useFakeKms('PQ_SIGN_ML_DSA_65');
		const signer = await GcpKmsSigner.fromOptions({
			projectId: 'p',
			location: 'l',
			keyRing: 'r',
			cryptoKey: 'k',
			cryptoKeyVersion: '1',
		});

		expect(signer.getKeyScheme()).toBe('MLDSA65');
		expect(kms.getPublicKey.mock.calls).toEqual([[{ name: versionName }]]);
	});

	it('sends the intent message digest as data and returns the raw signature', async () => {
		const kms = useFakeKms('PQ_SIGN_ML_DSA_65');
		const signer = await GcpKmsSigner.fromVersionName(versionName);
		const transactionBytes = await buildTransaction(signer.toSuiAddress());

		const { signature } = await signer.signTransaction(transactionBytes);

		const digest = blake2b(messageWithIntent('TransactionData', transactionBytes), { dkLen: 32 });
		expect(kms.asymmetricSign.mock.calls).toEqual([[{ name: versionName, data: digest }]]);
		const parsed = parseSerializedSignature(signature);
		expect(parsed.signatureScheme).toBe('MLDSA65');
		const [kmsResponse] = await kms.asymmetricSign.mock.results[0].value;
		expect(parsed.signature).toEqual(new Uint8Array(kmsResponse.signature));
		expect(parsed.signature?.length).toBe(MLDSA65_SIGNATURE_SIZE);
	});

	it('signs transactions that verify for its address', async () => {
		useFakeKms('PQ_SIGN_ML_DSA_65');
		const signer = await GcpKmsSigner.fromVersionName(versionName);
		const address = signer.toSuiAddress();
		const transactionBytes = await buildTransaction(address);

		const { signature, bytes } = await signer.signTransaction(transactionBytes);

		expect(await signer.getPublicKey().verifyTransaction(transactionBytes, signature)).toBe(true);
		const verified = await verifyTransactionSignature(transactionBytes, signature, {
			address,
			offline: true,
		});
		expect(verified.toSuiAddress()).toBe(address);
		expect(bytes).toBeTypeOf('string');

		const tampered = Uint8Array.from(transactionBytes);
		tampered[tampered.length - 1] ^= 1;
		expect(await signer.getPublicKey().verifyTransaction(tampered, signature)).toBe(false);
	});

	it('signs personal messages that verify for its address', async () => {
		useFakeKms('PQ_SIGN_ML_DSA_65');
		const signer = await GcpKmsSigner.fromVersionName(versionName);
		const address = signer.toSuiAddress();

		const { signature } = await signer.signPersonalMessage(message);

		expect(await signer.getPublicKey().verifyPersonalMessage(message, signature)).toBe(true);
		const verified = await verifyPersonalMessageSignature(message, signature, {
			address,
			offline: true,
		});
		expect(verified.toSuiAddress()).toBe(address);
		// A signature for one intent must not verify for another.
		expect(await signer.getPublicKey().verifyTransaction(message, signature)).toBe(false);
	});

	it('rejects signatures from an unrelated ML-DSA key', async () => {
		useFakeKms('PQ_SIGN_ML_DSA_65');
		const signer = await GcpKmsSigner.fromVersionName(versionName);
		const other = createFakeKms('PQ_SIGN_ML_DSA_65');
		const impostor = new GcpKmsSigner({
			versionName,
			client: other.client as never,
			publicKey: signer.getPublicKey(),
		});

		const { signature } = await impostor.signPersonalMessage(message);

		expect(await signer.getPublicKey().verifyPersonalMessage(message, signature)).toBe(false);
	});

	it('returns a plain Uint8Array rather than the Buffer the client resolves with', async () => {
		const kms = useFakeKms('PQ_SIGN_ML_DSA_65');
		const signer = await GcpKmsSigner.fromVersionName(versionName);

		const signature = await signer.sign(new Uint8Array(32));

		const [[response]] = await Promise.all(kms.asymmetricSign.mock.results.map((r) => r.value));
		expect(Buffer.isBuffer(response.signature)).toBe(true);
		expect(Object.getPrototypeOf(signature)).toBe(Uint8Array.prototype);
	});

	it('signs as a member of a hybrid multisig', async () => {
		useFakeKms('PQ_SIGN_ML_DSA_65');
		const kmsSigner = await GcpKmsSigner.fromVersionName(versionName);
		const ed25519 = Ed25519Keypair.generate();
		const multisig = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: kmsSigner.getPublicKey(), weight: 1 },
				{ publicKey: ed25519.getPublicKey(), weight: 1 },
			],
		});
		const signer = new MultiSigSigner(multisig, [kmsSigner, ed25519]);
		const transactionBytes = await buildTransaction(multisig.toSuiAddress());

		const { signature } = await signer.signTransaction(transactionBytes);

		expect(await multisig.verifyTransaction(transactionBytes, signature)).toBe(true);
		const verified = await verifyTransactionSignature(transactionBytes, signature, {
			address: multisig.toSuiAddress(),
			offline: true,
		});
		expect(verified.toSuiAddress()).toBe(multisig.toSuiAddress());
	});

	it('rejects a signature of the wrong length', async () => {
		const kms = createFakeKms('PQ_SIGN_ML_DSA_65');
		const signer = new GcpKmsSigner({
			versionName,
			client: kms.client as never,
			publicKey: new MLDSA65PublicKey(new Uint8Array(kms.rawPublicKey()!)),
		});
		kms.asymmetricSign.mockResolvedValueOnce([{ signature: Buffer.alloc(64) }]);

		await expect(signer.sign(new Uint8Array(32))).rejects.toThrow(
			`Expected a ${MLDSA65_SIGNATURE_SIZE}-byte ML-DSA-65 signature from GCP KMS, got 64 bytes`,
		);
	});

	it('rejects an empty signature', async () => {
		const kms = createFakeKms('PQ_SIGN_ML_DSA_65');
		const signer = new GcpKmsSigner({
			versionName,
			client: kms.client as never,
			publicKey: new MLDSA65PublicKey(new Uint8Array(kms.rawPublicKey()!)),
		});
		kms.asymmetricSign.mockResolvedValueOnce([{ signature: Buffer.alloc(0) }]);

		await expect(signer.sign(new Uint8Array(32))).rejects.toThrow(
			'No signature returned from GCP KMS',
		);
	});
});

// The EC fake only routes the client's RPCs; each test stubs the response itself, so this
// block also runs on Node versions without ML-DSA in node:crypto.
describe('GcpKmsSigner public keys', () => {
	it('reads the same key from a Cloud KMS PEM as Cloud KMS returns in NIST_PQC format', async () => {
		const kms = useFakeKms('EC_SIGN_P256_SHA256');
		kms.getPublicKey.mockResolvedValueOnce([
			{ algorithm: cloudKmsMlDsa65.algorithm, pem: cloudKmsMlDsa65.pem },
		]);

		const signer = await GcpKmsSigner.fromVersionName(versionName);

		expect(signer.getPublicKey().toRawBytes()).toEqual(fromBase64(cloudKmsMlDsa65.nistPqc));
	});

	it.each([
		'PQ_SIGN_ML_DSA_44',
		'PQ_SIGN_ML_DSA_87',
		'PQ_SIGN_ML_DSA_65_EXTERNAL_MU',
		'PQ_SIGN_SLH_DSA_SHA2_128S',
		'EC_SIGN_ED25519',
	])('rejects %s keys', async (algorithm) => {
		const kms = useFakeKms('EC_SIGN_P256_SHA256');
		kms.getPublicKey.mockResolvedValueOnce([{ algorithm, pem: cloudKmsMlDsa65.pem }]);

		await expect(GcpKmsSigner.fromVersionName(versionName)).rejects.toThrow(
			`Unsupported algorithm: ${algorithm}`,
		);
	});

	it('rejects a response without a PEM', async () => {
		const kms = useFakeKms('EC_SIGN_P256_SHA256');
		kms.getPublicKey.mockResolvedValueOnce([{ algorithm: 'PQ_SIGN_ML_DSA_65', pem: '' }]);

		await expect(GcpKmsSigner.fromVersionName(versionName)).rejects.toThrow(
			'No PEM key returned from GCP KMS',
		);
	});

	it('rejects an ML-DSA-65 algorithm whose PEM holds another kind of key', async () => {
		const kms = useFakeKms('EC_SIGN_P256_SHA256');
		const [ecKey] = await createFakeKms('EC_SIGN_P256_SHA256').getPublicKey({ name: versionName });
		kms.getPublicKey.mockResolvedValueOnce([{ algorithm: 'PQ_SIGN_ML_DSA_65', pem: ecKey.pem }]);

		await expect(GcpKmsSigner.fromVersionName(versionName)).rejects.toThrow(
			'Public key is not an ML-DSA-65 key',
		);
	});

	it('rejects an ML-DSA-65 SubjectPublicKeyInfo with a malformed key', () => {
		const der = derFromPem(cloudKmsMlDsa65.pem);
		der[21] = 1; // a non-zero count of unused bits in the BIT STRING

		expect(() => mlDsa65PublicKeyFromDER(der)).toThrow('Unexpected ASN.1 structure');
	});

	it('rejects a P-384 algorithm whose PEM holds a key on another curve', async () => {
		const kms = useFakeKms('EC_SIGN_P256_SHA256');
		const [p256Key] = await createFakeKms('EC_SIGN_P256_SHA256').getPublicKey({
			name: versionName,
		});
		kms.getPublicKey.mockResolvedValueOnce([
			{ algorithm: 'EC_SIGN_P384_SHA384', pem: p256Key.pem },
		]);

		await expect(GcpKmsSigner.fromVersionName(versionName)).rejects.toThrow(
			'Public key is not a P-384 key',
		);
	});

	it('rejects a P-384 SubjectPublicKeyInfo with a malformed key', async () => {
		const [{ pem }] = await createFakeKms('EC_SIGN_P384_SHA384').getPublicKey({
			name: versionName,
		});
		const der = derFromPem(pem);
		der[22] = 1; // a non-zero count of unused bits in the BIT STRING

		expect(() => secp384r1PublicKeyFromDER(der)).toThrow('Unexpected ASN.1 structure');
	});
});

describe.each([
	['EC_SIGN_SECP256K1_SHA256', 'Secp256k1', Secp256k1PublicKey, secp256k1, 64],
	['EC_SIGN_P256_SHA256', 'Secp256r1', Secp256r1PublicKey, p256, 64],
	['EC_SIGN_P384_SHA384', 'Secp384r1', Secp384r1PublicKey, p384, 96],
] as const)('GcpKmsSigner with an %s key', (algorithm, scheme, PublicKeyClass, curve, size) => {
	it('loads the PEM public key with a single request', async () => {
		const kms = useFakeKms(algorithm);
		const signer = await GcpKmsSigner.fromVersionName(versionName);

		expect(kms.getPublicKey.mock.calls).toEqual([[{ name: versionName }]]);
		expect(signer.getKeyScheme()).toBe(scheme);
		expect(signer.getPublicKey()).toBeInstanceOf(PublicKeyClass);

		const [{ pem }] = await kms.getPublicKey.mock.results[0].value;
		const jwk = createPublicKey(pem).export({ format: 'jwk' });
		const point = curve.Point.fromBytes(signer.getPublicKey().toRawBytes());
		expect(point.toAffine()).toEqual({ x: coordinate(jwk.x!), y: coordinate(jwk.y!) });
	});

	it('signs transactions and personal messages that verify', async () => {
		useFakeKms(algorithm);
		const signer = await GcpKmsSigner.fromVersionName(versionName);
		const address = signer.toSuiAddress();
		const transactionBytes = await buildTransaction(address);

		const tx = await signer.signTransaction(transactionBytes);
		const personal = await signer.signPersonalMessage(message);

		await expect(
			verifyTransactionSignature(transactionBytes, tx.signature, { address, offline: true }),
		).resolves.toBeDefined();
		await expect(
			verifyPersonalMessageSignature(message, personal.signature, { address, offline: true }),
		).resolves.toBeDefined();
	});

	it('always returns low-S compact signatures', async () => {
		useFakeKms(algorithm);
		const signer = await GcpKmsSigner.fromVersionName(versionName);

		for (let i = 0; i < 16; i++) {
			const data = new Uint8Array([i]);
			const signature = await signer.sign(data);
			expect(signature.length).toBe(size);
			expect(curve.Signature.fromBytes(signature, 'compact').hasHighS()).toBe(false);
			expect(await signer.getPublicKey().verify(data, signature)).toBe(true);
		}
	});
});
