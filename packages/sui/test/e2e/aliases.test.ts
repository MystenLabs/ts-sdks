// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { beforeAll, describe, expect, it } from 'vitest';

import { AddressAliasError, setAddressAliases } from '../../src/aliases/index.js';
import { Signer } from '../../src/cryptography/index.js';
import { Ed25519Keypair } from '../../src/keypairs/ed25519/index.js';
import { MLDSA65Keypair } from '../../src/keypairs/mldsa65/index.js';
import { Transaction } from '../../src/transactions/index.js';
import { createTestWithAllClients, DEFAULT_RECIPIENT, setup, TestToolbox } from './utils/setup.js';

describe('setAddressAliases', () => {
	let toolbox: TestToolbox;
	const testWithAllClients = createTestWithAllClients(() => toolbox);

	beforeAll(async () => {
		toolbox = await setup();
	});

	/** Records each signature request as `<name>:<kind>`. */
	function recording(signer: Signer, name: string, log: string[]): Signer {
		return new (class extends Signer {
			getPublicKey = () => signer.getPublicKey();
			getKeyScheme = () => signer.getKeyScheme();
			override toSuiAddress = () => signer.toSuiAddress();
			sign = (bytes: Uint8Array) => signer.sign(bytes);
			override signTransaction = (bytes: Uint8Array) => {
				log.push(`${name}:transaction`);
				return signer.signTransaction(bytes);
			};
			override signPersonalMessage = (bytes: Uint8Array) => {
				log.push(`${name}:message`);
				return signer.signPersonalMessage(bytes);
			};
		})();
	}

	async function fund(address: string) {
		const tx = new Transaction();
		tx.transferObjects([tx.splitCoins(tx.gas, [1_000_000_000n])], address);
		await toolbox.signAndExecuteTransaction({ transaction: tx, signer: toolbox.keypair });
	}

	async function aliasesOf(address: string) {
		const { addressAliases } = await toolbox.grpcClient.core.getAddressAliases({ address });
		return [...addressAliases.aliases].sort();
	}

	async function collect<T>(it: AsyncIterable<T>) {
		const out: T[] = [];
		for await (const item of it) out.push(item);
		return out;
	}

	testWithAllClients(
		'migrates an Ed25519 account to an ML-DSA-65 alias, in the expected signing order',
		async (client) => {
			const ed = Ed25519Keypair.generate();
			const account = ed.toSuiAddress();
			const pq = MLDSA65Keypair.generate();
			await fund(account);

			const log: string[] = [];
			const steps = await collect(
				setAddressAliases({
					client,
					aliases: [pq.getPublicKey()],
					currentSigner: recording(ed, 'current', log),
					newSigner: recording(pq, 'new', log),
				}).run(),
			);
			expect(steps.map((s) => s.step)).toEqual(['enable', 'add', 'remove']);
			expect(log).toEqual(['current:transaction', 'current:transaction', 'new:transaction']);
			expect(await aliasesOf(account)).toEqual([pq.toSuiAddress()]);

			const signer = pq.forAddress(account);
			const pay = new Transaction();
			pay.transferObjects([pay.splitCoins(pay.gas, [1])], DEFAULT_RECIPIENT);
			const paid = await signer.signAndExecuteTransaction({ transaction: pay, client });
			expect(paid.Transaction?.effects.status.success).toBe(true);
			await client.core.waitForTransaction({ result: paid });

			// A later rotation, with the alias signing for the account through `forAddress`.
			log.length = 0;
			const next = Ed25519Keypair.generate();
			const rotated = await collect(
				setAddressAliases({
					client,
					aliases: [next.getPublicKey()],
					currentSigner: recording(signer, 'alias', log),
					newSigner: recording(next, 'next', log),
				}).run(),
			);
			expect(rotated.map((s) => s.step)).toEqual(['add', 'remove']);
			expect(log).toEqual(['alias:transaction', 'next:transaction']);
			expect(await aliasesOf(account)).toEqual([next.toSuiAddress()]);
		},
	);

	it('adds a member by address, who then signs for the account', async () => {
		const client = toolbox.grpcClient;
		const ed = Ed25519Keypair.generate();
		const account = ed.toSuiAddress();
		const member = Ed25519Keypair.generate();
		await fund(account);

		const added = await collect(
			setAddressAliases({
				client,
				aliases: [ed.getPublicKey(), member.toSuiAddress()],
				currentSigner: ed,
			}).run(),
		);
		expect(added.map((s) => s.step)).toEqual(['enable', 'add']);
		expect(await aliasesOf(account)).toEqual([account, member.toSuiAddress()].sort());

		const pay = new Transaction();
		pay.transferObjects([pay.splitCoins(pay.gas, [1])], DEFAULT_RECIPIENT);
		const paid = await member
			.forAddress(account)
			.signAndExecuteTransaction({ transaction: pay, client });
		expect(paid.Transaction?.effects.status.success).toBe(true);
	});

	it('submits the steps from prepare() by hand', async () => {
		const client = toolbox.grpcClient;
		const ed = Ed25519Keypair.generate();
		const account = ed.toSuiAddress();
		const pq = MLDSA65Keypair.generate();
		await fund(account);

		const update = setAddressAliases({
			client,
			aliases: [pq.getPublicKey()],
			currentSigner: ed,
			newSigner: pq,
		});
		const steps = await update.prepare();
		expect(steps.map((s) => s.step)).toEqual(['enable', 'add', 'remove']);
		for (const { step, signer } of steps) {
			const bytes = await update[step]().build({ client, restrictedMoveCalls: [] });
			const result = await client.core.executeTransaction({
				transaction: bytes,
				signatures: [(await signer.signTransaction(bytes)).signature],
				include: { effects: true },
			});
			expect(result.Transaction?.effects.status.success).toBe(true);
			await client.core.waitForTransaction({ result });
		}
		expect(await aliasesOf(account)).toEqual([pq.toSuiAddress()]);
	});

	it('stops before remove when the new signer signs with another key', async () => {
		const client = toolbox.grpcClient;
		const ed = Ed25519Keypair.generate();
		const account = ed.toSuiAddress();
		const reported = Ed25519Keypair.generate();
		const actual = Ed25519Keypair.generate();
		await fund(account);

		class Mismatched extends Signer {
			getPublicKey = () => reported.getPublicKey();
			getKeyScheme = () => reported.getKeyScheme();
			sign = (bytes: Uint8Array) => actual.sign(bytes);
			// Like a wallet that reports one account's key and signs with another.
			override signTransaction = (bytes: Uint8Array) => actual.signTransaction(bytes);
		}
		const done: string[] = [];
		await expect(async () => {
			for await (const { step } of setAddressAliases({
				client,
				aliases: [reported.getPublicKey()],
				currentSigner: ed,
				newSigner: new Mismatched(),
			}).run()) {
				done.push(step);
			}
		}).rejects.toThrow(/new signer signed with the key for/);
		expect(done).toEqual(['enable', 'add']);

		// The current key is still an alias, so it can take the extra one out.
		expect(await aliasesOf(account)).toEqual([account, reported.toSuiAddress()].sort());
		await collect(setAddressAliases({ client, aliases: [account], currentSigner: ed }).run());
		expect(await aliasesOf(account)).toEqual([account]);
	});

	it('passes through the rejection of a signature that does not verify', async () => {
		const client = toolbox.grpcClient;
		const ed = Ed25519Keypair.generate();
		const account = ed.toSuiAddress();
		const reported = Ed25519Keypair.generate();
		const actual = Ed25519Keypair.generate();
		await fund(account);

		// A signature over the reported key that doesn't verify passes the key check, and validators
		// reject it when `remove` is submitted.
		class Invalid extends Signer {
			getPublicKey = () => reported.getPublicKey();
			getKeyScheme = () => reported.getKeyScheme();
			sign = (bytes: Uint8Array) => actual.sign(bytes);
		}
		const ran: string[] = [];
		const error = await (async () => {
			try {
				for await (const { step } of setAddressAliases({
					client,
					aliases: [reported.getPublicKey()],
					currentSigner: ed,
					newSigner: new Invalid(),
				}).run()) {
					ran.push(step);
				}
			} catch (e) {
				return e;
			}
			return undefined;
		})();
		expect(ran).toEqual(['enable', 'add']);
		expect(error).not.toBeInstanceOf(AddressAliasError);
		expect(String(error)).toMatch(/Invalid user signature/);
		expect(await aliasesOf(account)).toEqual([account, reported.toSuiAddress()].sort());
	});
});
