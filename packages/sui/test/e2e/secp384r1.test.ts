// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { beforeAll, describe, expect, it } from 'vitest';

import { Ed25519Keypair } from '../../src/keypairs/ed25519/index.js';
import { Secp384r1Keypair } from '../../src/keypairs/secp384r1/index.js';
import { MultiSigPublicKey, MultiSigSigner } from '../../src/multisig/index.js';
import { Transaction } from '../../src/transactions/index.js';
import {
	isValidPersonalMessageSignature,
	verifyTransactionSignature,
} from '../../src/verify/index.js';
import { createTestWithAllClients, DEFAULT_RECIPIENT, setup, TestToolbox } from './utils/setup.js';

describe('Secp384r1', () => {
	let toolbox: TestToolbox;
	const testWithAllClients = createTestWithAllClients(() => toolbox);
	const message = new TextEncoder().encode('Sign in to the test wallet');

	beforeAll(async () => {
		toolbox = await setup();
	});

	function multisigSigner(ed25519: Ed25519Keypair, secp384r1: Secp384r1Keypair) {
		const committee = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: ed25519.getPublicKey(), weight: 1 },
				{ publicKey: secp384r1.getPublicKey(), weight: 1 },
			],
		});
		return new MultiSigSigner(committee, [ed25519, secp384r1]);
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

	it('verifies and executes a transfer from a Secp384r1 account', async () => {
		const key = Secp384r1Keypair.generate();
		const address = key.toSuiAddress();
		await fund(address);
		const bytes = await buildTransfer(address);
		const wrong = await Secp384r1Keypair.generate().signTransaction(bytes);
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

	it('requires both members to spend from a multisig with a Secp384r1 member', async () => {
		const ed = Ed25519Keypair.generate();
		const p384 = Secp384r1Keypair.generate();
		const multisig = multisigSigner(ed, p384);
		await fund(multisig.toSuiAddress());
		const bytes = await buildTransfer(multisig.toSuiAddress());

		for (const member of [ed, p384]) {
			const partial = await member.signTransaction(bytes);
			const signature = multisig.getPublicKey().combinePartialSignatures([partial.signature]);
			await expect(submit(bytes, signature)).rejects.toThrow(/insufficient weight/i);
		}
		await execute(bytes, (await multisig.signTransaction(bytes)).signature);
	});

	testWithAllClients('verifies standalone and multisig personal messages', async (client) => {
		const p384 = Secp384r1Keypair.generate();
		for (const signer of [p384, multisigSigner(Ed25519Keypair.generate(), p384)]) {
			const options = { client, address: signer.toSuiAddress() };
			const { signature } = await signer.signPersonalMessage(message);
			expect(await isValidPersonalMessageSignature(message, signature, options)).toBe(true);
			expect(await isValidPersonalMessageSignature('different message', signature, options)).toBe(
				false,
			);
		}
	});
});
