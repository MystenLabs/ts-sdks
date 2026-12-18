// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64 } from '@mysten/sui/utils';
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
	WalletIcon,
} from '@mysten/wallet-standard';
import {
	getWallets,
	ReadonlyWalletAccount,
	SUI_LOCALNET_CHAIN,
	SUI_MAINNET_CHAIN,
	SUI_TESTNET_CHAIN,
} from '@mysten/wallet-standard';
import { mitt, type Emitter } from '@mysten/utils';
import type { InferOutput } from 'valibot';
import { boolean, literal, object, parse, safeParse, string, variant } from 'valibot';
import { DappPostMessageChannel, decodeJwtSession } from '@mysten/window-wallet-core';

const DEFAULT_PODS_ORIGIN = 'https://app.suipods.io';

/**
 * Where a Pods deployment serves its wallet metadata, relative to its origin. Pods only joins an
 * app's wallet list once this file says it is enabled, so it doubles as a remote off switch.
 */
export const PODS_METADATA_PATH = '/wallet-metadata.json';

/** The networks Pods proposes on. Pods does not support devnet. */
export const PODS_CHAINS = [SUI_MAINNET_CHAIN, SUI_TESTNET_CHAIN, SUI_LOCALNET_CHAIN] as const;

const PODS_SESSION_KEY = 'pods:session';

export const PODS_WALLET_NAME = 'Pods' as const;

export const PODS_WALLET_ID = 'io.suipods.web' as const;

export const PODS_WALLET_ICON =
	'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDgiIGhlaWdodD0iNDgiIHZpZXdCb3g9IjAgMCA0OCA0OCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iNDgiIGhlaWdodD0iNDgiIHJ4PSIxMiIgZmlsbD0iIzBDMEExRiIvPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDggOCkgc2NhbGUoMS42KSB0cmFuc2xhdGUoLTYgLTYpIj48cGF0aCBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGQ9Ik0xNS45ODE0IDZDMjEuODAxMSA2LjAwMDAxIDI2IDEwLjE3MTMgMjYgMTYuMDE4NkMyNS45OTk5IDIxLjgyODUgMjEuODAxIDI2IDE1Ljk4MTQgMjZDMTAuMTk4OSAyNS45OTk4IDYuMDAwMDcgMjEuODI4NCA2IDE2LjAxODZDNiAxMC4xNzE0IDEwLjE5ODggNi4wMDAxNyAxNS45ODE0IDZaTTE2LjE0NzUgOS45MjM4M0MxNi4wODc1IDkuODUwOCAxNS45NzU5IDkuODUwOCAxNS45MTYgOS45MjM4M0wxMi43NzczIDEzLjc2MjdMMTIuNzY3NiAxMy43NzU0QzEyLjE5MDQgMTQuNDkyMiAxMS44NDQ3IDE1LjQwMzggMTEuODQ0NyAxNi4zOTU1QzExLjg0NDkgMTguNzA1MSAxMy43MTk5IDIwLjU3ODEgMTYuMDMyMiAyMC41NzgxQzE4LjM0NDQgMjAuNTc3OSAyMC4yMTg2IDE4LjcwNSAyMC4yMTg4IDE2LjM5NTVDMjAuMjE4NyAxNS40MDM4IDE5Ljg3MzIgMTQuNDkyMyAxOS4yOTU5IDEzLjc3NTRMMTkuMjg1MiAxMy43NjI3SDE5LjI4NjFMMTYuMTQ3NSA5LjkyMzgzWiIgZmlsbD0iI0ZCRkFGRiIvPjwvZz48L3N2Zz4=' as const;

type WalletEventsMap = {
	[E in keyof StandardEventsListeners]: Parameters<StandardEventsListeners[E]>[0];
};

/** A pod only proposes transactions; it has no key of its own to sign messages with. */
const walletAccountFeatures = ['sui:signAndExecuteTransaction'] as const;

/** How often a proposal's status is read while the dApp's tab is in front, and while hidden. */
const POLL_INTERVAL_MS = { visible: 3_000, hidden: 15_000 } as const;

/** The longest wait between reads while the status URL keeps failing. */
const MAX_BACKOFF_MS = 60_000;

