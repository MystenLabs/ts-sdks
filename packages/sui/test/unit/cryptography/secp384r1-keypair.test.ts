// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { inspect } from 'node:util';

import { fromHex, toBase64, toHex } from '@mysten/bcs';
import { bech32 } from '@scure/base';
import { describe, expect, it } from 'vitest';

import { bcs } from '../../../src/bcs/index.js';
import type { ClientWithCoreApi } from '../../../src/client/core.js';
import {
	decodeSuiPrivateKey,
	encodeSuiPrivateKey,
	parseSerializedSignature,
	SIGNATURE_SCHEME_TO_FLAG,
	toSerializedSignature,
} from '../../../src/cryptography/index.js';
import { Ed25519Keypair } from '../../../src/keypairs/ed25519/index.js';
import { Secp384r1Keypair } from '../../../src/keypairs/secp384r1/index.js';
import {
	MultiSigPublicKey,
	MultiSigSigner,
	parsePartialSignatures,
} from '../../../src/multisig/index.js';
import {
	isValidPersonalMessageSignature,
	verifyPersonalMessageSignature,
	verifyTransactionSignature,
} from '../../../src/verify/index.js';

// Vectors from the Sui Rust secp384r1 authenticator tests, checked with OpenSSL.
const SECRET_KEY =
	'0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f202122232425262728292a2b2c2d2e2f30';
const PUBLIC_KEY =
	'03c76f2283dda95cd49b0ed9e733d2904474e37216f124e13d2c9ab4cf01021c49ad9cabb3d0b97499aef2f0ab313fa028';
const ADDRESS = '0x1f96401f0b4d7129fba9e18567c228b098650f219383b2b07ca8c28b5cf6b21f';
const SUI_PRIVATE_KEY =
	'suiprivkey1pyqsyqcyq5rqwzqfpg9scrgwpugpzysnzs23v9ccrydpk8qarc0jqgfzyvjz2f389q5j52ev95hz7vqydtqn0';
// BCS of the string "p384", signed with the TransactionData intent.
const TX_BYTES = new Uint8Array([4, 0x70, 0x33, 0x38, 0x34]);
const TX_INTENT_DIGEST = 'f890f3fd04bcb51117a8af945f49648455a5370af0c6cfe241f9296e88eae8ff';
const RUST_SIGNATURE =
	'6f9440773a4a0780d4f9b1ccbabfe51aa06130a273fa568eca66c28abd74281061f0687e1d6489cf919dd4c218cbb1bc06cb047bf4e787ae05fa1cebccace922bb90e2cb29274ae4eef8b87675a6703fa63595579170c796e1f8ecc7ad0bddf1';
const OPENSSL_LOW_S_SIGNATURE =
	'5b53cb70b3957131ca6b96939e752857820f5962030b25f7ab9f0212207be39973792dfc82619e63196347fb8ab336a762b1101498b0e06eab730fac284bf7ddeaf9d6a32fa4505b4ea95d5d9db65d3ab38a0f0372394408b80b7db3a83c9bfd';
const OPENSSL_HIGH_S_SIGNATURE =
	'5b53cb70b3957131ca6b96939e752857820f5962030b25f7ab9f0212207be39973792dfc82619e63196347fb8ab336a79d4eefeb674f1f91548cf053d7b408221506295cd05bafa478b9f0245680d0a4a48ffeaed677637234e09bb724888d76';

const MESSAGE = new TextEncoder().encode('hello world');

