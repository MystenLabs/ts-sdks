// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { generateKeyPairSync, sign } from 'node:crypto';

import { messageWithIntent, parseSerializedSignature } from '@mysten/sui/cryptography';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { MLDSA65_SIGNATURE_SIZE, MLDSA65PublicKey } from '@mysten/sui/keypairs/mldsa65';
import { PasskeyPublicKey } from '@mysten/sui/keypairs/passkey';
import { Secp384r1PublicKey } from '@mysten/sui/keypairs/secp384r1';
import { MultiSigPublicKey, MultiSigSigner } from '@mysten/sui/multisig';
import { fromBase64, toBase64 } from '@mysten/sui/utils';
import { verifyPersonalMessageSignature, verifyTransactionSignature } from '@mysten/sui/verify';
import { p256, p384 } from '@noble/curves/nist.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { blake2b } from '@noble/hashes/blake2.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AwsKmsClient } from '../src/aws-client.js';
import { AwsKmsSigner } from '../src/aws-kms-signer.js';
import { mlDsa65PublicKeyFromDER, secp384r1PublicKeyFromDER } from '../src/utils.js';
import awsMlDsa65 from './fixtures/aws-kms-mldsa65-public-key.json' with { type: 'json' };

const options = { region: 'us-west-2', accessKeyId: 'AKID', secretAccessKey: 'SECRET' };
const message = new TextEncoder().encode('Hello, AWS KMS Signer!');
// Stand-in transaction bytes: the signer only hashes them with the TransactionData intent.
const transactionBytes = new Uint8Array(64).fill(7);

/** Node added ML-DSA to `node:crypto` in 24.7; the package supports older versions. */
const nodeHasMlDsa = (() => {
	try {
		generateKeyPairSync('ml-dsa-65');
		return true;
	} catch {
		return false;
	}
})();

type FakeKeySpec = 'ML_DSA_65' | 'ECC_NIST_P384';

/**
 * Routes the client's KMS commands to a key held by Node's OpenSSL, so the SDK's own crypto never
 * checks itself. Like AWS KMS for a RAW message, it returns the SubjectPublicKeyInfo from
 * GetPublicKey; for Sign it returns a raw FIPS 204 signature (pure ML-DSA, empty context) or a
 * DER ECDSA signature over SHA-384 that is not low-S normalized.
 */
