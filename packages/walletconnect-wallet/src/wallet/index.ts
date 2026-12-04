// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64, toBase64 } from '@mysten/sui/utils';
import type {
	IdentifierArray,
	StandardConnectFeature,
	StandardConnectMethod,
	StandardDisconnectFeature,
	StandardDisconnectMethod,
	StandardEventsFeature,
	StandardEventsListeners,
	StandardEventsOnMethod,
	SuiSignAndExecuteTransactionFeature,
	SuiSignAndExecuteTransactionMethod,
	SuiSignPersonalMessageFeature,
	SuiSignPersonalMessageMethod,
	SuiSignTransactionFeature,
	SuiSignTransactionInput,
	SuiSignTransactionMethod,
	Wallet,
	WalletIcon,
} from '@mysten/wallet-standard';
import {
	getWallets,
	ReadonlyWalletAccount,
	StandardConnect,
	StandardDisconnect,
	StandardEvents,
	SUI_CHAINS,
	SuiSignAndExecuteTransaction,
	SuiSignPersonalMessage,
	SuiSignTransaction,
	WALLET_STANDARD_ERROR__USER__REQUEST_REJECTED,
	WalletStandardError,
} from '@mysten/wallet-standard';
import { mitt, type Emitter } from '@mysten/utils';
import type { InferOutput } from 'valibot';
import { boolean, object, string } from 'valibot';
import type { CustomCaipNetwork } from '@reown/appkit-universal-connector';
import { UniversalConnector } from '@reown/appkit-universal-connector';
import { createAppKit, type AppKit } from '@reown/appkit/core';
import { UniversalProvider } from '@walletconnect/universal-provider';
import type { ClientWithCoreApi } from '@mysten/sui/client';
import { Transaction } from '@mysten/sui/transactions';

// -- Types --
type WalletEventsMap = {
	[E in keyof StandardEventsListeners]: Parameters<StandardEventsListeners[E]>[0];
};

type SupportedNetwork = 'mainnet' | 'testnet' | 'devnet' | 'localnet';

export type GetClient = (network: SupportedNetwork) => ClientWithCoreApi;
type SerializableTransaction = {
	toJSON: (options: {
		client: ClientWithCoreApi;
		restrictedMoveCalls?: readonly string[];
	}) => Promise<string>;
	setSenderIfNotSet?: (sender: string) => void;
};
/** Metadata describing the dApp, shown to the user by the wallet when pairing. */
export type DAppMetadata = Parameters<typeof UniversalConnector.init>[0]['metadata'];
type WalletMetadata = InferOutput<typeof WalletMetadataSchema>;

// -- Constants --
const icon =
	'data:image/svg+xml;base64,PHN2ZyBmaWxsPSJub25lIiBoZWlnaHQ9IjQwMCIgdmlld0JveD0iMCAwIDQwMCA0MDAiIHdpZHRoPSI0MDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiPjxjbGlwUGF0aCBpZD0iYSI+PHBhdGggZD0ibTAgMGg0MDB2NDAwaC00MDB6Ii8+PC9jbGlwUGF0aD48ZyBjbGlwLXBhdGg9InVybCgjYSkiPjxjaXJjbGUgY3g9IjIwMCIgY3k9IjIwMCIgZmlsbD0iIzE0MTQxNCIgcj0iMTk5LjUiIHN0cm9rZT0iIzNiNDA0MCIvPjxwYXRoIGQ9Im0xMjIuNTE5IDE0OC45NjVjNDIuNzkxLTQxLjcyOSAxMTIuMTcxLTQxLjcyOSAxNTQuOTYyIDBsNS4xNSA1LjAyMmMyLjE0IDIuMDg2IDIuMTQgNS40NjkgMCA3LjU1NWwtMTcuNjE3IDE3LjE4Yy0xLjA3IDEuMDQzLTIuODA0IDEuMDQzLTMuODc0IDBsLTcuMDg3LTYuOTExYy0yOS44NTMtMjkuMTExLTc4LjI1My0yOS4xMTEtMTA4LjEwNiAwbC03LjU5IDcuNDAxYy0xLjA3IDEuMDQzLTIuODA0IDEuMDQzLTMuODc0IDBsLTE3LjYxNy0xNy4xOGMtMi4xNC0yLjA4Ni0yLjE0LTUuNDY5IDAtNy41NTV6bTE5MS4zOTcgMzUuNTI5IDE1LjY3OSAxNS4yOWMyLjE0IDIuMDg2IDIuMTQgNS40NjkgMCA3LjU1NWwtNzAuNyA2OC45NDRjLTIuMTM5IDIuMDg3LTUuNjA4IDIuMDg3LTcuNzQ4IDBsLTUwLjE3OC00OC45MzFjLS41MzUtLjUyMi0xLjQwMi0uNTIyLTEuOTM3IDBsLTUwLjE3OCA0OC45MzFjLTIuMTM5IDIuMDg3LTUuNjA4IDIuMDg3LTcuNzQ4IDBsLTcwLjcwMTUtNjguOTQ1Yy0yLjEzOTYtMi4wODYtMi4xMzk2LTUuNDY5IDAtNy41NTVsMTUuNjc5NS0xNS4yOWMyLjEzOTYtMi4wODcgNS42MDg1LTIuMDg3IDcuNzQ4MSAwbDUwLjE3ODkgNDguOTMyYy41MzUuNTIyIDEuNDAyLjUyMiAxLjkzNyAwbDUwLjE3Ny00OC45MzJjMi4xMzktMi4wODcgNS42MDgtMi4wODcgNy43NDggMGw1MC4xNzkgNDguOTMyYy41MzUuNTIyIDEuNDAyLjUyMiAxLjkzNyAwbDUwLjE3OS00OC45MzFjMi4xMzktMi4wODcgNS42MDgtMi4wODcgNy43NDggMHoiIGZpbGw9IiNmZmYiLz48L2c+PC9zdmc+';
