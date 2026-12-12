// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';

import { AccountSigner } from '../../../src/cryptography/index.js';
import { Ed25519Keypair } from '../../../src/keypairs/ed25519/index.js';
import { MLDSA65Keypair } from '../../../src/keypairs/mldsa65/index.js';
import { MultiSigPublicKey, MultiSigSigner } from '../../../src/multisig/index.js';
import {
	isValidPersonalMessageSignature,
	isValidTransactionSignature,
} from '../../../src/verify/index.js';

describe('AccountSigner', () => {
	const account = Ed25519Keypair.generate().toSuiAddress();
	const message = new TextEncoder().encode('hello');

	it("uses the account's address and the wrapped signer's key", async () => {
		const key = MLDSA65Keypair.generate();
		const signer = new AccountSigner(key, { address: account });

		expect(signer.toSuiAddress()).toBe(account);
		expect(signer.getPublicKey().equals(key.getPublicKey())).toBe(true);
		expect(signer.getKeyScheme()).toBe('MLDSA65');

		const { signature } = await signer.signPersonalMessage(message);
		expect(
			await isValidPersonalMessageSignature(message, signature, {
				offline: true,
				address: key.toSuiAddress(),
			}),
		).toBe(true);
	});

	it('normalizes the address', () => {
		const signer = new AccountSigner(Ed25519Keypair.generate(), { address: '0x2' });
		expect(signer.toSuiAddress()).toBe(`0x${'0'.repeat(63)}2`);
	});

	it('signs with a wrapped MultiSigSigner', async () => {
		const ed = Ed25519Keypair.generate();
		const pq = MLDSA65Keypair.generate();
		const publicKey = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: ed.getPublicKey(), weight: 1 },
				{ publicKey: pq.getPublicKey(), weight: 1 },
			],
		});
		const signer = new AccountSigner(new MultiSigSigner(publicKey, [ed, pq]), {
			address: account,
		});

		const options = { offline: true as const, address: publicKey.toSuiAddress() };
		const { signature } = await signer.signPersonalMessage(message);
		expect(await isValidPersonalMessageSignature(message, signature, options)).toBe(true);

		const transaction = await signer.signTransaction(message);
		expect(await isValidTransactionSignature(message, transaction.signature, options)).toBe(true);
	});

	it('rejects an invalid address', () => {
		const key = Ed25519Keypair.generate();
		for (const address of ['', 'not-an-address', `0x${'1'.repeat(65)}`]) {
			expect(() => new AccountSigner(key, { address })).toThrow('Invalid account address');
		}
	});

	it('passes signWithIntent to the wrapped signer', async () => {
		const key = Ed25519Keypair.generate();
		const spy = vi.spyOn(key, 'signWithIntent');
		const signer = new AccountSigner(key, { address: account });

		await signer.signWithIntent(message, 'PersonalMessage');
		expect(spy).toHaveBeenCalledWith(message, 'PersonalMessage');
	});

	describe('Signer.forAddress', () => {
		it('returns an AccountSigner for the address, using this signer', async () => {
			const key = MLDSA65Keypair.generate();
			const signer = key.forAddress(account);
			expect(signer).toBeInstanceOf(AccountSigner);
			expect(signer.toSuiAddress()).toBe(account);
			expect(signer.getPublicKey().equals(key.getPublicKey())).toBe(true);

			const spy = vi.spyOn(key, 'signTransaction');
			const { signature } = await signer.signTransaction(message);
			expect(spy).toHaveBeenCalledWith(message);
			expect(
				await isValidTransactionSignature(message, signature, {
					offline: true,
					address: key.toSuiAddress(),
				}),
			).toBe(true);
		});

		it("doesn't nest wrappers", async () => {
			const key = Ed25519Keypair.generate();
			const other = Ed25519Keypair.generate().toSuiAddress();
			const signer = key.forAddress(account).forAddress(other);
			expect(signer.toSuiAddress()).toBe(other);
			// The wrapper delegates to `key` directly, not to another AccountSigner.
			const spy = vi.spyOn(AccountSigner.prototype, 'signPersonalMessage');
			await signer.signPersonalMessage(message);
			expect(spy).toHaveBeenCalledTimes(1);
		});

		it('rejects an invalid address', () => {
			expect(() => Ed25519Keypair.generate().forAddress('not-an-address')).toThrow(
				'Invalid account address',
			);
		});
	});
});
