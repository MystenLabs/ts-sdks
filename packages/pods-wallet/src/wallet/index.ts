// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64, mitt, type Emitter } from '@mysten/utils';
import type {
	StandardConnectFeature,
	StandardConnectMethod,
	StandardDisconnectFeature,
	StandardDisconnectMethod,
	StandardEventsFeature,
	StandardEventsListeners,
	StandardEventsOnMethod,
	SuiSignAndExecuteTransactionFeature,
	SuiSignAndExecuteTransactionMethod,
	SuiSignAndExecuteTransactionOutput,
	Wallet,
} from '@mysten/wallet-standard';
import { getWallets, ReadonlyWalletAccount, SUI_CHAINS } from '@mysten/wallet-standard';
import { DappPostMessageChannel, decodeJwtSession } from '@mysten/window-wallet-core';

const DEFAULT_PODS_ORIGIN = 'https://app.suipods.io';
const DEFAULT_PODS_API_URL = 'https://api.suipods.io';

const PODS_SESSION_KEY = 'pods:session';

const INITIAL_POLL_DELAY_MS = 2000;
const POLL_DELAY_MULTIPLIER = 1.5;
const MAX_POLL_DELAY_MS = 15000;

type WalletEventsMap = {
	[E in keyof StandardEventsListeners]: Parameters<StandardEventsListeners[E]>[0];
};

export const PODS_WALLET_NAME = 'Sui Pods' as const;

export const PODS_WALLET_ICON =
	'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHJ4PSIxMCIgZmlsbD0iYmxhY2siLz48cGF0aCBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGNsaXAtcnVsZT0iZXZlbm9kZCIgZD0iTTE1Ljk4MTQgNkMyMS44MDExIDYuMDAwMDEgMjYgMTAuMTcxMyAyNiAxNi4wMTg2QzI1Ljk5OTkgMjEuODI4NSAyMS44MDEgMjYgMTUuOTgxNCAyNkMxMC4xOTg5IDI1Ljk5OTggNi4wMDAwNyAyMS44Mjg0IDYgMTYuMDE4NkM2IDEwLjE3MTQgMTAuMTk4OCA2LjAwMDE3IDE1Ljk4MTQgNlpNMTYuMTQ3NSA5LjkyMzgzQzE2LjA4NzUgOS44NTA4IDE1Ljk3NTkgOS44NTA4IDE1LjkxNiA5LjkyMzgzTDEyLjc3NzMgMTMuNzYyN0wxMi43Njc2IDEzLjc3NTRDMTIuMTkwNCAxNC40OTIyIDExLjg0NDcgMTUuNDAzOCAxMS44NDQ3IDE2LjM5NTVDMTEuODQ0OSAxOC43MDUxIDEzLjcxOTkgMjAuNTc4MSAxNi4wMzIyIDIwLjU3ODFDMTguMzQ0NCAyMC41Nzc5IDIwLjIxODYgMTguNzA1IDIwLjIxODggMTYuMzk1NUMyMC4yMTg3IDE1LjQwMzggMTkuODczMiAxNC40OTIzIDE5LjI5NTkgMTMuNzc1NEwxOS4yODUyIDEzLjc2MjdIMTkuMjg2MUwxNi4xNDc1IDkuOTIzODNaIiBmaWxsPSJ3aGl0ZSIvPjwvc3ZnPg==' as const;

const PODS_WALLET_ID = 'io.suipods.app' as const;

const walletAccountFeatures = ['sui:signAndExecuteTransaction'] as const;

/** Returns the stored session, or `null` when there is none, it does not decode, or it has expired. */
function getSessionFromStorage(): string | null {
	if (typeof localStorage === 'undefined') return null;
	const session = localStorage.getItem(PODS_SESSION_KEY);
	if (!session) return null;
	try {
		const { exp } = decodeJwtSession(session);
		return exp * 1000 > Date.now() ? session : null;
	} catch {
		return null;
	}
}

function getAccountsFromSession(session: string) {
	const { payload } = decodeJwtSession(session);
	return payload.accounts.map(
		(account) =>
			new ReadonlyWalletAccount({
				address: account.address,
				label: account.label,
				chains: account.chains
					? SUI_CHAINS.filter((chain) => account.chains?.includes(chain))
					: SUI_CHAINS,
				features: account.features
					? walletAccountFeatures.filter((feature) => account.features?.includes(feature))
					: walletAccountFeatures,
				publicKey: fromBase64(account.publicKey),
			}),
	);
}

type ProposalStatus = 'PENDING' | 'CANCELLED' | 'SUCCESS' | 'FAILURE';

type ProposalResponse = {
	digest: string;
	status: ProposalStatus;
	transactionBytes: string;
	execution: null | { signature: string; effects: string };
};