describe('secp384r1-keypair', () => {
	it('generates a keypair that signs and exports', async () => {
		const keypair = Secp384r1Keypair.generate();
		const publicKey = keypair.getPublicKey();
		expect(publicKey.toRawBytes().length).toBe(49);
		expect([2, 3]).toContain(publicKey.toRawBytes()[0]);

		const signature = await keypair.sign(MESSAGE);
		expect(signature.length).toBe(96);
		expect(await publicKey.verify(MESSAGE, signature)).toBe(true);

		const restored = Secp384r1Keypair.fromSecretKey(keypair.getSecretKey());
		expect(restored.getPublicKey().equals(publicKey)).toBe(true);
	});

	it('matches the Rust key, address and suiprivkey', () => {
		const keypair = Secp384r1Keypair.fromSecretKey(fromHex(SECRET_KEY));
		expect(toHex(keypair.getPublicKey().toRawBytes())).toEqual(PUBLIC_KEY);
		expect(keypair.toSuiAddress()).toEqual(ADDRESS);
		expect(keypair.getSecretKey()).toEqual(SUI_PRIVATE_KEY);
		expect(Secp384r1Keypair.fromSecretKey(SUI_PRIVATE_KEY).toSuiAddress()).toEqual(ADDRESS);
	});

	it('round-trips the 96-character suiprivkey, past the BIP-173 limit of 90', () => {
		const encoded = encodeSuiPrivateKey(fromHex(SECRET_KEY), 'Secp384r1');
		expect(encoded).toEqual(SUI_PRIVATE_KEY);
		expect(encoded.length).toBe(96);

		const decoded = decodeSuiPrivateKey(encoded);
		expect(decoded.scheme).toEqual('Secp384r1');
		expect(toHex(decoded.secretKey)).toEqual(SECRET_KEY);
		expect(encodeSuiPrivateKey(decoded.secretKey, decoded.scheme)).toEqual(encoded);
	});

	it('signs a transaction exactly like the Rust implementation', async () => {
		const keypair = Secp384r1Keypair.fromSecretKey(fromHex(SECRET_KEY));
		const { signature } = await keypair.signTransaction(TX_BYTES);

		const parsed = parseSerializedSignature(signature);
		if (parsed.signatureScheme !== 'Secp384r1') {
			throw new Error(`expected a Secp384r1 signature, got ${parsed.signatureScheme}`);
		}
		expect(parsed.bytes.length).toBe(146);
		expect(toHex(parsed.signature)).toEqual(RUST_SIGNATURE);
		expect(toHex(parsed.publicKey)).toEqual(PUBLIC_KEY);
		expect(signature).toEqual(toBase64(fromHex(`09${RUST_SIGNATURE}${PUBLIC_KEY}`)));

		const signer = await verifyTransactionSignature(TX_BYTES, signature, {
			offline: true,
			address: ADDRESS,
		});
		expect(signer.toSuiAddress()).toEqual(ADDRESS);
	});

	it('accepts a low-s signature and rejects its high-s twin', async () => {
		const publicKey = Secp384r1Keypair.fromSecretKey(fromHex(SECRET_KEY)).getPublicKey();
		const digest = fromHex(TX_INTENT_DIGEST);
		expect(await publicKey.verify(digest, fromHex(OPENSSL_LOW_S_SIGNATURE))).toBe(true);
		expect(await publicKey.verify(digest, fromHex(OPENSSL_HIGH_S_SIGNATURE))).toBe(false);

		const highS = toSerializedSignature({
			signature: fromHex(OPENSSL_HIGH_S_SIGNATURE),
			signatureScheme: 'Secp384r1',
			publicKey,
		});
		await expect(verifyTransactionSignature(TX_BYTES, highS, { offline: true })).rejects.toThrow(
			'Signature is not valid for the provided Transaction',
		);
	});

	it('signs PersonalMessages and rejects the wrong message or key', async () => {
		const keypair = new Secp384r1Keypair();
		const { signature } = await keypair.signPersonalMessage(MESSAGE);

		const signer = await verifyPersonalMessageSignature(MESSAGE, signature, { offline: true });
		expect(signer.toSuiAddress()).toEqual(keypair.toSuiAddress());

		const other = new TextEncoder().encode('hello world!');
		expect(await keypair.getPublicKey().verifyPersonalMessage(other, signature)).toBe(false);

		const otherKey = new Secp384r1Keypair().getPublicKey();
		const rawSignature = await keypair.sign(MESSAGE);
		expect(await otherKey.verify(MESSAGE, rawSignature)).toBe(false);
		await expect(
			verifyPersonalMessageSignature(MESSAGE, signature, {
				offline: true,
				address: otherKey.toSuiAddress(),
			}),
		).rejects.toThrow('Signature is not valid for the provided address');
	});

	it('rejects invalid secret keys', () => {
		expect(() => Secp384r1Keypair.fromSecretKey(new Uint8Array(32).fill(1))).toThrow(
			'Wrong secretKey size. Expected 48 bytes, got 32.',
		);
		expect(() => Secp384r1Keypair.fromSecretKey(new Uint8Array(48))).toThrow();
		expect(() => Secp384r1Keypair.fromSecretKey(new Uint8Array(48).fill(0xff))).toThrow();

		const ed25519 = Ed25519Keypair.fromSecretKey(new Uint8Array(32).fill(1)).getSecretKey();
		expect(() => Secp384r1Keypair.fromSecretKey(ed25519)).toThrow(
			'Expected a Secp384r1 keypair, got ED25519',
		);

		expect(() => encodeSuiPrivateKey(new Uint8Array(32), 'Secp384r1')).toThrow(
			'Invalid bytes length',
		);
		expect(() => encodeSuiPrivateKey(new Uint8Array(48), 'ED25519')).toThrow(
			'Invalid bytes length',
		);

		// `flag || key` with a key of the other scheme's size.
		const suiPrivateKey = (flag: number, size: number) =>
			bech32.encode(
				'suiprivkey',
				bech32.toWords(new Uint8Array([flag, ...new Uint8Array(size).fill(1)])),
				96,
			);
		expect(() => decodeSuiPrivateKey(suiPrivateKey(0x00, 48))).toThrow('Invalid bytes length');
		expect(() => decodeSuiPrivateKey(suiPrivateKey(0x09, 32))).toThrow('Invalid bytes length');
	});

	it('keeps the secret key out of JSON, structured clones and util.inspect', () => {
		for (const keypair of [
			Secp384r1Keypair.fromSecretKey(fromHex(SECRET_KEY)),
			new Secp384r1Keypair(),
		]) {
			const secretKey = keypair.getSecretKey();
			const secretKeyBytes = decodeSuiPrivateKey(secretKey).secretKey.join(',');
			const inspected = inspect(keypair, { depth: null, showHidden: true, maxArrayLength: null });

			expect(JSON.stringify(keypair)).toBe('{}');
			expect(structuredClone(keypair)).toEqual({});
			expect(inspected.replace(/\s/g, '')).not.toContain(secretKeyBytes);

			expect(keypair.getSecretKey()).toEqual(secretKey);
			expect(Secp384r1Keypair.fromSecretKey(secretKey).toSuiAddress()).toEqual(
				keypair.toSuiAddress(),
			);
		}
	});
});

