// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { createDAppKit } from '@mysten/dapp-kit-react';
import { SuiGrpcClient } from '@mysten/sui/grpc';

const GRPC_URLS = {
	mainnet: 'https://fullnode.mainnet.sui.io:443',
	testnet: 'https://fullnode.testnet.sui.io:443',
};

// A dApp that lists both Slush and Pods, for trying Pods as a web wallet.
export const dAppKit = createDAppKit({
	networks: ['testnet', 'mainnet'],
	defaultNetwork: 'testnet',
	createClient(network) {
		return new SuiGrpcClient({ network, baseUrl: GRPC_URLS[network] });
	},
	slushWalletConfig: {
		origin: import.meta.env.VITE_SLUSH_ORIGIN || undefined,
	},
	podsWalletConfig: {
		origin: import.meta.env.VITE_PODS_ORIGIN || 'http://localhost:5173',
	},
});

// global type registration necessary for the hooks to work correctly
declare module '@mysten/dapp-kit-react' {
	interface Register {
		dAppKit: typeof dAppKit;
	}
}