/**
 * Pods' metadata file. An `id` in it is not read: Pods always registers as {@link PODS_WALLET_ID},
 * so apps and dApp Kit find it under one id whatever the file says.
 */
const WalletMetadataSchema = object({
	walletName: string('Wallet name is required'),
	icon: string('Icon must be a valid wallet icon format'),
	enabled: boolean('Enabled is required'),
});
type WalletMetadata = InferOutput<typeof WalletMetadataSchema>;

const DEFAULT_METADATA: WalletMetadata = {
	walletName: PODS_WALLET_NAME,
	icon: PODS_WALLET_ICON,
	enabled: true,
};

/** What the Pods window answers a `sign-and-execute-transaction` request with. */
const SignAndExecuteAnswer = variant('type', [
	object({
		type: literal('sign-and-execute-transaction'),
		bytes: string(),
		signature: string(),
		digest: string(),
		effects: string(),
	}),
	object({
		type: literal('sign-and-execute-transaction-proposed'),
		digest: string(),
		statusUrl: string(),
	}),
]);

/** A proposal's execution, as its `statusUrl` reports it. */
const executedFields = {
	digest: string(),
	bytes: string(),
	signature: string(),
	effects: string(),
};
const ProposalExecution = variant('status', [
	object({ status: literal('pending'), digest: string() }),
	object({ status: literal('cancelled'), digest: string() }),
	object({ status: literal('success'), ...executedFields }),
	object({ status: literal('failure'), ...executedFields }),
]);

/** The proposal was cancelled in Pods, so its transaction will never run. */
export class PodsProposalCancelledError extends Error {
	constructor(readonly digest: string) {
		super('The proposal was cancelled in Pods');
		this.name = 'PodsProposalCancelledError';
	}
}

/** The status endpoint answered for another transaction than the one proposed. */
export class PodsProposalMismatchError extends Error {
	constructor(readonly digest: string) {
		super('The proposal status names another transaction');
		this.name = 'PodsProposalMismatchError';
	}
}

/**
 * The status endpoint gave an answer that asking again won't change: it doesn't know the proposal,
 * refused the request, or reported a status this version of the adapter can't read.
 */
export class PodsProposalStatusError extends Error {
	constructor(
		readonly digest: string,
		message: string,
	) {
		super(message);
		this.name = 'PodsProposalStatusError';
	}
}

function setSessionToStorage(session: string) {
	localStorage.setItem(PODS_SESSION_KEY, session);
}

function getSessionFromStorage() {
	const session = localStorage.getItem(PODS_SESSION_KEY);

	if (!session) {
		throw new Error('No session found');
	}

	return session;
}

/** One account per pod the user shared with this app. */
export function getAccountsFromSession(session: string) {
	const { payload } = decodeJwtSession(session);
	return payload.accounts.map(
		(account) =>
			new ReadonlyWalletAccount({
				address: account.address,
				label: account.label,
				chains: account.chains
					? PODS_CHAINS.filter((chain) => account.chains?.includes(chain))
					: PODS_CHAINS,
				features: account.features
					? walletAccountFeatures.filter((feature) => account.features?.includes(feature))
					: walletAccountFeatures,
				publicKey: fromBase64(account.publicKey),
			}),
	);
}

function isPageHidden() {
	return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/** Waits `ms`, or rejects as soon as `signal` aborts. */
function sleep(ms: number, signal?: AbortSignal) {
	return new Promise<void>((resolve, reject) => {
		if (signal?.aborted) return reject(signal.reason);
		const onAbort = () => {
			clearTimeout(timer);
			reject(signal!.reason);
		};
		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', onAbort);
			resolve();
		}, ms);
		signal?.addEventListener('abort', onAbort, { once: true });
	});
}

/** Settles as `promise` does, or calls `onAbort` and rejects as soon as `signal` aborts. */
function untilAborted<T>(
	promise: Promise<T>,
	signal: AbortSignal | undefined,
	onAbort: () => void,
): Promise<T> {
	if (!signal) return promise;
	return new Promise<T>((resolve, reject) => {
		const abort = () => {
			onAbort();
			reject(signal.reason);
		};
		if (signal.aborted) return abort();
		signal.addEventListener('abort', abort, { once: true });
		promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
	});
}

