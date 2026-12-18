// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { getWallets } from '@mysten/wallet-standard';
import { PODS_WALLET_NAME } from '@mysten/pods-wallet';
import {
	GRPC_URLS,
	TEST_DEFAULT_NETWORK,
	TEST_NETWORKS,
	TestWalletInitializeResult,
} from '../../test-utils.js';
import { createMockWallets } from '../../mocks/mock-wallet.js';
import { createDAppKit } from '../../../src/index.js';
import type { PodsWalletConfig } from '../../../src/core/types.js';

const MOCK_WALLET_NAME = 'Mock Wallet';

// Pods joins the list once its metadata says it is enabled.
beforeEach(() => {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () =>
			Response.json({ id: 'io.suipods.web', walletName: 'Pods', icon: 'data:,', enabled: true }),
		),
	);
});
afterEach(() => vi.unstubAllGlobals());

/**
 * The wallet names a new dApp Kit lists. A mock wallet registers alongside the defaults: once it
 * shows, this kit's wallets are all registered, since dApp Kit registers them asynchronously.
 */
async function listedWallets(
	podsWalletConfig?: PodsWalletConfig | null,
	waitFor: string = MOCK_WALLET_NAME,
) {
	const dAppKit = createDAppKit({
		networks: TEST_NETWORKS,
		defaultNetwork: TEST_DEFAULT_NETWORK,
		createClient(network) {
			return new SuiGrpcClient({ network, baseUrl: GRPC_URLS[network] });
		},
		walletInitializers: [
			{
				id: 'Test Wallets',
				initialize(): TestWalletInitializeResult {
					const wallets = createMockWallets({ name: MOCK_WALLET_NAME });
					return { unregister: getWallets().register(...wallets) };
				},
			},
		],
		slushWalletConfig: null,
		podsWalletConfig,
	});
	const names = () => dAppKit.stores.$wallets.get().map((wallet) => wallet.name);
	await vi.waitFor(() => expect(names()).toContain(waitFor));
	return names();
}

describe('[Integration] default wallets', () => {
	test('Pods is listed by default', async () => {
		expect(await listedWallets(undefined, PODS_WALLET_NAME)).toContain(PODS_WALLET_NAME);
	});

	test('Pods is left out when the app sets `podsWalletConfig: null`', async () => {
		expect(await listedWallets(null)).not.toContain(PODS_WALLET_NAME);
		// Pods would have asked for its metadata as soon as the kit was created.
		expect(fetch).not.toHaveBeenCalled();
	});
});
