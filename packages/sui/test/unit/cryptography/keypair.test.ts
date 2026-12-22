// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { inspect } from 'node:util';

import { toBase64 } from '@mysten/bcs';
import { beforeAll, describe, expect, it } from 'vitest';

import { bcs } from '../../../src/bcs/index.js';
import { decodeSuiPrivateKey } from '../../../src/cryptography/keypair.js';
import { PublicKey } from '../../../src/cryptography/publickey.js';
import { parseSerializedSignature } from '../../../src/cryptography/signature.js';
import { Ed25519Keypair, Ed25519PublicKey } from '../../../src/keypairs/ed25519/index.js';
import { MLDSA65Keypair } from '../../../src/keypairs/mldsa65/index.js';
import { Secp256k1Keypair } from '../../../src/keypairs/secp256k1/index.js';
import { Secp256r1Keypair } from '../../../src/keypairs/secp256r1/index.js';
import { Secp384r1Keypair } from '../../../src/keypairs/secp384r1/index.js';

describe('Keypair', () => {
	let k1: Ed25519Keypair,
		pk1: Ed25519PublicKey,
		k2: Secp256k1Keypair,
		pk2: PublicKey,
		k3: Secp256r1Keypair,
		pk3: PublicKey,
		k4: MLDSA65Keypair,
		pk4: PublicKey;

	beforeAll(() => {
		const VALID_SECP256K1_SECRET_KEY = [
			59, 148, 11, 85, 134, 130, 61, 253, 2, 174, 59, 70, 27, 180, 51, 107, 94, 203, 174, 253, 102,
			39, 170, 146, 46, 252, 4, 143, 236, 12, 136, 28,
		];

		const VALID_SECP256R1_SECRET_KEY = [
			66, 37, 141, 205, 161, 76, 241, 17, 198, 2, 184, 151, 27, 140, 200, 67, 233, 30, 70, 202, 144,
			81, 81, 192, 39, 68, 166, 176, 23, 230, 147, 22,
		];

		const secret_key_k1 = new Uint8Array(VALID_SECP256K1_SECRET_KEY);
		const secret_key_r1 = new Uint8Array(VALID_SECP256R1_SECRET_KEY);

		k1 = Ed25519Keypair.fromSecretKey(secret_key_k1);
		pk1 = k1.getPublicKey();

		k2 = Secp256k1Keypair.fromSecretKey(secret_key_k1);
		pk2 = k2.getPublicKey();

		k3 = Secp256r1Keypair.fromSecretKey(secret_key_r1);
		pk3 = k3.getPublicKey();

		k4 = MLDSA65Keypair.fromSecretKey(new Uint8Array(32).fill(2));
		pk4 = k4.getPublicKey();
	});

	it('`signWithIntent()` should return the correct signature', async () => {
		const data = new Uint8Array([0, 0, 0, 5, 72, 101, 108, 108, 111]);
		const bytes = bcs.vector(bcs.U8).serialize(data).toBytes();

		const sig1 = await k1.signWithIntent(bytes, 'PersonalMessage');
		const sig2 = await k2.signWithIntent(data, 'TransactionData');
		const sig3 = await k3.signWithIntent(bytes, 'PersonalMessage');

		expect(sig1.bytes).toEqual(toBase64(bytes));
		expect(sig1.bytes).toEqual('CQAAAAVIZWxsbw==');
		expect(sig1.signature).toEqual(
			'ADXvYCSZk+ZtVL6VfB4+5zson++q0uWYINW4u1QKbbPisLUnNgYPFieiwXxp2SroKzqrULJOXdkPiDESw+IWJgVa4iC0svZel3wS7eYVef9RcLbCLABhaMN7XnxhrwGAgw==',
		);

		expect(sig2.bytes).toEqual(toBase64(data));
		expect(sig2.bytes).toEqual('AAAABUhlbGxv');
		expect(sig2.signature).toEqual(
			'AdF5r9uq1AygqXu+WrGoe+fSVU2ld1F3lxTAcj9Uh38lR9j6trumZ7VPvIuzsnIlDqeiPKzo98KSVXy+AVraiKsCHRUjB8a3Kw7QQYsOcM2A5/UpW42G9XItP1IT+9I5TzY=',
		);

		expect(sig3.bytes).toEqual(toBase64(bytes));
		expect(sig3.bytes).toEqual('CQAAAAVIZWxsbw==');
		expect(sig3.signature).toEqual(
			'Apd48/4qVHSja5u2i7ZxobPL6iTLulNIuCxbd5GhfWVvcd69k9BtIqpFGMYXYyn7zapyvnJbtUZsF2ILc7Rp/X0CJzIrOokaCigNa8H7LLsj0o9UkG/WQH9fdB9t71diYJo=',
		);

		// ML-DSA-65 signatures are hedged, so check the envelope and verify instead of pinning bytes.
		const sig4 = await k4.signWithIntent(bytes, 'PersonalMessage');
		expect(sig4.bytes).toEqual('CQAAAAVIZWxsbw==');
		expect(parseSerializedSignature(sig4.signature).signatureScheme).toEqual('MLDSA65');
		expect(await pk4.verifyWithIntent(bytes, sig4.signature, 'PersonalMessage')).toEqual(true);
	});

	it('`signTransaction()` should correctly sign a transaction block', async () => {
		const data = new Uint8Array([0, 0, 0, 5, 72, 101, 108, 108, 111]);

		const sig1 = await k1.signTransaction(data);
		const sig2 = await k2.signTransaction(data);
		const sig3 = await k3.signTransaction(data);

		expect(sig1.bytes).toEqual(toBase64(data));
		expect(sig1.bytes).toEqual('AAAABUhlbGxv');
		expect(sig1.signature).toEqual(
			'AKu3E+/SrcDpRHQYYljHAxkcUBzXHwkXtdi7X57rYd3f/VeckrWHfU6GgFiwFLEvLexGWNYPGSJKL12VJTCzFQpa4iC0svZel3wS7eYVef9RcLbCLABhaMN7XnxhrwGAgw==',
		);

		expect(sig2.bytes).toEqual(toBase64(data));
		expect(sig2.bytes).toEqual('AAAABUhlbGxv');
		expect(sig2.signature).toEqual(
			'AdF5r9uq1AygqXu+WrGoe+fSVU2ld1F3lxTAcj9Uh38lR9j6trumZ7VPvIuzsnIlDqeiPKzo98KSVXy+AVraiKsCHRUjB8a3Kw7QQYsOcM2A5/UpW42G9XItP1IT+9I5TzY=',
		);

		expect(sig3.bytes).toEqual(toBase64(data));
		expect(sig3.bytes).toEqual('AAAABUhlbGxv');
		expect(sig3.signature).toEqual(
			'AvKS25z99kTnsHe70qf2Dd9+Lz0DHTzM7cKFrMF47Z2RNy6qSFzOV87thExeKqug6VvEFiaqYhplx3fsT/rgk9kCJzIrOokaCigNa8H7LLsj0o9UkG/WQH9fdB9t71diYJo=',
		);

		const sig4 = await k4.signTransaction(data);
		expect(sig4.bytes).toEqual('AAAABUhlbGxv');
		expect(await pk4.verifyTransaction(data, sig4.signature)).toEqual(true);
	});

	it('`signPersonalMessage()` should correctly sign a personal message', async () => {
		const data = new Uint8Array([0, 0, 0, 5, 72, 101, 108, 108, 111]);

		const sig1 = await k1.signPersonalMessage(data);
		const sig2 = await k2.signPersonalMessage(data);
		const sig3 = await k3.signPersonalMessage(data);

		expect(sig1.bytes).toEqual(toBase64(data));
		expect(sig1.bytes).toEqual('AAAABUhlbGxv');
		expect(sig1.signature).toEqual(
			'ADXvYCSZk+ZtVL6VfB4+5zson++q0uWYINW4u1QKbbPisLUnNgYPFieiwXxp2SroKzqrULJOXdkPiDESw+IWJgVa4iC0svZel3wS7eYVef9RcLbCLABhaMN7XnxhrwGAgw==',
		);

		expect(sig2.bytes).toEqual(toBase64(data));
		expect(sig2.bytes).toEqual('AAAABUhlbGxv');
		expect(sig2.signature).toEqual(
			'AViWuVdzTX9lJ2DBIPd4YR2bqTHC07AC9NZ1vbA1k/YeeSCuH6Kd1g3izZB332JgLP7GxjppPmWk4GwNlvbH0vICHRUjB8a3Kw7QQYsOcM2A5/UpW42G9XItP1IT+9I5TzY=',
		);

		expect(sig3.bytes).toEqual(toBase64(data));
		expect(sig3.bytes).toEqual('AAAABUhlbGxv');
		expect(sig3.signature).toEqual(
			'Apd48/4qVHSja5u2i7ZxobPL6iTLulNIuCxbd5GhfWVvcd69k9BtIqpFGMYXYyn7zapyvnJbtUZsF2ILc7Rp/X0CJzIrOokaCigNa8H7LLsj0o9UkG/WQH9fdB9t71diYJo=',
		);

		const sig4 = await k4.signPersonalMessage(data);
		expect(sig4.bytes).toEqual('AAAABUhlbGxv');
		expect(await pk4.verifyPersonalMessage(data, sig4.signature)).toEqual(true);
	});

	it('`toSuiAddress()` should return a valid sui address', async () => {
		expect(k1.toSuiAddress()).toEqual(pk1.toSuiAddress());
		expect(k1.toSuiAddress()).toEqual(
			'0xafedf3bc60bd296aa6830d7c48ca44e0f7a32478ae4bd7b9a6ac1dc81ff7b29b',
		);

		expect(k2.toSuiAddress()).toEqual(pk2.toSuiAddress());
		expect(k2.toSuiAddress()).toEqual(
			'0x7e4f9a35bf3b5383802d990956d6f3c93e6184ebbbcf0820c124ab3a59ef77ac',
		);

		expect(k3.toSuiAddress()).toEqual(pk3.toSuiAddress());
		expect(k3.toSuiAddress()).toEqual(
			'0x318f591092f10b67a81963954fb9539ea3919444417726be4e1b95ce44fe2fc0',
		);

		expect(k4.toSuiAddress()).toEqual(pk4.toSuiAddress());
		expect(k4.toSuiAddress()).toEqual(
			'0xa44576e02f83a9e1bddac6fd742a77931d1689d9a61122eb3125dee425f6dd36',
		);
	});
});

describe('Keypair classes', () => {
	it.each([
		['Ed25519Keypair', Ed25519Keypair],
		['Secp256k1Keypair', Secp256k1Keypair],
		['Secp256r1Keypair', Secp256r1Keypair],
		['Secp384r1Keypair', Secp384r1Keypair],
		['MLDSA65Keypair', MLDSA65Keypair],
	])('%s keeps the secret key out of JSON, structured clones and util.inspect', (_, Keypair) => {
		const generated = new Keypair();
		for (const keypair of [generated, Keypair.fromSecretKey(generated.getSecretKey())]) {
			const secretKey = keypair.getSecretKey();
			const secretKeyBytes = decodeSuiPrivateKey(secretKey).secretKey.join(',');
			const inspected = inspect(keypair, { depth: null, showHidden: true, maxArrayLength: null });

			expect(JSON.stringify(keypair)).toBe('{}');
			expect(structuredClone(keypair)).toEqual({});
			expect(inspected.replace(/\s/g, '')).not.toContain(secretKeyBytes);

			expect(keypair.getSecretKey()).toEqual(secretKey);
			expect(Keypair.fromSecretKey(secretKey).toSuiAddress()).toEqual(keypair.toSuiAddress());
		}
	});
});