/** Server errors, timeouts and rate limits may pass; any other refusal would be refused again. */
const isRetryableStatus = (status: number) => status >= 500 || status === 408 || status === 429;

/**
 * The Pods window names where the app follows its proposal. It arrives over the window's channel,
 * which only accepts messages from the Pods origin, so it is as trusted as Pods itself; this only
 * refuses a URL that would read the result over a weaker connection than the window's.
 */
function assertStatusUrl(statusUrl: string, hostOrigin: string) {
	const { protocol } = new URL(statusUrl);
	const allowed = new URL(hostOrigin).protocol === 'http:' ? ['https:', 'http:'] : ['https:'];
	if (!allowed.includes(protocol)) {
		throw new Error(`Pods answered with a status URL Pods doesn't allow: ${statusUrl}`);
	}
}

/**
 * Follows a proposal until its transaction runs. A pod's transaction executes once enough of
 * its signers approve it in Pods, which can take days; the Pods window may be closed long before.
 *
 * Network errors, server errors, timeouts and rate limits are retried, waiting twice as long after
 * each failure in a row, up to a minute. It ends with the execution, or rejects when the proposal
 * is cancelled, when the status URL refuses the request or answers with something this adapter
 * can't read, or when `signal` aborts. Aborting only stops following: the proposal stays in Pods.
 */
async function waitForProposalExecution(
	{ statusUrl, digest }: { statusUrl: string; digest: string },
	signal?: AbortSignal,
): Promise<SuiSignAndExecuteTransactionOutput> {
	for (let failures = 0; ;) {
		signal?.throwIfAborted();

		let response: Response | null = null;
		let body: unknown;
		try {
			response = await fetch(statusUrl, { credentials: 'omit', cache: 'no-store', signal });
			if (response.ok) body = await response.json();
		} catch {
			signal?.throwIfAborted();
			// Offline, unreachable, or a page that isn't the status (a captive portal): retried below.
			response = null;
		}

		if (response?.ok) {
			const answer = safeParse(ProposalExecution, body);
			if (!answer.success) {
				throw new PodsProposalStatusError(
					digest,
					"Pods reported a proposal status this adapter can't read",
				);
			}
			const execution = answer.output;
			if (execution.digest !== digest) {
				throw new PodsProposalMismatchError(digest);
			}
			if (execution.status === 'cancelled') {
				throw new PodsProposalCancelledError(digest);
			}
			if (execution.status === 'success' || execution.status === 'failure') {
				return {
					digest: execution.digest,
					bytes: execution.bytes,
					signature: execution.signature,
					effects: execution.effects,
				};
			}
			failures = 0;
		} else if (response && !isRetryableStatus(response.status)) {
			throw new PodsProposalStatusError(
				digest,
				`Pods answered ${response.status} for the proposal's status`,
			);
		} else {
			failures++;
		}

		const interval = isPageHidden() ? POLL_INTERVAL_MS.hidden : POLL_INTERVAL_MS.visible;
		await sleep(Math.max(interval, Math.min(interval * 2 ** failures, MAX_BACKOFF_MS)), signal);
	}
}