function useFakeKms(keySpec: FakeKeySpec) {
	const { publicKey, privateKey } =
		keySpec === 'ML_DSA_65'
			? generateKeyPairSync('ml-dsa-65')
			: generateKeyPairSync('ec', { namedCurve: 'secp384r1' });
	const spki = publicKey.export({ format: 'der', type: 'spki' });

	const runCommand = vi
		.spyOn(AwsKmsClient.prototype, 'runCommand')
		.mockImplementation(async (command, body) => {
			if (command === 'GetPublicKey') {
				return { KeyId: 'k', KeySpec: keySpec, PublicKey: toBase64(spki) } as never;
			}
			const { Message, MessageType, SigningAlgorithm } = body as {
				Message: string;
				MessageType: string;
				SigningAlgorithm: string;
			};
			const expected = keySpec === 'ML_DSA_65' ? 'ML_DSA_SHAKE_256' : 'ECDSA_SHA_384';
			if (MessageType !== 'RAW' || SigningAlgorithm !== expected) {
				throw new Error(`ValidationException: ${MessageType} ${SigningAlgorithm}`);
			}
			const data = fromBase64(Message);
			const signature =
				keySpec === 'ML_DSA_65'
					? sign(null, data, privateKey)
					: sign('sha384', data, { key: privateKey, dsaEncoding: 'der' });
			return { KeyId: 'k', Signature: signature.toString('base64') } as never;
		});

	return { runCommand, publicKey };
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe.skipIf(!nodeHasMlDsa)('AwsKmsSigner with an ML-DSA-65 key', () => {
	it('loads the public key and signs the intent digest with ML_DSA_SHAKE_256', async () => {
		const { runCommand, publicKey } = useFakeKms('ML_DSA_65');
		const signer = await AwsKmsSigner.fromKeyId('k', options);

		expect(signer.getKeyScheme()).toBe('MLDSA65');
		expect(signer.getPublicKey()).toBeInstanceOf(MLDSA65PublicKey);
		const jwk = publicKey.export({ format: 'jwk' }) as { pub: string };
		expect(signer.getPublicKey().toRawBytes()).toEqual(
			new Uint8Array(Buffer.from(jwk.pub, 'base64url')),
		);

		const { signature } = await signer.signTransaction(transactionBytes);

		const digest = blake2b(messageWithIntent('TransactionData', transactionBytes), { dkLen: 32 });
		expect(runCommand.mock.calls).toEqual([
			['GetPublicKey', { KeyId: 'k' }],
			[
				'Sign',
				{
					KeyId: 'k',
					Message: toBase64(digest),
					MessageType: 'RAW',
					SigningAlgorithm: 'ML_DSA_SHAKE_256',
				},
			],
		]);
		const parsed = parseSerializedSignature(signature);
		expect(parsed.signatureScheme).toBe('MLDSA65');
		expect(parsed.signature?.length).toBe(MLDSA65_SIGNATURE_SIZE);
	});

	it('signs transactions and personal messages that verify for its address', async () => {
		useFakeKms('ML_DSA_65');
		const signer = await AwsKmsSigner.fromKeyId('k', options);
		const address = signer.toSuiAddress();

		const tx = await signer.signTransaction(transactionBytes);
		const personal = await signer.signPersonalMessage(message);

		await expect(
			verifyTransactionSignature(transactionBytes, tx.signature, { address, offline: true }),
		).resolves.toBeDefined();
		await expect(
			verifyPersonalMessageSignature(message, personal.signature, { address, offline: true }),
		).resolves.toBeDefined();
		// A signature for one intent must not verify for another.
		expect(await signer.getPublicKey().verifyTransaction(message, personal.signature)).toBe(false);
	});

	it('signs as a member of a hybrid multisig', async () => {
		useFakeKms('ML_DSA_65');
		const kmsSigner = await AwsKmsSigner.fromKeyId('k', options);
		const ed25519 = Ed25519Keypair.generate();
		const multisig = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: kmsSigner.getPublicKey(), weight: 1 },
				{ publicKey: ed25519.getPublicKey(), weight: 1 },
			],
		});

		const { signature } = await new MultiSigSigner(multisig, [kmsSigner, ed25519]).signTransaction(
			transactionBytes,
		);

		expect(await multisig.verifyTransaction(transactionBytes, signature)).toBe(true);
	});
});

describe('AwsKmsSigner ML-DSA-65 responses', () => {
	it('reads the public key AWS KMS returns for an ML_DSA_65 key', async () => {
		vi.spyOn(AwsKmsClient.prototype, 'runCommand').mockResolvedValue({
			KeyId: 'k',
			KeySpec: awsMlDsa65.KeySpec,
			PublicKey: awsMlDsa65.PublicKey,
		} as never);

		const signer = await AwsKmsSigner.fromKeyId('k', options);

		// The raw key is the BIT STRING after the 22-byte RFC 9881 header.
		expect(signer.getPublicKey().toRawBytes()).toEqual(fromBase64(awsMlDsa65.PublicKey).slice(22));
	});

	it('rejects a signature of the wrong length', async () => {
		const client = new AwsKmsClient(options);
		vi.spyOn(client, 'runCommand').mockResolvedValue({
			Signature: toBase64(new Uint8Array(64)),
		} as never);
		const signer = new AwsKmsSigner({
			kmsKeyId: 'k',
			client,
			publicKey: new MLDSA65PublicKey(fromBase64(awsMlDsa65.PublicKey).slice(22)),
		});

		await expect(signer.sign(new Uint8Array(32))).rejects.toThrow(
			`Expected a ${MLDSA65_SIGNATURE_SIZE}-byte ML-DSA-65 signature from AWS KMS, got 64 bytes`,
		);
	});

	it('rejects an ML_DSA_65 key spec whose public key is another kind of key', () => {
		const spki = generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).publicKey.export({
			format: 'der',
			type: 'spki',
		});

		expect(() => mlDsa65PublicKeyFromDER(spki)).toThrow('Public key is not an ML-DSA-65 key');
	});

	it('rejects a malformed SubjectPublicKeyInfo', () => {
		const der = fromBase64(awsMlDsa65.PublicKey);
		der[21] = 1; // a non-zero count of unused bits in the BIT STRING

		expect(() => mlDsa65PublicKeyFromDER(der)).toThrow('Unexpected ASN.1 structure');
	});
});