describe('Multisig with Secp384r1 members', () => {
	it('serializes and verifies a Secp384r1 + Ed25519 multisig', async () => {
		const ed25519 = Ed25519Keypair.fromSecretKey(new Uint8Array(32).fill(1));
		const secp384r1 = Secp384r1Keypair.fromSecretKey(fromHex(SECRET_KEY));
		const publicKey = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: ed25519.getPublicKey(), weight: 1 },
				{ publicKey: secp384r1.getPublicKey(), weight: 1 },
			],
		});

		// Sui's `PublicKey` and `CompressedSignature` enums put Secp384r1 at index 6.
		const pkBytes = secp384r1.getPublicKey().toRawBytes();
		expect(bcs.PublicKey.serialize({ Secp384r1: pkBytes }).toBytes()).toEqual(
			new Uint8Array([6, ...pkBytes]),
		);
		const sigBytes = fromHex(RUST_SIGNATURE);
		expect(bcs.CompressedSignature.serialize({ Secp384r1: sigBytes }).toBytes()).toEqual(
			new Uint8Array([6, ...sigBytes]),
		);

		const ed25519Sig = (await ed25519.signPersonalMessage(MESSAGE)).signature;
		const multisig = publicKey.combinePartialSignatures([
			ed25519Sig,
			(await secp384r1.signPersonalMessage(MESSAGE)).signature,
		]);
		expect(await publicKey.verifyPersonalMessage(MESSAGE, multisig)).toBe(true);

		// A valid Ed25519 partial does not carry a Secp384r1 partial over another message.
		const wrongP384Sig = (await secp384r1.signPersonalMessage(new Uint8Array([1]))).signature;
		const badMultisig = publicKey.combinePartialSignatures([ed25519Sig, wrongP384Sig]);
		expect(await publicKey.verifyPersonalMessage(MESSAGE, badMultisig)).toBe(false);

		const parsed = parseSerializedSignature(multisig);
		if (parsed.signatureScheme !== 'MultiSig') {
			throw new Error(`expected a MultiSig signature, got ${parsed.signatureScheme}`);
		}
		expect(parsePartialSignatures(parsed.multisig).map((p) => p.signatureScheme)).toEqual([
			'ED25519',
			'Secp384r1',
		]);
		expect(new MultiSigPublicKey(parsed.multisig.multisigPk).toSuiAddress()).toEqual(
			publicKey.toSuiAddress(),
		);

		const signer = await verifyPersonalMessageSignature(MESSAGE, multisig, {
			offline: true,
			address: publicKey.toSuiAddress(),
		});
		expect(signer.toSuiAddress()).toEqual(publicKey.toSuiAddress());
	});

	it('signs a transaction with MultiSigSigner', async () => {
		const ed25519 = Ed25519Keypair.fromSecretKey(new Uint8Array(32).fill(1));
		const secp384r1 = Secp384r1Keypair.fromSecretKey(fromHex(SECRET_KEY));
		const publicKey = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: ed25519.getPublicKey(), weight: 1 },
				{ publicKey: secp384r1.getPublicKey(), weight: 1 },
			],
		});

		const { signature, bytes } = await new MultiSigSigner(publicKey, [
			ed25519,
			secp384r1,
		]).signTransaction(TX_BYTES);
		expect(bytes).toEqual(toBase64(TX_BYTES));
		expect(await publicKey.verifyTransaction(TX_BYTES, signature)).toBe(true);

		const signer = await verifyTransactionSignature(TX_BYTES, signature, {
			offline: true,
			address: publicKey.toSuiAddress(),
		});
		expect(signer.toSuiAddress()).toEqual(publicKey.toSuiAddress());

		// The Secp384r1 partial is the same signature the Rust implementation produces.
		const parsed = parseSerializedSignature(signature);
		if (parsed.signatureScheme !== 'MultiSig') {
			throw new Error(`expected a MultiSig signature, got ${parsed.signatureScheme}`);
		}
		const partials = parsePartialSignatures(parsed.multisig);
		expect(partials.map((p) => p.signatureScheme)).toEqual(['ED25519', 'Secp384r1']);
		expect(toHex(partials[1].signature)).toEqual(RUST_SIGNATURE);

		const otherTx = new Uint8Array([4, 0x70, 0x33, 0x38, 0x35]);
		expect(await publicKey.verifyTransaction(otherTx, signature)).toBe(false);
	});

	it('rejects a multisig with a malformed Secp384r1 member that does not sign', async () => {
		const ed25519 = Ed25519Keypair.fromSecretKey(new Uint8Array(32).fill(1));
		const partial = parseSerializedSignature(
			(await ed25519.signPersonalMessage(MESSAGE)).signature,
		);
		if (partial.signatureScheme !== 'ED25519') {
			throw new Error(`expected an ED25519 signature, got ${partial.signatureScheme}`);
		}

		// A 1-of-2 multisig that only the Ed25519 member signs.
		const multisigWith = (secp384r1Member: Uint8Array) => {
			const multisigPk = {
				pkMap: [
					{ pubKey: { ED25519: ed25519.getPublicKey().toRawBytes() }, weight: 1 },
					{ pubKey: { Secp384r1: secp384r1Member }, weight: 1 },
				],
				threshold: 1,
			};
			const multisig = bcs.MultiSig.serialize({
				sigs: [{ ED25519: partial.signature }],
				bitmap: 1,
				multisigPk,
			}).toBytes();
			return {
				multisigPk,
				signature: toBase64(Uint8Array.from([SIGNATURE_SCHEME_TO_FLAG.MultiSig, ...multisig])),
			};
		};
		const acceptingClient = {
			core: { verifySignature: async () => ({ valid: true }) },
		} as unknown as ClientWithCoreApi;

		const validMember = fromHex(PUBLIC_KEY);
		const valid = multisigWith(validMember);
		expect(await isValidPersonalMessageSignature(MESSAGE, valid.signature, { offline: true })).toBe(
			true,
		);
		expect(
			await isValidPersonalMessageSignature(MESSAGE, valid.signature, { client: acceptingClient }),
		).toBe(true);

		const malformedMembers = [
			// x = 5 has no point on the curve. x = p is unreduced.
			fromHex(`02${'00'.repeat(47)}05`),
			fromHex(
				'02fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffeffffffff0000000000000000ffffffff',
			),
			// A valid x coordinate under a tag that is not 0x02 or 0x03.
			Uint8Array.from([0x00, ...validMember.slice(1)]),
			Uint8Array.from([0x04, ...validMember.slice(1)]),
			Uint8Array.from([0x05, ...validMember.slice(1)]),
			new Uint8Array(49),
		];
		for (const member of malformedMembers) {
			const { multisigPk, signature } = multisigWith(member);
			const multisigPkBytes = bcs.MultiSigPublicKey.serialize(multisigPk).toBytes();

			expect(() => new MultiSigPublicKey(multisigPk)).toThrow('Invalid public key input');
			expect(() => new MultiSigPublicKey(multisigPkBytes)).toThrow('Invalid public key input');

			expect(await isValidPersonalMessageSignature(MESSAGE, signature, { offline: true })).toBe(
				false,
			);
			await expect(
				verifyPersonalMessageSignature(MESSAGE, signature, { offline: true }),
			).rejects.toThrow('Signature is not valid for the provided message');
			// The SDK rejects the signature before it asks a node.
			expect(
				await isValidPersonalMessageSignature(MESSAGE, signature, { client: acceptingClient }),
			).toBe(false);
		}
	});
});
