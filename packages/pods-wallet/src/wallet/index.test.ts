// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createJwtSession } from '@mysten/window-wallet-core';

const { send, close, channelOptions } = vi.hoisted(() => ({
	send: vi.fn(),
	close: vi.fn(),
	channelOptions: [] as unknown[],
}));
vi.mock('@mysten/window-wallet-core', async (importOriginal) => ({
	...(await importOriginal<typeof import('@mysten/window-wallet-core')>()),
	DappPostMessageChannel: class {
		constructor(options: unknown) {
			channelOptions.push(options);
		}
		send = send;
		close = close;
	},
}));

import { PODS_WALLET_ICON, PODS_WALLET_NAME, PodsWallet } from './index.js';

const key = new Uint8Array(32).fill(1);
const SESSION_KEY = 'pods:session';
let storage: Map<string, string>;

function stubStorage() {
	storage = new Map();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => storage.get(k) ?? null,
		setItem: (k: string, v: string) => storage.set(k, v),
		removeItem: (k: string) => storage.delete(k),
	});
}

function session({
	features,
	chains,
	label,
	publicKey = 'AQID',
	expirationTime = '1h',
}: {
	features?: string[];
	chains?: string[];
	label?: string;
	publicKey?: string;
	expirationTime?: string | number;
} = {}) {
	return createJwtSession(
		{ accounts: [{ address: '0xpod', publicKey, label, features, chains }] },
		{ secretKey: key, expirationTime, issuer: 'pods', audience: 'https://dapp.example' },
	);
}

function wallet() {
	return new PodsWallet({ name: 'dapp' });
}

beforeEach(() => {
	stubStorage();
	channelOptions.length = 0;
});
afterEach(() => {
	vi.unstubAllGlobals();
	send.mockReset();
	close.mockReset();
});

it('exposes the Sui Pods identity and only the sign-and-execute feature', () => {
	const instance = wallet();
	expect(instance.id).toBe('io.suipods.app');
	expect(instance.name).toBe(PODS_WALLET_NAME);
	expect(instance.name).toBe('Sui Pods');
	expect(instance.version).toBe('1.0.0');
	expect(instance.icon).toBe(PODS_WALLET_ICON);
	expect(instance.chains).toEqual(['sui:devnet', 'sui:testnet', 'sui:localnet', 'sui:mainnet']);
	expect(Object.keys(instance.features).sort()).toEqual([
		'standard:connect',
		'standard:disconnect',
		'standard:events',
		'sui:signAndExecuteTransaction',
	]);
	expect(instance.features['sui:signAndExecuteTransaction'].version).toBe('2.0.0');
	expect(instance.features).not.toHaveProperty('sui:signTransaction');
	expect(instance.features).not.toHaveProperty('sui:signTransactionBlock');
	expect(instance.features).not.toHaveProperty('sui:signPersonalMessage');
});

it('ships a black rounded-square SVG icon with the white Pods mark', () => {
	expect(PODS_WALLET_ICON.startsWith('data:image/svg+xml;base64,')).toBe(true);
	const svg = atob(PODS_WALLET_ICON.slice('data:image/svg+xml;base64,'.length));
	expect(svg).toContain('viewBox="0 0 32 32"');
	expect(svg).toContain('rx="10"');
	expect(svg).toContain('fill="black"');
	expect(svg).toContain('d="M15.9814 6C21.8011');
	expect(svg).toContain('fill="white"');
});

it('restores the pod account from a stored session', async () => {
	storage.set(
		SESSION_KEY,
		await session({
			label: 'Treasury',
			chains: ['sui:mainnet', 'sui:testnet'],
			features: ['sui:signAndExecuteTransaction'],
		}),
	);
	const [account, ...rest] = wallet().accounts;
	expect(rest).toEqual([]);
	expect(account.address).toBe('0xpod');
	expect(account.label).toBe('Treasury');
	expect(account.publicKey).toEqual(new Uint8Array([1, 2, 3]));
	// Ordered like SUI_CHAINS, not like the session:
	expect(account.chains).toEqual(['sui:testnet', 'sui:mainnet']);
	expect(account.features).toEqual(['sui:signAndExecuteTransaction']);
});

it('accepts an empty public key for a pod whose signer set is unknown', async () => {
	storage.set(SESSION_KEY, await session({ publicKey: '' }));
	expect(wallet().accounts[0].publicKey).toEqual(new Uint8Array());
});

it('defaults chains and features when the session omits them', async () => {
	storage.set(SESSION_KEY, await session());
	const [account] = wallet().accounts;
	expect(account.chains).toEqual(['sui:devnet', 'sui:testnet', 'sui:localnet', 'sui:mainnet']);
	expect(account.features).toEqual(['sui:signAndExecuteTransaction']);
});

it('filters unknown chains and features out of the session', async () => {
	storage.set(
		SESSION_KEY,
		await session({
			chains: ['other:chain', 'sui:devnet'],
			features: ['sui:signPersonalMessage', 'sui:signTransaction'],
		}),
	);
	const [account] = wallet().accounts;
	expect(account.chains).toEqual(['sui:devnet']);
	expect(account.features).toEqual([]);
});

