// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';

import { updateAddressAliases } from '../../../src/aliases/index.js';
import type { ClientWithCoreApi } from '../../../src/client/index.js';
import { AccountSigner, Signer } from '../../../src/cryptography/index.js';
import type { PublicKey, SignatureScheme } from '../../../src/cryptography/index.js';
import { Ed25519Keypair } from '../../../src/keypairs/ed25519/index.js';
import { Transaction } from '../../../src/transactions/index.js';
import { toZkLoginPublicIdentifier } from '../../../src/zklogin/index.js';

const OBJECT_ID = '0x' + 'ab'.repeat(32);

function mockClient(aliases: string[] | null) {
	const executeTransaction = vi.fn(async () => ({ Transaction: { digest: 'digest' } }));
	const client = {
		core: {
			executeTransaction,
			waitForTransaction: async () => {},
			getAddressAliases: async ({ address }: { address: string }) => ({
				addressAliases: {
					address,
					enabled: aliases !== null,
					aliases: aliases ?? [address],
					objectId: OBJECT_ID,
				},
			}),
		},
	} as unknown as ClientWithCoreApi;
	return { client, executeTransaction };
}

function calls(tx: { getData(): { commands: unknown[] } }) {
	return tx.getData().commands.map((c) => {
		const { module, function: fn } = (c as { MoveCall: { module: string; function: string } })
			.MoveCall;
		return `${module}::${fn}`;
	});
}