export const WALLETCONNECT_WALLET_NAME = 'WalletConnect' as const;
const walletAccountFeatures = [
	'sui:signTransaction',
	'sui:signAndExecuteTransaction',
	'sui:signPersonalMessage',
] as const;

const SUICaipNetworks: CustomCaipNetwork<'sui'>[] = SUI_CHAINS.map((chain) => {
	const [_, chainId] = chain.split(':');
	return {
		id: chainId,
		chainNamespace: 'sui',
		caipNetworkId: chain,
		name: `Sui ${chainId}`,
		nativeCurrency: { name: 'SUI', symbol: 'SUI', decimals: 9 },
		rpcUrls: { default: { http: [`https://sui-${chainId}.gateway.tatum.io`] } },
	};
});

const SUI_METHODS = [
	'sui_signTransaction',
	'sui_signPersonalMessage',
	'sui_signAndExecuteTransaction',
	'sui_getAccounts',
] as const;
const SUI_EVENTS = ['chainChanged', 'accountsChanged'] as const;

const WalletMetadataSchema = object({
	id: string('Wallet ID is required'),
	walletName: string('Wallet name is required'),
	icon: string('Icon must be a valid wallet icon format'),
	enabled: boolean('Enabled is required'),
});

type SessionAccount = { address: string; pubkey?: string };
type Session = NonNullable<NonNullable<UniversalConnector['provider']>['session']>;

const toStandardAccounts = (accounts: SessionAccount[], chains: IdentifierArray) => {
	return accounts.map((account) => {
		return new ReadonlyWalletAccount({
			address: account.address,
			chains,
			features: walletAccountFeatures,
			publicKey: account.pubkey ? fromBase64(account.pubkey) : new Uint8Array(),
		});
	});
};

// Wallets that don't implement `sui_getAccounts` (e.g. Binance Wallet) still list the approved
// accounts in the session as CAIP-10 ids (`sui:mainnet:0x...`). These carry no public key.
const accountsFromNamespace = (session: Session | undefined): SessionAccount[] => {
	const addresses = new Set(
		(session?.namespaces?.sui?.accounts ?? []).map((account) => account.split(':')[2]),
	);
	return [...addresses].filter(Boolean).map((address) => ({ address }));
};

// -- Wallet --
export class WalletConnectWallet implements Wallet {
	#id: string;
	#events: Emitter<WalletEventsMap>;
	#accounts: ReadonlyWalletAccount[];
	#walletName: string;
	#icon: WalletIcon;
	#connector?: UniversalConnector;
	#appKit?: AppKit;
	#initialization: Promise<void>;
	#projectId: string;
	#getClient: GetClient;
	#dAppMetadata?: DAppMetadata;
	#modalHost?: HTMLDialogElement;

	get name() {
		return this.#walletName;
	}

	get id() {
		return this.#id;
	}

	get icon() {
		return this.#icon;
	}

	get version() {
		return '1.0.0' as const;
	}

	get chains() {
		return SUI_CHAINS;
	}

	get accounts() {
		return this.#accounts;
	}

