// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { registerPodsWallet } from '@mysten/pods-wallet';
import type { PodsWalletConfig } from '../core/types.js';
import type { WalletInitializer } from './index.js';
import { getDefaultAppName } from './app-name.js';

export function podsWebWalletInitializer(config?: PodsWalletConfig): WalletInitializer {
	return {
		id: 'pods-web-wallet-initializer',
		async initialize() {
			const appName = config?.appName || getDefaultAppName();
			const result = registerPodsWallet(appName, {
				origin: config?.origin,
				metadataApiUrl: config?.metadataApiUrl,
			});

			if (!result) throw new Error('Registration un-successful.');
			// Not awaiting `result.registered`: Pods joins the list once its metadata arrives, and
			// auto-connect picks it up then, so a slow metadata file never holds up other wallets.
			return { unregister: result.unregister };
		},
	};
}
