// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { PODS_WALLET_NAME } from '@mysten/pods-wallet';

import { createDAppKit } from '../../src/index.js';
import type { PodsWalletConfig } from '../../src/core/types.js';
import { createInMemoryStorage } from '../../src/utils/storage.js';
import { GRPC_URLS, TEST_DEFAULT_NETWORK, TEST_NETWORKS } from '../test-utils.js';

describe('[Integration] Default wallets', () => {
	beforeEach(() => {
		// The default app name is read from the document.
		vi.stubGlobal('document', { title: 'Test App', querySelector: () => null });
	});

	afterEach(async () => {
		// A later `createDAppKit` call unregisters the wallets of the previous one once its
		// registration settles.
		await new Promise((resolve) => setTimeout(resolve, 0));
		createTestDAppKit(null);
		vi.unstubAllGlobals();
	});

	function createTestDAppKit(podsWalletConfig?: PodsWalletConfig | null) {
		return createDAppKit({
			networks: TEST_NETWORKS,
			defaultNetwork: TEST_DEFAULT_NETWORK,
			createClient(network) {
				return new SuiGrpcClient({ network, baseUrl: GRPC_URLS[network] });
			},
			autoConnect: false,
			storage: createInMemoryStorage(),
			slushWalletConfig: null,
			...(podsWalletConfig === undefined ? {} : { podsWalletConfig }),
		});
	}

	function walletNames(dAppKit: ReturnType<typeof createTestDAppKit>) {
		return dAppKit.stores.$wallets.get().map((wallet) => wallet.name);
	}

	test('Sui Pods is registered and listed by default', () => {
		expect(walletNames(createTestDAppKit())).toContain(PODS_WALLET_NAME);
	});

	test('Sui Pods is registered when configured', () => {
		expect(walletNames(createTestDAppKit({ appName: 'Custom App' }))).toContain(PODS_WALLET_NAME);
	});

	test('Sui Pods is not registered when its config is null', async () => {
		// Starts from a kit that registered Sui Pods, so this also covers unregistering it.
		createTestDAppKit();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(walletNames(createTestDAppKit(null))).not.toContain(PODS_WALLET_NAME);
	});
});