describe('AwsKmsSigner with a P-384 key', () => {
	it('loads the compressed public key', async () => {
		const { publicKey } = useFakeKms('ECC_NIST_P384');
		const signer = await AwsKmsSigner.fromKeyId('k', options);

		expect(signer.getKeyScheme()).toBe('Secp384r1');
		expect(signer.getPublicKey()).toBeInstanceOf(Secp384r1PublicKey);
		const jwk = publicKey.export({ format: 'jwk' });
		const coordinate = (value: string) =>
			BigInt(`0x${Buffer.from(value, 'base64url').toString('hex')}`);
		expect(p384.Point.fromBytes(signer.getPublicKey().toRawBytes()).toAffine()).toEqual({
			x: coordinate(jwk.x!),
			y: coordinate(jwk.y!),
		});
	});

	it('signs transactions and personal messages that verify for its address', async () => {
		const { runCommand } = useFakeKms('ECC_NIST_P384');
		const signer = await AwsKmsSigner.fromKeyId('k', options);
		const address = signer.toSuiAddress();

		const tx = await signer.signTransaction(transactionBytes);
		const personal = await signer.signPersonalMessage(message);

		await expect(
			verifyTransactionSignature(transactionBytes, tx.signature, { address, offline: true }),
		).resolves.toBeDefined();
		await expect(
			verifyPersonalMessageSignature(message, personal.signature, { address, offline: true }),
		).resolves.toBeDefined();
		expect(runCommand).toHaveBeenCalledWith(
			'Sign',
			expect.objectContaining({ SigningAlgorithm: 'ECDSA_SHA_384', MessageType: 'RAW' }),
		);
	});

	it('rejects an ECC_NIST_P384 key spec whose public key is on another curve', () => {
		const spki = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({
			format: 'der',
			type: 'spki',
		});

		expect(() => secp384r1PublicKeyFromDER(spki)).toThrow('Public key is not a P-384 key');
	});

	it('rejects a malformed SubjectPublicKeyInfo', () => {
		const der = generateKeyPairSync('ec', { namedCurve: 'secp384r1' }).publicKey.export({
			format: 'der',
			type: 'spki',
		});
		der[22] = 1; // a non-zero count of unused bits in the BIT STRING

		expect(() => secp384r1PublicKeyFromDER(der)).toThrow('Unexpected ASN.1 structure');
	});
});

describe('AwsKmsSigner key specs', () => {
	it.each([
		['ECC_SECG_P256K1', 'secp256k1', 'Secp256k1', secp256k1],
		['ECC_NIST_P256', 'prime256v1', 'Secp256r1', p256],
	] as const)('loads the public key of %s keys', async (keySpec, namedCurve, scheme, curve) => {
		const { publicKey } = generateKeyPairSync('ec', { namedCurve });
		vi.spyOn(AwsKmsClient.prototype, 'runCommand').mockResolvedValue({
			KeyId: 'k',
			KeySpec: keySpec,
			PublicKey: toBase64(publicKey.export({ format: 'der', type: 'spki' })),
		} as never);

		const signer = await AwsKmsSigner.fromKeyId('k', options);

		expect(signer.getKeyScheme()).toBe(scheme);
		const jwk = publicKey.export({ format: 'jwk' });
		const coordinate = (value: string) =>
			BigInt(`0x${Buffer.from(value, 'base64url').toString('hex')}`);
		expect(curve.Point.fromBytes(signer.getPublicKey().toRawBytes()).toAffine()).toEqual({
			x: coordinate(jwk.x!),
			y: coordinate(jwk.y!),
		});
	});

	it('rejects a supplied public key of another scheme before sending a Sign request', async () => {
		const client = new AwsKmsClient(options);
		const command = vi.spyOn(client, 'runCommand');
		const signer = new AwsKmsSigner({
			kmsKeyId: 'k',
			client,
			publicKey: new PasskeyPublicKey(p256.Point.BASE.toBytes(true)),
		});

		await expect(signer.signPersonalMessage(message)).rejects.toThrow('Unsupported key scheme');
		expect(command).not.toHaveBeenCalled();
	});

	it.each(['ML_DSA_44', 'ML_DSA_87', 'ECC_NIST_P521', 'RSA_2048'])(
		'rejects %s keys',
		async (keySpec) => {
			vi.spyOn(AwsKmsClient.prototype, 'runCommand').mockResolvedValue({
				KeyId: 'k',
				KeySpec: keySpec,
				PublicKey: awsMlDsa65.PublicKey,
			} as never);

			await expect(AwsKmsSigner.fromKeyId('k', options)).rejects.toThrow(
				`Unsupported key spec: ${keySpec}`,
			);
		},
	);
});
