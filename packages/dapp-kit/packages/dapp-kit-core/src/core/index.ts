// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { ReadableAtom } from 'nanostores';
import { readonlyType } from 'nanostores';
import type { DAppKitStores } from './store.js';
import { createStores } from './store.js';
import { syncRegisteredWallets } from './initializers/registered-wallets.js';
import { autoConnectWallet } from './initializers/autoconnect-wallet.js';
import { createInMemoryStorage, DEFAULT_STORAGE_KEY, getDefaultStorage } from '../utils/storage.js';
import { manageWalletConnection } from './initializers/manage-connection.js';
import { createNetworkConfig } from '../utils/networks.js';
import type { Networks } from '../utils/networks.js';
import type { CreateDAppKitOptions, DAppKitCompatibleClient } from './types.js';
import { switchNetworkCreator } from './actions/switch-network.js';
import type { ConnectWalletArgs } from './actions/connect-wallet.js';
import { connectWalletCreator } from './actions/connect-wallet.js';
import { disconnectWalletCreator } from './actions/disconnect-wallet.js';
import type { SwitchAccountArgs } from './actions/switch-account.js';
import { switchAccountCreator } from './actions/switch-account.js';
import type { SignPersonalMessageArgs } from './actions/sign-personal-message.js';
import { signPersonalMessageCreator } from './actions/sign-personal-message.js';
import type {
	SignAndExecuteTransactionArgs,
	SignAndExecuteTransactionResult,
} from './actions/sign-and-execute-transaction.js';
import { signAndExecuteTransactionCreator } from './actions/sign-and-execute-transaction.js';
import type { SignTransactionArgs } from './actions/sign-transaction.js';
import { signTransactionCreator } from './actions/sign-transaction.js';
import { slushWebWalletInitializer } from '../wallets/slush-web.js';
import { podsWebWalletInitializer } from '../wallets/pods-web.js';
import { registerAdditionalWallets } from '../wallets/index.js';
import { unsafeBurnerWalletInitializer } from '../wallets/unsafe-burner.js';
import type { SignedPersonalMessage, SignedTransaction } from '@mysten/wallet-standard';
import type { UiWalletAccount } from '@wallet-standard/ui';

export type DAppKit<
	TNetworks extends Networks = [],
	Client extends DAppKitCompatibleClient = DAppKitCompatibleClient,
> = {
	networks: TNetworks;
	getClient: (network?: TNetworks[number]) => Client;
	signTransaction: (args: SignTransactionArgs<TNetworks>) => Promise<SignedTransaction>;
	signAndExecuteTransaction: (
		args: SignAndExecuteTransactionArgs<TNetworks>,
	) => Promise<SignAndExecuteTransactionResult>;
	signPersonalMessage: (args: SignPersonalMessageArgs<TNetworks>) => Promise<SignedPersonalMessage>;
	connectWallet: (args: ConnectWalletArgs) => Promise<{
		accounts: UiWalletAccount[];
	}>;
	disconnectWallet: () => Promise<void>;
	switchAccount: (args: SwitchAccountArgs) => void;
	switchNetwork: (network: TNetworks[number]) => void;
	stores: {
		$wallets: DAppKitStores['$compatibleWallets'];
		$connection: DAppKitStores['$connection'];
		$currentNetwork: ReadableAtom<TNetworks[number]>;
		$currentClient: ReadableAtom<Client>;
	};
};

export function createDAppKit<
	TNetworks extends Networks = Networks,
	Client extends DAppKitCompatibleClient = DAppKitCompatibleClient,
>({
	autoConnect = true,
	networks,
	createClient,
	defaultNetwork = networks[0],
	enableBurnerWallet = false,
	slushWalletConfig,
	podsWalletConfig,
	storage = getDefaultStorage(),
	storageKey = DEFAULT_STORAGE_KEY,
	walletInitializers = [],
	autoConnectTimeout = 5000,
}: CreateDAppKitOptions<TNetworks, Client>): DAppKit<TNetworks, Client> {
	const networkConfig = createNetworkConfig(networks, createClient);
	const stores = createStores<TNetworks, Client>({
		defaultNetwork,
		getClient: networkConfig.getClient,
	});

	function getClient<T extends TNetworks[number]>(network?: TNetworks[number] | T): Client {
		return network ? networkConfig.getClient(network) : stores.$currentClient.get();
	}

	storage ||= createInMemoryStorage();

	syncRegisteredWallets(stores);
	manageWalletConnection(stores);

	const walletsRegistered = registerAdditionalWallets(
		[
			...walletInitializers,
			...(enableBurnerWallet ? [unsafeBurnerWalletInitializer()] : []),
			...(slushWalletConfig !== null ? [slushWebWalletInitializer(slushWalletConfig)] : []),
			...(podsWalletConfig !== null ? [podsWebWalletInitializer(podsWalletConfig)] : []),
		],
		{ networks, getClient },
	);

	if (autoConnect) {
		autoConnectWallet({
			networks,
			stores,
			storageKey,
			storage,
			walletsRegistered,
			timeout: autoConnectTimeout,
		});
	}

	return {
		networks,
		getClient,
		signTransaction: signTransactionCreator(stores, networkConfig.getClient),
		signAndExecuteTransaction: signAndExecuteTransactionCreator(stores, networkConfig.getClient),
		signPersonalMessage: signPersonalMessageCreator(stores),
		connectWallet: connectWalletCreator(stores, networks, { storage, storageKey }),
		disconnectWallet: disconnectWalletCreator(stores, { storage, storageKey }),
		switchAccount: switchAccountCreator(stores, { storage, storageKey }),
		switchNetwork: switchNetworkCreator(stores),
		stores: {
			$wallets: stores.$compatibleWallets,
			$connection: stores.$connection,
			$currentNetwork: readonlyType(stores.$currentNetwork),
			$currentClient: stores.$currentClient,
		},
	};
}
