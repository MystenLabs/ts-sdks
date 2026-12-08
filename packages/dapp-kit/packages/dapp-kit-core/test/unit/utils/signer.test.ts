// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test } from 'vitest';
import { getWallets } from '@mysten/wallet-standard';
import type { ReadonlyWalletAccount } from '@mysten/wallet-standard';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { MLDSA65Keypair } from '@mysten/sui/keypairs/mldsa65';
import { MultiSigPublicKey, MultiSigSigner } from '@mysten/sui/multisig';
import { toZkLoginPublicIdentifier } from '@mysten/sui/zklogin';

import { createDAppKit, CurrentAccountSigner } from '../../../src/index.js';
import { createInMemoryStorage } from '../../../src/utils/storage.js';
import { createMockAccount } from '../../mocks/mock-account.js';
import { createMockWallets } from '../../mocks/mock-wallet.js';
import { GRPC_URLS, TEST_DEFAULT_NETWORK, TEST_NETWORKS } from '../../test-utils.js';

describe('CurrentAccountSigner', () => {
	const cleanups: (() => void)[] = [];

	afterEach(() => {
		while (cleanups.length) cleanups.pop()!();
	});

	async function connect(account: ReadonlyWalletAccount) {
		const dAppKit = createDAppKit({
			networks: TEST_NETWORKS,
			defaultNetwork: TEST_DEFAULT_NETWORK,
			createClient(network) {
				return new SuiGrpcClient({ network, baseUrl: GRPC_URLS[network] });
			},
			storage: createInMemoryStorage(),
			storageKey: 'test-storage-key',
			walletInitializers: [
				{
					id: 'Test Wallets',
					initialize() {
						const wallets = createMockWallets({ name: 'Mock Wallet', accounts: [account] });
						const unregister = getWallets().register(...wallets);
						cleanups.push(unregister);
						return { unregister };
					},
				},
			],
			slushWalletConfig: null,
		});
		await dAppKit.connectWallet({ wallet: dAppKit.stores.$wallets.get()[0] });
		return new CurrentAccountSigner(dAppKit);
	}

	test('uses the key the wallet reports when it derives the account address', async () => {
		const keypair = new Ed25519Keypair();
		const signer = await connect(
			createMockAccount({
				address: keypair.toSuiAddress(),
				publicKey: keypair.getPublicKey().toSuiBytes(),
			}),
		);

		expect(signer.toSuiAddress()).toBe(keypair.toSuiAddress());
		expect(signer.getPublicKey().equals(keypair.getPublicKey())).toBe(true);
		expect(signer.getKeyScheme()).toBe('ED25519');
	});

	test('keeps the account address for an account that signs through an alias', async () => {
		// An Ed25519 account that signs with a hybrid Ed25519 + ML-DSA-65 multisig set as its alias.
		const original = new Ed25519Keypair();
		const alias = MultiSigPublicKey.fromPublicKeys({
			threshold: 2,
			publicKeys: [
				{ publicKey: original.getPublicKey(), weight: 1 },
				{ publicKey: new MLDSA65Keypair().getPublicKey(), weight: 1 },
			],
		});
		const signer = await connect(
			createMockAccount({
				address: original.toSuiAddress(),
				publicKey: alias.toSuiBytes(),
			}),
		);

		expect(signer.toSuiAddress()).toBe(original.toSuiAddress());
		expect(signer.getPublicKey().toSuiAddress()).toBe(alias.toSuiAddress());
		expect(signer.getKeyScheme()).toBe('MultiSig');
	});

	test('parses a zkLogin key as the legacy address when that is the account', async () => {
		const seed = BigInt(
			'380704556853533152350240698167704405529973457670972223618755249929828551006',
		);
		const legacy = toZkLoginPublicIdentifier(seed, 'https://accounts.google.com', {
			legacyAddress: true,
		});
		const signer = await connect(
			createMockAccount({
				address: legacy.toSuiAddress(),
				publicKey: legacy.toSuiBytes(),
			}),
		);

		expect(signer.toSuiAddress()).toBe(legacy.toSuiAddress());
		expect(signer.getPublicKey().toSuiAddress()).toBe(legacy.toSuiAddress());
	});

	test('can be a MultiSigSigner member for an account that signs through an alias', async () => {
		const member = new Ed25519Keypair();
		const other = new Ed25519Keypair();
		const multisig = MultiSigPublicKey.fromPublicKeys({
			threshold: 1,
			publicKeys: [
				{ publicKey: member.getPublicKey(), weight: 1 },
				{ publicKey: other.getPublicKey(), weight: 1 },
			],
		});
		const signer = await connect(
			createMockAccount({
				address: new Ed25519Keypair().toSuiAddress(),
				publicKey: member.getPublicKey().toSuiBytes(),
			}),
		);

		expect(() => new MultiSigSigner(multisig, [signer])).not.toThrow();
	});
});
