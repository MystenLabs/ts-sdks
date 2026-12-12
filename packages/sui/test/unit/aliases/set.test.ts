// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';

import { AddressAliasError, setAddressAliases } from '../../../src/aliases/index.js';
import type { ClientWithCoreApi } from '../../../src/client/index.js';
import { AccountSigner, Signer } from '../../../src/cryptography/index.js';
import type { PublicKey, SignatureScheme } from '../../../src/cryptography/index.js';
import { Ed25519Keypair } from '../../../src/keypairs/ed25519/index.js';
import { MLDSA65Keypair } from '../../../src/keypairs/mldsa65/index.js';
import { MultiSigPublicKey, MultiSigSigner } from '../../../src/multisig/index.js';
import { Transaction } from '../../../src/transactions/index.js';
import { toZkLoginPublicIdentifier, ZkLoginSigner } from '../../../src/zklogin/index.js';

const OBJECT_ID = '0x' + 'ab'.repeat(32);

/** `aliases` is the alias set, or `null` for an account without one. */
function mockClient(aliases: string[] | null) {
	const executeTransaction = vi.fn(
		async (_options: { signatures: string[] }) =>
			({ Transaction: { digest: 'digest' } }) as Record<string, unknown>,
	);
	const client = {
		core: {
			executeTransaction,
			waitForTransaction: vi.fn(async () => {}),
			getAddressAliases: vi.fn(async ({ address }: { address: string }) => ({
				addressAliases: {
					address,
					enabled: aliases !== null,
					aliases: aliases ?? [],
					objectId: OBJECT_ID,
				},
			})),
		},
	} as unknown as ClientWithCoreApi & {
		core: { waitForTransaction: ReturnType<typeof vi.fn> };
	};
	return { client, executeTransaction };
}

function calls(tx: Transaction) {
	return tx.getData().commands.map((c) => `${c.MoveCall!.module}::${c.MoveCall!.function}`);
}

async function stepsOf(run: AsyncIterable<{ step: string }>) {
	const out: string[] = [];
	for await (const { step } of run) out.push(step);
	return out;
}

/** Building needs a network; the signature checks only need some bytes to sign. */
function mockBuild() {
	vi.spyOn(Transaction.prototype, 'build').mockResolvedValue(new Uint8Array([1, 2, 3]));
}

/** Has a key but can't sign; enough for the checks before any signature. */
class KeyOnly extends Signer {
	constructor(private key: PublicKey) {
		super();
	}
	sign(): Promise<Uint8Array<ArrayBuffer>> {
		throw new Error('not used');
	}
	getKeyScheme(): SignatureScheme {
		return 'ZkLogin';
	}
	getPublicKey(): PublicKey {
		return this.key;
	}
}

/** Reports one key and signs with another, like a misbehaving wallet. */
class Mismatched extends Signer {
	constructor(
		private reported: Signer,
		private signing: Signer,
	) {
		super();
	}
	sign(bytes: Uint8Array) {
		return this.signing.sign(bytes);
	}
	override signTransaction(bytes: Uint8Array) {
		return this.signing.signTransaction(bytes);
	}
	getKeyScheme(): SignatureScheme {
		return this.signing.getKeyScheme();
	}
	getPublicKey(): PublicKey {
		return this.reported.getPublicKey();
	}
}

