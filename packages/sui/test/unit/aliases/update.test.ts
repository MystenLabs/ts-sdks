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
	const verifySignature = vi.fn(async () => ({ valid: true }));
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
			verifySignature,
		},
	} as unknown as ClientWithCoreApi;
	return { client, verifySignature, executeTransaction };
}

function calls(tx: { getData(): { commands: unknown[] } }) {
	return tx.getData().commands.map((c) => {
		const { module, function: fn } = (c as { MoveCall: { module: string; function: string } })
			.MoveCall;
		return `${module}::${fn}`;
	});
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
	override signPersonalMessage(bytes: Uint8Array) {
		return this.signing.signPersonalMessage(bytes);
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

	it('enables, adds and removes, with the first new signer removing', async () => {
		const other = Ed25519Keypair.generate().toSuiAddress();
		const { client } = mockClient([account, other]);
		const update = updateAddressAliases({ client, signer: ed, add: [a, b], remove: [other] });
		expect((await update.prepare()).steps).toEqual([
			{ step: 'add', aliases: [a.toSuiAddress(), b.toSuiAddress()], signer: ed },
			{ step: 'remove', aliases: [other], signer: a },
		]);
		expect(calls(update.add())).toEqual(['address_alias::add', 'address_alias::add']);
		expect(calls(update.remove())).toEqual(['address_alias::remove']);
		expect(() => update.enable()).toThrow(/no enable step/);

		const fresh = updateAddressAliases({ client: mockClient(null).client, signer: ed, add: [a] });
		expect((await fresh.prepare()).steps.map(({ step }) => step)).toEqual(['enable', 'add']);
		expect(calls(fresh.enable())).toEqual(['address_alias::enable']);
	});

	it('checks each new key against its own address', async () => {
		const { client, verifySignature } = mockClient(null);
		await updateAddressAliases({ client, signer: ed, add: [b] }).prepare();
		expect(verifySignature).toHaveBeenCalledWith(
			expect.objectContaining({ address: b.toSuiAddress(), checkAddressAliases: false }),
		);
	});

	it('skips and reports what is already added or already removed', async () => {
		const { client, verifySignature } = mockClient([account, a.toSuiAddress()]);
		expect(
			await updateAddressAliases({
				client,
				signer: ed,
				add: [a, b],
				remove: [Ed25519Keypair.generate().toSuiAddress()],
			}).prepare(),
		).toEqual({
			steps: [{ step: 'add', aliases: [b.toSuiAddress()], signer: ed }],
			alreadyAdded: [a.toSuiAddress()],
			alreadyRemoved: [expect.any(String)],
		});
		// Only b signs a transaction, so only b proves its key.
		expect(verifySignature).toHaveBeenCalledTimes(1);
		expect(verifySignature).toHaveBeenCalledWith(
			expect.objectContaining({ address: b.toSuiAddress() }),
		);
	});

	it('does nothing when a migration that removed the current signer’s key runs again', async () => {
		// After enable, add a, remove account: the current signer's own key is no longer an alias.
		const signMessage = vi.spyOn(a, 'signPersonalMessage');
		const { client, verifySignature, executeTransaction } = mockClient([a.toSuiAddress()]);
		const update = updateAddressAliases({ client, signer: ed, add: [a], remove: [account] });
		expect(await update.prepare()).toEqual({
			steps: [],
			alreadyAdded: [a.toSuiAddress()],
			alreadyRemoved: [account],
		});
		expect(await update.run().next()).toEqual({ done: true, value: undefined });
		expect(signMessage).not.toHaveBeenCalled();
		expect(verifySignature).not.toHaveBeenCalled();
		expect(executeTransaction).not.toHaveBeenCalled();
	});

	it('resumes at remove when rerun after the add landed', async () => {
		const { client, verifySignature } = mockClient([account, a.toSuiAddress()]);
		const update = updateAddressAliases({ client, signer: ed, add: [a], remove: [account] });
		expect(await update.prepare()).toEqual({
			steps: [{ step: 'remove', aliases: [account], signer: a }],
			alreadyAdded: [a.toSuiAddress()],
			alreadyRemoved: [],
		});
		// a signs the removal, so it still proves its key first.
		expect(verifySignature).toHaveBeenCalledWith(
			expect.objectContaining({ address: a.toSuiAddress(), checkAddressAliases: false }),
		);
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
		expect((await update.prepare()).steps).toEqual([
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
		expect((await update.prepare()).steps).toEqual([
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
		expect((await update.prepare()).steps[1]).toEqual({
			step: 'add',
			aliases: [b.toSuiAddress()],
			signer: ed,
		});
	});

	it('rejects a signer that signs with a different key than it reports', async () => {
		const liar = new Mismatched(a, b);
		await expect(
			updateAddressAliases({ client: mockClient(null).client, signer: ed, add: [liar] }).prepare(),
		).rejects.toThrow(/signed with the key for .* but reported the key for/);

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
			/Can't read the public key of the signer to add/,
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
		).toEqual([{ step: 'add', aliases: [a.toSuiAddress()], signer: zkSigner }]);
		expect(() =>
			updateAddressAliases({ client: enabled, signer: zkSigner, remove: [current.toSuiAddress()] }),
		).toThrow(/needs a signer in `add`/);
	});

	it('refuses a remove signed with a different key than the proof message', async () => {
		const other = Ed25519Keypair.generate().toSuiAddress();
		const { client, executeTransaction } = mockClient([account, other]);
		// Signs the proof message with its reported key, then transactions with another key.
		const switcher = new Mismatched(a, b);
		switcher.signPersonalMessage = (bytes) => a.signPersonalMessage(bytes);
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
		expect(() =>
			updateAddressAliases({ client, signer: ed, add: [a], remove: [a.toSuiAddress()] }),
		).toThrow(/both/);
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