	get features(): StandardConnectFeature &
		StandardDisconnectFeature &
		StandardEventsFeature &
		SuiSignTransactionFeature &
		SuiSignPersonalMessageFeature &
		SuiSignAndExecuteTransactionFeature {
		return {
			[StandardConnect]: {
				version: '1.0.0',
				connect: this.#connect,
			},
			[StandardDisconnect]: {
				version: '1.0.0',
				disconnect: this.#disconnect,
			},
			[StandardEvents]: {
				version: '1.0.0',
				on: this.#on,
			},
			[SuiSignTransaction]: {
				version: '2.0.0',
				signTransaction: this.#signTransaction,
			},
			[SuiSignPersonalMessage]: {
				version: '1.1.0',
				signPersonalMessage: this.#signPersonalMessage,
			},
			[SuiSignAndExecuteTransaction]: {
				version: '2.0.0',
				signAndExecuteTransaction: this.#signAndExecuteTransaction,
			},
		};
	}

	constructor({
		metadata,
		projectId,
		getClient,
		dAppMetadata,
	}: {
		metadata: WalletMetadata;
		projectId: string;
		getClient: GetClient;
		dAppMetadata?: DAppMetadata;
	}) {
		this.#id = metadata.id;
		this.#accounts = [];
		this.#events = mitt();
		this.#walletName = metadata.walletName;
		this.#icon = icon;
		this.#projectId = projectId;
		this.#getClient = getClient;
		this.#dAppMetadata = dAppMetadata;
		this.#initialization = this.init();
	}

	init() {
		this.#initialization = this.#initialize();
		// Initialization failures are surfaced to callers that await
		// `#initialization` (e.g. `connect`); this catch only prevents an
		// unhandled rejection when the wallet is never used.
		this.#initialization.catch(() => {});
		return this.#initialization;
	}