async function steps(run: AsyncIterable<{ step: string }>) {
	const out: string[] = [];
	for await (const { step } of run) out.push(step);
	return out;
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

describe('updateAddressAliases', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	const ed = Ed25519Keypair.generate();
	const account = ed.toSuiAddress();
	const a = Ed25519Keypair.generate();
	const b = Ed25519Keypair.generate();

	it('plans add and remove, enabling only a new alias set, with the first signer removing', async () => {
		const other = Ed25519Keypair.generate().toSuiAddress();
		const { client } = mockClient([account, other]);
		const update = updateAddressAliases({ client, signer: ed, add: [a, b], remove: [other] });
		expect((await update.prepare()).steps).toMatchObject([
			{ step: 'add', aliases: [a.toSuiAddress(), b.toSuiAddress()], signer: ed },
			{ step: 'remove', aliases: [other], signer: a },
		]);
		expect(calls(update.add())).toEqual(['address_alias::add', 'address_alias::add']);
		expect(calls(update.remove())).toEqual(['address_alias::remove']);
		expect(() => update.enable()).toThrow(/no enable step/);

		const fresh = updateAddressAliases({ client: mockClient(null).client, signer: ed, add: [a] });
		expect((await fresh.prepare()).steps.map(({ step }) => step)).toEqual(['enable', 'add']);
		expect(calls(fresh.enable())).toEqual(['address_alias::enable']);
		// Enabling is permanent, so an update with nothing left to do doesn't enable.
		const idle = updateAddressAliases({
			client: mockClient(null).client,
			signer: ed,
			remove: [b.toSuiAddress()],
		});
		expect((await idle.prepare()).steps).toEqual([]);
	});

	it('never asks a signer to sign in prepare()', async () => {
		const { client } = mockClient([account]);
		const spies = [ed, a, b].flatMap((k) => [
			vi.spyOn(k, 'signTransaction'),
			vi.spyOn(k, 'signPersonalMessage'),
			vi.spyOn(k, 'sign'),
		]);
		await updateAddressAliases({ client, signer: ed, add: [a, b], remove: [account] }).prepare();
		for (const spy of spies) expect(spy).not.toHaveBeenCalled();
	});

	it('skips and reports what is already added or already removed', async () => {
		const { client } = mockClient([account, a.toSuiAddress()]);
		expect(
			await updateAddressAliases({
				client,
				signer: ed,
				add: [a, b],
				remove: [Ed25519Keypair.generate().toSuiAddress()],
			}).prepare(),
		).toMatchObject({
			steps: [{ step: 'add', aliases: [b.toSuiAddress()], signer: ed }],
			alreadyAdded: [a.toSuiAddress()],
			alreadyRemoved: [expect.any(String)],
		});
	});

	it('does nothing when a migration that removed the current signer’s key runs again', async () => {
		// After enable, add a, remove account: the current signer's own key is no longer an alias.
		const { client, executeTransaction } = mockClient([a.toSuiAddress()]);
		const update = updateAddressAliases({ client, signer: ed, add: [a], remove: [account] });
		expect(await update.prepare()).toMatchObject({
			steps: [],
			alreadyAdded: [a.toSuiAddress()],
			alreadyRemoved: [account],
		});
		expect(await update.run().next()).toEqual({ done: true, value: undefined });
		expect(executeTransaction).not.toHaveBeenCalled();
	});

	it('resumes at remove when rerun after the add landed', async () => {
		const { client, executeTransaction } = mockClient([account, a.toSuiAddress()]);
		vi.spyOn(Transaction.prototype, 'build').mockResolvedValue(new Uint8Array([1, 2, 3]));
		const update = updateAddressAliases({ client, signer: ed, add: [a], remove: [account] });
		expect(await update.prepare()).toMatchObject({
			steps: [{ step: 'remove', aliases: [account], signer: a }],
			alreadyAdded: [a.toSuiAddress()],
			alreadyRemoved: [],
		});
		expect(await steps(update.run())).toEqual(['remove']);
		expect(executeTransaction).toHaveBeenCalledTimes(1);
	});

	it('plans again from the chain on every run(), and clears the plan', async () => {
		const { client } = mockClient([account]);
		const read = vi.spyOn(client.core, 'getAddressAliases');
		vi.spyOn(Transaction.prototype, 'build').mockResolvedValue(new Uint8Array([1, 2, 3]));
		const update = updateAddressAliases({ client, signer: ed, add: [a] });
		await update.prepare();
		expect(await steps(update.run())).toEqual(['add']);
		expect(read).toHaveBeenCalledTimes(2);
		// The plan run() executed is stale, so the step methods need a new prepare().
		expect(() => update.add()).toThrow(/Call prepare\(\)/);

		// Also when the run finds nothing to do, since the earlier plan may be out of date.
		const set = [account];
		const idle = updateAddressAliases({ client: mockClient(set).client, signer: ed, add: [a] });
		await idle.prepare();
		set.push(a.toSuiAddress());
		expect(await steps(idle.run())).toEqual([]);
		expect(() => idle.add()).toThrow(/Call prepare\(\)/);
	});

	it('builds the step methods from the latest prepare()', async () => {
		const set = [account];
		const { client } = mockClient(set);
		const update = updateAddressAliases({ client, signer: ed, add: [a, b] });
		await update.prepare();
		expect(calls(update.add())).toEqual(['address_alias::add', 'address_alias::add']);
		// a lands elsewhere; the next plan adds only b.
		set.push(a.toSuiAddress());
		expect((await update.prepare()).steps).toMatchObject([
			{ step: 'add', aliases: [b.toSuiAddress()] },
		]);
		expect(calls(update.add())).toEqual(['address_alias::add']);

		// A prepare() that throws leaves no plan behind.
		vi.spyOn(client.core, 'getAddressAliases').mockRejectedValueOnce(new Error('network down'));
		await expect(update.prepare()).rejects.toThrow('network down');
		expect(() => update.add()).toThrow(/Call prepare\(\)/);
	});

	/** An alias set that executed `add` and `remove` steps change. */
	function liveClient() {
		const set = [account];
		const mock = mockClient(set);
		mock.executeTransaction.mockImplementation(async () => {
			if (!set.includes(a.toSuiAddress())) set.push(a.toSuiAddress());
			else set.splice(set.indexOf(account), 1);
			return { Transaction: { digest: 'digest' } };
		});
		vi.spyOn(Transaction.prototype, 'build').mockResolvedValue(new Uint8Array([1, 2, 3]));
		return { ...mock, set };
	}

	it('makes a plan from prepare() during a run stale once the run submits', async () => {
		const { client } = liveClient();
		const update = updateAddressAliases({ client, signer: ed, add: [a], remove: [account] });
		const run = update.run();
		expect((await run.next()).value).toMatchObject({ step: 'add' });
		expect((await update.prepare()).steps).toMatchObject([{ step: 'remove' }]);
		expect(calls(update.remove())).toEqual(['address_alias::remove']);
		expect((await run.next()).value).toMatchObject({ step: 'remove' });
		expect(await run.next()).toEqual({ done: true, value: undefined });
		// The remove that plan builds has already executed.
		expect(() => update.remove()).toThrow(/Call prepare\(\)/);
	});

	it('does not keep a plan from a prepare() that a run submitted during', async () => {
		const { client } = liveClient();
		const update = updateAddressAliases({ client, signer: ed, add: [a], remove: [account] });
		const run = update.run();
		expect((await run.next()).value).toMatchObject({ step: 'add' });

		// This read sees the set before the remove below lands.
		const read = client.core.getAddressAliases.bind(client.core);
		let release!: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		vi.spyOn(client.core, 'getAddressAliases').mockImplementationOnce(async (options) => {
			const result = structuredClone(await read(options));
			await released;
			return result;
		});
		const prepared = update.prepare();
		expect((await run.next()).value).toMatchObject({ step: 'remove' });
		release();
		expect((await prepared).steps).toMatchObject([{ step: 'remove' }]);
		expect(() => update.remove()).toThrow(/Call prepare\(\)/);
	});

	it('keeps a plan from prepare() after a run has finished', async () => {
		const { client, set } = liveClient();
		const update = updateAddressAliases({ client, signer: ed, add: [a] });
		expect(await steps(update.run())).toEqual(['add']);
		// a is removed elsewhere.
		set.splice(set.indexOf(a.toSuiAddress()), 1);
		expect((await update.prepare()).steps).toMatchObject([{ step: 'add' }]);
		expect(calls(update.add())).toEqual(['address_alias::add']);
	});

	it('keeps the plan of the prepare() that started last', async () => {
		const set = [account];
		const { client } = mockClient(set);
		const update = updateAddressAliases({ client, signer: ed, add: [a] });
		let release!: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		// The first read sees the set before a lands, and resolves last.
		vi.spyOn(client.core, 'getAddressAliases').mockImplementationOnce(async () => {
			await released;
			return {
				addressAliases: {
					address: account,
					enabled: true,
					aliases: [account],
					objectId: OBJECT_ID,
				},
			} as never;
		});
		const first = update.prepare();
		// a lands elsewhere, and a second prepare() sees it before the first one resolves.
		set.push(a.toSuiAddress());
		expect((await update.prepare()).steps).toEqual([]);
		release();
		expect((await first).steps).toMatchObject([{ step: 'add' }]);
		expect(() => update.add()).toThrow(/no add step/);
	});

	it('does not keep a plan from a prepare() during the wait for a run’s last step', async () => {
		const { client } = liveClient();
		const update = updateAddressAliases({ client, signer: ed, add: [a] });
		let waiting!: () => void;
		const isWaiting = new Promise<void>((resolve) => (waiting = resolve));
		let release!: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		(client.core as { waitForTransaction: unknown }).waitForTransaction = async () => {
			waiting();
			await released;
		};
		const next = update.run().next();
		await isWaiting;
		// Read before the add is indexed, so it plans the add again.
		vi.spyOn(client.core, 'getAddressAliases').mockResolvedValueOnce({
			addressAliases: { address: account, enabled: true, aliases: [account], objectId: OBJECT_ID },
		} as never);
		expect((await update.prepare()).steps).toMatchObject([{ step: 'add' }]);
		release();
		expect((await next).value).toMatchObject({ step: 'add' });
		expect(() => update.add()).toThrow(/Call prepare\(\)/);
	});

	it('adds by address and by public key', async () => {
		const x = Ed25519Keypair.generate().toSuiAddress();
		const { client } = mockClient([account]);
		const update = updateAddressAliases({
			client,
			signer: ed,
			add: [x.toUpperCase().replace('0X', '0x'), a.getPublicKey()],
		});
		expect(await update.prepare()).toMatchObject({
			steps: [{ step: 'add', aliases: [x, a.toSuiAddress()], signer: ed }],
			alreadyAdded: [],
		});
		// An address matches only itself; a key matches its own address.
		expect(
			await updateAddressAliases({
				client: mockClient([account, x, a.toSuiAddress()]).client,
				signer: ed,
				add: [x, a.getPublicKey()],
			}).prepare(),
		).toEqual({ steps: [], alreadyAdded: [x, a.toSuiAddress()], alreadyRemoved: [] });
	});

	it('finds duplicates across signers, keys and addresses', () => {
		const { client } = mockClient(null);
		for (const add of [
			[a, a.getPublicKey()],
			[a.getPublicKey(), a.toSuiAddress()],
			[a.toSuiAddress(), a],
			[a.toSuiAddress(), a.toSuiAddress()],
		]) {
			expect(() => updateAddressAliases({ client, signer: ed, add })).toThrow(
				/is in `add` more than once/,
			);
		}
		for (const entry of [a.getPublicKey(), a.toSuiAddress()]) {
			expect(() =>
				updateAddressAliases({ client, signer: ed, add: [entry], remove: [a.toSuiAddress()] }),
			).toThrow(/both/);
		}
		for (const entry of ['', '0xnothex']) {
			expect(() => updateAddressAliases({ client, signer: ed, add: [entry] })).toThrow(
				/Invalid address in `add`/,
			);
		}
	});

	it('has the first signer in `add` remove, after any addresses', async () => {
		const x = Ed25519Keypair.generate().toSuiAddress();
		const other = Ed25519Keypair.generate().toSuiAddress();
		const { client } = mockClient([account, other]);
		expect(
			(
				await updateAddressAliases({
					client,
					signer: ed,
					add: [x, b.getPublicKey(), a],
					remove: [other],
				}).prepare()
			).steps,
		).toMatchObject([
			{ step: 'add', aliases: [x, b.toSuiAddress(), a.toSuiAddress()], signer: ed },
			{ step: 'remove', aliases: [other], signer: a },
		]);
	});

	it('has the current signer remove when `add` has no signers', async () => {
		const x = Ed25519Keypair.generate().toSuiAddress();
		const other = Ed25519Keypair.generate().toSuiAddress();
		const { client } = mockClient([account, other]);
		expect(
			(
				await updateAddressAliases({
					client,
					signer: ed,
					add: [x, a.getPublicKey()],
					remove: [other],
				}).prepare()
			).steps,
		).toMatchObject([
			{ step: 'add', signer: ed },
			{ step: 'remove', aliases: [other], signer: ed },
		]);
		// So it can't remove its own key.
		expect(() =>
			updateAddressAliases({ client, signer: ed, add: [x, a.getPublicKey()], remove: [account] }),
		).toThrow(/needs a signer in `add`/);
	});

	it('removes with a new signer when the current signer is no longer an alias', async () => {
		const x = Ed25519Keypair.generate().toSuiAddress();
		const { client } = mockClient([a.toSuiAddress(), x]);
		expect(
			await updateAddressAliases({ client, signer: ed, add: [a], remove: [x] }).prepare(),
		).toMatchObject({
			steps: [{ step: 'remove', aliases: [x], signer: a }],
			alreadyAdded: [a.toSuiAddress()],
		});
	});

	it('plans again from the chain when run is called again on the same update', async () => {
		const set = [account];
		const { client, executeTransaction } = mockClient(set);
		vi.spyOn(Transaction.prototype, 'build').mockResolvedValue(new Uint8Array([1, 2, 3]));
		let failRemove = true;
		executeTransaction.mockImplementation(async () => {
			if (!set.includes(a.toSuiAddress())) {
				set.push(a.toSuiAddress());
			} else if (failRemove) {
				failRemove = false;
				return {
					FailedTransaction: { digest: 'failed', status: { error: { message: 'out of gas' } } },
				} as never;
			} else {
				set.splice(set.indexOf(account), 1);
			}
			return { Transaction: { digest: 'digest' } };
		});
		const update = updateAddressAliases({ client, signer: ed, add: [a], remove: [account] });

		const ran: string[] = [];
		await expect(async () => {
			for await (const { step } of update.run()) ran.push(step);
		}).rejects.toThrow(/The remove transaction failed failed/);
		expect(ran).toEqual(['add']);

		expect(await steps(update.run())).toEqual(['remove']);
		expect(set).toEqual([a.toSuiAddress()]);
		expect(executeTransaction).toHaveBeenCalledTimes(3);

		// Done, so running again does nothing.
		expect(await steps(update.run())).toEqual([]);
		expect(executeTransaction).toHaveBeenCalledTimes(3);
	});

	it('rejects a current signer whose key is not the account or an alias', async () => {
		await expect(
			updateAddressAliases({
				client: mockClient([account]).client,
				signer: new AccountSigner(a, { address: account }),
				add: [b],
			}).prepare(),
		).rejects.toThrow(/is not an alias of/);
		await expect(
			updateAddressAliases({
				client: mockClient(null).client,
				signer: new AccountSigner(a, { address: account }),
				add: [b],
			}).prepare(),
		).rejects.toThrow(/aren't enabled yet/);
	});

	it('migrates in one update, with the new key removing the old one', async () => {
		const { client } = mockClient(null);
		const update = updateAddressAliases({ client, signer: ed, add: [a, b], remove: [account] });
		expect((await update.prepare()).steps).toMatchObject([
			{ step: 'enable', signer: ed },
			{ step: 'add', aliases: [a.toSuiAddress(), b.toSuiAddress()], signer: ed },
			{ step: 'remove', aliases: [account], signer: a },
		]);
	});

	it('keeps the key that signs each transaction in the set', () => {
		const { client } = mockClient(null);
		// Without a new signer, the current signer signs the removal.
		expect(() => updateAddressAliases({ client, signer: ed, remove: [account] })).toThrow(
			/needs a signer in `add`/,
		);
		// An alias signing for the account is identified by its own key, not the account.
		const asAlias = new AccountSigner(a, { address: account });
		expect(() =>
			updateAddressAliases({ client, signer: asAlias, remove: [a.toSuiAddress()] }),
		).toThrow(/needs a signer in `add`/);
		// The first new signer signs the removal, so it can't be removed.
		expect(() =>
			updateAddressAliases({ client, signer: ed, add: [a], remove: [a.toSuiAddress()] }),
		).toThrow(/both/);
	});

	it('lets an alias remove the account’s original address', async () => {
		const asAlias = new AccountSigner(a, { address: account });
		const { client } = mockClient([account, a.toSuiAddress()]);
		const update = updateAddressAliases({ client, signer: asAlias, remove: [account] });
		expect((await update.prepare()).steps).toMatchObject([
			{ step: 'remove', aliases: [account], signer: asAlias },
		]);
		expect(update.remove().getData().sender).toBe(account);
	});

	it('identifies a new AccountSigner by its signing key', async () => {
		const other = Ed25519Keypair.generate();
		const asAlias = new AccountSigner(b, { address: other.toSuiAddress() });
		expect(() =>
			updateAddressAliases({
				client: mockClient(null).client,
				signer: ed,
				add: [asAlias],
				remove: [b.toSuiAddress()],
			}),
		).toThrow(/both/);
		const update = updateAddressAliases({
			client: mockClient(null).client,
			signer: ed,
			add: [asAlias],
		});
		expect((await update.prepare()).steps[1]).toMatchObject({
			step: 'add',
			aliases: [b.toSuiAddress()],
			signer: ed,
		});
	});

	it('rejects a current signer that signs with a different key than it reports', async () => {
		// The current signer is checked before each transaction is submitted.
		const { client, executeTransaction } = mockClient([account, a.toSuiAddress()]);
		const current = new AccountSigner(new Mismatched(a, ed), { address: account });
		const update = updateAddressAliases({ client, signer: current, remove: [account] });
		// Building needs a network; the check only needs some bytes to sign.
		vi.spyOn(Transaction.prototype, 'build').mockResolvedValue(new Uint8Array([1, 2, 3]));
		await expect(update.run().next()).rejects.toThrow(/current signer signed with the key for/);
		expect(executeTransaction).not.toHaveBeenCalled();
	});

	it('explains a public key that cannot be read', () => {
		const noKey = new Mismatched(a, a);
		noKey.getPublicKey = () => {
			throw new Error('no key');
		};
		const { client } = mockClient(null);
		expect(() => updateAddressAliases({ client, signer: noKey, add: [b] })).toThrow(
			/Can't read the public key of the current signer/,
		);
		expect(() => updateAddressAliases({ client, signer: ed, add: [noKey] })).toThrow(
			/Can't read the public key of the signer in `add`/,
		);
	});

	it('enforces the alias set limits', async () => {
		const seven = Array.from({ length: 7 }, () => Ed25519Keypair.generate().toSuiAddress());
		// Counted before removals.
		await expect(
			updateAddressAliases({
				client: mockClient([account, ...seven]).client,
				signer: ed,
				add: [a],
				remove: [seven[0]],
			}).prepare(),
		).rejects.toThrow(/more than 8/);
		// Exactly 8 is allowed.
		await expect(
			updateAddressAliases({
				client: mockClient([account, ...seven.slice(1)]).client,
				signer: ed,
				add: [a],
			}).prepare(),
		).resolves.toMatchObject({ steps: [{ step: 'add' }] });
		// Adds already in the set don't count.
		const full = Array.from({ length: 7 }, () => Ed25519Keypair.generate());
		await expect(
			updateAddressAliases({
				client: mockClient([account, ...full.map((k) => k.toSuiAddress())]).client,
				signer: ed,
				add: [full[0]],
			}).prepare(),
		).resolves.toMatchObject({ steps: [], alreadyAdded: [full[0].toSuiAddress()] });
	});

	it('matches both address forms of a zkLogin key', async () => {
		const legacy = toZkLoginPublicIdentifier(1n, 'https://accounts.google.com', {
			legacyAddress: true,
		});
		const current = toZkLoginPublicIdentifier(1n, 'https://accounts.google.com', {
			legacyAddress: false,
		});
		expect(legacy.toSuiAddress()).not.toBe(current.toSuiAddress());
		const { client } = mockClient(null);

		expect(() =>
			updateAddressAliases({
				client,
				signer: ed,
				add: [new KeyOnly(legacy), new KeyOnly(current)],
			}),
		).toThrow(/is in `add` more than once/);
		expect(() =>
			updateAddressAliases({
				client,
				signer: ed,
				add: [new KeyOnly(legacy)],
				remove: [current.toSuiAddress()],
			}),
		).toThrow(/both/);

		// The set holds one form; the current signer's key has the other.
		const zkSigner = new AccountSigner(new KeyOnly(legacy), { address: account });
		const enabled = mockClient([account, current.toSuiAddress()]).client;
		expect(
			(await updateAddressAliases({ client: enabled, signer: zkSigner, add: [a] }).prepare()).steps,
		).toMatchObject([{ step: 'add', aliases: [a.toSuiAddress()], signer: zkSigner }]);
		expect(() =>
			updateAddressAliases({ client: enabled, signer: zkSigner, remove: [current.toSuiAddress()] }),
		).toThrow(/needs a signer in `add`/);
		// A public key in `add` matches both forms too, including the other form's address.
		for (const add of [
			[legacy, current],
			[legacy, current.toSuiAddress()],
		]) {
			expect(() => updateAddressAliases({ client, signer: ed, add })).toThrow(
				/is in `add` more than once/,
			);
		}
		expect(
			await updateAddressAliases({ client: enabled, signer: ed, add: [legacy] }).prepare(),
		).toEqual({ steps: [], alreadyAdded: [current.toSuiAddress()], alreadyRemoved: [] });
		// An address in `add` matches only that exact form.
		expect(
			(
				await updateAddressAliases({
					client: enabled,
					signer: ed,
					add: [legacy.toSuiAddress()],
				}).prepare()
			).steps,
		).toMatchObject([{ step: 'add', aliases: [legacy.toSuiAddress()] }]);
		// Already added reports the form that is in the set.
		expect(
			await updateAddressAliases({
				client: enabled,
				signer: ed,
				add: [new KeyOnly(legacy)],
			}).prepare(),
		).toEqual({ steps: [], alreadyAdded: [current.toSuiAddress()], alreadyRemoved: [] });
	});

	it('refuses a remove signed with a different key than its signer reports', async () => {
		const other = Ed25519Keypair.generate().toSuiAddress();
		const { client, executeTransaction } = mockClient([account, other]);
		// Reports a's key and signs with b's.
		const switcher = new Mismatched(a, b);
		vi.spyOn(Transaction.prototype, 'build').mockResolvedValue(new Uint8Array([1, 2, 3]));
		const steps: string[] = [];
		await expect(async () => {
			for await (const { step } of updateAddressAliases({
				client,
				signer: ed,
				add: [switcher],
				remove: [other],
			}).run()) {
				steps.push(step);
			}
		}).rejects.toThrow(/first signer in `add` signed with the key for/);
		expect(steps).toEqual(['add']);
		expect(executeTransaction).toHaveBeenCalledTimes(1);
	});

	it('reports a step that executed when waiting for it fails', async () => {
		const { client } = mockClient([account]);
		(client.core as { waitForTransaction: unknown }).waitForTransaction = async () => {
			throw new Error('timed out');
		};
		vi.spyOn(Transaction.prototype, 'build').mockResolvedValue(new Uint8Array([1, 2, 3]));
		await expect(
			updateAddressAliases({ client, signer: ed, add: [a] })
				.run()
				.next(),
		).rejects.toThrow(/The add transaction digest succeeded, but waiting for it failed/);
	});

	it('rejects invalid inputs synchronously', () => {
		const { client } = mockClient(null);
		expect(() => updateAddressAliases({ client, signer: ed, add: [a, a] })).toThrow(
			/is in `add` more than once/,
		);
		expect(() => updateAddressAliases({ client, signer: ed, remove: [''] })).toThrow(
			/Invalid address in `remove`/,
		);
		expect(() => updateAddressAliases({ client, signer: ed, remove: ['0xnothex'] })).toThrow(
			/Invalid address in `remove`/,
		);
		expect(() =>
			updateAddressAliases({
				client,
				signer: ed,
				remove: [b.toSuiAddress(), b.toSuiAddress().toUpperCase().replace('0X', '0x')],
			}),
		).toThrow(/is in `remove` more than once/);
		expect(() => updateAddressAliases({ client, signer: ed })).toThrow(/at least one/);
		expect(() => updateAddressAliases({ client, signer: ed, add: [], remove: [] })).toThrow(
			/at least one/,
		);
		expect(() => updateAddressAliases({ client, signer: ed, add: [a] }).add()).toThrow(
			/Call prepare\(\)/,
		);
	});
});
