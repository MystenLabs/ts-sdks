// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { ClientWithCoreApi } from '@mysten/sui/client';
import type { Networks } from '../utils/networks.js';
import type { StateStorage } from '../utils/storage.js';
import type { WalletInitializer } from '../wallets/index.js';

export type DAppKitCompatibleClient = ClientWithCoreApi;

export type SlushWalletConfig = {
	/**
	 * The name of your application, shown to the user when connecting to the wallet.
	 * @default The value of the `<meta name="application-name">` tag, or `document.title` if the meta tag is not populated.
	 */
	appName?: string;

	/**
	 * The host origin of the wallet.
	 * @default https://my.slush.app
	 */
	origin?: string;

	/**
	 * The URL to fetch the wallet metadata from.
	 * @default https://api.slush.app/api/wallet/metadata
	 */
	metadataApiUrl?: string;
};

export type PodsWalletConfig = {
	/**
	 * The name of your application, shown to the user in Pods when connecting and proposing.
	 * @default The value of the `<meta name="application-name">` tag, or `document.title` if the meta tag is not populated.
	 */
	appName?: string;

	/**
	 * The host origin of the Pods app.
	 * @default https://app.suipods.io
	 */
	origin?: string;

	/**
	 * A URL to fetch the wallet metadata from. Pods joins the wallet list only once this metadata
	 * says it is enabled, so Pods can be switched off in every app without a release; it can also
	 * rename Pods or change its icon. If it can't be read, Pods stays out of the list.
	 * @default `/wallet-metadata.json` on the Pods origin
	 */
	metadataApiUrl?: string;
};

export type CreateDAppKitOptions<
	TNetworks extends Networks,
	Client extends DAppKitCompatibleClient,
> = {
	/**
	 * Enables automatically connecting to the most recently used wallet account.
	 * @default `true`
	 */
	autoConnect?: boolean;

	/**
	 * The grace period, in milliseconds, to wait for a previously connected wallet to
	 * register during auto-connect before treating the saved session as unavailable. An
	 * in-progress restore is never interrupted by this.
	 * @default `5000`
	 */
	autoConnectTimeout?: number;

	/**
	 * A list of networks supported by the application.
	 */
	networks: TNetworks;

	/**
	 * Creates a new client instance for the given network.
	 *
	 * @param network - A supported network identifier as defined by the `networks` field.
	 * @returns A `DAppKitCompatibleClient` that’s pre-configured to interact with the specified network.
	 */
	createClient: (network: TNetworks[number]) => Client;

	/**
	 * The name of the network to use by default.
	 * @default The first network specified in `networks`.
	 */
	defaultNetwork?: TNetworks[number];

	/**
	 * Configuration options for the Slush web wallet. Set to `null` to disable the wallet entirely.
	 */
	slushWalletConfig?: SlushWalletConfig | null;

	/**
	 * Configuration options for Pods, the multisig web wallet. Accounts are pods (multisig accounts),
	 * which only support `signAndExecuteTransaction`: the transaction runs once enough of the pod's
	 * signers approve it, so the call can stay pending for a long time. Set to `null` to disable the
	 * wallet entirely.
	 */
	podsWalletConfig?: PodsWalletConfig | null;

	/**
	 * Enables a "burner" wallet when set to `true`. This setting is intended for development and testing only.
	 * @default `false`
	 */
	enableBurnerWallet?: boolean;

	/**
	 * Configures how the most recently connected to wallet account is stored. Set to `null` to disable persisting state entirely.
	 * @default `localStorage` if available
	 */
	storage?: StateStorage | null;

	/**
	 * The key to use to store the most recently connected wallet account.
	 * @default `mysten-dapp-kit:selected-wallet-and-address`
	 */
	storageKey?: string;

	/**
	 * A list of wallet initializers used for registering additional wallet standard wallets.
	 */
	walletInitializers?: WalletInitializer[];
};