	async #initialize() {
		// What `UniversalConnector.init` does, but keeping the AppKit instance, which the connector
		// keeps private: `#connectWithModal` drives AppKit's modal itself.
		const metadata = this.#dAppMetadata ?? {
			name: this.#walletName,
			description: 'WalletConnect',
			url: 'https://walletconnect.org',
			icons: [this.#icon],
		};
		const provider = await UniversalProvider.init({ projectId: this.#projectId, metadata });
		const appKit = createAppKit({
			projectId: this.#projectId,
			metadata,
			// AppKit's type wants a non-empty tuple; `SUI_CHAINS` is never empty.
			networks: SUICaipNetworks as Parameters<typeof createAppKit>[0]['networks'],
			universalProvider: provider,
			manualWCControl: true,
			// We place AppKit's `<w3m-modal>` ourselves, in `#getModalHost`.
			disableAppend: true,
			themeVariables: {
				'--w3m-z-index': 2147483647,
			},
		});
		this.#appKit = appKit;
		this.#connector = new UniversalConnector({
			appKit,
			provider,
			config: {
				projectId: this.#projectId,
				metadata,
				networks: [
					{
						namespace: 'sui',
						methods: [...SUI_METHODS],
						events: [...SUI_EVENTS],
						chains: SUICaipNetworks,
					},
				],
			},
		});
		this.#accounts = await this.#getPreviouslyAuthorizedAccounts();
	}

	#clientForChain(chain: string) {
		const [, network] = chain.split(':');
		return this.#getClient(network as SupportedNetwork);
	}

	// The WalletConnect Sui RPC spec expects `transaction` as base64-encoded BCS bytes, not the
	// SDK's JSON format: https://docs.reown.com/advanced/multichain/rpc-reference/sui-rpc
	async #buildTransactionBytes(
		transaction: SuiSignTransactionInput['transaction'],
		address: string,
		client: ClientWithCoreApi,
	) {
		// The Wallet Standard type omits toJSON's options, but a plain `Transaction` needs the
		// client and a sender to resolve intents such as `coinWithBalance` while serializing.
		// dApp Kit's wrapper already handles both. Duck-typed rather than `instanceof Transaction`
		// so it still works when the dApp bundles its own copy of `@mysten/sui`.
		const serializable = transaction as SerializableTransaction;
		serializable.setSenderIfNotSet?.(address);
		// The bytes go to the remote wallet, which decides what it signs.
		const json = await serializable.toJSON({ client, restrictedMoveCalls: [] });
		const tx = Transaction.from(json);
		tx.setSenderIfNotSet(address);
		return tx.build({ client, restrictedMoveCalls: [] });
	}

	#signTransaction: SuiSignTransactionMethod = async ({ transaction, account, chain }) => {
		const client = this.#clientForChain(chain);
		const bytes = await this.#buildTransactionBytes(transaction, account.address, client);

		const response = (await this.#connector?.request(
			{
				method: 'sui_signTransaction',
				params: {
					transaction: toBase64(bytes),
					address: account.address,
				},
			},
			chain,
		)) as { transactionBytes: string; signature: string };

		return {
			bytes: response.transactionBytes,
			signature: response.signature,
		};
	};

	#signAndExecuteTransaction: SuiSignAndExecuteTransactionMethod = async ({
		transaction,
		account,
		chain,
	}) => {
		const client = this.#clientForChain(chain);
		const bytes = await this.#buildTransactionBytes(transaction, account.address, client);
		const response = (await this.#connector?.request(
			{
				method: 'sui_signAndExecuteTransaction',
				params: {
					transaction: toBase64(bytes),
					address: account.address,
				},
			},
			chain,
		)) as { digest: string };

		const tx = await client.core.waitForTransaction({
			digest: response.digest,
			include: { effects: true },
		});

		const result = tx.Transaction ?? tx.FailedTransaction;

		return {
			digest: response.digest,
			signature: result.signatures[0] ?? '',
			bytes: toBase64(bytes),
			effects: result.effects?.bcs ? toBase64(result.effects.bcs) : '',
		};
	};

	#signPersonalMessage: SuiSignPersonalMessageMethod = async ({ message, account, chain }) => {
		const messageString = new TextDecoder().decode(message);
		const response = (await this.#connector?.request(
			{
				method: 'sui_signPersonalMessage',
				params: {
					message: messageString,
					address: account.address,
				},
			},
			chain ?? 'sui:mainnet',
		)) as { signature: string };

		return {
			signature: response.signature,
			bytes: toBase64(message),
		};
	};

	#on: StandardEventsOnMethod = (event, listener) => {
		this.#events.on(event, listener);
		return () => this.#events.off(event, listener);
	};

	#setAccounts(accounts: ReadonlyWalletAccount[]) {
		this.#accounts = accounts;
		this.#events.emit('change', { accounts: this.accounts });
	}

	#getAccounts = async () => {
		const session = this.#connector?.provider?.session;
		let accounts: SessionAccount[] | undefined = JSON.parse(
			session?.sessionProperties?.['sui_getAccounts'] ?? '[]',
		);

		// Only call `sui_getAccounts` if the wallet approved it: requesting a method outside the
		// session throws, and some wallets (e.g. Binance Wallet) don't implement it.
		if (!accounts?.length && session?.namespaces?.sui?.methods?.includes('sui_getAccounts')) {
			accounts = (await this.#connector?.request({ method: 'sui_getAccounts' }, 'sui:mainnet')) as
				SessionAccount[] | undefined;
		}

		if (!accounts?.length) {
			accounts = accountsFromNamespace(session);
		}

		return toStandardAccounts(accounts, this.chains);
	};

	#connect: StandardConnectMethod = async (input) => {
		// The wallet is registered (and can be asked to reconnect) before the
		// connector has finished initializing, so wait for initialization to
		// complete before touching the connector.
		await this.#initialization;

		if (input?.silent) {
			const accounts = await this.#getPreviouslyAuthorizedAccounts();
			if (accounts.length > 0) {
				this.#setAccounts(accounts);
				return { accounts };
			}

			if (!this.#connector?.provider?.session?.namespaces?.sui) {
				// A silent reconnect must not start a new connection when
				// there is no existing Sui session to restore.
				return { accounts: [] };
			}
			// A session exists but carries no cached account metadata:
			// fall through to `#getAccounts()` to look the accounts up.
		}

		if (this.#connector && this.#appKit && !this.#connector.provider?.session?.namespaces?.sui) {
			await this.#connectWithModal(this.#appKit, this.#connector.provider);
		}

		const accounts = await this.#getAccounts();
		this.#setAccounts(accounts);

		return { accounts: this.accounts };
	};

	// AppKit shows its connect modal (the QR code) as a `<w3m-modal>` element in the page. A dApp's own
	// connect UI is often a modal `<dialog>` (dApp Kit's is), which sits in the browser's top layer and
	// makes the rest of the page inert, hiding the QR code behind it. Hosting AppKit's modal in our
	// own modal `<dialog>`, opened after the dApp's, puts it on top.
	#getModalHost() {
		if (!this.#modalHost) {
			const host = document.createElement('dialog');
			host.setAttribute('data-walletconnect-modal-host', '');
			host.style.cssText =
				'padding:0;border:0;margin:0;width:100vw;height:100vh;max-width:none;max-height:none;background:transparent;overflow:visible';
			const style = document.createElement('style');
			style.textContent = 'dialog[data-walletconnect-modal-host]::backdrop{background:transparent}';
			// With `disableAppend`, AppKit doesn't add a `<w3m-modal>` to the page; the app places it.
			host.append(style, document.createElement('w3m-modal'));
			document.body.append(host);
			this.#modalHost = host;
		}
		return this.#modalHost;
	}

	// Opens AppKit's modal and connects the provider ourselves rather than through
	// `connector.connect()`, which closes AppKit's modal whenever a pairing fails. That includes a
	// pairing the user already abandoned, whose proposal expires minutes later, so it would close a
	// newer attempt's modal.
	async #connectWithModal(appKit: AppKit, provider: UniversalConnector['provider']) {
		const hasSuiSession = () => !!provider.session?.namespaces?.sui;
		const host = this.#getModalHost();
		let opened = false;
		let settled = false;
		let unsubscribe = () => {};
		const closedByUser = new Promise<void>((resolve, reject) => {
			// AppKit notifies on any of its state changes, so `open` can be false before it first opens.
			unsubscribe = appKit.subscribeState(({ open }) => {
				if (open) {
					opened = true;
					if (!host.open) host.showModal();
					return;
				}
				if (host.open) host.close();
				if (settled || !opened) return;
				// A session can still arrive from an earlier attempt that the user approved late.
				if (hasSuiSession()) resolve();
				else reject(new WalletStandardError(WALLET_STANDARD_ERROR__USER__REQUEST_REJECTED));
			});
		});
		// AppKit's modal closes itself on Escape. Stop the browser from also closing the dApp's dialog
		// underneath ours.
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && host.open) event.preventDefault();
		};
		// Other close requests, such as Android's back button, reach the host dialog.
		const onCancel = (event: Event) => {
			event.preventDefault();
			void appKit.close();
		};
		window.addEventListener('keydown', onKeyDown, true);
		host.addEventListener('cancel', onCancel);

		try {
			await appKit.open();
			const connecting = provider.connect({
				optionalNamespaces: {
					sui: { methods: [...SUI_METHODS], events: [...SUI_EVENTS], chains: [...SUI_CHAINS] },
				},
			});
			// WalletConnect can't cancel a pairing: after the user closes the modal, this rejects once
			// the pairing proposal expires.
			connecting.catch(() => {});
			await Promise.race([connecting, closedByUser]);
			if (!hasSuiSession()) {
				throw new Error('The wallet did not approve a Sui session');
			}
		} finally {
			settled = true;
			unsubscribe();
			window.removeEventListener('keydown', onKeyDown, true);
			host.removeEventListener('cancel', onCancel);
			if (host.open) host.close();
			await appKit.close();
		}
	}

	#getPreviouslyAuthorizedAccounts = async () => {
		const session = this.#connector?.provider?.session;
		if (!session?.namespaces?.sui) {
			return [];
		}

		const accounts = JSON.parse(
			session.sessionProperties?.['sui_getAccounts'] ?? '[]',
		) as SessionAccount[];

		return toStandardAccounts(accounts, SUI_CHAINS);
	};

	#disconnect: StandardDisconnectMethod = async () => {
		this.#connector?.disconnect();
		this.#setAccounts([]);
	};

	updateMetadata(metadata: WalletMetadata) {
		this.#id = metadata.id;
		this.#walletName = metadata.walletName;
	}
}
type RegisterWalletConnectWallet = {
	projectId: string;
	getClient: GetClient;
	metadata?: WalletMetadata;
	/** Metadata for your dApp, shown in the wallet when the user pairs. */
	dAppMetadata?: DAppMetadata;
};

export function registerWalletConnectWallet({
	projectId,
	getClient,
	metadata,
	dAppMetadata,
}: RegisterWalletConnectWallet) {
	const wallets = getWallets();

	let unregister: (() => void) | null = null;

	// listen for wallet registration
	wallets.on('register', (wallet: Wallet) => {
		if (wallet.id === 'walletconnect') {
			unregister?.();
		}
	});

	const extension = wallets.get().find((wallet: Wallet) => wallet.id === 'walletconnect');
	if (extension) {
		return;
	}

	const fullMetadata = {
		id: 'walletconnect',
		walletName: 'Wallet Connect',
		icon,
		enabled: true,
		...metadata,
	};

	const walletConnectWalletInstance = new WalletConnectWallet({
		metadata: fullMetadata,
		projectId,
		getClient,
		dAppMetadata,
	});
	unregister = wallets.register(walletConnectWalletInstance);

	walletConnectWalletInstance.updateMetadata({
		...fullMetadata,
		enabled: true,
	});

	return {
		wallet: walletConnectWalletInstance,
		unregister,
	};
}
