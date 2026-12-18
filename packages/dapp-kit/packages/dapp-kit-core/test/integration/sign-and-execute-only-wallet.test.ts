// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, test, vi } from 'vitest';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import {
	getWallets,
	SuiSignAndExecuteTransaction,
	SuiSignTransaction,
	SuiSignTransactionBlock,
} from '@mysten/wallet-standard';

import { createDAppKit } from '../../src/index.js';
import { FeatureNotSupportedError } from '../../src/utils/errors.js';
import { createInMemoryStorage } from '../../src/utils/storage.js';
import { createMockAccount } from '../mocks/mock-account.js';
import { createMockWallets } from '../mocks/mock-wallet.js';
import { GRPC_URLS, TEST_DEFAULT_NETWORK, TEST_NETWORKS } from '../test-utils.js';

describe('[Integration] Wallet that can only sign and execute', () => {
	const cleanups: (() => void)[] = [];
	const signAndExecuteTransaction = vi.fn();

	afterEach(() => {
		while (cleanups.length) cleanups.pop()!();
		signAndExecuteTransaction.mockReset();
	});

	function setup() {
		const dAppKit = createDAppKit({
			networks: TEST_NETWORKS,
			defaultNetwork: TEST_DEFAULT_NETWORK,
			createClient(network) {
				return new SuiGrpcClient({ network, baseUrl: GRPC_URLS[network] });
			},
			storage: createInMemoryStorage(),
			walletInitializers: [
				{
					id: 'Test Wallets',
					initialize() {
						const wallets = createMockWallets({
							name: 'Multisig Wallet',
							accounts: [createMockAccount({ features: [SuiSignAndExecuteTransaction] })],
							skippedFeatures: [SuiSignTransaction, SuiSignTransactionBlock],
							addedFeatures: {
								[SuiSignAndExecuteTransaction]: { version: '2.0.0', signAndExecuteTransaction },
							},
						});
						const unregister = getWallets().register(...wallets);
						cleanups.push(unregister);
						return { unregister };
					},
				},
			],
			slushWalletConfig: null,
			podsWalletConfig: null,
		});
		const uiWallet = dAppKit.stores.$wallets.get().find((w) => w.name === 'Multisig Wallet');
		return { dAppKit, uiWallet };
	}

	test('Is listed and can sign and execute', async () => {
		const { dAppKit, uiWallet } = setup();
		expect(uiWallet).toBeDefined();
		await dAppKit.connectWallet({ wallet: uiWallet! });

		signAndExecuteTransaction.mockRejectedValue(new Error('STOP'));
		await expect(dAppKit.signAndExecuteTransaction({ transaction: 'TX_BYTES' })).rejects.toThrow(
			'STOP',
		);
		expect(signAndExecuteTransaction).toHaveBeenCalledTimes(1);
	});

	test('signTransaction fails with FeatureNotSupportedError', async () => {
		const { dAppKit, uiWallet } = setup();
		await dAppKit.connectWallet({ wallet: uiWallet! });

		await expect(dAppKit.signTransaction({ transaction: 'TX_BYTES' })).rejects.toBeInstanceOf(
			FeatureNotSupportedError,
		);
	});

	test('signPersonalMessage fails with FeatureNotSupportedError', async () => {
		const { dAppKit, uiWallet } = setup();
		await dAppKit.connectWallet({ wallet: uiWallet! });

		await expect(
			dAppKit.signPersonalMessage({ message: new Uint8Array([1, 2, 3]) }),
		).rejects.toBeInstanceOf(FeatureNotSupportedError);
	});
});
