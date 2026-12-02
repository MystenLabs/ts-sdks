// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { registerPodsWallet } from '@mysten/pods-wallet';
import type { PodsWalletConfig } from '../core/types.js';
import type { WalletInitializer } from './index.js';

export function podsWalletInitializer(config?: PodsWalletConfig): WalletInitializer {
	return {
		id: 'pods-wallet-initializer',
		initialize() {
			const appName = config?.appName || getDefaultAppName();
			const { unregister } = registerPodsWallet(appName, {
				origin: config?.origin,
				apiUrl: config?.apiUrl,
			});
			return { unregister };
		},
	};
}

function getDefaultAppName() {
	const appNameElement = document.querySelector<HTMLMetaElement>(`meta[name="application-name"]`);
	return appNameElement?.content || document.title;
}