function isProposalResponse(value: unknown): value is ProposalResponse {
	if (typeof value !== 'object' || value === null) return false;
	const body = value as Record<string, unknown>;
	const execution = body.execution as Record<string, unknown> | null | undefined;
	return (
		typeof body.digest === 'string' &&
		typeof body.transactionBytes === 'string' &&
		(body.status === 'PENDING' ||
			body.status === 'CANCELLED' ||
			body.status === 'SUCCESS' ||
			body.status === 'FAILURE') &&
		(execution === null ||
			(typeof execution === 'object' &&
				typeof execution.signature === 'string' &&
				typeof execution.effects === 'string'))
	);
}

function sleep(ms: number, signal: AbortSignal) {
	return new Promise<void>((resolve, reject) => {
		if (signal.aborted) {
			reject(signal.reason);
			return;
		}
		const onAbort = () => {
			clearTimeout(timeout);
			reject(signal.reason);
		};
		const timeout = setTimeout(() => {
			signal.removeEventListener('abort', onAbort);
			resolve();
		}, ms);
		signal.addEventListener('abort', onAbort, { once: true });
	});
}

/** Rejects with the signal's reason as soon as it aborts, calling `onAbort` first. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal, onAbort: () => void) {
	return new Promise<T>((resolve, reject) => {
		const abort = () => {
			onAbort();
			reject(signal.reason);
		};
		if (signal.aborted) {
			abort();
			return;
		}
		signal.addEventListener('abort', abort, { once: true });
		promise.then(
			(value) => {
				signal.removeEventListener('abort', abort);
				resolve(value);
			},
			(error) => {
				signal.removeEventListener('abort', abort);
				reject(error);
			},
		);
	});
}

async function readErrorMessage(response: Response) {
	try {
		const body: unknown = await response.json();
		if (typeof body === 'object' && body !== null) {
			const error = (body as Record<string, unknown>).error;
			if (typeof error === 'string' && error) return error;
		}
	} catch {
		// Fall through to the generic message.
	}
	return null;
}

export class PodsWallet implements Wallet {
	#events: Emitter<WalletEventsMap>;
	#accounts: ReadonlyWalletAccount[];
	#origin: string;
	#apiUrl: string;
	#name: string;
	#removeStorageListener: (() => void) | null = null;
	#pendingWaits = new Set<AbortController>();

	get name() {
		return PODS_WALLET_NAME;
	}

	get id() {
		return PODS_WALLET_ID;
	}

	get icon() {
		return PODS_WALLET_ICON;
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
		SuiSignAndExecuteTransactionFeature {
		return {
			'standard:connect': {
				version: '1.0.0',
				connect: this.#connect,
			},
			'standard:disconnect': {
				version: '1.0.0',
				disconnect: this.#disconnect,
			},
			'standard:events': {
				version: '1.0.0',
				on: this.#on,
			},
			'sui:signAndExecuteTransaction': {
				version: '2.0.0',
				signAndExecuteTransaction: this.#signAndExecuteTransaction,
			},
		};
	}

	constructor({
		name,
		origin,
		apiUrl,
	}: {
		/** The name of the app, shown to the user in Sui Pods. */
		name: string;
		/** The origin of the Sui Pods app. Defaults to `https://app.suipods.io`. */
		origin?: string;
		/** The base URL of the Sui Pods API. Defaults to `https://api.suipods.io`. */
		apiUrl?: string;
	}) {
		this.#events = mitt();
		this.#accounts = this.#getPreviouslyAuthorizedAccounts();
		this.#origin = origin || DEFAULT_PODS_ORIGIN;
		this.#apiUrl = apiUrl || DEFAULT_PODS_API_URL;
		this.#name = name;
		if (typeof window !== 'undefined') {
			const target = window;
			const onStorage = (event: StorageEvent) => {
				if (
					event.storageArea !== localStorage ||
					(event.key !== PODS_SESSION_KEY && event.key !== null)
				)
					return;
				this.#setAccounts(this.#getPreviouslyAuthorizedAccounts());
			};
			target.addEventListener('storage', onStorage);
			this.#removeStorageListener = () => target.removeEventListener('storage', onStorage);
		}
	}

	/** Stop observing cross-tab session changes. Registered wallets dispose on unregister. */
	dispose() {
		this.#removeStorageListener?.();
		this.#removeStorageListener = null;
	}

	#signAndExecuteTransaction: SuiSignAndExecuteTransactionMethod = async ({
		transaction,
		account,
		chain,
		signal,
	}) => {
		if (signal?.aborted) throw signal.reason;
		const session = getSessionFromStorage();
		if (!session) throw new Error('No Sui Pods session found. Connect to Sui Pods first.');

		// Track the request from the start, so an abort or a disconnect while the Sui Pods window is
		// still open stops it too.
		const controller = new AbortController();
		const onAbort = () => controller.abort(signal?.reason);
		signal?.addEventListener('abort', onAbort, { once: true });
		this.#pendingWaits.add(controller);

		try {
			const popup = this.#getNewPopupChannel();
			const response = await abortable(
				(async () =>
					popup.send({
						type: 'sign-and-execute-transaction',
						transaction: await transaction.toJSON(),
						address: account.address,
						chain,
						session,
					}))(),
				controller.signal,
				() => popup.close(),
			);

			// A non-empty `effects` means the transaction already executed: the answer is final.
			if (response.effects) {
				return {
					bytes: response.bytes,
					signature: response.signature,
					digest: response.digest,
					effects: response.effects,
				};
			}

			// Otherwise Pods created a proposal; wait for the pod's signers to execute it.
			return await this.#waitForExecution(response.digest, session, controller.signal);
		} finally {
			signal?.removeEventListener('abort', onAbort);
			this.#pendingWaits.delete(controller);
		}
	};

	async #waitForExecution(
		digest: string,
		session: string,
		signal: AbortSignal,
	): Promise<SuiSignAndExecuteTransactionOutput> {
		const url = `${this.#apiUrl}/v1/connect/proposals/${encodeURIComponent(digest)}`;
		let delay = INITIAL_POLL_DELAY_MS;

		for (;;) {
			await sleep(delay, signal);
			delay = Math.min(delay * POLL_DELAY_MULTIPLIER, MAX_POLL_DELAY_MS);

			let response: Response;
			try {
				response = await fetch(url, {
					method: 'GET',
					headers: { Authorization: `Bearer ${session}` },
					credentials: 'omit',
					signal,
				});
			} catch {
				if (signal.aborted) throw signal.reason;
				// Network errors are transient: retry.
				continue;
			}

			if (response.status === 429 || response.status >= 500) continue;

			if (response.status === 401) {
				this.#dropSession();
				throw new Error('The Sui Pods session is no longer valid. Reconnect to Sui Pods.');
			}

			if (!response.ok) {
				const message = await readErrorMessage(response);
				if (signal.aborted) throw signal.reason;
				throw new Error(
					message ?? `Failed to fetch the Sui Pods proposal (HTTP ${response.status}).`,
				);
			}

			let body: unknown = null;
			try {
				body = await response.json();
			} catch {
				// Handled as an unexpected response below.
			}
			if (signal.aborted) throw signal.reason;
			if (!isProposalResponse(body)) {
				throw new Error('Received an unexpected proposal response from Sui Pods.');
			}

			if (body.status === 'PENDING') continue;
			if (body.status === 'CANCELLED') {
				throw new Error('The proposal was cancelled in Sui Pods.');
			}
			// SUCCESS or FAILURE: a FAILURE resolves too, its effects carry the failed status.
			// Retry until the execution is available.
			if (!body.execution) continue;

			return {
				bytes: body.transactionBytes,
				signature: body.execution.signature,
				digest: body.digest,
				effects: body.execution.effects,
			};
		}
	}

	#dropSession() {
		if (typeof localStorage !== 'undefined') localStorage.removeItem(PODS_SESSION_KEY);
		this.#setAccounts([]);
	}

	#on: StandardEventsOnMethod = (event, listener) => {
		this.#events.on(event, listener);
		return () => this.#events.off(event, listener);
	};

	#setAccounts(accounts: ReadonlyWalletAccount[]) {
		this.#accounts = accounts;
		this.#events.emit('change', { accounts: this.accounts });
	}

	#connect: StandardConnectMethod = async (input) => {
		if (input?.silent) {
			return { accounts: this.accounts };
		}

		const popup = this.#getNewPopupChannel();
		const response = await popup.send({
			type: 'connect',
		});

		localStorage.setItem(PODS_SESSION_KEY, response.session);
		this.#setAccounts(getAccountsFromSession(response.session));

		return { accounts: this.accounts };
	};

	#getPreviouslyAuthorizedAccounts() {
		const session = getSessionFromStorage();
		if (!session) return [];
		try {
			return getAccountsFromSession(session);
		} catch {
			return [];
		}
	}

	#disconnect: StandardDisconnectMethod = async () => {
		for (const controller of this.#pendingWaits) {
			controller.abort(new Error('The wallet was disconnected.'));
		}
		this.#pendingWaits.clear();
		this.#dropSession();
	};

	#getNewPopupChannel() {
		return new DappPostMessageChannel({
			appName: this.#name,
			hostOrigin: this.#origin,
			hostPathname: 'connect',
		});
	}
}

/**
 * Registers the Sui Pods wallet with the wallet standard.
 *
 * @param name - The name of the app, shown to the user in Sui Pods.
 */
export function registerPodsWallet(
	name: string,
	{
		origin,
		apiUrl,
	}: {
		/** The origin of the Sui Pods app. Defaults to `https://app.suipods.io`. */
		origin?: string;
		/** The base URL of the Sui Pods API. Defaults to `https://api.suipods.io`. */
		apiUrl?: string;
	} = {},
) {
	const wallet = new PodsWallet({ name, origin, apiUrl });
	const unregisterWallet = getWallets().register(wallet);
	let unregistered = false;
	const unregister = () => {
		if (unregistered) return;
		unregistered = true;
		wallet.dispose();
		unregisterWallet();
	};

	return { wallet, unregister };
}