describe('setAddressAliases', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	const ed = Ed25519Keypair.generate();
	const account = ed.toSuiAddress();
	const a = Ed25519Keypair.generate();
	const b = Ed25519Keypair.generate();

	it('plans enable, add and remove for an account without an alias set', async () => {
		const { client } = mockClient(null);
		const update = setAddressAliases({
			client,
			aliases: [a.getPublicKey()],
			currentSigner: ed,
			newSigner: a,
		});
		expect(await update.prepare()).toMatchObject([
			{ step: 'enable', signer: ed },
			{ step: 'add', aliases: [a.toSuiAddress()], signer: ed },
			{ step: 'remove', aliases: [account], signer: a },
		]);
		expect(calls(update.enable())).toEqual(['address_alias::enable']);
		expect(calls(update.add())).toEqual(['address_alias::add']);
		expect(calls(update.remove())).toEqual(['address_alias::remove']);
		expect(update.remove().getData().sender).toBe(account);
	});

	it('adds what is missing and removes what is not listed', async () => {
		const x = Ed25519Keypair.generate().toSuiAddress();
		const y = Ed25519Keypair.generate().toSuiAddress();
		const { client } = mockClient([account, x, y]);
		const update = setAddressAliases({
			client,
			aliases: [account, a.getPublicKey(), y.toUpperCase().replace('0X', '0x')],
			currentSigner: ed,
		});
		// The current signer stays in the set, so it signs the removal too.
		expect(await update.prepare()).toMatchObject([
			{ step: 'add', aliases: [a.toSuiAddress()], signer: ed },
			{ step: 'remove', aliases: [x], signer: ed },
		]);
		expect(() => update.enable()).toThrow(/no enable step/);
	});

	it('does nothing when the set already matches', async () => {
		const { client, executeTransaction } = mockClient([account, a.toSuiAddress()]);
		const update = setAddressAliases({
			client,
			aliases: [a.toSuiAddress(), ed.getPublicKey()],
			currentSigner: ed,
		});
		expect(await update.prepare()).toEqual([]);
		expect(await stepsOf(update.run())).toEqual([]);
		expect(executeTransaction).not.toHaveBeenCalled();

		// Without an alias set, the account's own address is the set, and enabling isn't needed.
		const idle = setAddressAliases({
			client: mockClient(null).client,
			aliases: [account],
			currentSigner: ed,
		});
		expect(await idle.prepare()).toEqual([]);
		// Nothing to sign, so the current signer doesn't need to be an alias.
		expect(
			await setAddressAliases({
				client: mockClient([a.toSuiAddress()]).client,
				aliases: [a.getPublicKey()],
				currentSigner: new AccountSigner(b, { address: account }),
			}).prepare(),
		).toEqual([]);
	});

	it('never asks a signer to sign in prepare()', async () => {
		const spies = [ed, a].flatMap((k) => [
			vi.spyOn(k, 'signTransaction'),
			vi.spyOn(k, 'signPersonalMessage'),
			vi.spyOn(k, 'sign'),
		]);
		await setAddressAliases({
			client: mockClient(null).client,
			aliases: [a.getPublicKey()],
			currentSigner: ed,
			newSigner: a,
		}).prepare();
		for (const spy of spies) expect(spy).not.toHaveBeenCalled();
	});

	it('matches both address forms of a zkLogin key', async () => {
		const legacy = toZkLoginPublicIdentifier(1n, 'https://accounts.google.com', {
			legacyAddress: true,
		});
		const current = toZkLoginPublicIdentifier(1n, 'https://accounts.google.com', {
			legacyAddress: false,
		});
		expect(legacy.toSuiAddress()).not.toBe(current.toSuiAddress());
		const { client } = mockClient([account, current.toSuiAddress()]);

		// A key matches the form in the set.
		expect(
			await setAddressAliases({ client, aliases: [account, legacy], currentSigner: ed }).prepare(),
		).toEqual([]);
		// An address matches only itself, so the other form is added and the set's form removed.
		expect(
			await setAddressAliases({
				client,
				aliases: [account, legacy.toSuiAddress()],
				currentSigner: ed,
			}).prepare(),
		).toMatchObject([
			{ step: 'add', aliases: [legacy.toSuiAddress()] },
			{ step: 'remove', aliases: [current.toSuiAddress()] },
		]);
		// A current signer with the other form's key is an alias.
		const zkSigner = new AccountSigner(new KeyOnly(legacy), { address: account });
		expect(
			await setAddressAliases({
				client,
				aliases: [legacy, a.getPublicKey(), account],
				currentSigner: zkSigner,
			}).prepare(),
		).toMatchObject([{ step: 'add', aliases: [a.toSuiAddress()], signer: zkSigner }]);
		// A key and either of its addresses are duplicates.
		for (const aliases of [
			[legacy, current],
			[legacy, current.toSuiAddress()],
			[legacy.toSuiAddress(), current],
		]) {
			expect(() => setAddressAliases({ client, aliases, currentSigner: ed })).toThrow(
				/is in `aliases` more than once/,
			);
		}
	});

	it('rejects invalid options before reading the chain', () => {
		const { client } = mockClient(null);
		expect(() => setAddressAliases({ client, aliases: [], currentSigner: ed })).toThrow(
			/at least one/,
		);
		const nine = Array.from({ length: 9 }, () => Ed25519Keypair.generate().getPublicKey());
		expect(() => setAddressAliases({ client, aliases: nine, currentSigner: ed })).toThrow(
			/at most 8/,
		);
		for (const entry of ['', '0xnothex']) {
			expect(() => setAddressAliases({ client, aliases: [entry], currentSigner: ed })).toThrow(
				/Invalid address in `aliases`/,
			);
		}
		for (const aliases of [
			[a.getPublicKey(), a.getPublicKey()],
			[a.getPublicKey(), a.toSuiAddress()],
			[a.toSuiAddress(), a.getPublicKey()],
			[a.toSuiAddress(), a.toSuiAddress().toUpperCase().replace('0X', '0x')],
		]) {
			expect(() => setAddressAliases({ client, aliases, currentSigner: ed })).toThrow(
				/is in `aliases` more than once/,
			);
		}
		expect(() =>
			setAddressAliases({ client, aliases: [a.getPublicKey()], currentSigner: ed, newSigner: b }),
		).toThrow(/new signer's key .* isn't in `aliases`/);
		// The new signer may be listed by address.
		expect(() =>
			setAddressAliases({ client, aliases: [a.toSuiAddress()], currentSigner: ed, newSigner: a }),
		).not.toThrow();
	});

	it('explains a public key that cannot be read', () => {
		const noKey = new Mismatched(a, a);
		noKey.getPublicKey = () => {
			throw new Error('no key');
		};
		const { client } = mockClient(null);
		expect(() => setAddressAliases({ client, aliases: [account], currentSigner: noKey })).toThrow(
			/Can't read the public key of the current signer/,
		);
		expect(() =>
			setAddressAliases({ client, aliases: [account], currentSigner: ed, newSigner: noKey }),
		).toThrow(/Can't read the public key of the new signer/);
	});

	it('never lets a signer remove its own key', async () => {
		// Without a new signer, the current signer signs the removal, so it must stay in the set.
		for (const aliases of [null, [account]]) {
			await expect(
				setAddressAliases({
					client: mockClient(aliases).client,
					aliases: [a.getPublicKey()],
					currentSigner: ed,
				}).prepare(),
			).rejects.toThrow(/pass a `newSigner`/);
		}
		// An alias signing for the account is identified by its own key, not the account.
		await expect(
			setAddressAliases({
				client: mockClient([account, a.toSuiAddress()]).client,
				aliases: [account],
				currentSigner: new AccountSigner(a, { address: account }),
			}).prepare(),
		).rejects.toThrow(/pass a `newSigner`/);
		// ...and can remove the account's original address.
		const asAlias = new AccountSigner(a, { address: account });
		expect(
			await setAddressAliases({
				client: mockClient([account, a.toSuiAddress()]).client,
				aliases: [a.getPublicKey()],
				currentSigner: asAlias,
			}).prepare(),
		).toMatchObject([{ step: 'remove', aliases: [account], signer: asAlias }]);
	});

	it('rejects a current signer whose key is not an alias', async () => {
		await expect(
			setAddressAliases({
				client: mockClient([account]).client,
				aliases: [account, b.getPublicKey()],
				currentSigner: new AccountSigner(a, { address: account }),
				newSigner: b,
			}).prepare(),
		).rejects.toThrow(/is not an alias of/);
		await expect(
			setAddressAliases({
				client: mockClient(null).client,
				aliases: [b.getPublicKey()],
				currentSigner: new AccountSigner(a, { address: account }),
				newSigner: b,
			}).prepare(),
		).rejects.toThrow(/aren't enabled yet/);
	});

	it('counts the alias limit before the removal', async () => {
		const seven = Array.from({ length: 7 }, () => Ed25519Keypair.generate().toSuiAddress());
		const client = mockClient([account, ...seven]).client;
		await expect(
			setAddressAliases({
				client,
				aliases: [account, ...seven.slice(1), a.toSuiAddress()],
				currentSigner: ed,
			}).prepare(),
		).rejects.toThrow(/more than 8/);
		// Exactly 8 is allowed.
		await expect(
			setAddressAliases({
				client: mockClient([account, ...seven.slice(1)]).client,
				aliases: [account, ...seven.slice(1), a.toSuiAddress()],
				currentSigner: ed,
			}).prepare(),
		).resolves.toMatchObject([{ step: 'add' }]);
	});

	it('runs each step with its signer, in order', async () => {
		const { client, executeTransaction } = mockClient(null);
		mockBuild();
		const signing = [vi.spyOn(ed, 'signTransaction'), vi.spyOn(a, 'signTransaction')];
		const update = setAddressAliases({
			client,
			aliases: [a.getPublicKey()],
			currentSigner: ed,
			newSigner: a,
		});
		expect(await stepsOf(update.run())).toEqual(['enable', 'add', 'remove']);
		expect(signing.map((s) => s.mock.calls.length)).toEqual([2, 1]);
		expect(executeTransaction).toHaveBeenCalledTimes(3);
		expect(client.core.waitForTransaction).toHaveBeenCalledTimes(3);
	});

	it('runs a removal by a new signer listed by address', async () => {
		const { client, executeTransaction } = mockClient([account]);
		mockBuild();
		const update = setAddressAliases({
			client,
			aliases: [a.toSuiAddress()],
			currentSigner: ed,
			newSigner: a,
		});
		expect(await stepsOf(update.run())).toEqual(['add', 'remove']);
		expect(executeTransaction).toHaveBeenCalledTimes(2);
	});

	it('runs a removal by a zkLogin new signer whose other address form is listed', async () => {
		// A short seed, so the legacy and current address forms differ.
		const inputs = {
			addressSeed: '12345',
			headerBase64: 'eyJhbGciOiJSUzI1NiJ9',
			issBase64Details: {
				indexMod4: 1,
				value: 'yJpc3MiOiJodHRwczovL2FjY291bnRzLmdvb2dsZS5jb20iLC',
			},
			proofPoints: {
				a: ['1', '2', '1'],
				b: [
					['1', '2'],
					['3', '4'],
					['1', '0'],
				],
				c: ['1', '2', '1'],
			},
		};
		const zkSigner = (legacyAddress: boolean) =>
			new ZkLoginSigner({
				ephemeralSigner: Ed25519Keypair.generate(),
				maxEpoch: 10,
				inputs,
				legacyAddress,
			});
		const legacy = zkSigner(true);
		const currentForm = zkSigner(false).toSuiAddress();
		expect(legacy.toSuiAddress()).not.toBe(currentForm);

		const { client, executeTransaction } = mockClient([account, currentForm]);
		mockBuild();
		const update = setAddressAliases({
			client,
			aliases: [currentForm],
			currentSigner: ed,
			newSigner: legacy,
		});
		expect(await stepsOf(update.run())).toEqual(['remove']);
		expect(executeTransaction).toHaveBeenCalledTimes(1);
	});

	it('accepts a multisig new signer', async () => {
		const edMember = Ed25519Keypair.generate();
		const pq = MLDSA65Keypair.generate();
		const multisigKey = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: edMember.getPublicKey(), weight: 1 },
				{ publicKey: pq.getPublicKey(), weight: 1 },
			],
		});
		const multisig = new MultiSigSigner(multisigKey, [edMember, pq]);
		const { client, executeTransaction } = mockClient([account]);
		mockBuild();
		const update = setAddressAliases({
			client,
			aliases: [multisigKey],
			currentSigner: ed,
			newSigner: multisig,
		});
		expect(await stepsOf(update.run())).toEqual(['add', 'remove']);
		expect(executeTransaction).toHaveBeenCalledTimes(2);
	});

	it('refuses a signature made with a different key than its signer reports', async () => {
		const { client, executeTransaction } = mockClient([account]);
		mockBuild();
		const done: string[] = [];
		await expect(async () => {
			for await (const { step } of setAddressAliases({
				client,
				aliases: [a.getPublicKey()],
				currentSigner: ed,
				newSigner: new Mismatched(a, b),
			}).run()) {
				done.push(step);
			}
		}).rejects.toThrow(/new signer signed with the key for/);
		expect(done).toEqual(['add']);
		expect(executeTransaction).toHaveBeenCalledTimes(1);

		// The current signer is checked too.
		const current = new AccountSigner(new Mismatched(a, ed), { address: account });
		await expect(
			setAddressAliases({
				client: mockClient([account, a.toSuiAddress()]).client,
				aliases: [a.getPublicKey()],
				currentSigner: current,
			})
				.run()
				.next(),
		).rejects.toThrow(/current signer signed with the key for/);
	});

	it('reports a failed transaction', async () => {
		const { client, executeTransaction } = mockClient([account]);
		mockBuild();
		executeTransaction.mockResolvedValueOnce({
			FailedTransaction: { digest: 'failed', status: { error: { message: 'out of gas' } } },
		});
		const error = await setAddressAliases({
			client,
			aliases: [account, a.getPublicKey()],
			currentSigner: ed,
		})
			.run()
			.next()
			.catch((e) => e);
		expect(error).toBeInstanceOf(AddressAliasError);
		expect(error.message).toMatch(/The add transaction failed failed: out of gas/);
	});

	it('reports a step that executed when waiting for it fails', async () => {
		const { client } = mockClient([account]);
		mockBuild();
		const cause = new Error('timed out');
		client.core.waitForTransaction.mockRejectedValueOnce(cause);
		const error = await setAddressAliases({
			client,
			aliases: [account, a.getPublicKey()],
			currentSigner: ed,
		})
			.run()
			.next()
			.catch((e) => e);
		expect(error).toBeInstanceOf(AddressAliasError);
		expect(error.message).toMatch(
			/The add transaction digest succeeded, but waiting for it failed/,
		);
		expect(error.cause).toBe(cause);
	});

	it('builds the step methods from the latest prepare()', async () => {
		const set = [account];
		const { client } = mockClient(set);
		const update = setAddressAliases({
			client,
			aliases: [account, a.getPublicKey(), b.getPublicKey()],
			currentSigner: ed,
		});
		expect(() => update.add()).toThrow(/Call prepare\(\) before add\(\)/);
		await update.prepare();
		expect(calls(update.add())).toEqual(['address_alias::add', 'address_alias::add']);
		// a lands; the next plan adds only b.
		set.push(a.toSuiAddress());
		await update.prepare();
		expect(calls(update.add())).toEqual(['address_alias::add']);

		// A prepare() that throws leaves no plan behind.
		vi.mocked(client.core.getAddressAliases).mockRejectedValueOnce(new Error('network down'));
		await expect(update.prepare()).rejects.toThrow('network down');
		expect(() => update.add()).toThrow(/Call prepare\(\)/);
	});
});
