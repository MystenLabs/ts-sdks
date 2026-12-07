// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { beforeAll, describe, expect, it } from 'vitest';

import { AccountSigner } from '../../src/cryptography/index.js';
import { Ed25519Keypair } from '../../src/keypairs/ed25519/index.js';
import { MLDSA65Keypair } from '../../src/keypairs/mldsa65/index.js';
import { MultiSigPublicKey, MultiSigSigner } from '../../src/multisig/index.js';
import { Transaction } from '../../src/transactions/index.js';
import {
	isValidPersonalMessageSignature,
	isValidTransactionSignature,
	verifyTransactionSignature,
} from '../../src/verify/index.js';
import { createTestWithAllClients, DEFAULT_RECIPIENT, setup, TestToolbox } from './utils/setup.js';

describe('ML-DSA-65', () => {
	let toolbox: TestToolbox;
	const testWithAllClients = createTestWithAllClients(() => toolbox);
	const message = new TextEncoder().encode('Sign in to the test wallet');

	beforeAll(async () => {
		toolbox = await setup();
	});

	function hybridSigner(ed25519: Ed25519Keypair, mldsa65: MLDSA65Keypair) {
		const committee = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: ed25519.getPublicKey(), weight: 1 },
				{ publicKey: mldsa65.getPublicKey(), weight: 1 },
			],
		});
		return new MultiSigSigner(committee, [ed25519, mldsa65]);
	}

	async function fund(address: string) {
		const tx = new Transaction();
		tx.transferObjects([tx.splitCoins(tx.gas, [1_000_000_000n])], address);
		const result = await toolbox.signAndExecuteTransaction({
			transaction: tx,
			signer: toolbox.keypair,
		});
		expect(result.$kind).toBe('Transaction');
	}

	function buildTransfer(sender: string) {
		const tx = new Transaction();
		tx.setSender(sender);
		tx.transferObjects([tx.splitCoins(tx.gas, [1])], DEFAULT_RECIPIENT);
		return tx.build({ client: toolbox.grpcClient });
	}

	function submit(transaction: Uint8Array, signature: string) {
		return toolbox.grpcClient.core.executeTransaction({
			transaction,
			signatures: [signature],
			include: { effects: true },
		});
	}

	async function execute(bytes: Uint8Array, signature: string) {
		const result = await submit(bytes, signature);
		expect(result.Transaction?.effects.status.success).toBe(true);
		await toolbox.waitForTransaction({ result });
	}

	it('verifies and executes a transfer from an ML-DSA-65 account', async () => {
		const key = MLDSA65Keypair.generate();
		const address = key.toSuiAddress();
		await fund(address);
		const bytes = await buildTransfer(address);
		const wrong = await MLDSA65Keypair.generate().signTransaction(bytes);
		await expect(submit(bytes, wrong.signature)).rejects.toThrow(/required signature.*absent/i);

		const { signature } = await key.signTransaction(bytes);
		for (const options of [
			{ client: toolbox.grpcClient },
			{ client: toolbox.graphqlClient },
			{ offline: true as const },
		]) {
			const publicKey = await verifyTransactionSignature(bytes, signature, { ...options, address });
			expect(publicKey.toSuiAddress()).toBe(address);
		}
		await execute(bytes, signature);
	});

	it('requires both members to spend from the hybrid account', async () => {
		const ed = Ed25519Keypair.generate();
		const pq = MLDSA65Keypair.generate();
		const hybrid = hybridSigner(ed, pq);
		await fund(hybrid.toSuiAddress());
		const bytes = await buildTransfer(hybrid.toSuiAddress());

		for (const member of [ed, pq]) {
			const partial = await member.signTransaction(bytes);
			const signature = hybrid.getPublicKey().combinePartialSignatures([partial.signature]);
			await expect(submit(bytes, signature)).rejects.toThrow(/insufficient weight/i);
		}
		await execute(bytes, (await hybrid.signTransaction(bytes)).signature);
	});

	testWithAllClients('verifies standalone and hybrid personal messages', async (client) => {
		const pq = MLDSA65Keypair.generate();
		for (const signer of [pq, hybridSigner(Ed25519Keypair.generate(), pq)]) {
			const options = { client, address: signer.toSuiAddress() };
			const { signature } = await signer.signPersonalMessage(message);
			expect(await isValidPersonalMessageSignature(message, signature, options)).toBe(true);
			expect(await isValidPersonalMessageSignature('different message', signature, options)).toBe(
				false,
			);
		}
	});

	it('migrates an Ed25519 account and spends a pre-existing object with its hybrid alias', async () => {
		const ed = Ed25519Keypair.generate();
		const account = ed.toSuiAddress();
		const hybrid = hybridSigner(ed, MLDSA65Keypair.generate());
		const alias = hybrid.toSuiAddress();
		const client = toolbox.grpcClient;
		await fund(account);

		const create = new Transaction();
		create.transferObjects([create.moveCall({ target: '0x2::bag::new' })], account);
		const minted = await toolbox.signAndExecuteTransaction({ transaction: create, signer: ed });
		expect(minted.$kind).toBe('Transaction');
		const { objects } = await client.core.listOwnedObjects({
			owner: account,
			type: '0x2::bag::Bag',
		});
		expect(objects).toHaveLength(1);
		const objectId = objects[0].objectId;

		const oldProof = (await ed.signPersonalMessage(message)).signature;
		const hybridProof = (await hybrid.signPersonalMessage(message)).signature;
		const options = { client, address: account };
		expect(await isValidPersonalMessageSignature(message, oldProof, options)).toBe(true);
		expect(await isValidPersonalMessageSignature(message, hybridProof, options)).toBe(false);

		async function executeAliasChange(tx: Transaction, signer: Ed25519Keypair | MultiSigSigner) {
			tx.setSender(account);
			// The wallet must explicitly allow the address_alias Move calls.
			const bytes = await tx.build({ client, restrictedMoveCalls: [] });
			await execute(bytes, (await signer.signTransaction(bytes)).signature);
		}

		const enable = new Transaction();
		enable.moveCall({ target: '0x2::address_alias::enable', arguments: [enable.object('0xa')] });
		await executeAliasChange(enable, ed);
		const getAliases = async () =>
			(await client.core.getAddressAliases({ address: account })).addressAliases;
		const aliasSet = await getAliases();

		const add = new Transaction();
		add.moveCall({
			target: '0x2::address_alias::add',
			arguments: [add.object(aliasSet.objectId), add.pure.address(alias)],
		});
		await executeAliasChange(add, ed);
		expect([...(await getAliases()).aliases].sort()).toEqual([account, alias].sort());
		expect(await isValidPersonalMessageSignature(message, oldProof, options)).toBe(true);
		expect(await isValidPersonalMessageSignature(message, hybridProof, options)).toBe(true);

		const remove = new Transaction();
		remove.moveCall({
			target: '0x2::address_alias::remove',
			arguments: [remove.object(aliasSet.objectId), remove.pure.address(account)],
		});
		await executeAliasChange(remove, hybrid);
		expect((await getAliases()).aliases).toEqual([alias]);

		const transfer = new Transaction();
		transfer.setSender(account);
		transfer.transferObjects([transfer.object(objectId)], DEFAULT_RECIPIENT);
		const bytes = await transfer.build({ client });
		const old = await ed.signTransaction(bytes);
		const authorized = await hybrid.signTransaction(bytes);
		for (const transport of [client, toolbox.graphqlClient]) {
			const check = { client: transport, address: account };
			expect(await isValidPersonalMessageSignature(message, oldProof, check)).toBe(false);
			expect(await isValidPersonalMessageSignature(message, hybridProof, check)).toBe(true);
			expect(await isValidTransactionSignature(bytes, old.signature, check)).toBe(false);
			const signer = await verifyTransactionSignature(bytes, authorized.signature, check);
			expect(signer.toSuiAddress()).toBe(alias);
			expect(
				await isValidTransactionSignature(bytes, authorized.signature, {
					...check,
					checkAddressAliases: false,
				}),
			).toBe(false);
		}
		await expect(submit(bytes, old.signature)).rejects.toThrow(/required signature.*absent/i);
		await execute(bytes, authorized.signature);
		const { object } = await client.core.getObject({ objectId });
		expect(object.owner.AddressOwner).toBe(DEFAULT_RECIPIENT);

		// Wrapped in an AccountSigner, the alias sends from the account without setting a sender.
		const accountSigner = new AccountSigner(hybrid, { address: account });
		const pay = new Transaction();
		pay.transferObjects([pay.splitCoins(pay.gas, [1])], DEFAULT_RECIPIENT);
		const paid = await accountSigner.signAndExecuteTransaction({ transaction: pay, client });
		expect(paid.Transaction?.effects.status.success).toBe(true);
		expect(paid.Transaction?.transaction.sender).toBe(account);
	});
});
