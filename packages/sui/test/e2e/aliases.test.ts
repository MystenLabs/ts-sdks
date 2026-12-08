// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { beforeAll, describe, expect, it } from 'vitest';

import { AddressAliasError, updateAddressAliases } from '../../src/aliases/index.js';
import { AccountSigner, Signer } from '../../src/cryptography/index.js';
import { Ed25519Keypair } from '../../src/keypairs/ed25519/index.js';
import { MLDSA65Keypair } from '../../src/keypairs/mldsa65/index.js';
import { MultiSigPublicKey, MultiSigSigner } from '../../src/multisig/index.js';
import { Transaction } from '../../src/transactions/index.js';
import { createTestWithAllClients, DEFAULT_RECIPIENT, setup, TestToolbox } from './utils/setup.js';

describe('updateAddressAliases', () => {
	let toolbox: TestToolbox;
	const testWithAllClients = createTestWithAllClients(() => toolbox);

	beforeAll(async () => {
		toolbox = await setup();
	});

	function hybridSigner(ed25519: Ed25519Keypair) {
		const pq = MLDSA65Keypair.generate();
		const committee = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: ed25519.getPublicKey(), weight: 1 },
				{ publicKey: pq.getPublicKey(), weight: 1 },
			],
		});
		return new MultiSigSigner(committee, [ed25519, pq]);
	}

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
		'migrates an Ed25519 account to a hybrid alias, in the expected signing order',
		async (client) => {
			const ed = Ed25519Keypair.generate();
			const account = ed.toSuiAddress();
			const hybrid = hybridSigner(ed);
			await fund(account);

			const log: string[] = [];
			const options = {
				client,
				signer: recording(ed, 'current', log),
				add: [recording(hybrid, 'new', log)],
				remove: [account],
			};
			const steps = await collect(updateAddressAliases(options).run());
			expect(steps.map((s) => s.step)).toEqual(['enable', 'add', 'remove']);
			expect(log).toEqual(['current:transaction', 'current:transaction', 'new:transaction']);
			expect(await aliasesOf(account)).toEqual([hybrid.toSuiAddress()]);

			// Running the same update again does nothing, with no prompts, though the current signer's
			// key is no longer an alias.
			log.length = 0;
			expect(await updateAddressAliases(options).prepare()).toEqual({
				steps: [],
				alreadyAdded: [hybrid.toSuiAddress()],
				alreadyRemoved: [account],
			});
			expect(await collect(updateAddressAliases(options).run())).toEqual([]);
			expect(log).toEqual([]);

			const signer = hybrid.forAddress(account);
			const pay = new Transaction();
			pay.transferObjects([pay.splitCoins(pay.gas, [1])], DEFAULT_RECIPIENT);
			const paid = await signer.signAndExecuteTransaction({ transaction: pay, client });
			expect(paid.Transaction?.effects.status.success).toBe(true);
			await client.core.waitForTransaction({ result: paid });

			// A later update, run by the alias through AccountSigner, replaces the alias itself.
			const next = Ed25519Keypair.generate();
			const second = await collect(
				updateAddressAliases({
					client,
					signer: recording(signer, 'alias', log),
					add: [recording(next, 'next', log)],
					remove: [hybrid.toSuiAddress()],
				}).run(),
			);
			expect(second.map((s) => s.step)).toEqual(['add', 'remove']);
			expect(log).toEqual(['alias:transaction', 'next:transaction']);
			expect(await aliasesOf(account)).toEqual([next.toSuiAddress()]);

			// Without a new signer, the current signer can't remove its own key.
			expect(() =>
				updateAddressAliases({
					client,
					signer: new AccountSigner(next, { address: account }),
					remove: [next.toSuiAddress()],
				}),
			).toThrow(/needs a signer in `add`/);
		},
	);

	it('adds a member by address, who then signs for the account', async () => {
		const client = toolbox.grpcClient;
		const ed = Ed25519Keypair.generate();
		const account = ed.toSuiAddress();
		const member = Ed25519Keypair.generate();
		await fund(account);

		const added = await collect(
			updateAddressAliases({ client, signer: ed, add: [member.toSuiAddress()] }).run(),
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

	it('stops before remove when the new key signs with another key', async () => {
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
			for await (const { step } of updateAddressAliases({
				client,
				signer: ed,
				add: [new Mismatched()],
				remove: [account],
			}).run()) {
				done.push(step);
			}
		}).rejects.toThrow(/first signer in `add` signed with the key for/);
		expect(done).toEqual(['enable', 'add']);

		// The current key is still an alias, so it can take the extra one out.
		expect(await aliasesOf(account)).toEqual([account, reported.toSuiAddress()].sort());
		await collect(
			updateAddressAliases({ client, signer: ed, remove: [reported.toSuiAddress()] }).run(),
		);
		expect(await aliasesOf(account)).toEqual([account]);

		// A signature over the reported key that doesn't verify passes the key check, and validators
		// reject it when `remove` is submitted. The transport's error passes through as it is.
		class Invalid extends Signer {
			getPublicKey = () => reported.getPublicKey();
			getKeyScheme = () => reported.getKeyScheme();
			sign = (bytes: Uint8Array) => actual.sign(bytes);
		}
		const ran: string[] = [];
		const error = await (async () => {
			try {
				for await (const { step } of updateAddressAliases({
					client,
					signer: ed,
					add: [new Invalid()],
					remove: [account],
				}).run()) {
					ran.push(step);
				}
			} catch (e) {
				return e;
			}
			return undefined;
		})();
		expect(ran).toEqual(['add']);
		expect(error).not.toBeInstanceOf(AddressAliasError);
		expect(String(error)).toMatch(/Invalid user signature/);
		expect(await aliasesOf(account)).toEqual([account, reported.toSuiAddress()].sort());
	});

	it('runs steps by hand, and resumes when run again', async () => {
		const client = toolbox.grpcClient;
		const ed = Ed25519Keypair.generate();
		const account = ed.toSuiAddress();
		const a = Ed25519Keypair.generate();
		const b = MLDSA65Keypair.generate();
		await fund(account);

		async function execute(transaction: Transaction, signer: Signer) {
			const bytes = await transaction.build({ client, restrictedMoveCalls: [] });
			const result = await client.core.executeTransaction({
				transaction: bytes,
				signatures: [(await signer.signTransaction(bytes)).signature],
				include: { effects: true },
			});
			expect(result.Transaction?.effects.status.success).toBe(true);
			await client.core.waitForTransaction({ result });
		}

		const options = { client, signer: ed, add: [a, b], remove: [account] };
		const update = updateAddressAliases(options);
		expect((await update.prepare()).steps.map((s) => s.step)).toEqual(['enable', 'add', 'remove']);
		await execute(update.enable(), ed);
		await execute(update.add(), ed);

		// Stopped before `remove`: running the same update again runs only `remove`.
		const resumed = updateAddressAliases(options);
		expect((await resumed.prepare()).steps.map((s) => s.step)).toEqual(['remove']);
		expect((await collect(resumed.run())).map((s) => s.step)).toEqual(['remove']);
		expect(await aliasesOf(account)).toEqual([a.toSuiAddress(), b.toSuiAddress()].sort());
	});

	it('rejects bad inputs before any transaction', async () => {
		const client = toolbox.grpcClient;
		const ed = Ed25519Keypair.generate();
		const account = ed.toSuiAddress();
		const other = Ed25519Keypair.generate();

		// Aliases not enabled, and the current signer's key isn't the account's.
		await expect(
			updateAddressAliases({
				client,
				signer: new AccountSigner(other, { address: account }),
				add: [Ed25519Keypair.generate()],
			}).prepare(),
		).rejects.toThrow(/aren't enabled yet/);

		// A signer without a readable key.
		class NoKey extends Signer {
			getPublicKey = (): never => {
				throw new Error('No account is connected.');
			};
			getKeyScheme = () => ed.getKeyScheme();
			override toSuiAddress = () => account;
			sign = (bytes: Uint8Array) => ed.sign(bytes);
		}
		expect(() => updateAddressAliases({ client, signer: new NoKey(), add: [other] })).toThrow(
			/Can't read the public key of the current signer/,
		);

		const eight = Array.from({ length: 8 }, () => Ed25519Keypair.generate());
		await expect(
			updateAddressAliases({ client, signer: ed, add: eight }).prepare(),
		).rejects.toThrow(/more than 8/);

		// Nothing to remove, so nothing to do.
		expect(
			await updateAddressAliases({ client, signer: ed, remove: [other.toSuiAddress()] }).prepare(),
		).toEqual({ steps: [], alreadyAdded: [], alreadyRemoved: [other.toSuiAddress()] });

		expect(() =>
			updateAddressAliases({ client, signer: ed, add: [other], remove: [other.toSuiAddress()] }),
		).toThrow(/both/);
	});
});
