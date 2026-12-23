// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const registry = vi.hoisted(() => ({
	wallets: [] as { id?: string }[],
	get: vi.fn(),
	register: vi.fn(),
}));
vi.mock('@mysten/wallet-standard', async (original) => ({
	...(await original<typeof import('@mysten/wallet-standard')>()),
	getWallets: () => registry,
}));

import { PODS_WALLET_ID, registerPodsWallet } from './index.js';

const metadata = {
	id: PODS_WALLET_ID,
	walletName: 'Pods (beta)',
	icon: 'data:image/svg+xml;base64,',
	enabled: true,
};
const unregisterWallet = vi.fn();
let fetchMock: ReturnType<typeof vi.fn>;

const json = (body: unknown, ok = true) =>
	Promise.resolve({ ok, status: ok ? 200 : 404, json: async () => body } as Response);

beforeEach(() => {
	vi.clearAllMocks();
	registry.wallets = [];
	registry.get.mockImplementation(() => registry.wallets);
	registry.register.mockImplementation((wallet: { id: string }) => {
		registry.wallets.push(wallet);
		return unregisterWallet;
	});
	vi.stubGlobal('localStorage', { getItem: () => null });
	fetchMock = vi.fn(() => json(metadata));
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe('registerPodsWallet', () => {
	it('lists Pods once its metadata says it is enabled, as the metadata names it', async () => {
		const result = registerPodsWallet('Example app')!;
		expect(registry.register).not.toHaveBeenCalled();

		const wallet = await result.registered;
		expect(registry.register).toHaveBeenCalledWith(wallet);
		expect(wallet?.name).toBe('Pods (beta)');
	});

	it('reads the metadata from the Pods origin, without cookies or the page URL', async () => {
		await registerPodsWallet('Example app', { origin: 'http://localhost:5173' })!.registered;
		expect(fetchMock).toHaveBeenCalledWith('http://localhost:5173/wallet-metadata.json', {
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
		});

		registry.wallets = [];
		await registerPodsWallet('Example app')!.registered;
		expect(fetchMock).toHaveBeenLastCalledWith(
			'https://app.suipods.io/wallet-metadata.json',
			expect.anything(),
		);
	});

	it.each([
		['switched off', () => json({ ...metadata, enabled: false })],
		['missing', () => json({}, false)],
		['not metadata', () => json('<!doctype html>')],
		['unreachable', () => Promise.reject(new TypeError('offline'))],
	])('stays out of the list when the metadata is %s', async (_case, response) => {
		fetchMock.mockImplementation(response);
		await expect(registerPodsWallet('Example app')!.registered).resolves.toBeNull();
		expect(registry.register).not.toHaveBeenCalled();
	});

	it('is never listed when unregistered before the metadata arrives', async () => {
		const result = registerPodsWallet('Example app')!;
		result.unregister();
		await expect(result.registered).resolves.toBeNull();
		expect(registry.register).not.toHaveBeenCalled();
	});

	it('unregisters once listed', async () => {
		const result = registerPodsWallet('Example app')!;
		await result.registered;
		result.unregister();
		result.unregister();
		expect(unregisterWallet).toHaveBeenCalledTimes(1);
	});

	it('registers under its own id, whatever id the metadata names', async () => {
		fetchMock.mockImplementation(() => json({ ...metadata, id: 'com.example.other' }));
		const wallet = await registerPodsWallet('Example app')!.registered;
		expect(wallet?.id).toBe(PODS_WALLET_ID);
		expect(registerPodsWallet('Example app')).toBeUndefined();
	});

	it('registers Pods only once', async () => {
		const first = registerPodsWallet('Example app')!;
		const second = registerPodsWallet('Example app')!;
		await Promise.all([first.registered, second.registered]);
		expect(registry.register).toHaveBeenCalledTimes(1);
		expect(registerPodsWallet('Example app')).toBeUndefined();
	});
});