it('treats an expired session as no session', async () => {
	storage.set(SESSION_KEY, await session({ expirationTime: Math.floor(Date.now() / 1000) - 10 }));
	expect(wallet().accounts).toEqual([]);
});

it.each(['garbage', 'e30.e30.signature', ''])(
	'treats an undecodable session %j as no session',
	(stored) => {
		storage.set(SESSION_KEY, stored);
		expect(wallet().accounts).toEqual([]);
	},
);

it('can be constructed without window or localStorage (SSR)', () => {
	vi.stubGlobal('localStorage', undefined);
	vi.stubGlobal('window', undefined);
	const instance = wallet();
	expect(instance.accounts).toEqual([]);
	instance.dispose();
});

it('connect opens the Pods connect window, stores the session and emits change', async () => {
	const token = await session({ label: 'Treasury' });
	send.mockResolvedValue({ type: 'connect', session: token });
	const instance = wallet();
	const change = vi.fn();
	instance.features['standard:events'].on('change', change);

	const { accounts } = await instance.features['standard:connect'].connect();

	expect(channelOptions).toEqual([
		{ appName: 'dapp', hostOrigin: 'https://app.suipods.io', hostPathname: 'connect' },
	]);
	expect(send).toHaveBeenCalledWith({ type: 'connect' });
	expect(storage.get(SESSION_KEY)).toBe(token);
	expect(accounts.map((account) => account.address)).toEqual(['0xpod']);
	expect(instance.accounts).toBe(accounts);
	expect(change).toHaveBeenCalledTimes(1);
	expect(change).toHaveBeenCalledWith({ accounts });
});

it('uses a custom Pods origin', async () => {
	send.mockResolvedValue({ type: 'connect', session: await session() });
	await new PodsWallet({ name: 'dapp', origin: 'https://pods.test' }).features[
		'standard:connect'
	].connect();
	expect(channelOptions).toEqual([
		{ appName: 'dapp', hostOrigin: 'https://pods.test', hostPathname: 'connect' },
	]);
});

it('silent connect returns the current accounts without opening a window', async () => {
	storage.set(SESSION_KEY, await session());
	const instance = wallet();
	const { accounts } = await instance.features['standard:connect'].connect({ silent: true });
	expect(accounts).toBe(instance.accounts);
	expect(accounts).toHaveLength(1);
	expect(channelOptions).toEqual([]);
	expect(send).not.toHaveBeenCalled();
});

it('disconnect clears the session and emits change', async () => {
	storage.set(SESSION_KEY, await session());
	const instance = wallet();
	const change = vi.fn();
	instance.features['standard:events'].on('change', change);

	await instance.features['standard:disconnect'].disconnect();

	expect(storage.has(SESSION_KEY)).toBe(false);
	expect(instance.accounts).toEqual([]);
	expect(change).toHaveBeenCalledWith({ accounts: [] });
});

it('stops emitting to a listener once it unsubscribes', async () => {
	storage.set(SESSION_KEY, await session());
	const instance = wallet();
	const change = vi.fn();
	const off = instance.features['standard:events'].on('change', change);
	off();
	await instance.features['standard:disconnect'].disconnect();
	expect(change).not.toHaveBeenCalled();
});

it('refreshes accounts when another tab replaces or clears the session', async () => {
	const browser = new EventTarget();
	vi.stubGlobal('window', browser);
	storage.set(SESSION_KEY, await session({ label: 'First' }));
	const instance = wallet();
	const change = vi.fn();
	instance.features['standard:events'].on('change', change);

	storage.set(SESSION_KEY, await session({ label: 'Second' }));
	browser.dispatchEvent(
		Object.assign(new Event('storage'), { key: SESSION_KEY, storageArea: localStorage }),
	);
	expect(instance.accounts[0].label).toBe('Second');
	expect(change).toHaveBeenCalledTimes(1);

	// Unrelated keys and other storage areas are ignored.
	browser.dispatchEvent(
		Object.assign(new Event('storage'), { key: 'other', storageArea: localStorage }),
	);
	browser.dispatchEvent(Object.assign(new Event('storage'), { key: SESSION_KEY, storageArea: {} }));
	expect(change).toHaveBeenCalledTimes(1);

	storage.clear();
	browser.dispatchEvent(
		Object.assign(new Event('storage'), { key: null, storageArea: localStorage }),
	);
	expect(instance.accounts).toEqual([]);
	expect(change).toHaveBeenCalledTimes(2);
});

it('dispose stops observing other tabs, idempotently', async () => {
	const browser = new EventTarget();
	vi.stubGlobal('window', browser);
	const instance = wallet();
	const change = vi.fn();
	instance.features['standard:events'].on('change', change);
	instance.dispose();
	instance.dispose();
	storage.set(SESSION_KEY, await session());
	browser.dispatchEvent(
		Object.assign(new Event('storage'), { key: SESSION_KEY, storageArea: localStorage }),
	);
	expect(change).not.toHaveBeenCalled();
	expect(instance.accounts).toEqual([]);
});