export class PodsWallet implements Wallet {
	#id: string;
	#events: Emitter<WalletEventsMap>;
	#accounts: ReadonlyWalletAccount[];
	#origin: string;
	#walletName: string;
	#icon: WalletIcon;
	#name: string;
	#removeStorageListener: (() => void) | null = null;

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
		return PODS_CHAINS;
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
		metadata = DEFAULT_METADATA,
	}: {
		name: string;
		origin?: string;
		metadata?: WalletMetadata;
	}) {
		this.#id = PODS_WALLET_ID;
		this.#accounts = this.#getPreviouslyAuthorizedAccounts();
		this.#events = mitt();
		this.#origin = origin || DEFAULT_PODS_ORIGIN;
		this.#name = name;
		this.#walletName = metadata.walletName;
		this.#icon = metadata.icon as WalletIcon;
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

	/**
	 * Proposes the transaction from the pod. Resolves once the pod's signers have approved it and it
	 * has run, which can be long after the Pods window closes. Rejects if the proposal is cancelled.
	 * Aborting `signal` closes the window if it is still waiting, and otherwise stops following the
	 * proposal, which stays open in Pods.
	 */
	#signAndExecuteTransaction: SuiSignAndExecuteTransactionMethod = async ({
		transaction,
		account,
		chain,
		signal,
	}) => {
		signal?.throwIfAborted();
		// Read before the window opens, so a missing session never leaves an empty window behind.
		const session = getSessionFromStorage();

		// Opened before any await, while the click still counts as a user gesture.
		const popup = this.#getNewPopupChannel();

		let data: string;
		try {
			data = await transaction.toJSON();
			signal?.throwIfAborted();
		} catch (error) {
			popup.close();
			throw error;
		}

		const answer = parse(
			SignAndExecuteAnswer,
			await untilAborted(
				popup.send({
					type: 'sign-and-execute-transaction',
					transaction: data,
					address: account.address,
					chain,
					session,
				}),
				signal,
				() => popup.close(),
			),
		);

		if (answer.type === 'sign-and-execute-transaction') {
			return {
				bytes: answer.bytes,
				signature: answer.signature,
				digest: answer.digest,
				effects: answer.effects,
			};
		}

		assertStatusUrl(answer.statusUrl, this.#origin);
		return waitForProposalExecution(answer, signal);
	};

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

		setSessionToStorage(response.session);
		this.#setAccounts(getAccountsFromSession(response.session));

		return { accounts: this.accounts };
	};

	#getPreviouslyAuthorizedAccounts() {
		try {
			return getAccountsFromSession(getSessionFromStorage());
		} catch {
			return [];
		}
	}

	#disconnect: StandardDisconnectMethod = async () => {
		localStorage.removeItem(PODS_SESSION_KEY);
		this.#setAccounts([]);
	};

	#getNewPopupChannel() {
		return new DappPostMessageChannel({
			appName: this.#name,
			hostOrigin: this.#origin,
		});
	}
}

async function fetchMetadata(metadataApiUrl: string): Promise<WalletMetadata> {
	// No cookies and no page URL: every app that lists Pods reads this file, Pods users or not.
	const response = await fetch(metadataApiUrl, {
		credentials: 'omit',
		referrerPolicy: 'no-referrer',
	});
	if (!response.ok) {
		throw new Error(`Failed to fetch wallet metadata: ${response.status}`);
	}
	return parse(WalletMetadataSchema, await response.json());
}

const isPodsRegistered = () =>
	getWallets()
		.get()
		.some((wallet) => wallet.id === PODS_WALLET_ID);

/**
 * Offers Pods in the app's wallet list. `name` is the app's name, shown to the user in Pods.
 *
 * Pods joins the list only once its metadata says it is enabled: by default the file at
 * {@link PODS_METADATA_PATH} on the Pods origin, or `metadataApiUrl`. If the file is missing,
 * unreadable or disabled, Pods stays out of the list, so Pods can be turned off in every app
 * without a release. The metadata can also rename Pods or change its icon, never where it opens.
 *
 * Returns `undefined` when Pods is already registered. Otherwise `registered` settles to the
 * wallet once listed, or to `null` if it was not, and `unregister` removes it, or stops it from
 * being listed if the metadata has not arrived yet.
 */
export function registerPodsWallet(
	name: string,
	{
		origin,
		metadataApiUrl,
	}: {
		origin?: string;
		metadataApiUrl?: string;
	} = {},
) {
	const hostOrigin = origin || DEFAULT_PODS_ORIGIN;
	if (isPodsRegistered()) {
		return;
	}

	let stopped = false;
	let instance: PodsWallet | null = null;
	let unregisterWallet: (() => void) | null = null;

	const unregister = () => {
		if (stopped) return;
		stopped = true;
		instance?.dispose();
		unregisterWallet?.();
	};

	const registered = fetchMetadata(
		metadataApiUrl || new URL(PODS_METADATA_PATH, hostOrigin).href,
	).then(
		(metadata) => {
			// Unregistered meanwhile, switched off, or registered by another caller meanwhile.
			if (stopped || !metadata.enabled || isPodsRegistered()) {
				return null;
			}
			instance = new PodsWallet({ name, origin: hostOrigin, metadata });
			unregisterWallet = getWallets().register(instance);
			return instance;
		},
		(error: unknown) => {
			console.warn('Pods is not listed: its wallet metadata could not be read.', error);
			return null;
		},
	);

	return { registered, unregister };
}
